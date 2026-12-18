"""Deterministic Tier-1 rule matching and the three-tier chat orchestrator.

Order: injection guardrail -> Tier-1 rules -> Gemini embedding -> Tier-2
semantic cache -> Tier-3 hybrid RAG -> retrieval gate -> Groq grounded answer.
"""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from typing import Any

import structlog

from app.core.auth import AuthenticatedUser
from app.core.errors import AppError
from app.engine.guardrails import (
    build_grounded_messages,
    check_prompt_injection,
    format_rag_context,
    has_error_code_evidence,
    load_domain_prompts,
    passes_retrieval_gate,
)
from app.engine.llm import (
    ChatProvider,
    EmbeddingProvider,
    GeminiEmbeddingProvider,
    GroqChatProvider,
)
from app.engine.retriever import lookup_semantic_cache, retrieve_hybrid_chunks
from app.engine.schemas import RouterResult, TierUsed
from app.engine.tools import detect_tool_intent, lookup_sla, lookup_ticket

logger = structlog.get_logger("it_ops_copilot.router")

_DEFAULT_PRIORITY = 100
_DEFAULT_USER_ROLE = "employee"
_MAX_RETRIEVED_CHUNKS = 5
_RULES_CACHE_TTL_SECONDS = 60.0
_ERROR_CODE_RE = re.compile(r"\bERR_[A-Z]+_\d+\b", re.IGNORECASE)
_TICKET_ID_RE = re.compile(r"\bINC-\d{4}\b", re.IGNORECASE)
_rules_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}


def clear_rules_cache() -> None:
    """Clear the in-memory Tier-1 rules TTL cache (used in tests)."""
    _rules_cache.clear()


def _normalize(text: str) -> str:
    """Lowercase, trim, and collapse internal whitespace for exact matching."""
    return " ".join(text.strip().lower().split())


def _rule_matches(text: str, normalized_text: str, rule: dict[str, Any]) -> bool:
    match_type = str(rule.get("match_type") or "").strip().lower()
    patterns = rule.get("patterns") or []

    for pattern in patterns:
        if not isinstance(pattern, str) or pattern == "":
            continue
        if match_type == "exact":
            if normalized_text == _normalize(pattern):
                return True
        elif match_type == "keyword":
            stripped = pattern.strip()
            if stripped and re.search(rf"\b{re.escape(stripped)}\b", text, re.IGNORECASE):
                return True
        elif match_type == "regex":
            try:
                if re.search(pattern, text, re.IGNORECASE):
                    return True
            except re.error:
                # A malformed rule must never crash routing; skip that pattern.
                continue
    return False


def match_tier1_rule(text: str, rules: list[dict[str, Any]]) -> RouterResult | None:
    """Return the highest-priority active rule matching `text`, or None."""
    active_rules = [rule for rule in rules if rule.get("is_active") is True]
    ordered_rules = sorted(
        active_rules,
        key=lambda rule: (
            rule.get("priority") if isinstance(rule.get("priority"), int) else _DEFAULT_PRIORITY
        ),
    )

    normalized_text = _normalize(text)
    has_specific_ref = bool(_ERROR_CODE_RE.search(text) or _TICKET_ID_RE.search(text))
    for rule in ordered_rules:
        rule_key = rule.get("rule_key")
        if has_specific_ref and rule_key == "help_menu":
            continue
        if not _rule_matches(text, normalized_text, rule):
            continue
        reply_text = rule.get("reply_text")
        if not isinstance(rule_key, str) or not isinstance(reply_text, str):
            continue
        priority = rule.get("priority")
        return RouterResult(
            matched_rule_key=rule_key,
            reply=reply_text,
            action_hint=rule.get("action_hint"),
            priority=priority if isinstance(priority, int) else None,
        )
    return None


def fetch_active_rules(client: Any, domain_id: str) -> list[dict[str, Any]]:
    """Fetch active Tier-1 rules for `domain_id`, ordered by priority ASC (60s TTL cache)."""
    now = time.monotonic()
    cached = _rules_cache.get(domain_id)
    if cached is not None:
        cached_at, cached_rows = cached
        if now - cached_at < _RULES_CACHE_TTL_SECONDS:
            return [dict(row) for row in cached_rows]

    try:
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

    rows = getattr(response, "data", None) or []
    result = [row for row in rows if isinstance(row, dict)]
    _rules_cache[domain_id] = (now, [dict(row) for row in result])
    return result


