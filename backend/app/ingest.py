"""Idempotent embedding backfill CLI.

Usage (from `backend/`):
    python -m app.ingest --dry-run   # print pending counts, no Gemini / DB writes
    python -m app.ingest             # generate 768-dim Gemini vectors and update rows
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from typing import Any

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.supabase_client import get_supabase_client
from app.engine.llm import GEMINI_EMBEDDING_DIM, GeminiEmbeddingProvider


def _fetch_pending(client: Any) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    chunks_response = (
        client.table("document_chunks")
        .select("id, section, content")
        .is_("embedding", "null")
        .execute()
    )
    cache_response = (
        client.table("semantic_cache")
        .select("id, question")
        .is_("embedding", "null")
        .execute()
    )
    chunks = [row for row in (chunks_response.data or []) if isinstance(row, dict)]
    cache_rows = [row for row in (cache_response.data or []) if isinstance(row, dict)]
    return chunks, cache_rows


def _chunk_text(row: dict[str, Any]) -> str:
    section = str(row.get("section") or "").strip()
    content = str(row.get("content") or "").strip()
    return f"{section}\n\n{content}" if section else content


def _validate_vector(vector: list[float]) -> list[float]:
    if len(vector) != GEMINI_EMBEDDING_DIM:
        raise ValueError(
            f"Expected a {GEMINI_EMBEDDING_DIM}-dim embedding, got {len(vector)}"
        )
    return vector


async def run(dry_run: bool = False) -> int:
    """Backfill NULL embeddings. Returns a process exit code."""
    settings = get_settings()
    try:
        settings.require_supabase()
        if not dry_run:
            settings.require_gemini()
    except AppError as exc:
        print(f"error [{exc.code}]: {exc.message}", file=sys.stderr)
        return 1

    try:
        client = get_supabase_client()
        chunks, cache_rows = _fetch_pending(client)
    except AppError as exc:
        print(f"error [{exc.code}]: {exc.message}", file=sys.stderr)
        return 1
    except Exception as exc:  # noqa: BLE001 - CLI maps any client failure to exit 1
        print(
            "error [DATABASE_UNAVAILABLE]: could not read pending embeddings "
            f"({type(exc).__name__}). Check backend/.env and Supabase connectivity.",
            file=sys.stderr,
        )
        return 1

    print(f"Pending document_chunks with NULL embedding: {len(chunks)}")
    print(f"Pending semantic_cache with NULL embedding: {len(cache_rows)}")

    if dry_run:
        print("[dry-run] No Gemini calls made; no rows updated.")
        return 0

    provider = GeminiEmbeddingProvider(
        api_key=settings.gemini_api_key,
        model=settings.gemini_embed_model,
    )

    chunks_updated = 0
    cache_updated = 0
    try:
        for row in chunks:
            vector = _validate_vector(await provider.embed(_chunk_text(row)))
            client.table("document_chunks").update({"embedding": vector}).eq(
                "id", row["id"]
            ).execute()
            chunks_updated += 1

        for row in cache_rows:
            vector = _validate_vector(await provider.embed(str(row.get("question") or "")))
            client.table("semantic_cache").update({"embedding": vector}).eq(
                "id", row["id"]
            ).execute()
            cache_updated += 1
    except AppError as exc:
        print(f"error [{exc.code}]: {exc.message}", file=sys.stderr)
        print(f"Updated before failure: {chunks_updated} chunks, {cache_updated} cache rows.")
        return 1
    except Exception as exc:  # noqa: BLE001 - CLI maps any ingest failure to exit 1
        print(
            f"error [INGEST_FAILED]: {type(exc).__name__}: {exc}",
            file=sys.stderr,
        )
        print(f"Updated before failure: {chunks_updated} chunks, {cache_updated} cache rows.")
        return 1

    print(f"Updated document_chunks: {chunks_updated}")
    print(f"Updated semantic_cache: {cache_updated}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Backfill NULL 768-dim embeddings using the Gemini API."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print pending row counts without calling Gemini or writing to the DB.",
    )
    args = parser.parse_args(argv)
    return asyncio.run(run(dry_run=args.dry_run))


if __name__ == "__main__":
    raise SystemExit(main())
