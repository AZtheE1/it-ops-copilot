"""Tier-2 semantic cache lookup and Tier-3 hybrid retrieval via Supabase RPCs."""

from __future__ import annotations

from typing import Any

import structlog

from app.core.errors import AppError

logger = structlog.get_logger("it_ops_copilot.retriever")


def _rows(response: Any) -> list[dict[str, Any]]:
    data = getattr(response, "data", None)
    if not isinstance(data, list):
        return []
    return [row for row in data if isinstance(row, dict)]


def lookup_semantic_cache(
    supabase: Any,
    domain_id: str,
    query_embedding: list[float],
    user_role: str,
    min_similarity: float = 0.90,
) -> dict[str, Any] | None:
    """Call `match_semantic_cache` and return the top cached answer, or None."""
    try:
        response = (
            supabase.rpc(
                "match_semantic_cache",
                {
                    "p_domain_id": domain_id,
                    "p_query_embedding": query_embedding,
                    "p_user_role": user_role,
                    "p_min_similarity": min_similarity,
                },
            ).execute()
        )
    except AppError:
        raise
    except Exception as exc:
        logger.error(
            "semantic_cache_lookup_failed",
            domain_id=domain_id,
            error_type=type(exc).__name__,
        )
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "Unable to query the semantic cache right now. Please retry shortly.",
            status_code=503,
        ) from exc

    rows = _rows(response)
    return rows[0] if rows else None


def retrieve_hybrid_chunks(
    supabase: Any,
    domain_id: str,
    query_text: str,
    query_embedding: list[float],
    user_role: str,
    match_count: int = 5,
) -> list[dict[str, Any]]:
    """Call `match_document_chunks_hybrid` with the RBAC role filtered inside SQL."""
    try:
        response = (
            supabase.rpc(
                "match_document_chunks_hybrid",
                {
                    "p_domain_id": domain_id,
                    "p_query_text": query_text,
                    "p_query_embedding": query_embedding,
                    "p_user_role": user_role,
                    "p_match_count": match_count,
                },
            ).execute()
        )
    except AppError:
        raise
    except Exception as exc:
        logger.error(
            "hybrid_retrieval_failed",
            domain_id=domain_id,
            error_type=type(exc).__name__,
        )
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "Unable to query the knowledge base right now. Please retry shortly.",
            status_code=503,
        ) from exc

    return _rows(response)
