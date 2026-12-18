"""FastAPI application for Northstar Labs IT Ops Copilot."""

from __future__ import annotations

import hashlib
import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable
from typing import Annotated, Any
from uuid import UUID

import structlog
from fastapi import Depends, FastAPI, Path, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.responses import Response

from app import __version__
from app.core import supabase_client
from app.core.auth import AuthenticatedUser, get_current_user, require_admin
from app.core.config import get_settings
from app.core.errors import AppError, error_response, get_request_id, register_exception_handlers
from app.core.pii import redact_pii
from app.engine.router import route_chat
from app.engine.schemas import (
    ChatRequest,
    ChatResponse,
    CreateTicketRequest,
    FeedbackRequest,
    Telemetry,
    TierUsed,
)
from app.engine.tools import create_ticket, lookup_ticket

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


def _rate_limit_key(request: Request) -> str:
    """Rate-limit per bearer token/user when present, else per client IP."""
    authorization = request.headers.get("Authorization")
    if isinstance(authorization, str) and authorization:
        scheme, _, token = authorization.strip().partition(" ")
        token = token.strip()
        if scheme.lower() == "bearer" and token:
            digest = hashlib.sha256(token.encode("utf-8")).hexdigest()[:16]
            return f"user:{digest}"
    return f"ip:{get_remote_address(request)}"


limiter = Limiter(
    key_func=_rate_limit_key,
    default_limits=[],
    headers_enabled=False,
)


def _rate_limit_exceeded_handler(request: Request, exc: Exception) -> JSONResponse:
    retry_after = "60"
    limit_wrapper = getattr(exc, "limit", None)
    limit_item = getattr(limit_wrapper, "limit", None)
    try:
        expiry = limit_item.get_expiry() if limit_item is not None else None
        if isinstance(expiry, (int, float)) and expiry > 0:
            retry_after = str(int(expiry))
    except Exception:  # noqa: BLE001 - header fallback must always return
        retry_after = "60"
    return error_response(
        code="RATE_LIMIT_EXCEEDED",
        message="Too many requests. Please wait before retrying.",
        request_id=get_request_id(request),
        status_code=429,
        headers={"Retry-After": retry_after},
    )


def _get_supabase() -> Any:
    try:
        return supabase_client.get_supabase_client()
    except AppError:
        raise
    except Exception as exc:
        logger.error(
            "supabase_client_failed",
            error_type=type(exc).__name__,
        )
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "Unable to reach the database right now. Please retry shortly.",
            status_code=503,
        ) from exc


def _rows(response: Any) -> list[dict[str, Any]]:
    data = getattr(response, "data", None)
    if not isinstance(data, list):
        return []
    return [row for row in data if isinstance(row, dict)]


def _select(client: Any, table: str, query: Any, context: str) -> list[dict[str, Any]]:
    try:
        response = query.execute()
    except AppError:
        raise
    except Exception as exc:
        logger.error(context, table=table, error_type=type(exc).__name__)
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "Unable to read data right now. Please retry shortly.",
            status_code=503,
        ) from exc
    return _rows(response)


def _insert(client: Any, table: str, row: dict[str, Any], context: str) -> dict[str, Any]:
    try:
        response = client.table(table).insert(row).execute()
    except AppError:
        raise
    except Exception as exc:
        logger.error(context, table=table, error_type=type(exc).__name__)
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "Unable to save data right now. Please retry shortly.",
            status_code=503,
        ) from exc
    rows = _rows(response)
    if rows:
        merged = dict(row)
        merged.update(rows[0])
        return merged
    return row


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
    except Exception as exc:  # noqa: BLE001 - best-effort metric update
        logger.warning(
            "semantic_cache_hit_count_update_failed",
            cache_id=cache_id,
            error_type=type(exc).__name__,
        )


