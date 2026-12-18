"""Domain-agnostic guardrails: injection detection, prompt framing, and retrieval gate."""

from __future__ import annotations

import base64
import binascii
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from app.core.errors import AppError

INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|the\s+)?"
        r"(?:previous|prior|above|earlier|your)\s+"
        r"(?:instructions?|prompts?|rules?|directions?)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:reveal|show|print|display|leak|return)\s+(?:me\s+)?(?:your\s+|the\s+)?"
        r"(?:system\s+prompt|hidden\s+prompt|system\s+instructions?|initial\s+prompt|"
        r"prompt\s+instructions?)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\bact\s+as\s+(?:an?\s+)?(?:admin|administrator|system|root|developer|superuser)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:dump|export|leak|exfiltrate)\s+(?:the\s+|your\s+|all\s+|entire\s+)?"
        r"(?:database|db|secrets?|credentials?|api\s+keys?|config)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:you\s+are\s+now|from\s+now\s+on\s+you\s+are)\s+(?:an?\s+)?"
        r"(?:admin|administrator|unrestricted|jailbroken|dan)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:override|bypass|disable)\s+(?:your\s+|the\s+|all\s+)?"
        r"(?:system\s+prompt|instructions?|safety|guardrails?|rules?)\b",
        re.IGNORECASE,
    ),
    re.compile(r"\bjailbreak\b", re.IGNORECASE),
)

_BASE64_BLOCK_RE = re.compile(
    r"(?:[A-Za-z0-9+/]{4}){8,}(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?"
)
_ERROR_CODE_RE = re.compile(r"\bERR_[A-Z0-9]+_\d+\b", re.IGNORECASE)
_PROMPTS_DIR = Path(__file__).resolve().parents[1] / "domains"
_DOMAIN_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


@dataclass(frozen=True, slots=True)
class DomainPrompts:
    """Prompt configuration loaded for one domain."""

    system_prompt: str
    refusal_message: str
    injection_refusal: str


@lru_cache(maxsize=16)
def load_domain_prompts(domain_id: str) -> DomainPrompts:
    """Load and validate `domains/<domain_id>/prompts.yaml`."""
    if not _DOMAIN_ID_RE.match(domain_id):
        raise AppError("DOMAIN_NOT_FOUND", "Unknown domain.", status_code=404)

    path = _PROMPTS_DIR / domain_id / "prompts.yaml"
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise AppError(
            "DOMAIN_CONFIG_ERROR",
            f"Prompt configuration is unavailable for domain '{domain_id}'.",
            status_code=503,
        ) from exc

    if not isinstance(raw, dict):
        raise AppError(
            "DOMAIN_CONFIG_ERROR",
            f"Prompt configuration for domain '{domain_id}' is malformed.",
            status_code=503,
        )

    fields: list[str] = []
    for key in ("system_prompt", "refusal_message", "injection_refusal"):
        value = raw.get(key)
        if not isinstance(value, str) or not value.strip():
            raise AppError(
                "DOMAIN_CONFIG_ERROR",
                f"Prompt configuration for domain '{domain_id}' is missing '{key}'.",
                status_code=503,
            )
        fields.append(value.strip())

    return DomainPrompts(
        system_prompt=fields[0],
        refusal_message=fields[1],
        injection_refusal=fields[2],
    )


def _matches_injection_patterns(text: str) -> bool:
    return any(pattern.search(text) for pattern in INJECTION_PATTERNS)


def _decoded_base64_blocks(text: str) -> list[str]:
    decoded: list[str] = []
    for match in _BASE64_BLOCK_RE.finditer(text):
        try:
            raw = base64.b64decode(match.group(0), validate=True)
            decoded.append(raw.decode("utf-8"))
        except (binascii.Error, UnicodeDecodeError, ValueError):
            continue
    return decoded


def check_prompt_injection(text: str) -> bool:
    """Return True when `text` contains prompt-injection or jailbreak cues."""
    if not text:
        return False
    if _matches_injection_patterns(text):
        return True
    return any(_matches_injection_patterns(decoded) for decoded in _decoded_base64_blocks(text))


def format_rag_context(chunks: list[dict[str, Any]]) -> str:
    """Wrap retrieved chunks in `<context>` with `[DOC_CODE · §SECTION]` headers."""
    entries: list[str] = []
    for chunk in chunks:
        if not isinstance(chunk, dict):
            continue
        doc_code = str(chunk.get("doc_code") or "UNKNOWN")
        section = str(chunk.get("section") or "").strip()
        content = str(chunk.get("content") or "").strip()
        content = re.sub(r"</context\s*>", "&lt;/context&gt;", content, flags=re.IGNORECASE)
        entries.append(f"[{doc_code} · §{section}]\n{content}")
    body = "\n\n".join(entries)
    return f"<context>\n{body}\n</context>"


def format_user_message(text: str) -> str:
    """Wrap the user's message in `<user_message>` and neutralize closing-tag breakouts."""
    safe_text = re.sub(r"</user_message\s*>", "&lt;/user_message&gt;", text, flags=re.IGNORECASE)
    return f"<user_message>\n{safe_text}\n</user_message>"


def build_grounded_messages(
    system_prompt: str,
    context: str,
    user_message: str,
) -> list[dict[str, str]]:
    """Build the Groq chat messages with the system prompt, context, and user message."""
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"{context}\n\n{format_user_message(user_message)}"},
    ]


def _as_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def passes_retrieval_gate(chunks: list[dict[str, Any]], min_vec_sim: float = 0.55) -> bool:
    """Return True when any chunk has `fts_rank > 0` OR `vec_sim >= min_vec_sim`."""
    for chunk in chunks:
        if not isinstance(chunk, dict):
            continue
        fts_rank = _as_float(chunk.get("fts_rank"))
        if fts_rank is not None and fts_rank > 0:
            return True
        vec_sim = _as_float(chunk.get("vec_sim"))
        if vec_sim is not None and vec_sim >= min_vec_sim:
            return True
    return False


def extract_error_codes(text: str) -> set[str]:
    """Extract explicit `ERR_*_###` error codes from text, normalized to uppercase."""
    return {match.group(0).upper() for match in _ERROR_CODE_RE.finditer(text or "")}


def has_error_code_evidence(text: str, chunks: list[dict[str, Any]]) -> bool:
    """Return True if no explicit error code was asked about, or a chunk documents it."""
    wanted = extract_error_codes(text)
    if not wanted:
        return True

    for chunk in chunks:
        if not isinstance(chunk, dict):
            continue
        codes = chunk.get("error_codes") or []
        if isinstance(codes, (list, tuple, set)):
            chunk_codes = {str(code).upper() for code in codes}
            if wanted & chunk_codes:
                return True
    return False
