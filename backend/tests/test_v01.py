"""Offline unit tests for milestone v0.1 (no DB or network calls)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core import supabase_client
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import AppError
from app.core.pii import redact_pii
from app.engine import router as router_module
from app.engine.guardrails import load_domain_prompts
from app.engine.llm import GeminiEmbeddingProvider
from app.engine.router import match_tier1_rule
from app.engine.schemas import ChatResponse
from app.main import app

TEST_EMPLOYEE = AuthenticatedUser(
    user_id="00000000-0000-4000-8000-000000000001",
    email="employee@northstar.internal",
    role="employee",
)


@pytest.fixture(autouse=True)
def _override_auth():
    app.dependency_overrides[get_current_user] = lambda: TEST_EMPLOYEE
    yield
    app.dependency_overrides.pop(get_current_user, None)


# ---------------------------------------------------------------------------
# PII redaction
# ---------------------------------------------------------------------------

SECRET_CASES = [
    (
        "email",
        "Please contact jane.doe@example.com about the laptop.",
        "jane.doe@example.com",
        "[REDACTED_EMAIL]",
    ),
    (
        "gemini_key",
        "My key is AIzaSyB1234567890abcdefXYZ and it leaked.",
        "AIzaSyB1234567890abcdefXYZ",
        "[REDACTED_GOOGLE_KEY]",
    ),
    (
        "groq_key",
        "token: gsk_abcdefghijklmnopqrstuvwxyz123456",
        "gsk_abcdefghijklmnopqrstuvwxyz123456",
        "[REDACTED_GROQ_KEY]",
    ),
    (
        "openai_style_key",
        "use sk-proj-abc123DEF456ghi789 please",
        "sk-proj-abc123DEF456ghi789",
        "[REDACTED_API_KEY]",
    ),
    (
        "aws_key",
        "aws key AKIAIOSFODNN7EXAMPLE here",
        "AKIAIOSFODNN7EXAMPLE",
        "[REDACTED_AWS_KEY]",
    ),
    (
        "bearer",
        "Authorization: Bearer abcdef123456.xyz789",
        "abcdef123456.xyz789",
        "Bearer [REDACTED_TOKEN]",
    ),
    (
        "password",
        "login with password=SuperSecret123! now",
        "SuperSecret123!",
        "password=[REDACTED_PASSWORD]",
    ),
]


@pytest.mark.parametrize(
    ("secret", "raw_text", "needle", "mask"),
    SECRET_CASES,
    ids=[case[0] for case in SECRET_CASES],
)
def test_redact_pii_masks_each_secret_type(
    secret: str, raw_text: str, needle: str, mask: str
) -> None:
    redacted, was_redacted = redact_pii(raw_text)
    assert was_redacted is True, secret
    assert needle not in redacted
    assert mask in redacted


def test_redact_pii_masks_multiple_secrets_at_once() -> None:
    raw = (
        "email ops@northstar.example key AIzaSyB1234567890abcdefXYZ "
        "groq gsk_abcdefghijklmnopqrstuvwxyz123456 "
        "password=hunter2pass Bearer tok_1234567890abc"
    )
    redacted, was_redacted = redact_pii(raw)
    assert was_redacted is True
    for leaked in (
        "ops@northstar.example",
        "AIzaSyB1234567890abcdefXYZ",
        "gsk_abcdefghijklmnopqrstuvwxyz123456",
        "hunter2pass",
        "tok_1234567890abc",
    ):
        assert leaked not in redacted


def test_redact_pii_ignores_clean_it_text() -> None:
    clean = (
        "ERR_VPN_403 occurs after a macOS update. Run "
        "ns-vpn refresh --clear-state and reconnect to us-west-2."
    )
    redacted, was_redacted = redact_pii(clean)
    assert was_redacted is False
    assert redacted == clean


# ---------------------------------------------------------------------------
# Tier-1 rule router
# ---------------------------------------------------------------------------


def _rule(
    rule_key: str,
    match_type: str,
    patterns: list[str],
    reply_text: str,
    priority: int,
    *,
    is_active: bool = True,
    action_hint: str | None = None,
) -> dict[str, Any]:
    return {
        "rule_key": rule_key,
        "category": "test",
        "match_type": match_type,
        "patterns": patterns,
        "reply_text": reply_text,
        "action_hint": action_hint,
        "priority": priority,
        "is_active": is_active,
    }


RULES = [
    _rule("hello", "keyword", ["hello"], "Hello!", 10),
    _rule(
        "clicked_phishing",
        "keyword",
        ["clicked phishing"],
        "Report it immediately.",
        5,
        action_hint="open_ticket:P1:security",
    ),
    _rule("goodbye", "exact", ["bye", "Goodbye"], "Bye!", 20),
    _rule("ticket_ref", "regex", [r"\bINC-\d{4}\b"], "Ticket reference.", 30),
    _rule("disabled_rule", "keyword", ["maintenance"], "Disabled.", 1, is_active=False),
]


def test_router_priority_phishing_beats_hello() -> None:
    result = match_tier1_rule("hello, I clicked phishing in an email", RULES)
    assert result is not None
    assert result.matched_rule_key == "clicked_phishing"
    assert result.priority == 5
    assert result.tier_used == "tier1_rule"
    assert result.reply == "Report it immediately."
    assert result.action_hint == "open_ticket:P1:security"


def test_router_priority_ignores_input_list_order() -> None:
    rules = list(reversed(RULES))
    result = match_tier1_rule("hello, I clicked phishing", rules)
    assert result is not None
    assert result.matched_rule_key == "clicked_phishing"


def test_router_keyword_is_case_insensitive() -> None:
    result = match_tier1_rule("HELLO there, copilot", RULES)
    assert result is not None
    assert result.matched_rule_key == "hello"


def test_router_exact_requires_normalized_full_match() -> None:
    hit = match_tier1_rule("   Goodbye   ", RULES)
    assert hit is not None
    assert hit.matched_rule_key == "goodbye"

    miss = match_tier1_rule("Goodbye, thanks for everything", RULES)
    assert miss is None


def test_router_regex_is_case_insensitive_search() -> None:
    hit = match_tier1_rule("What is the status of INC-1042?", RULES)
    assert hit is not None
    assert hit.matched_rule_key == "ticket_ref"

    case_rules = [_rule("vpn_code", "regex", [r"err_vpn_\d+"], "VPN issue.", 1)]
    lower_hit = match_tier1_rule("I am getting ERR_VPN_403 on macOS", case_rules)
    assert lower_hit is not None
    assert lower_hit.matched_rule_key == "vpn_code"


def test_router_skips_inactive_rules_even_with_best_priority() -> None:
    assert match_tier1_rule("maintenance window tonight", RULES) is None


def test_router_returns_none_on_miss_and_empty_rules() -> None:
    assert match_tier1_rule("How do I request a monitor?", RULES) is None
    assert match_tier1_rule("hello", []) is None


def test_router_invalid_regex_pattern_is_skipped() -> None:
    rules = [_rule("broken", "regex", ["([unclosed"], "Broken.", 1)]
    assert match_tier1_rule("anything at all", rules) is None


def test_router_word_boundary_prevents_substring_false_positives() -> None:
    rules = [
        _rule("greeting", "keyword", ["hello", "hi", "hey"], "Hello!", 10),
        _rule("help_menu", "keyword", ["what can you do", "help", "commands"], "Help!", 25),
    ]
    phishing_q = (
        "What happens if I fail a simulated phishing test, vs. actually entering my "
        "password on a real phishing site?"
    )
    assert match_tier1_rule(phishing_q, rules) is None

    iam_q = "Give me the exact commands and steps for ERR_IAM_610 and break-glass ERR_BG_901."
    assert match_tier1_rule(iam_q, rules) is None

    greeting_hit = match_tier1_rule("hi, what's your name?", rules)
    assert greeting_hit is not None
    assert greeting_hit.matched_rule_key == "greeting"

    urgent_rules = [
        _rule(
            "phishing_urgent",
            "keyword",
            ["clicked phishing", "phishing link"],
            "Urgent: disconnect now.",
            5,
        ),
        _rule("greeting", "keyword", ["hello", "hi", "hey"], "Hello!", 10),
    ]
    phishing_override = match_tier1_rule("hello I clicked phishing link", urgent_rules)
    assert phishing_override is not None
    assert phishing_override.matched_rule_key == "phishing_urgent"
    assert phishing_override.priority == 5


def test_fetch_active_rules_uses_60s_ttl_cache() -> None:
    class CountingQuery:
        def __init__(self, rows: list[dict[str, Any]], counter: list[int]) -> None:
            self._rows = rows
            self._counter = counter

        def select(self, *_args: Any) -> CountingQuery:
            return self

        def eq(self, *_args: Any) -> CountingQuery:
            return self

        def order(self, *_args: Any, **_kwargs: Any) -> CountingQuery:
            return self

        def execute(self) -> Any:
            self._counter[0] += 1
            return type("Resp", (), {"data": self._rows})()

    class CountingClient:
        def __init__(self, rows: list[dict[str, Any]]) -> None:
            self.rows = rows
            self.calls = [0]

        def table(self, _name: str) -> CountingQuery:
            return CountingQuery(self.rows, self.calls)

    client = CountingClient([_rule("greeting", "keyword", ["hi"], "Hello!", 10)])
    first = router_module.fetch_active_rules(client, "enterprise_it")
    second = router_module.fetch_active_rules(client, "enterprise_it")
    assert len(first) == 1
    assert len(second) == 1
    assert client.calls[0] == 1

    router_module.clear_rules_cache()
    router_module.fetch_active_rules(client, "enterprise_it")
    assert client.calls[0] == 2


# ---------------------------------------------------------------------------
# Gemini embedding provider (offline via httpx.MockTransport)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_gemini_embedding_returns_768_dim_vector() -> None:
    seen: dict[str, str | None] = {}
    sent_payload: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["api_key"] = request.headers.get("x-goog-api-key")
        sent_payload.update(json.loads(request.content))
        return httpx.Response(200, json={"embedding": {"values": [0.01] * 768}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = GeminiEmbeddingProvider(
            api_key="test-key",
            model="gemini-embedding-001",
            client=client,
        )
        vector = await provider.embed("ERR_VPN_403 remediation")

    assert len(vector) == 768
    assert seen["url"] is not None
    assert seen["url"].endswith("models/gemini-embedding-001:embedContent")
    assert seen["api_key"] == "test-key"
    assert sent_payload["outputDimensionality"] == 768
    assert sent_payload["model"] == "models/gemini-embedding-001"


@pytest.mark.asyncio
async def test_gemini_embedding_rejects_wrong_dimensions() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"embedding": {"values": [0.01] * 767}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = GeminiEmbeddingProvider(
            api_key="test-key",
            model="gemini-embedding-001",
            client=client,
        )
        with pytest.raises(ValueError, match="768"):
            await provider.embed("wrong size")


@pytest.mark.asyncio
async def test_gemini_embedding_missing_key_fails_at_call_time() -> None:
    provider = GeminiEmbeddingProvider(api_key="", model="gemini-embedding-001")
    with pytest.raises(AppError) as exc_info:
        await provider.embed("no key configured")
    assert exc_info.value.code == "EMBEDDING_PROVIDER_ERROR"
    assert exc_info.value.status_code == 503


# ---------------------------------------------------------------------------
# API tests with a fake Supabase client
# ---------------------------------------------------------------------------


class _FakeResult:
    def __init__(self, data: list[dict[str, Any]]) -> None:
        self.data = data


class _FakeQuery:
    def __init__(self, client: FakeSupabase, table_name: str) -> None:
        self._client = client
        self._table_name = table_name
        self._pending_insert: dict[str, Any] | None = None

    def select(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        return self

    def eq(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        return self

    def is_(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        return self

    def insert(self, row: dict[str, Any]) -> _FakeQuery:
        self._pending_insert = row
        return self

    def execute(self) -> _FakeResult:
        if self._table_name == "rules":
            return _FakeResult(self._client.rules)
        if self._table_name == "audit_traces" and self._pending_insert is not None:
            if self._client.audit_fails:
                raise RuntimeError("audit table unavailable")
            self._client.audit_rows.append(self._pending_insert)
            return _FakeResult([self._pending_insert])
        return _FakeResult([])


class _FakeRpcCall:
    def __init__(self, data: list[dict[str, Any]] | None = None) -> None:
        self._data = data or []

    def execute(self) -> _FakeResult:
        return _FakeResult(self._data)


class FakeSupabase:
    def __init__(
        self,
        rules: list[dict[str, Any]] | None = None,
        *,
        audit_fails: bool = False,
    ) -> None:
        self.rules = rules or []
        self.audit_rows: list[dict[str, Any]] = []
        self.audit_fails = audit_fails

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self, name)

    def rpc(self, name: str, params: dict[str, Any] | None = None) -> _FakeRpcCall:
        return _FakeRpcCall([])


def _use_fake_supabase(monkeypatch: pytest.MonkeyPatch, fake: FakeSupabase) -> None:
    monkeypatch.setattr(supabase_client, "get_supabase_client", lambda: fake)


def test_health_returns_200_with_request_id_header() -> None:
    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "0.1.0"}
    assert response.headers.get("X-Request-ID")


def test_chat_tier1_hit_returns_rule_reply_and_writes_audit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase(rules=RULES)
    _use_fake_supabase(monkeypatch, fake)

    with TestClient(app) as client:
        response = client.post(
            "/api/v1/chat",
            json={
                "domain_id": "enterprise_it",
                "conversation_id": None,
                "message": "hello, I clicked phishing. Reach me at jane@example.com",
            },
            headers={"X-Request-ID": "req_test_tier1"},
        )

    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "req_test_tier1"
    body = response.json()
    parsed = ChatResponse.model_validate(body)
    assert parsed.request_id == "req_test_tier1"
    assert parsed.tier_used == "tier1_rule"
    assert parsed.matched_rule_key == "clicked_phishing"
    assert parsed.reply == "Report it immediately."
    assert parsed.telemetry.pii_redacted is True
    assert parsed.telemetry.injection_flagged is False
    assert parsed.citations == []
    assert parsed.tool_calls == []

    assert len(fake.audit_rows) == 1
    audit = fake.audit_rows[0]
    assert audit["request_id"] == "req_test_tier1"
    assert audit["domain_id"] == "enterprise_it"
    assert audit["user_role_snapshot"] == "employee"
    assert audit["tier_fired"] == "tier1_rule"
    assert audit["matched_rule_key"] == "clicked_phishing"
    assert audit["pii_redacted"] is True
    assert audit["injection_flagged"] is False
    assert audit["retrieved_chunk_ids"] == []


def test_chat_miss_returns_refusal_and_writes_audit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase(rules=RULES)
    _use_fake_supabase(monkeypatch, fake)

    class _FakeEmbeddings:
        async def embed(self, text: str) -> list[float]:
            return [0.0] * 768

    monkeypatch.setattr(
        router_module,
        "_default_embedding_provider",
        lambda: _FakeEmbeddings(),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/v1/chat",
            json={"message": "How do I get a second monitor?"},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["tier_used"] == "refusal"
    assert body["matched_rule_key"] is None
    assert body["reply"] == load_domain_prompts("enterprise_it").refusal_message
    assert body["telemetry"]["pii_redacted"] is False
    assert fake.audit_rows[0]["tier_fired"] == "refusal"
    assert fake.audit_rows[0]["matched_rule_key"] is None


def test_chat_succeeds_when_audit_insert_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase(rules=RULES, audit_fails=True)
    _use_fake_supabase(monkeypatch, fake)

    with TestClient(app) as client:
        response = client.post("/api/v1/chat", json={"message": "hello"})

    assert response.status_code == 200
    assert response.json()["matched_rule_key"] == "hello"
    assert fake.audit_rows == []


def test_chat_database_failure_returns_uniform_503(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _raise() -> Any:
        raise AppError(
            "DATABASE_UNAVAILABLE",
            "Supabase is not configured.",
            status_code=503,
        )

    monkeypatch.setattr(supabase_client, "get_supabase_client", _raise)

    with TestClient(app) as client:
        response = client.post(
            "/api/v1/chat",
            json={"message": "hello"},
            headers={"X-Request-ID": "req_test_503"},
        )

    assert response.status_code == 503
    assert response.headers["X-Request-ID"] == "req_test_503"
    body = response.json()
    assert body["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert body["error"]["request_id"] == "req_test_503"


@pytest.mark.parametrize(
    "payload",
    [
        {"message": "x" * 2001},
        {"message": "   "},
        {"message": "hello", "extra_field": True, "conversation_id": "not-a-uuid"},
    ],
)
def test_chat_validation_errors_return_uniform_422(payload: dict[str, Any]) -> None:
    with TestClient(app) as client:
        response = client.post("/api/v1/chat", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert set(body["error"]) == {"code", "message", "request_id"}
    assert body["error"]["request_id"] == response.headers["X-Request-ID"]
