"""FastAPI application for Northstar Labs IT Ops Copilot (v0.1)."""

from __future__ import annotations

import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

import structlog
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import Response

from app import __version__
from app.core import supabase_client
from app.core.config import get_settings
from app.core.errors import AppError, register_exception_handlers
from app.core.pii import redact_pii
from app.engine.router import match_tier1_rule
from app.engine.schemas import ChatRequest, ChatResponse, Telemetry, TierUsed

NO_TIER1_MATCH_REPLY = (
    "No Tier-1 rule matched. Tier-2/3 RAG will be enabled in v0.2."
)
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

structlog.configure(
    processors=[
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.add_log_level,
        structlog.processors.JSONRenderer(),
    ],
    wrapper_class=structlog.make_filtering_bound_logger(logging.INFO),
    logger_factory=structlog.PrintLoggerFactory(),
)
logger = structlog.get_logger("it_ops_copilot")


def _resolve_request_id(incoming: str | None) -> str:
    if incoming and _REQUEST_ID_RE.match(incoming):
        return incoming
    return f"req_{uuid.uuid4().hex}"


def _fetch_active_rules(domain_id: str) -> tuple[list[dict[str, Any]], Any]:
    """Fetch active Tier-1 rules ordered by priority ASC."""
    try:
        client = supabase_client.get_supabase_client()
        response = (
            client.table("rules")
            .select(
                "rule_key, category, match_type, patterns, reply_text, "
                "action_hint, priority, is_active"
            )
            .eq("domain_id", domain_id)
            .eq("is_active", True)
            .order("priority", desc=False)
            .execute()
        )
    except AppError:
        raise
    except Exception as exc:
        logger.error(
            "rules_fetch_failed",
            domain_id=domain_id,
            error_type=type(exc).__name__,
        )
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "Unable to load routing rules right now. Please retry shortly.",
            status_code=503,
        ) from exc

    rows = response.data or []
    return [row for row in rows if isinstance(row, dict)], client


def _write_audit_trace(
    client: Any,
    *,
    request_id: str,
    conversation_id: uuid.UUID | None,
    domain_id: str,
    tier_used: TierUsed,
    matched_rule_key: str | None,
    pii_redacted: bool,
    latency_ms: int,
) -> None:
    """Best-effort audit insert; never fails the chat request."""
    row = {
        "request_id": request_id,
        "conversation_id": str(conversation_id) if conversation_id else None,
        "user_id": None,
        "domain_id": domain_id,
        # v0.1 has no JWT auth yet; the canonical column is NOT NULL.
        # Default to the least-privilege role until auth lands in v0.3.
        "user_role_snapshot": "employee",
        "tier_fired": tier_used,
        "matched_rule_key": matched_rule_key,
        "retrieved_chunk_ids": [],
        "top_score": None,
        "pii_redacted": pii_redacted,
        "injection_flagged": False,
        "latency_ms": latency_ms,
    }
    try:
        client.table("audit_traces").insert(row).execute()
    except Exception as exc:  # noqa: BLE001 - audit writes are best-effort
        logger.warning(
            "audit_trace_write_failed",
            request_id=request_id,
            error_type=type(exc).__name__,
        )


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    application = FastAPI(
        title="Northstar Labs IT Ops Copilot",
        description="Hybrid AI support engine — v0.1 backend skeleton.",
        version=__version__,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )

    @application.middleware("http")
    async def request_id_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        request_id = _resolve_request_id(request.headers.get("X-Request-ID"))
        request.state.request_id = request_id
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("unhandled_request_error", request_id=request_id)
            raise
        response.headers["X-Request-ID"] = request_id
        return response

    register_exception_handlers(application)

    @application.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @application.post("/api/v1/chat", response_model=ChatResponse)
    async def chat(payload: ChatRequest, request: Request) -> ChatResponse:
        started = time.perf_counter()
        request_id = getattr(request.state, "request_id", None)
        if not isinstance(request_id, str) or not request_id:
            request_id = f"req_{uuid.uuid4().hex}"

        redacted_message, pii_redacted = redact_pii(payload.message)
        rules, client = _fetch_active_rules(payload.domain_id)
        match = match_tier1_rule(redacted_message, rules)

        if match is not None:
            reply = match.reply
            tier_used: TierUsed = "tier1_rule"
            matched_rule_key: str | None = match.matched_rule_key
        else:
            reply = NO_TIER1_MATCH_REPLY
            tier_used = "refusal"
            matched_rule_key = None

        latency_ms = max(0, round((time.perf_counter() - started) * 1000))
        _write_audit_trace(
            client,
            request_id=request_id,
            conversation_id=payload.conversation_id,
            domain_id=payload.domain_id,
            tier_used=tier_used,
            matched_rule_key=matched_rule_key,
            pii_redacted=pii_redacted,
            latency_ms=latency_ms,
        )

        return ChatResponse(
            request_id=request_id,
            conversation_id=payload.conversation_id,
            message_id=None,
            reply=reply,
            tier_used=tier_used,
            matched_rule_key=matched_rule_key,
            citations=[],
            tool_calls=[],
            telemetry=Telemetry(
                latency_ms=latency_ms,
                prompt_tokens=0,
                completion_tokens=0,
                estimated_cost_usd=0.0,
                pii_redacted=pii_redacted,
                injection_flagged=False,
            ),
        )

    return application


app = create_app()
