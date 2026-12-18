"""Tier-1 deterministic rule router.

Rules are filtered to active ones and evaluated by priority ASC (lower number
wins). Supported match types: `exact`, `keyword`, and `regex`.
"""

from __future__ import annotations

import re
from typing import Any

from app.engine.schemas import RouterResult

_DEFAULT_PRIORITY = 100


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
            if pattern.lower() in text.lower():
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
    for rule in ordered_rules:
        if not _rule_matches(text, normalized_text, rule):
            continue
        rule_key = rule.get("rule_key")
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