def _default_embedding_provider() -> EmbeddingProvider:
    return GeminiEmbeddingProvider(task_type="RETRIEVAL_QUERY")


def _default_chat_provider() -> ChatProvider:
    return GroqChatProvider()


def _as_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _normalize_cache_citations(raw: Any) -> list[dict[str, Any]]:
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            return []
    if not isinstance(raw, list):
        return []
    return [item for item in raw if isinstance(item, dict)]


def _chunk_citation(chunk: dict[str, Any]) -> dict[str, Any]:
    vec_sim = _as_float(chunk.get("vec_sim"))
    fts_rank = _as_float(chunk.get("fts_rank"))
    return {
        "chunk_id": str(chunk.get("chunk_id") or ""),
        "doc_code": str(chunk.get("doc_code") or ""),
        "doc_title": str(chunk.get("doc_title") or ""),
        "section": str(chunk.get("section") or ""),
        "access_level": str(chunk.get("access_level") or "public"),
        "rrf_score": _as_float(chunk.get("rrf_score")) or 0.0,
        "vec_sim": vec_sim,
        "fts_rank": fts_rank,
    }


def _chunk_ids(chunks: list[dict[str, Any]]) -> list[str]:
    return [str(chunk["chunk_id"]) for chunk in chunks if chunk.get("chunk_id")]


def _top_score(chunks: list[dict[str, Any]]) -> float | None:
    scores = [
        vec_sim
        for chunk in chunks
        if (vec_sim := _as_float(chunk.get("vec_sim"))) is not None
    ]
    return round(max(scores), 4) if scores else None


@dataclass(slots=True)
class RoutedChat:
    """Outcome of routing one redacted chat message through the tiers."""

    reply: str
    tier_used: TierUsed
    matched_rule_key: str | None = None
    citations: list[dict[str, Any]] = field(default_factory=list)
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated_cost_usd: float = 0.0
    pii_redacted: bool = False
    injection_flagged: bool = False
    retrieved_chunk_ids: list[str] = field(default_factory=list)
    top_score: float | None = None
    cache_hit_id: str | None = None
    tool_calls: list[dict[str, Any]] = field(default_factory=list)


def _effective_role(user: AuthenticatedUser | None, user_role: str) -> str:
    if user is not None:
        return user.role
    return "it_admin" if user_role == "it_admin" else "employee"


def _tool_user(user: AuthenticatedUser | None, role: str) -> AuthenticatedUser:
    if user is not None:
        return user
    normalized_role = "it_admin" if role == "it_admin" else "employee"
    return AuthenticatedUser(user_id="", email=None, role=normalized_role)


def _format_ticket_reply(row: dict[str, Any]) -> str:
    parts = [f"Ticket {row.get('ticket_number', 'unknown')} is {row.get('status', 'unknown')}"]
    if row.get("priority"):
        parts.append(f"priority {row['priority']}")
    if row.get("category"):
        parts.append(f"category {row['category']}")
    if row.get("assigned_to"):
        parts.append(f"assigned to {row['assigned_to']}")
    if row.get("sla_due_at"):
        parts.append(f"SLA due at {row['sla_due_at']}")
    reply = "; ".join(parts) + "."
    summary = row.get("summary")
    if isinstance(summary, str) and summary.strip():
        reply += f" Summary: {summary.strip()}"
    return reply


def _format_sla_reply(row: dict[str, Any]) -> str:
    return (
        f"{row.get('priority', 'unknown')} ({row.get('label', 'unknown')}): "
        f"first response within {row.get('first_response_hr', 'unknown')} hours, "
        f"resolution target {row.get('resolution_hr', 'unknown')} hours; "
        f"escalation team: {row.get('escalation_team', 'unknown')}."
    )


