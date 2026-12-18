"""Shared Pydantic v2 request/response and routing models."""

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.config import get_settings

TierUsed = Literal["tier1_rule", "tier2_cache", "tier3_rag_llm", "tool_call", "refusal"]
TicketPriority = Literal["P1", "P2", "P3", "P4"]
TicketCategory = Literal[
    "network",
    "identity",
    "hardware",
    "software",
    "security",
    "general",
    "collaboration",
    "lifecycle",
    "infra",
]


def _default_domain_id() -> str:
    return get_settings().default_domain_id


class ChatRequest(BaseModel):
    """Body for POST /api/v1/chat."""

    domain_id: str = Field(
        default_factory=_default_domain_id,
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9_-]+$",
    )
    conversation_id: UUID | None = None
    message: str = Field(min_length=1, max_length=2000)

    @field_validator("message")
    @classmethod
    def _message_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("message must not be blank")
        return stripped


class Telemetry(BaseModel):
    """Per-request observability metrics."""

    latency_ms: int = Field(default=0, ge=0)
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    estimated_cost_usd: float = Field(default=0.0, ge=0.0)
    pii_redacted: bool = False
    injection_flagged: bool = False


class Citation(BaseModel):
    """A retrieved document chunk cited in an answer."""

    chunk_id: UUID
    doc_code: str
    doc_title: str
    section: str
    access_level: str
    rrf_score: float
    vec_sim: float | None = None
    fts_rank: float | None = None


class CacheCitation(BaseModel):
    """Citation reference stored with a Tier-2 semantic cache answer."""

    doc_code: str
    section: str | None = None


class RouterResult(BaseModel):
    """Outcome of a deterministic Tier-1 rule match."""

    tier_used: Literal["tier1_rule"] = "tier1_rule"
    matched_rule_key: str
    reply: str
    action_hint: str | None = None
    priority: int | None = None


class ChatResponse(BaseModel):
    """Typed response for POST /api/v1/chat."""

    request_id: str
    conversation_id: UUID | None = None
    message_id: UUID | None = None
    reply: str
    tier_used: TierUsed
    matched_rule_key: str | None = None
    citations: list[Citation | CacheCitation] = Field(default_factory=list)
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)
    telemetry: Telemetry


class FeedbackRequest(BaseModel):
    """Body for POST /api/v1/feedback."""

    model_config = ConfigDict(extra="forbid")

    message_id: UUID
    rating: Literal[-1, 1]
    comment: str | None = Field(default=None, max_length=1000)

    @field_validator("comment")
    @classmethod
    def _comment_strip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class CreateTicketRequest(BaseModel):
    """Body for POST /api/v1/tickets."""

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
