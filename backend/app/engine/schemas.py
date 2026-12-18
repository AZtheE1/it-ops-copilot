"""Shared Pydantic v2 request/response and routing models."""

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.core.config import get_settings

TierUsed = Literal["tier1_rule", "tier2_cache", "tier3_rag_llm", "tool_call", "refusal"]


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