def _run_tool_intent(
    client: Any,
    tool_user: AuthenticatedUser,
    tool_name: str,
    arguments: dict[str, Any],
) -> tuple[str, list[dict[str, Any]]]:
    if tool_name == "lookup_ticket":
        row = lookup_ticket(
            client,
            tool_user,
            ticket_number=str(arguments.get("ticket_number", "")),
        )
        if row is None:
            ticket_number = arguments.get("ticket_number", "unknown")
            reply = (
                f"I couldn't find ticket {ticket_number} or you don't have access to it. "
                "Check the ticket number or open a new ticket."
            )
        else:
            reply = _format_ticket_reply(row)
    elif tool_name == "lookup_sla":
        row = lookup_sla(
            client,
            priority=arguments.get("priority", "P3"),
        )
        reply = _format_sla_reply(row)
    else:
        row = None
        reply = "I couldn't run that tool request."
    return reply, [{"tool": tool_name, "arguments": arguments, "result": row}]


async def route_chat(
    *,
    client: Any,
    domain_id: str,
    redacted_message: str,
    pii_redacted: bool = False,
    user_role: str = _DEFAULT_USER_ROLE,
    user: AuthenticatedUser | None = None,
    embedding_provider: EmbeddingProvider | None = None,
    chat_provider: ChatProvider | None = None,
) -> RoutedChat:
    """Route one redacted message through guardrails, Tier-1, Tier-2, tools, and Tier-3."""
    prompts = load_domain_prompts(domain_id)
    role = _effective_role(user, user_role)

    if check_prompt_injection(redacted_message):
        return RoutedChat(
            reply=prompts.injection_refusal,
            tier_used="refusal",
            pii_redacted=pii_redacted,
            injection_flagged=True,
        )

    rules = fetch_active_rules(client, domain_id)
    match = match_tier1_rule(redacted_message, rules)
    if match is not None:
        return RoutedChat(
            reply=match.reply,
            tier_used="tier1_rule",
            matched_rule_key=match.matched_rule_key,
            pii_redacted=pii_redacted,
        )

    embedder = embedding_provider or _default_embedding_provider()
    query_embedding = await embedder.embed(redacted_message)

    cache_hit = lookup_semantic_cache(client, domain_id, query_embedding, role)
    if cache_hit is not None:
        answer = cache_hit.get("answer")
        if isinstance(answer, str) and answer.strip():
            similarity = _as_float(cache_hit.get("similarity"))
            cache_id = cache_hit.get("id")
            return RoutedChat(
                reply=answer,
                tier_used="tier2_cache",
                citations=_normalize_cache_citations(cache_hit.get("citations")),
                pii_redacted=pii_redacted,
                top_score=round(similarity, 4) if similarity is not None else None,
                cache_hit_id=str(cache_id) if cache_id else None,
            )

    tool_intent = detect_tool_intent(redacted_message)
    if tool_intent is not None:
        tool_name, arguments = tool_intent
        reply, tool_calls = _run_tool_intent(
            client,
            _tool_user(user, role),
            tool_name,
            arguments,
        )
        return RoutedChat(
            reply=reply,
            tier_used="tool_call",
            pii_redacted=pii_redacted,
            tool_calls=tool_calls,
        )

    chunks = retrieve_hybrid_chunks(
        client,
        domain_id,
        redacted_message,
        query_embedding,
        role,
        match_count=_MAX_RETRIEVED_CHUNKS,
    )
    chunk_ids = _chunk_ids(chunks)
    top_score = _top_score(chunks)

    if not passes_retrieval_gate(chunks) or not has_error_code_evidence(
        redacted_message, chunks
    ):
        return RoutedChat(
            reply=prompts.refusal_message,
            tier_used="refusal",
            pii_redacted=pii_redacted,
            retrieved_chunk_ids=chunk_ids,
            top_score=top_score,
        )

    context = format_rag_context(chunks)
    messages = build_grounded_messages(prompts.system_prompt, context, redacted_message)
    generator = chat_provider or _default_chat_provider()
    reply, prompt_tokens, completion_tokens, estimated_cost_usd = await generator.generate(
        messages
    )

    return RoutedChat(
        reply=reply,
        tier_used="tier3_rag_llm",
        citations=[_chunk_citation(chunk) for chunk in chunks],
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        estimated_cost_usd=estimated_cost_usd,
        pii_redacted=pii_redacted,
        retrieved_chunk_ids=chunk_ids,
        top_score=top_score,
    )
