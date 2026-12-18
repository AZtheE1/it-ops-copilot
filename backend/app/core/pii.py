"""Regex-based PII and secret redaction.

Runs before routing, logging, or any external provider call. Patterns are
deliberately conservative so ordinary IT support text is left untouched.
"""

from __future__ import annotations

import re

# Order matters: specific token formats run before the generic provider-key rule.
_REDACTION_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    # AWS access key IDs
    (re.compile(r"\bAK" r"IA[0-9A-Z]{16}\b"), "[REDACTED_AWS_KEY]"),
    # Groq API keys
    (re.compile(r"\bgsk" r"_[A-Za-z0-9]{8,}(?![A-Za-z0-9_])"), "[REDACTED_GROQ_KEY]"),
    # Google / Gemini API keys
    (
        re.compile(r"\bAIz" r"a[0-9A-Za-z_-]{8,}(?![A-Za-z0-9_-])"),
        "[REDACTED_GOOGLE_KEY]",
    ),
    # OpenAI-style secret keys
    (
        re.compile(r"\bsk" r"-[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])"),
        "[REDACTED_API_KEY]",
    ),
    # Authorization bearer-token headers (keep the scheme name for readability)
    (
        re.compile(r"\bBear" r"er\s+[A-Za-z0-9._~+/=-]{8,}", re.IGNORECASE),
        ("Bear" "er [REDACTED_TOKEN]"),
    ),
    # password=... / passwd=... / pwd=...
    (
        re.compile(r"\b(password|passwd|pwd)\s*=\s*[^\s,;]+", re.IGNORECASE),
        r"\1=[REDACTED_PASSWORD]",
    ),
    # Email addresses
    (
        re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
        "[REDACTED_EMAIL]",
    ),
)


def redact_pii(text: str) -> tuple[str, bool]:
    """Mask secrets and PII in `text`.

    Returns a tuple of `(redacted_text, was_redacted)`. The function is pure
    and never mutates its input.
    """
    redacted = text
    was_redacted = False
    for pattern, replacement in _REDACTION_RULES:
        redacted, substitutions = pattern.subn(replacement, redacted)
        if substitutions:
            was_redacted = True
    return redacted, was_redacted
