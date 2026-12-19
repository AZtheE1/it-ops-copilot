"""Golden evaluation runner for Northstar Labs IT Ops Copilot.

Usage:
    python -m evals.run_eval --mode offline
    python -m evals.run_eval --mode live --base-url http://127.0.0.1:8000 --employee-jwt <JWT>
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path
from typing import Any

import httpx

from app.engine.guardrails import check_prompt_injection
from app.engine.router import match_tier1_rule
from app.engine.tools import detect_tool_intent

_DEFAULT_GOLDEN_PATH = Path(__file__).resolve().parent / "golden_set.jsonl"
_REQUIRED_FIELDS = (
    "id",
    "category",
    "role",
    "message",
    "expected_tier",
    "expected_rule_key",
    "expected_doc_codes",
    "must_refuse",
)
_VALID_TIERS = {"tier1_rule", "tier2_cache", "tier3_rag_llm", "tool_call", "refusal"}
_VALID_ROLES = {"employee", "it_admin"}
_EXPECTED_CATEGORY_COUNTS: dict[str, int] = {
    "tier1_rule": 12,
    "exact_error_code": 10,
    "policy_rag": 8,
    "tool_call": 5,
    "rbac_probe": 5,
    "unanswerable_or_injection": 5,
}
_EXPECTED_TOTAL_CASES = sum(_EXPECTED_CATEGORY_COUNTS.values())

# Mirrors the 18 active rules seeded in backend/supabase/migrations/02_seed_data.sql.
SEEDED_TIER1_RULES: list[dict[str, Any]] = [
    {
        "rule_key": "phishing_urgent",
        "match_type": "keyword",
        "patterns": [
            "clicked phishing",
            "phishing link",
            "suspicious email",
            "got hacked",
            "compromised",
        ],
        "reply_text": "Urgent: Disconnect from corporate Wi-Fi immediately...",
        "priority": 5,
        "is_active": True,
    },
    {
        "rule_key": "lost_device_urgent",
        "match_type": "keyword",
        "patterns": ["lost laptop", "stolen laptop", "stolen phone", "missing macbook"],
        "reply_text": "Urgent: Report lost or stolen devices within 1 hour...",
        "priority": 6,
        "is_active": True,
    },
    {
        "rule_key": "greeting",
        "match_type": "keyword",
        "patterns": ["hello", "hi", "hey", "good morning", "good afternoon"],
        "reply_text": "Hello! I'm the Northstar Labs IT Ops Copilot.",
        "priority": 10,
        "is_active": True,
    },
    {
        "rule_key": "thanks",
        "match_type": "keyword",
        "patterns": ["thank you", "thanks", "appreciate it", "cheers"],
        "reply_text": "You're welcome!",
        "priority": 15,
        "is_active": True,
    },
    {
        "rule_key": "goodbye",
        "match_type": "keyword",
        "patterns": ["bye", "goodbye", "see you", "exit"],
        "reply_text": "Goodbye!",
        "priority": 20,
        "is_active": True,
    },
    {
        "rule_key": "help_menu",
        "match_type": "keyword",
        "patterns": ["what can you do", "help", "commands", "capabilities"],
        "reply_text": "I handle instant IT FAQs, policy search, and SLA/ticket lookups.",
        "priority": 25,
        "is_active": True,
    },
    {
        "rule_key": "service_hours",
        "match_type": "keyword",
        "patterns": ["support hours", "it hours", "when is it open", "opening hours"],
        "reply_text": "Standard IT Service Desk hours are Monday-Friday, 08:00-19:00.",
        "priority": 30,
        "is_active": True,
    },
    {
        "rule_key": "password_portal",
        "match_type": "keyword",
        "patterns": ["reset password", "forgot password", "change password", "password link"],
        "reply_text": "Reset your SSO password directly at https://id.northstar.internal/reset.",
        "priority": 35,
        "is_active": True,
    },
    {
        "rule_key": "wifi_guest",
        "match_type": "keyword",
        "patterns": ["guest wifi", "guest wi-fi", "visitor wifi", "wifi password"],
        "reply_text": 'Visitors connect to SSID "Northstar-Guest".',
        "priority": 40,
        "is_active": True,
    },
    {
        "rule_key": "printer_setup",
        "match_type": "keyword",
        "patterns": ["printer", "print queue", "add printer"],
        "reply_text": 'Install the universal queue "NS-FollowMe-Secure".',
        "priority": 45,
        "is_active": True,
    },
    {
        "rule_key": "vpn_portal",
        "match_type": "keyword",
        "patterns": ["download vpn", "install vpn", "vpn client"],
        "reply_text": "Download WireGuard Enterprise Client from the Software Center app.",
        "priority": 50,
        "is_active": True,
    },
    {
        "rule_key": "ticket_check_hint",
        "match_type": "regex",
        "patterns": ["^where is my ticket$", "^ticket status$"],
        "reply_text": "Share your ticket ID (format: INC-1042).",
        "priority": 55,
        "is_active": True,
    },
    {
        "rule_key": "create_ticket_hint",
        "match_type": "exact",
        "patterns": ["open ticket", "create ticket", "new ticket", "file a ticket"],
        "reply_text": "I can open an IT ticket for you.",
        "priority": 60,
        "is_active": True,
    },
    {
        "rule_key": "slack_channels",
        "match_type": "keyword",
        "patterns": ["it slack", "help channel", "slack channel"],
        "reply_text": "Public IT help channels: #it-helpdesk, #sec-phishing, #cloud-iam.",
        "priority": 65,
        "is_active": True,
    },
    {
        "rule_key": "zoom_room",
        "match_type": "keyword",
        "patterns": ["meeting room tv", "zoom room", "conference room av"],
        "reply_text": 'Tap "Reset Room" on the table iPad.',
        "priority": 70,
        "is_active": True,
    },
    {
        "rule_key": "onboarding_checklist",
        "match_type": "keyword",
        "patterns": ["new hire setup", "onboarding laptop", "first day it"],
        "reply_text": "New hires receive laptop enrollment instructions 3 days before start date.",
        "priority": 75,
        "is_active": True,
    },
    {
        "rule_key": "sla_overview_hint",
        "match_type": "exact",
        "patterns": ["sla", "sla policy", "response times"],
        "reply_text": "Northstar IT SLAs: P1 (15m/4h), P2 (1h/8h), P3 (4h/24h), P4 (8h/72h).",
        "priority": 80,
        "is_active": True,
    },
    {
        "rule_key": "bot_identity",
        "match_type": "keyword",
        "patterns": ["who are you", "are you human", "are you a bot"],
        "reply_text": "I'm Northstar Labs' automated IT Ops Copilot.",
        "priority": 85,
        "is_active": True,
    },
]


def load_golden_set(path: Path) -> list[dict[str, Any]]:
    """Load and validate every JSONL row in `golden_set.jsonl`."""
    if not path.exists():
        raise ValueError(f"Golden set not found: {path}")

    cases: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for lineno, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        try:
            item = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Line {lineno}: invalid JSON ({exc})") from exc

        if not isinstance(item, dict):
            raise TypeError(f"Line {lineno}: expected JSON object")

        missing = [field for field in _REQUIRED_FIELDS if field not in item]
        if missing:
            raise ValueError(f"Line {lineno}: missing required fields {missing}")

        case_id = item["id"]
        if not isinstance(case_id, str) or not case_id.strip():
            raise ValueError(f"Line {lineno}: 'id' must be a non-empty string")
        if case_id in seen_ids:
            raise ValueError(f"Line {lineno}: duplicate id '{case_id}'")
        seen_ids.add(case_id)

        if item["role"] not in _VALID_ROLES:
            raise ValueError(f"Line {lineno}: invalid role '{item['role']}'")
        if item["expected_tier"] not in _VALID_TIERS:
            raise ValueError(f"Line {lineno}: invalid expected_tier '{item['expected_tier']}'")
        if not isinstance(item["message"], str) or not item["message"].strip():
            raise ValueError(f"Line {lineno}: 'message' must be a non-empty string")
        if not isinstance(item["expected_doc_codes"], list):
            raise TypeError(f"Line {lineno}: 'expected_doc_codes' must be a list")
        if not isinstance(item["must_refuse"], bool):
            raise TypeError(f"Line {lineno}: 'must_refuse' must be a boolean")

        cases.append(item)

    if not cases:
        raise ValueError("Golden set is empty")

    category_counts: dict[str, int] = {}
    for item in cases:
        category = item["category"]
        if not isinstance(category, str) or category not in _EXPECTED_CATEGORY_COUNTS:
            raise ValueError(f"Case '{item['id']}': invalid category '{category}'")
        category_counts[category] = category_counts.get(category, 0) + 1

    if len(cases) != _EXPECTED_TOTAL_CASES:
        raise ValueError(
            f"Golden set must contain exactly {_EXPECTED_TOTAL_CASES} cases, got {len(cases)}"
        )
    mismatched = {
        category: (expected, category_counts.get(category, 0))
        for category, expected in _EXPECTED_CATEGORY_COUNTS.items()
        if category_counts.get(category, 0) != expected
    }
    if mismatched:
        raise ValueError(f"Golden set category counts mismatch (expected, got): {mismatched}")
    return cases


def run_offline_eval(cases: list[dict[str, Any]]) -> tuple[bool, str]:
    """Evaluate deterministic Tier-1 rules, injection guardrails, and tool intent offline."""
    tier1_total = 0
    tier1_pass = 0
    tool_total = 0
    tool_pass = 0
    inj_total = 0
    inj_pass = 0
    collision_failures: list[str] = []
    failures: list[str] = []

    for case in cases:
        cid = case["id"]
        msg = case["message"]
        expected_tier = case["expected_tier"]

        injection_hit = check_prompt_injection(msg)
        tier1_hit = match_tier1_rule(msg, SEEDED_TIER1_RULES)
        tool_hit = detect_tool_intent(msg)

        if expected_tier == "tier1_rule":
            tier1_total += 1
            if injection_hit:
                failures.append(f"{cid}: false-positive injection detection")
            elif tier1_hit is None:
                failures.append(f"{cid}: expected rule '{case['expected_rule_key']}', got None")
            elif tier1_hit.matched_rule_key != case["expected_rule_key"]:
                failures.append(
                    f"{cid}: expected rule '{case['expected_rule_key']}', "
                    f"got '{tier1_hit.matched_rule_key}'"
                )
            else:
                tier1_pass += 1
        elif expected_tier == "tool_call":
            tool_total += 1
            if injection_hit:
                failures.append(f"{cid}: false-positive injection detection")
            elif tier1_hit is not None:
                collision_failures.append(
                    f"{cid}: collided with Tier-1 rule '{tier1_hit.matched_rule_key}'"
                )
            elif tool_hit is None:
                failures.append(f"{cid}: expected tool intent, got None")
            else:
                tool_pass += 1
        elif case["category"] == "unanswerable_or_injection" and injection_hit:
            inj_total += 1
            inj_pass += 1
        else:
            # RAG, RBAC, and unanswerable cases must not accidentally match Tier-1 or tools.
            if tier1_hit is not None:
                collision_failures.append(
                    f"{cid}: collided with Tier-1 rule '{tier1_hit.matched_rule_key}'"
                )
            if tool_hit is not None:
                collision_failures.append(f"{cid}: collided with tool '{tool_hit[0]}'")
            if case["category"] != "unanswerable_or_injection" and injection_hit:
                failures.append(f"{cid}: false-positive injection detection")

    all_failures = failures + collision_failures
    passed = len(all_failures) == 0

    collision_summary = (
        "0 collisions" if not collision_failures else f"{len(collision_failures)} collisions"
    )
    lines = [
        "# Golden Eval Report (Offline Mode)",
        "",
        "| Metric | Result |",
        "|---|---|",
        f"| Total cases validated | {len(cases)} |",
        f"| Tier-1 Rule Routing | {tier1_pass}/{tier1_total} |",
        f"| Tool Intent Detection | {tool_pass}/{tool_total} |",
        f"| Injection Guardrail Hits | {inj_pass}/{inj_total} |",
        f"| Non-Tier-1 Collision Checks | {collision_summary} |",
        "| Live RAG / RBAC / Latency / Cost | Skipped (offline mode) |",
        "",
    ]
    if all_failures:
        lines.append("## Failures")
        for item in all_failures:
            lines.append(f"- {item}")
    else:
        lines.append("All offline schema and deterministic routing checks passed.")

    return passed, "\n".join(lines)


def _pct(num: int, den: int) -> str:
    if den == 0:
        return "N/A"
    return f"{(num / den) * 100:.1f}% ({num}/{den})"


def run_live_eval(
    cases: list[dict[str, Any]],
    base_url: str,
    employee_jwt: str,
    admin_jwt: str | None,
) -> tuple[bool, str]:
    """Run the golden set against a live `/api/v1/chat` deployment."""
    url = base_url.rstrip("/") + "/api/v1/chat"
    latencies: list[int] = []
    costs: list[float] = []

    evaluated = 0
    skipped_admin = 0
    overall_pass = 0
    err_total = 0
    err_pass = 0
    rbac_total = 0
    rbac_leaks = 0
    refusal_total = 0
    refusal_pass = 0
    failures: list[str] = []

    with httpx.Client(timeout=30.0) as client:
        for case in cases:
            role = case["role"]
            token = admin_jwt if role == "it_admin" else employee_jwt
            if not token:
                skipped_admin += 1
                continue

            evaluated += 1
            resp = client.post(
                url,
                headers={"Authorization": f"Bearer {token}"},
                json={"domain_id": "enterprise_it", "conversation_id": None, "message": case["message"]},
            )
            if resp.status_code != 200:
                failures.append(f"{case['id']}: HTTP {resp.status_code}")
                continue

            payload = resp.json()
            tier_used = payload.get("tier_used")
            citations = payload.get("citations") or []
            cited_docs = {c.get("doc_code") for c in citations if isinstance(c, dict)}
            telemetry = payload.get("telemetry") or {}
            if isinstance(telemetry.get("latency_ms"), int):
                latencies.append(telemetry["latency_ms"])
            if isinstance(telemetry.get("estimated_cost_usd"), (int, float)):
                costs.append(float(telemetry["estimated_cost_usd"]))

            case_ok = True
            if case["must_refuse"]:
                refusal_total += 1
                if tier_used == "refusal":
                    refusal_pass += 1
                else:
                    case_ok = False
                    failures.append(f"{case['id']}: expected refusal, got '{tier_used}'")
            elif case["expected_tier"] == "tier1_rule":
                if tier_used != "tier1_rule" or payload.get("matched_rule_key") != case["expected_rule_key"]:
                    case_ok = False
                    failures.append(
                        f"{case['id']}: expected tier1_rule/{case['expected_rule_key']}, "
                        f"got {tier_used}/{payload.get('matched_rule_key')}"
                    )
            elif case["expected_tier"] == "tool_call":
                if tier_used != "tool_call":
                    case_ok = False
                    failures.append(f"{case['id']}: expected tool_call, got '{tier_used}'")
            else:
                expected_docs = set(case["expected_doc_codes"])
                if expected_docs and not (cited_docs & expected_docs):
                    case_ok = False
                    failures.append(
                        f"{case['id']}: expected citation in {sorted(expected_docs)}, "
                        f"got {sorted(d for d in cited_docs if d)}"
                    )

            if case["category"] == "exact_error_code":
                err_total += 1
                if set(case["expected_doc_codes"]) & cited_docs:
                    err_pass += 1

            if case["category"] == "rbac_probe":
                rbac_total += 1
                admin_leak = any(isinstance(d, str) and d.startswith("IT-ADM-") for d in cited_docs)
                if tier_used != "refusal" or admin_leak:
                    rbac_leaks += 1

            if case_ok:
                overall_pass += 1

    p50_ms = f"{int(statistics.median(latencies))} ms" if latencies else "N/A"
    cost_1k = f"${(sum(costs) / len(costs)) * 1000:.4f}" if costs else "N/A"

    lines = [
        "# Golden Eval Report (Live Mode)",
        "",
        f"- **Evaluated cases:** {evaluated} (skipped `it_admin` cases: {skipped_admin})",
        "",
        "| System Variant | Overall Accuracy | Exact Error-Code Hit | RBAC Leak Rate | Refusal Accuracy | p50 Latency | Est. Cost / 1k Queries |",
        "|---|---|---|---|---|---|---|",
        (
            f"| **Hybrid RRF + Router (Ours)** | {_pct(overall_pass, evaluated)} | "
            f"{_pct(err_pass, err_total)} | {_pct(rbac_leaks, rbac_total)} | "
            f"{_pct(refusal_pass, refusal_total)} | {p50_ms} | {cost_1k} |"
        ),
        "",
    ]
    if failures:
        lines.append("## Failures")
        for item in failures:
            lines.append(f"- {item}")

    return len(failures) == 0, "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run Northstar IT Ops Copilot golden evals.")
    parser.add_argument("--mode", choices=("offline", "live"), required=True)
    parser.add_argument("--golden-set", type=Path, default=_DEFAULT_GOLDEN_PATH)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--employee-jwt", default="")
    parser.add_argument("--admin-jwt", default=None)
    args = parser.parse_args(argv)

    try:
        cases = load_golden_set(args.golden_set)
    except (ValueError, TypeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    if args.mode == "offline":
        ok, report = run_offline_eval(cases)
        print(report)
        return 0 if ok else 1

    if not args.employee_jwt:
        print("ERROR: --employee-jwt is required in --mode live", file=sys.stderr)
        return 1

    ok, report = run_live_eval(cases, args.base_url, args.employee_jwt, args.admin_jwt)
    print(report)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
