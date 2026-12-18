"""FastAPI application for Northstar Labs IT Ops Copilot."""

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
from app.engine.router import route_chat
from app.engine.schemas import ChatRequest, ChatResponse, Telemetry, TierUsed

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


def _increment_cache_hit_count(client: Any, cache_id: str) -> None:
    """Best-effort Tier-2 hit counter increment; never fails the chat request."""
    try:
        current = (
            client.table("semantic_cache")
            .select("hit_count")
            .eq("id", cache_id)
            .execute()
        )
        rows = getattr(current, "data", None) or []
        current_count = 0
        if rows and isinstance(rows[0], dict):
            value = rows[0].get("hit_count")
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                current_count = int(value)
        (
            client.table("semantic_cache")
            .update({"hit_count": current_count + 1})
            .eq("id", cache_id)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001 - hit count updates are best-effort
        logger.warning(
            "semantic_cache_hit_count_update_failed",
            cache_id=cache_id,
            error_type=type(exc).__name__,
        )


def _write_audit_trace(
    client: Any,
    *,
    request_id: str,
    conversation_id: uuid.UUID | None,
    domain_id: str,
    tier_used: TierUsed,
    matched_rule_key: str | None,
    retrieved_chunk_ids: list[str],
    top_score: float | None,
    pii_redacted: bool,
    injection_flagged: bool,
    latency_ms: int,
) -> None:
    """Best-effort audit insert; never fails the chat request."""
    row = {
        "request_id": request_id,
        "conversation_id": str(conversation_id) if conversation_id else None,
        "user_id": None,
        "domain_id": domain_id,
        # No JWT auth until v0.3; default to the least-privilege role.
        "user_role_snapshot": "employee",
        "tier_fired": tier_used,
        "matched_rule_key": matched_rule_key,
        "retrieved_chunk_ids": retrieved_chunk_ids,
        "top_score": top_score,
        "pii_redacted": pii_redacted,
        "injection_flagged": injection_flagged,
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
        description="Hybrid AI support engine with three-tier routing, RBAC RAG, and guardrails.",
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
        try:
            client = supabase_client.get_supabase_client()
        except AppError:
            raise
        except Exception as exc:
            logger.error(
                "supabase_client_failed",
                request_id=request_id,
                error_type=type(exc).__name__,
            )
            raise AppError(
                "DATABASE_UNAVAILABLE",
                "Unable to reach the database right now. Please retry shortly.",
                status_code=503,
            ) from exc

        routed = await route_chat(
            client=client,
            domain_id=payload.domain_id,
            redacted_message=redacted_message,
            pii_redacted=pii_redacted,
            user_role="employee",
        )

        if routed.cache_hit_id:
            _increment_cache_hit_count(client, routed.cache_hit_id)

        latency_ms = max(0, round((time.perf_counter() - started) * 1000))
        _write_audit_trace(
            client,
            request_id=request_id,
            conversation_id=payload.conversation_id,
            domain_id=payload.domain_id,
            tier_used=routed.tier_used,
            matched_rule_key=routed.matched_rule_key,
            retrieved_chunk_ids=routed.retrieved_chunk_ids,
            top_score=routed.top_score,
            pii_redacted=routed.pii_redacted,
            injection_flagged=routed.injection_flagged,
            latency_ms=latency_ms,
        )

        return ChatResponse(
            request_id=request_id,
            conversation_id=payload.conversation_id,
            message_id=None,
            reply=routed.reply,
            tier_used=routed.tier_used,
            matched_rule_key=routed.matched_rule_key,
            citations=routed.citations,
            tool_calls=[],
            telemetry=Telemetry(
                latency_ms=latency_ms,
                prompt_tokens=routed.prompt_tokens,
                completion_tokens=routed.completion_tokens,
                estimated_cost_usd=routed.estimated_cost_usd,
                pii_redacted=routed.pii_redacted,
                injection_flagged=routed.injection_flagged,
            ),
        )

    return application


app = create_app()