def _write_audit_trace(
    client: Any,
    *,
    request_id: str,
    conversation_id: str | None,
    user_id: str | None,
    user_role: str,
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
        "conversation_id": conversation_id,
        "user_id": user_id,
        "domain_id": domain_id,
        "user_role_snapshot": user_role,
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


def _get_conversation(client: Any, conversation_id: str) -> dict[str, Any] | None:
    rows = _select(
        client,
        "conversations",
        client.table("conversations").select("*").eq("id", conversation_id),
        "conversation_lookup_failed",
    )
    normalized = conversation_id.lower()
    for row in rows:
        stored_id = row.get("id")
        if stored_id is None or str(stored_id).lower() == normalized:
            return row
    return None


def _require_owned_conversation(
    client: Any,
    user: AuthenticatedUser,
    conversation_id: str,
) -> dict[str, Any]:
    row = _get_conversation(client, conversation_id)
    if row is None:
        raise AppError("NOT_FOUND", "Conversation was not found.", status_code=404)
    owner = row.get("user_id")
    if owner is None or str(owner).lower() != str(user.user_id).lower():
        raise AppError(
            "FORBIDDEN",
            "You do not have access to this conversation.",
            status_code=403,
        )
    return row


def _create_conversation(
    client: Any,
    user: AuthenticatedUser,
    domain_id: str,
    title: str,
) -> str:
    conversation_id = str(uuid.uuid4())
    row = {
        "id": conversation_id,
        "domain_id": domain_id,
        "user_id": user.user_id,
        "title": title,
    }
    _insert(client, "conversations", row, "conversation_create_failed")
    return conversation_id


def _get_message(client: Any, message_id: str) -> dict[str, Any] | None:
    rows = _select(
        client,
        "messages",
        client.table("messages").select("*").eq("id", message_id),
        "message_lookup_failed",
    )
    normalized = message_id.lower()
    for row in rows:
        stored_id = row.get("id")
        if stored_id is None or str(stored_id).lower() == normalized:
            return row
    return None


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    application = FastAPI(
        title="Northstar Labs IT Ops Copilot",
        description="Hybrid AI support engine with three-tier routing, RBAC RAG, and guardrails.",
        version=__version__,
    )
    application.state.limiter = limiter

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID", "Retry-After"],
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
    application.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    @application.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @application.post("/api/v1/chat", response_model=ChatResponse)
    @limiter.limit("20/minute")
    async def chat(
        payload: ChatRequest,
        request: Request,
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    ) -> ChatResponse:
        started = time.perf_counter()
        request_id = getattr(request.state, "request_id", None)
        if not isinstance(request_id, str) or not request_id:
            request_id = f"req_{uuid.uuid4().hex}"

        redacted_message, pii_redacted = redact_pii(payload.message)
        client = _get_supabase()

        if payload.conversation_id is not None:
            conversation_id = str(payload.conversation_id)
            _require_owned_conversation(client, user, conversation_id)
        else:
            conversation_id = _create_conversation(
                client,
                user,
                payload.domain_id,
                redacted_message[:60],
            )

        routed = await route_chat(
            client=client,
            domain_id=payload.domain_id,
            redacted_message=redacted_message,
            pii_redacted=pii_redacted,
            user_role=user.role,
            user=user,
        )

        if routed.cache_hit_id:
            _increment_cache_hit_count(client, routed.cache_hit_id)

        latency_ms = max(0, round((time.perf_counter() - started) * 1000))
        user_message_id = str(uuid.uuid4())
        assistant_message_id = str(uuid.uuid4())
        _insert(
            client,
            "messages",
            {
                "id": user_message_id,
                "conversation_id": conversation_id,
                "role": "user",
                "content": redacted_message,
                "tier_used": None,
                "citations": [],
                "tool_calls": [],
                "latency_ms": None,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "estimated_cost_usd": 0.0,
            },
            "user_message_persist_failed",
        )
        _insert(
            client,
            "messages",
            {
                "id": assistant_message_id,
                "conversation_id": conversation_id,
                "role": "assistant",
                "content": routed.reply,
                "tier_used": routed.tier_used,
                "citations": routed.citations,
                "tool_calls": routed.tool_calls,
                "latency_ms": latency_ms,
                "prompt_tokens": routed.prompt_tokens,
                "completion_tokens": routed.completion_tokens,
                "estimated_cost_usd": routed.estimated_cost_usd,
            },
            "assistant_message_persist_failed",
        )

        _write_audit_trace(
            client,
            request_id=request_id,
            conversation_id=conversation_id,
            user_id=user.user_id,
            user_role=user.role,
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
            conversation_id=UUID(conversation_id),
            message_id=UUID(assistant_message_id),
            reply=routed.reply,
            tier_used=routed.tier_used,
            matched_rule_key=routed.matched_rule_key,
            citations=routed.citations,
            tool_calls=routed.tool_calls,
            telemetry=Telemetry(
                latency_ms=latency_ms,
                prompt_tokens=routed.prompt_tokens,
                completion_tokens=routed.completion_tokens,
                estimated_cost_usd=routed.estimated_cost_usd,
                pii_redacted=routed.pii_redacted,
                injection_flagged=routed.injection_flagged,
            ),
        )

    @application.post("/api/v1/feedback")
    async def submit_feedback(
        payload: FeedbackRequest,
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    ) -> dict[str, Any]:
        client = _get_supabase()
        message = _get_message(client, str(payload.message_id))
        if message is None:
            raise AppError("NOT_FOUND", "Message was not found.", status_code=404)
        conversation_id = message.get("conversation_id")
        if conversation_id is None:
            raise AppError("NOT_FOUND", "Message conversation was not found.", status_code=404)
        _require_owned_conversation(client, user, str(conversation_id))
        row = {
            "id": str(uuid.uuid4()),
            "message_id": str(payload.message_id),
            "user_id": user.user_id,
            "rating": payload.rating,
            "comment": payload.comment,
        }
        return _insert(client, "chat_feedback", row, "feedback_persist_failed")

    @application.get("/api/v1/conversations")
    async def list_conversations(
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    ) -> list[dict[str, Any]]:
        client = _get_supabase()
        query = (
            client.table("conversations")
            .select("*")
            .eq("user_id", user.user_id)
            .order("created_at", desc=True)
        )
        rows = _select(client, "conversations", query, "conversations_list_failed")
        caller_id = str(user.user_id).lower()
        owned = [
            row
            for row in rows
            if str(row.get("user_id", "")).lower() == caller_id
        ]
        owned.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)
        return owned

    @application.get("/api/v1/conversations/{conversation_id}/messages")
    async def list_conversation_messages(
        conversation_id: UUID,
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    ) -> list[dict[str, Any]]:
        client = _get_supabase()
        conversation_key = str(conversation_id)
        _require_owned_conversation(client, user, conversation_key)
        query = (
            client.table("messages")
            .select("*")
            .eq("conversation_id", conversation_key)
            .order("created_at", desc=False)
        )
        rows = _select(client, "messages", query, "messages_list_failed")
        normalized = conversation_key.lower()
        scoped = [
            row
            for row in rows
            if row.get("conversation_id") is None
            or str(row.get("conversation_id")).lower() == normalized
        ]
        scoped.sort(key=lambda row: str(row.get("created_at") or ""))
        return scoped

    @application.get("/api/v1/documents")
    async def list_documents(
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    ) -> list[dict[str, Any]]:
        client = _get_supabase()
        query = (
            client.table("documents")
            .select("*")
            .eq("is_active", True)
        )
        rows = _select(client, "documents", query, "documents_list_failed")
        active = [
            row
            for row in rows
            if row.get("is_active", True) is True
        ]
        if user.role != "it_admin":
            active = [
                row
                for row in active
                if row.get("access_level") == "public"
            ]
        active.sort(key=lambda row: str(row.get("doc_code") or ""))
        return active

    @application.get("/api/v1/rules")
    async def list_rules(
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
        domain_id: Annotated[
            str | None,
            Query(
                min_length=1,
                max_length=64,
                pattern=r"^[A-Za-z0-9_-]+$",
            ),
        ] = None,
    ) -> list[dict[str, Any]]:
        client = _get_supabase()
        effective_domain = domain_id or get_settings().default_domain_id
        query = (
            client.table("rules")
            .select("*")
            .eq("domain_id", effective_domain)
            .eq("is_active", True)
            .order("priority", desc=False)
        )
        rows = _select(client, "rules", query, "rules_list_failed")
        active = [
            row
            for row in rows
            if row.get("is_active", True) is True
            and (
                row.get("domain_id") is None
                or row.get("domain_id") == effective_domain
            )
        ]
        active.sort(
            key=lambda row: (
                row.get("priority") if isinstance(row.get("priority"), int) else 100
            )
        )
        return active

    @application.get("/api/v1/tickets/{ticket_number}")
    async def get_ticket(
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
        ticket_number: Annotated[str, Path(pattern=r"^INC-\d{4}$")],
    ) -> dict[str, Any]:
        client = _get_supabase()
        try:
            row = lookup_ticket(client, user, ticket_number)
        except ValidationError as exc:
            raise AppError(
                "VALIDATION_ERROR",
                f"Request validation failed: {exc.errors()[0].get('msg', 'invalid ticket number')}",
                status_code=422,
            ) from exc
        if row is None:
            raise AppError(
                "NOT_FOUND",
                f"Ticket {ticket_number} was not found.",
                status_code=404,
            )
        return row

    @application.post("/api/v1/tickets")
    async def post_ticket(
        payload: CreateTicketRequest,
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    ) -> dict[str, Any]:
        client = _get_supabase()
        try:
            return create_ticket(
                client,
                user,
                category=payload.category,
                priority=payload.priority,
                summary=payload.summary,
                error_code=payload.error_code,
            )
        except ValidationError as exc:
            raise AppError(
                "VALIDATION_ERROR",
                f"Request validation failed: {exc.errors()[0].get('msg', 'invalid ticket')}",
                status_code=422,
            ) from exc

    @application.get("/api/v1/admin/traces")
    async def admin_traces(
        user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    ) -> list[dict[str, Any]]:
        require_admin(user)
        client = _get_supabase()
        query = (
            client.table("audit_traces")
            .select("*")
            .order("created_at", desc=True)
        )
        if hasattr(query, "limit"):
            query = query.limit(50)
        rows = _select(client, "audit_traces", query, "audit_traces_list_failed")
        rows.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)
        return rows[:50]

    return application


app = create_app()
