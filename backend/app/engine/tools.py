"""Deterministic, Pydantic-validated ticket and SLA tools (no raw SQL)."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import structlog
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.core.auth import AuthenticatedUser
from app.core.config import get_settings
from app.core.errors import AppError
from app.engine.schemas import TicketCategory, TicketPriority

logger = structlog.get_logger("it_ops_copilot.tools")

_TICKET_NUMBER_RE = re.compile(r"^INC-\d{4}$")
_TICKET_INTENT_RE = re.compile(r"\bINC-\d{4}\b", re.IGNORECASE)
_SLA_PRIORITY_RE = re.compile(r"\bP[1-4]\b", re.IGNORECASE)
_SLA_INTENT_RE = re.compile(
    r"\b(?:sla|service[- ]level|response\s+time|resolv\w*|resolution|escalat\w*)\b",
    re.IGNORECASE,
)


class LookupTicketArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ticket_number: str = Field(pattern=r"^INC-\d{4}$")

    @field_validator("ticket_number", mode="before")
    @classmethod
    def _normalize_ticket_number(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().upper()
        return value


class LookupSlaArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    priority: TicketPriority

    @field_validator("priority", mode="before")
    @classmethod
    def _normalize_priority(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().upper()
        return value


class CreateTicketArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: TicketCategory
    priority: TicketPriority
    summary: str = Field(min_length=3, max_length=500)
    error_code: str | None = Field(
        default=None,
        max_length=64,
        pattern=r"^ERR_[A-Z0-9_]+$",
    )

    @field_validator("category", mode="before")
    @classmethod
    def _normalize_category(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("priority", mode="before")
    @classmethod
    def _normalize_priority(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().upper()
        return value

    @field_validator("summary")
    @classmethod
    def _summary_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("summary must not be blank")
        return stripped

    @field_validator("error_code", mode="before")
    @classmethod
    def _normalize_error_code(cls, value: Any) -> Any:
        if value is None:
            return None
        if isinstance(value, str):
            stripped = value.strip().upper()
            return stripped or None
        return value


def detect_tool_intent(text: str) -> tuple[str, dict[str, Any]] | None:
    """Deterministically match supported tool intents in a user message."""
    if not isinstance(text, str) or not text.strip():
        return None

    ticket_match = _TICKET_INTENT_RE.search(text)
    if ticket_match is not None:
        return (
            "lookup_ticket",
            {"ticket_number": ticket_match.group(0).upper()},
        )

    priority_match = _SLA_PRIORITY_RE.search(text)
    if priority_match is not None and _SLA_INTENT_RE.search(text) is not None:
        return (
            "lookup_sla",
            {"priority": priority_match.group(0).upper()},
        )
    return None


def _rows(response: Any) -> list[dict[str, Any]]:
    data = getattr(response, "data", None)
    if not isinstance(data, list):
        return []
    return [row for row in data if isinstance(row, dict)]


def _database_error(message: str, context: str, exc: Exception) -> AppError:
    logger.error(
        context,
        error_type=type(exc).__name__,
    )
    return AppError("DATABASE_UNAVAILABLE", message, status_code=503)


def _json_safe_row(row: dict[str, Any]) -> dict[str, Any]:
    safe: dict[str, Any] = {}
    for key, value in row.items():
        if isinstance(value, Decimal):
            safe[key] = float(value)
        else:
            safe[key] = value
    return safe


def lookup_ticket(
    supabase: Any,
    user: AuthenticatedUser,
    ticket_number: str,
) -> dict[str, Any] | None:
    """Look up one ticket with ownership filtering; `None` means not accessible."""
    args = LookupTicketArgs(ticket_number=ticket_number)
    try:
        response = (
            supabase.table("tickets")
            .select("*")
            .eq("ticket_number", args.ticket_number)
            .execute()
        )
    except AppError:
        raise
    except Exception as exc:
        raise _database_error(
            "Unable to look up ticket right now. Please retry shortly.",
            "ticket_lookup_failed",
            exc,
        ) from exc

    caller_id = str(user.user_id).lower()
    for row in _rows(response):
        stored_number = row.get("ticket_number")
        if stored_number is not None and str(stored_number).upper() != args.ticket_number:
            continue
        owner = row.get("user_id")
        if user.role == "it_admin":
            return _json_safe_row(row)
        if owner is None or str(owner).lower() == caller_id:
            return _json_safe_row(row)
    return None


def lookup_sla(supabase: Any, priority: TicketPriority) -> dict[str, Any]:
    """Deterministically fetch one SLA policy row."""
    args = LookupSlaArgs(priority=priority)
    try:
        response = (
            supabase.table("sla_policies")
            .select("*")
            .eq("priority", args.priority)
            .execute()
        )
    except AppError:
        raise
    except Exception as exc:
        raise _database_error(
            "Unable to look up SLA policy right now. Please retry shortly.",
            "sla_lookup_failed",
            exc,
        ) from exc

    for row in _rows(response):
        stored_priority = row.get("priority")
        if stored_priority is not None and str(stored_priority).upper() != args.priority:
            continue
        return _json_safe_row(row)
    raise AppError(
        "NOT_FOUND",
        f"SLA policy for priority {args.priority} was not found.",
        status_code=404,
    )


def _next_ticket_number(supabase: Any) -> str:
    try:
        response = (
            supabase.table("tickets")
            .select("ticket_number")
            .execute()
        )
    except AppError:
        raise
    except Exception as exc:
        raise _database_error(
            "Unable to allocate a ticket number right now. Please retry shortly.",
            "ticket_number_lookup_failed",
            exc,
        ) from exc

    highest = 1000
    for row in _rows(response):
        raw_number = row.get("ticket_number")
        if not isinstance(raw_number, str):
            continue
        match = _TICKET_NUMBER_RE.match(raw_number.strip().upper())
        if match is not None:
            highest = max(highest, int(match.group(0).split("-")[1]))
    return f"INC-{highest + 1:04d}"


def create_ticket(
    supabase: Any,
    user: AuthenticatedUser,
    category: TicketCategory,
    priority: TicketPriority,
    summary: str,
    error_code: str | None = None,
) -> dict[str, Any]:
    """Validate and insert a new ticket with its SLA due timestamp."""
    args = CreateTicketArgs(
        category=category,
        priority=priority,
        summary=summary,
        error_code=error_code,
    )
    sla_row = lookup_sla(supabase, args.priority)
    raw_resolution_hr = sla_row.get("resolution_hr")
    try:
        resolution_hr = float(raw_resolution_hr)
    except (TypeError, ValueError) as exc:
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "SLA policy data is invalid. Please retry shortly.",
            status_code=503,
        ) from exc

    now = datetime.now(UTC)
    sla_due_at = (now + timedelta(hours=resolution_hr)).isoformat()
    ticket_number = _next_ticket_number(supabase)
    email = user.email or "unknown@northstar.internal"
    requester_name = email.split("@", 1)[0] or "Northstar Employee"
    escalation_team = sla_row.get("escalation_team")
    assigned_to = (
        str(escalation_team) if isinstance(escalation_team, str) and escalation_team else "IT Service Desk"
    )

    row: dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "ticket_number": ticket_number,
        "domain_id": get_settings().default_domain_id,
        "user_id": user.user_id,
        "requester_name": requester_name,
        "requester_email": email,
        "category": args.category,
        "priority": args.priority,
        "status": "open",
        "error_code": args.error_code,
        "summary": args.summary,
        "description": args.summary,
        "assigned_to": assigned_to,
        "sla_due_at": sla_due_at,
    }
    try:
        response = supabase.table("tickets").insert(row).execute()
    except AppError:
        raise
    except Exception as exc:
        raise _database_error(
            "Unable to create the ticket right now. Please retry shortly.",
            "ticket_create_failed",
            exc,
        ) from exc

    inserted = _rows(response)
    if inserted:
        result = dict(row)
        result.update(inserted[0])
        return _json_safe_row(result)
    return _json_safe_row(row)


__all__ = [
    "CreateTicketArgs",
    "LookupSlaArgs",
    "LookupTicketArgs",
    "ValidationError",
    "create_ticket",
    "detect_tool_intent",
    "lookup_sla",
    "lookup_ticket",
]
