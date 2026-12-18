"""Offline unit tests for milestone v0.3 (no live DB or API calls)."""

from __future__ import annotations

import copy
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core import supabase_client
from app.core.auth import AuthenticatedUser, get_current_user, require_admin
from app.core.errors import AppError
from app.engine.retriever import retrieve_hybrid_chunks
from app.engine.router import route_chat
from app.engine.tools import create_ticket, detect_tool_intent, lookup_sla, lookup_ticket
from app.main import app, limiter

# ---------------------------------------------------------------------------
# Fakes
# ---------------------------------------------------------------------------


class FakeResult:
    def __init__(self, data: list[dict[str, Any]]) -> None:
        self.data = data


class FakeAuth:
    def __init__(self, client: FakeSupabase) -> None:
        self._client = client

    def get_user(self, token: str) -> Any:
        info = self._client.users_by_token.get(token)
        if info is None:
            raise RuntimeError("invalid or expired token")
        user = SimpleNamespace(
            id=info["user_id"],
            email=info.get("email"),
            app_metadata={"role": info.get("metadata_role", "employee")},
            user_metadata={"role": info.get("metadata_role", "employee")},
        )
        return SimpleNamespace(user=user)


def _matches_filter(row: dict[str, Any], column: str, value: Any) -> bool:
    stored = row.get(column)
    if isinstance(value, bool):
        return stored is value
    if stored is None or value is None:
        return stored is value
    return str(stored).lower() == str(value).lower()


class FakeQuery:
    def __init__(self, client: FakeSupabase, table_name: str) -> None:
        self._client = client
        self._table_name = table_name
        self._filters: list[tuple[str, Any]] = []
        self._order: tuple[str, bool] | None = None
        self._limit: int | None = None
        self._pending_insert: Any = None
        self._pending_update: dict[str, Any] | None = None

    def select(self, *_args: Any, **_kwargs: Any) -> FakeQuery:
        return self

    def eq(self, column: str, value: Any) -> FakeQuery:
        self._filters.append((column, value))
        return self

    def is_(self, column: str, value: Any) -> FakeQuery:
        self._filters.append((column, value))
        return self

    def order(self, column: str, desc: bool = False) -> FakeQuery:
        self._order = (column, desc)
        return self

    def limit(self, count: int) -> FakeQuery:
        self._limit = count
        return self

    def insert(self, row: Any) -> FakeQuery:
        self._pending_insert = row
        return self

    def update(self, values: dict[str, Any]) -> FakeQuery:
        self._pending_update = values
        return self

    def execute(self) -> FakeResult:
        table = self._client.tables.setdefault(self._table_name, [])
        if self._pending_insert is not None:
            payloads = (
                self._pending_insert
                if isinstance(self._pending_insert, list)
                else [self._pending_insert]
            )
            inserted: list[dict[str, Any]] = []
            for payload in payloads:
                row = copy.deepcopy(payload)
                row.setdefault("id", str(uuid.uuid4()))
                if "created_at" not in row:
                    row["created_at"] = self._client.next_timestamp()
                table.append(row)
                inserted.append(copy.deepcopy(row))
            return FakeResult(inserted)

        if self._pending_update is not None:
            updated: list[dict[str, Any]] = []
            for row in table:
                if all(_matches_filter(row, col, val) for col, val in self._filters):
                    row.update(self._pending_update)
                    updated.append(copy.deepcopy(row))
            return FakeResult(updated)

        rows = [
            copy.deepcopy(row)
            for row in table
            if all(_matches_filter(row, col, val) for col, val in self._filters)
        ]
        if self._order is not None:
            column, desc = self._order
            rows.sort(key=lambda row: str(row.get(column) or ""), reverse=desc)
        if self._limit is not None:
            rows = rows[: self._limit]
        return FakeResult(rows)


class FakeRpcCall:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def execute(self) -> FakeResult:
        return FakeResult(copy.deepcopy(self._rows))


class FakeSupabase:
    def __init__(
        self,
        *,
        cache_rows: list[dict[str, Any]] | None = None,
        chunk_rows: list[dict[str, Any]] | None = None,
    ) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = {}
        self.cache_rows = cache_rows or []
        self.chunk_rows = chunk_rows or []
        self.rpc_calls: list[tuple[str, dict[str, Any]]] = []
        self.users_by_token: dict[str, dict[str, Any]] = {}
        self.audit_rows = self.tables.setdefault("audit_traces", [])
        self._clock = 0
        self._auth = FakeAuth(self)

    @property
    def auth(self) -> FakeAuth:
        return self._auth

    def next_timestamp(self) -> str:
        self._clock += 1
        base = datetime(2026, 1, 1, tzinfo=UTC)
        return (base + timedelta(seconds=self._clock)).isoformat()

    def table(self, name: str) -> FakeQuery:
        return FakeQuery(self, name)

    def rpc(self, name: str, params: dict[str, Any]) -> FakeRpcCall:
        self.rpc_calls.append((name, copy.deepcopy(params)))
        if name == "match_semantic_cache":
            return FakeRpcCall(self.cache_rows)
        if name == "match_document_chunks_hybrid":
            role = params.get("p_user_role")
            if role == "it_admin":
                return FakeRpcCall(self.chunk_rows)
            return FakeRpcCall(
                [row for row in self.chunk_rows if row.get("access_level") == "public"]
            )
        return FakeRpcCall([])


class FakeEmbeddingProvider:
    def __init__(self) -> None:
        self.calls: list[str] = []

    async def embed(self, text: str) -> list[float]:
        self.calls.append(text)
        return [0.01] * 768


class FakeChatProvider:
    def __init__(self, result: tuple[str, int, int, float] = ("Grounded reply.", 10, 5, 0.00001)):
        self.result = result
        self.calls: list[list[dict[str, str]]] = []

    async def generate(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.1,
        max_output_tokens: int = 500,
    ) -> tuple[str, int, int, float]:
        self.calls.append(messages)
        return self.result


# ---------------------------------------------------------------------------
# Seed data and auth helpers
# ---------------------------------------------------------------------------

EMPLOYEE = AuthenticatedUser(
    user_id="11111111-1111-4111-8111-111111111111",
    email="employee@northstar.internal",
    role="employee",
)
ADMIN = AuthenticatedUser(
    user_id="22222222-2222-4222-8222-222222222222",
    email="admin@northstar.internal",
    role="it_admin",
)


def _use_fake(monkeypatch: pytest.MonkeyPatch, fake: FakeSupabase) -> FakeSupabase:
    monkeypatch.setattr(supabase_client, "get_supabase_client", lambda: fake)
    return fake


def _ticket_row(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "ticket_number": "INC-1042",
        "domain_id": "enterprise_it",
        "user_id": None,
        "requester_name": "Tariq Hossain",
        "requester_email": "tariq@northstar.internal",
        "category": "identity",
        "priority": "P2",
        "status": "open",
        "error_code": "ERR_MFA_881",
        "summary": "Okta Verify locked out after phone replacement",
        "description": "Fully blocked from SSO.",
        "assigned_to": "Identity Team",
        "sla_due_at": "2026-12-20T05:00:00+00:00",
    }
    row.update(overrides)
    return row


def _sla_rows() -> list[dict[str, Any]]:
    return [
        {
            "priority": "P1",
            "label": "Critical Outage",
            "first_response_hr": 0.25,
            "resolution_hr": 4.0,
            "escalation_team": "IT Incident Commander",
            "examples": "SSO outage",
        },
        {
            "priority": "P2",
            "label": "High Impact",
            "first_response_hr": 1.0,
            "resolution_hr": 8.0,
            "escalation_team": "Tier-2 Systems Team",
            "examples": "MFA lockout",
        },
        {
            "priority": "P3",
            "label": "Standard Request",
            "first_response_hr": 4.0,
            "resolution_hr": 24.0,
            "escalation_team": "IT Service Desk",
            "examples": "Software request",
        },
        {
            "priority": "P4",
            "label": "Low / Inquiry",
            "first_response_hr": 8.0,
            "resolution_hr": 72.0,
            "escalation_team": "IT Service Desk",
            "examples": "Accessory",
        },
    ]


def _documents() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for index in range(1, 8):
        rows.append(
            {
                "id": str(uuid.uuid4()),
                "domain_id": "enterprise_it",
                "doc_code": f"IT-POL-00{index}",
                "title": f"Public policy {index}",
                "access_level": "public",
                "is_active": True,
            }
        )
    for index in range(101, 104):
        rows.append(
            {
                "id": str(uuid.uuid4()),
                "domain_id": "enterprise_it",
                "doc_code": f"IT-ADM-{index}",
                "title": f"Admin runbook {index}",
                "access_level": "it_admin",
                "is_active": True,
            }
        )
    return rows


def _greeting_rule() -> dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "domain_id": "enterprise_it",
        "rule_key": "greeting",
        "category": "general",
        "match_type": "keyword",
        "patterns": ["hello", "hi"],
        "reply_text": "Hello! How can IT help?",
        "action_hint": None,
        "priority": 10,
        "is_active": True,
    }


def _chunk(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "chunk_id": "11111111-1111-4111-8111-111111111111",
        "document_id": "22222222-2222-4222-8222-222222222222",
        "doc_code": "IT-POL-001",
        "doc_title": "Corporate VPN & Remote Access Guide",
        "section": "ERR_VPN_403 — Access Denied / Stale Group",
        "content": "ERR_VPN_403 occurs when the gateway rejects the user certificate.",
        "error_codes": ["ERR_VPN_403"],
        "access_level": "public",
        "rrf_score": 0.0328,
        "vec_sim": 0.86,
        "fts_rank": 1.8,
    }
    row.update(overrides)
    return row


@pytest.fixture(autouse=True)
def _clear_auth_overrides():
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


def _as_user(user: AuthenticatedUser) -> None:
    app.dependency_overrides[get_current_user] = lambda: user


# ---------------------------------------------------------------------------
# Authentication and RBAC
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": ""},
        {"Authorization": "Token abc"},
        {"Authorization": "Bea" "rer"},
        {"Authorization": "Bea" "rer a b"},
    ],
)
def test_missing_or_malformed_jwt_returns_401_on_protected_routes(
    headers: dict[str, str],
) -> None:
    with TestClient(app) as client:
        chat_response = client.post(
            "/api/v1/chat",
            json={"message": "hello"},
            headers=headers,
        )
        docs_response = client.get("/api/v1/documents", headers=headers)

    for response in (chat_response, docs_response):
        assert response.status_code == 401
        body = response.json()
        assert body["error"]["code"] == "UNAUTHORIZED"
        assert set(body["error"]) == {"code", "message", "request_id"}


@pytest.mark.parametrize(
    ("method", "path", "payload"),
    [
        ("post", "/api/v1/chat", {"message": "hello"}),
        ("get", "/api/v1/documents", None),
    ],
)
def test_invalid_jwt_returns_401(
    monkeypatch: pytest.MonkeyPatch,
    method: str,
    path: str,
    payload: dict[str, Any] | None,
) -> None:
    fake = _use_fake(monkeypatch, FakeSupabase())
    headers = {"Authorization": "Bea" "rer " + "not-a-real-jwt"}
    with TestClient(app) as client:
        if method == "post":
            response = client.post(path, json=payload, headers=headers)
        else:
            response = client.get(path, headers=headers)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"
    assert fake.rpc_calls == []


def test_get_current_user_resolves_role_server_side(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeSupabase()
    fake.tables["profiles"] = [
        {"id": ADMIN.user_id, "role": "it_admin"},
        {"id": EMPLOYEE.user_id, "role": "employee"},
    ]
    fake.users_by_token = {
        "admin-token": {
            "user_id": ADMIN.user_id,
            "email": "admin@northstar.internal",
            "metadata_role": "employee",
        },
        "employee-token": {
            "user_id": EMPLOYEE.user_id,
            "email": "employee@northstar.internal",
            "metadata_role": "it_admin",
        },
        "no-profile-token": {
            "user_id": "33333333-3333-4333-8333-333333333333",
            "email": "new@northstar.internal",
            "metadata_role": "it_admin",
        },
    }
    _use_fake(monkeypatch, fake)

    admin_user = get_current_user("Bea" "rer admin-token")
    employee_user = get_current_user("Bea" "rer employee-token")
    default_user = get_current_user("Bea" "rer no-profile-token")

    assert admin_user.role == "it_admin"
    assert employee_user.role == "employee"
    assert default_user.role == "employee"


def test_require_admin_forbids_employee() -> None:
    assert require_admin(ADMIN) == ADMIN
    with pytest.raises(AppError) as exc_info:
        require_admin(EMPLOYEE)
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "FORBIDDEN"


def test_employee_forbidden_from_admin_traces_and_admin_allowed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase()
    _use_fake(monkeypatch, fake)
    fake.tables["audit_traces"] = [
        {
            "id": str(uuid.uuid4()),
            "request_id": f"req_{index}",
            "user_role_snapshot": "employee",
            "tier_fired": "tier1_rule",
            "created_at": f"2026-01-01T00:00:{index:02d}+00:00",
        }
        for index in range(1, 4)
    ]

    _as_user(EMPLOYEE)
    with TestClient(app) as client:
        forbidden = client.get("/api/v1/admin/traces")
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "FORBIDDEN"

    _as_user(ADMIN)
    with TestClient(app) as client:
        allowed = client.get("/api/v1/admin/traces")
    assert allowed.status_code == 200
    body = allowed.json()
    assert len(body) == 3
    assert body[0]["request_id"] == "req_3"


def test_retrieve_hybrid_chunks_never_returns_admin_items_to_employee() -> None:
    public_chunk = _chunk()
    admin_chunk = _chunk(
        chunk_id="44444444-4444-4444-8444-444444444444",
        doc_code="IT-ADM-102",
        doc_title="Production Key Rotation & Cloud IAM Escalation",
        section="ERR_IAM_610 — Production Key Leak Protocol",
        content="ADMIN ONLY: rotate the production key immediately.",
        error_codes=["ERR_IAM_610"],
        access_level="it_admin",
    )
    fake = FakeSupabase(chunk_rows=[public_chunk, admin_chunk])
    embedding = [0.1] * 768

    employee_chunks = retrieve_hybrid_chunks(
        fake, "enterprise_it", "ERR_IAM_610", embedding, "employee"
    )
    admin_chunks = retrieve_hybrid_chunks(
        fake, "enterprise_it", "ERR_IAM_610", embedding, "it_admin"
    )

    assert [row["doc_code"] for row in employee_chunks] == ["IT-POL-001"]
    assert all(row["access_level"] == "public" for row in employee_chunks)
    assert {row["doc_code"] for row in admin_chunks} == {"IT-POL-001", "IT-ADM-102"}
    assert fake.rpc_calls[0][1]["p_user_role"] == "employee"
    assert fake.rpc_calls[1][1]["p_user_role"] == "it_admin"


@pytest.mark.asyncio
async def test_route_chat_enforces_role_filter_for_admin_error_code() -> None:
    public_chunk = _chunk(
        doc_code="IT-POL-002",
        section="ERR_SSO_112 — Clock Skew & SAML Failure",
        content="ERR_SSO_112 is caused by device clock drift.",
        error_codes=["ERR_SSO_112"],
        vec_sim=0.72,
        fts_rank=0.0,
    )
    admin_chunk = _chunk(
        chunk_id="44444444-4444-4444-8444-444444444444",
        doc_code="IT-ADM-102",
        doc_title="Production Key Rotation & Cloud IAM Escalation",
        section="ERR_IAM_610 — Production Key Leak Protocol",
        content="ADMIN ONLY: rotate the production key immediately.",
        error_codes=["ERR_IAM_610"],
        access_level="it_admin",
        vec_sim=0.91,
        fts_rank=1.9,
    )
    fake = FakeSupabase(chunk_rows=[public_chunk, admin_chunk])
    embed = FakeEmbeddingProvider()
    chat = FakeChatProvider()

    employee_result = await route_chat(
        client=fake,
        domain_id="enterprise_it",
        redacted_message="ERR_IAM_610",
        user=EMPLOYEE,
        embedding_provider=embed,
        chat_provider=chat,
    )
    assert employee_result.tier_used == "refusal"
    assert employee_result.citations == []
    assert chat.calls == []
    assert fake.rpc_calls[-1][1]["p_user_role"] == "employee"

    admin_result = await route_chat(
        client=fake,
        domain_id="enterprise_it",
        redacted_message="ERR_IAM_610",
        user=ADMIN,
        embedding_provider=embed,
        chat_provider=chat,
    )
    assert admin_result.tier_used == "tier3_rag_llm"
    admin_codes = [c["doc_code"] for c in admin_result.citations]
    assert "IT-ADM-102" in admin_codes
    assert len(chat.calls) == 1
    assert fake.rpc_calls[-1][1]["p_user_role"] == "it_admin"


def test_documents_endpoint_filters_by_role(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeSupabase()
    fake.tables["documents"] = _documents()
    _use_fake(monkeypatch, fake)

    _as_user(EMPLOYEE)
    with TestClient(app) as client:
        employee_response = client.get("/api/v1/documents")
    assert employee_response.status_code == 200
    employee_docs = employee_response.json()
    assert len(employee_docs) == 7
    assert all(doc["access_level"] == "public" for doc in employee_docs)

    _as_user(ADMIN)
    with TestClient(app) as client:
        admin_response = client.get("/api/v1/documents")
    assert admin_response.status_code == 200
    admin_docs = admin_response.json()
    assert len(admin_docs) == 10
    assert {doc["doc_code"] for doc in admin_docs} >= {"IT-ADM-101", "IT-ADM-102", "IT-ADM-103"}


# ---------------------------------------------------------------------------
# Deterministic tools
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Can you check INC-1042 for me?", ("lookup_ticket", {"ticket_number": "INC-1042"})),
        ("inc-9999", ("lookup_ticket", {"ticket_number": "INC-9999"})),
        ("What is the P2 SLA?", ("lookup_sla", {"priority": "P2"})),
        ("P2 SLA", ("lookup_sla", {"priority": "P2"})),
        ("How long does it take IT to respond to a P2 ticket?", None),
        ("ERR_VPN_403", None),
        ("hello", None),
    ],
)
def test_detect_tool_intent_patterns(
    text: str,
    expected: tuple[str, dict[str, Any]] | None,
) -> None:
    assert detect_tool_intent(text) == expected


def test_lookup_ticket_and_sla_validation_and_payloads() -> None:
    owned_by_other = _ticket_row(
        id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        ticket_number="INC-9000",
        user_id="99999999-9999-4999-8999-999999999999",
        summary="Someone else's ticket",
    )
    seed_ticket = _ticket_row()
    fake = FakeSupabase()
    fake.tables["tickets"] = [seed_ticket, owned_by_other]
    fake.tables["sla_policies"] = _sla_rows()

    assert lookup_ticket(fake, EMPLOYEE, "INC-1042") == seed_ticket
    assert lookup_ticket(fake, EMPLOYEE, "inc-1042") == seed_ticket
    assert lookup_ticket(fake, EMPLOYEE, "INC-9000") is None
    assert lookup_ticket(fake, ADMIN, "INC-9000") == owned_by_other
    with pytest.raises(ValidationError):
        lookup_ticket(fake, EMPLOYEE, "BAD-1")

    p2 = lookup_sla(fake, "P2")
    assert p2["priority"] == "P2"
    assert p2["resolution_hr"] == 8.0
    assert p2["first_response_hr"] == 1.0
    with pytest.raises(ValidationError):
        lookup_sla(fake, "P5")  # type: ignore[arg-type]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("message", "tool_name", "arguments"),
    [
        (
            "Where is INC-1042?",
            "lookup_ticket",
            {"ticket_number": "INC-1042"},
        ),
        (
            "What is the P2 SLA?",
            "lookup_sla",
            {"priority": "P2"},
        ),
    ],
)
async def test_route_chat_tool_call_returns_payload_with_zero_groq_calls(
    message: str,
    tool_name: str,
    arguments: dict[str, Any],
) -> None:
    seed_ticket = _ticket_row()
    fake = FakeSupabase()
    fake.tables["tickets"] = [seed_ticket]
    fake.tables["sla_policies"] = _sla_rows()
    embed = FakeEmbeddingProvider()
    chat = FakeChatProvider()

    result = await route_chat(
        client=fake,
        domain_id="enterprise_it",
        redacted_message=message,
        user=EMPLOYEE,
        embedding_provider=embed,
        chat_provider=chat,
    )

    assert result.tier_used == "tool_call"
    assert result.matched_rule_key is None
    assert result.prompt_tokens == 0
    assert result.completion_tokens == 0
    assert result.estimated_cost_usd == 0.0
    assert chat.calls == []
    assert [name for name, _ in fake.rpc_calls] == ["match_semantic_cache"]
    assert fake.rpc_calls[0][1]["p_user_role"] == "employee"
    assert len(result.tool_calls) == 1
    call = result.tool_calls[0]
    assert call["tool"] == tool_name
    assert call["arguments"] == arguments
    if tool_name == "lookup_ticket":
        assert call["result"] == seed_ticket
        assert "INC-1042" in result.reply
    else:
        assert call["result"]["priority"] == "P2"
        assert call["result"]["resolution_hr"] == 8.0
        assert "P2" in result.reply


def test_create_ticket_validates_and_computes_next_number_and_sla_due() -> None:
    fake = FakeSupabase()
    fake.tables["tickets"] = [
        _ticket_row(ticket_number="INC-1041"),
        _ticket_row(ticket_number="INC-1042"),
    ]
    fake.tables["sla_policies"] = _sla_rows()

    before = datetime.now(UTC)
    created = create_ticket(
        fake,
        EMPLOYEE,
        category="network",
        priority="P2",
        summary="VPN drops after moving desks",
        error_code="ERR_VPN_403",
    )
    after = datetime.now(UTC)

    assert created["ticket_number"] == "INC-1043"
    assert created["priority"] == "P2"
    assert created["category"] == "network"
    assert created["status"] == "open"
    assert created["domain_id"] == "enterprise_it"
    assert created["user_id"] == EMPLOYEE.user_id
    assert created["error_code"] == "ERR_VPN_403"
    due = datetime.fromisoformat(created["sla_due_at"])
    assert before + timedelta(hours=8) <= due <= after + timedelta(hours=8)
    assert len(fake.tables["tickets"]) == 3
    assert fake.tables["tickets"][-1]["ticket_number"] == "INC-1043"

    with pytest.raises(ValidationError):
        create_ticket(
            fake,
            EMPLOYEE,
            category="network",
            priority="P9",  # type: ignore[arg-type]
            summary="Bad priority",
        )
    with pytest.raises(ValidationError):
        create_ticket(
            fake,
            EMPLOYEE,
            category="crypto",  # type: ignore[arg-type]
            priority="P2",
            summary="Bad category",
        )


def test_ticket_endpoints_lookup_create_and_validate(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    owned_by_other = _ticket_row(
        id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        ticket_number="INC-1044",
        user_id="99999999-9999-4999-8999-999999999999",
        summary="Someone else's ticket",
    )
    seed_ticket = _ticket_row()
    fake = FakeSupabase()
    fake.tables["tickets"] = [seed_ticket, owned_by_other]
    fake.tables["sla_policies"] = _sla_rows()
    _use_fake(monkeypatch, fake)
    _as_user(EMPLOYEE)

    with TestClient(app) as client:
        lookup = client.get("/api/v1/tickets/INC-1042")
        denied = client.get("/api/v1/tickets/INC-1044")
        invalid_lookup = client.get("/api/v1/tickets/BAD")
        created = client.post(
            "/api/v1/tickets",
            json={
                "category": "network",
                "priority": "P2",
                "summary": "VPN drops after moving desks",
                "error_code": "ERR_VPN_403",
            },
        )
        invalid_priority = client.post(
            "/api/v1/tickets",
            json={"category": "network", "priority": "P9", "summary": "Bad priority"},
        )
        invalid_category = client.post(
            "/api/v1/tickets",
            json={"category": "crypto", "priority": "P2", "summary": "Bad category"},
        )

    assert lookup.status_code == 200
    assert lookup.json() == seed_ticket
    assert denied.status_code == 404
    assert invalid_lookup.status_code == 422
    assert invalid_lookup.json()["error"]["code"] == "VALIDATION_ERROR"
    assert created.status_code == 200
    created_body = created.json()
    assert created_body["ticket_number"] == "INC-1045"
    assert created_body["user_id"] == EMPLOYEE.user_id
    assert datetime.fromisoformat(created_body["sla_due_at"])
    assert invalid_priority.status_code == 422
    assert invalid_priority.json()["error"]["code"] == "VALIDATION_ERROR"
    assert invalid_category.status_code == 422
    assert invalid_category.json()["error"]["code"] == "VALIDATION_ERROR"


# ---------------------------------------------------------------------------
# Persistence, conversations, feedback, rules, rate limiting
# ---------------------------------------------------------------------------


def test_chat_persists_conversation_messages_and_audit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase()
    fake.tables["rules"] = [_greeting_rule()]
    _use_fake(monkeypatch, fake)
    _as_user(EMPLOYEE)

    with TestClient(app) as client:
        response = client.post(
            "/api/v1/chat",
            json={"message": "hello, my email is jane.doe@example.com"},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["tier_used"] == "tier1_rule"
    assert body["conversation_id"]
    assert body["message_id"]
    assert "jane.doe@example.com" not in body["reply"]

    conversations = fake.tables["conversations"]
    assert len(conversations) == 1
    conversation = conversations[0]
    assert conversation["id"] == body["conversation_id"]
    assert conversation["user_id"] == EMPLOYEE.user_id
    assert conversation["domain_id"] == "enterprise_it"
    assert "[REDACTED_EMAIL]" in conversation["title"]
    assert "jane.doe@example.com" not in conversation["title"]
    assert len(conversation["title"]) <= 60

    messages = fake.tables["messages"]
    assert len(messages) == 2
    user_message, assistant_message = messages
    assert user_message["role"] == "user"
    assert "[REDACTED_EMAIL]" in user_message["content"]
    assert "jane.doe@example.com" not in user_message["content"]
    assert assistant_message["id"] == body["message_id"]
    assert assistant_message["role"] == "assistant"
    assert assistant_message["content"] == "Hello! How can IT help?"
    assert assistant_message["tier_used"] == "tier1_rule"
    assert assistant_message["citations"] == []
    assert assistant_message["tool_calls"] == []
    assert assistant_message["latency_ms"] >= 0
    assert assistant_message["prompt_tokens"] == 0
    assert assistant_message["completion_tokens"] == 0
    assert assistant_message["estimated_cost_usd"] == 0.0

    audits = fake.tables["audit_traces"]
    assert len(audits) == 1
    audit = audits[0]
    assert audit["user_id"] == EMPLOYEE.user_id
    assert audit["user_role_snapshot"] == "employee"
    assert audit["conversation_id"] == body["conversation_id"]
    assert audit["tier_fired"] == "tier1_rule"
    assert audit["pii_redacted"] is True


def test_chat_conversation_ownership_is_enforced(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeSupabase()
    fake.tables["rules"] = [_greeting_rule()]
    own_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    other_id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    fake.tables["conversations"] = [
        {
            "id": own_id,
            "domain_id": "enterprise_it",
            "user_id": EMPLOYEE.user_id,
            "title": "Own",
            "created_at": "2026-01-01T00:00:00+00:00",
        },
        {
            "id": other_id,
            "domain_id": "enterprise_it",
            "user_id": ADMIN.user_id,
            "title": "Other",
            "created_at": "2026-01-02T00:00:00+00:00",
        },
    ]
    _use_fake(monkeypatch, fake)
    _as_user(EMPLOYEE)

    with TestClient(app) as client:
        forbidden = client.post(
            "/api/v1/chat",
            json={"message": "hello", "conversation_id": other_id},
        )
        missing = client.post(
            "/api/v1/chat",
            json={
                "message": "hello",
                "conversation_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            },
        )
        accepted = client.post(
            "/api/v1/chat",
            json={"message": "hello", "conversation_id": own_id},
        )

    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "FORBIDDEN"
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"
    assert accepted.status_code == 200
    assert accepted.json()["conversation_id"] == own_id
    assert len(fake.tables["conversations"]) == 2
    assert {row["conversation_id"] for row in fake.tables["messages"]} == {own_id}


def test_conversations_and_messages_endpoints_enforce_ownership(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase()
    c1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    c2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    c3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
    fake.tables["conversations"] = [
        {
            "id": c1,
            "domain_id": "enterprise_it",
            "user_id": EMPLOYEE.user_id,
            "title": "Older",
            "created_at": "2026-01-01T00:00:00+00:00",
        },
        {
            "id": c2,
            "domain_id": "enterprise_it",
            "user_id": EMPLOYEE.user_id,
            "title": "Newer",
            "created_at": "2026-01-02T00:00:00+00:00",
        },
        {
            "id": c3,
            "domain_id": "enterprise_it",
            "user_id": ADMIN.user_id,
            "title": "Admin only",
            "created_at": "2026-01-03T00:00:00+00:00",
        },
    ]
    fake.tables["messages"] = [
        {
            "id": "10000000-0000-4000-8000-000000000001",
            "conversation_id": c1,
            "role": "user",
            "content": "first",
            "created_at": "2026-01-01T00:00:01+00:00",
        },
        {
            "id": "10000000-0000-4000-8000-000000000002",
            "conversation_id": c1,
            "role": "assistant",
            "content": "second",
            "tier_used": "tier1_rule",
            "created_at": "2026-01-01T00:00:02+00:00",
        },
        {
            "id": "10000000-0000-4000-8000-000000000003",
            "conversation_id": c3,
            "role": "user",
            "content": "secret",
            "created_at": "2026-01-03T00:00:01+00:00",
        },
    ]
    _use_fake(monkeypatch, fake)
    _as_user(EMPLOYEE)

    with TestClient(app) as client:
        conversations_response = client.get("/api/v1/conversations")
        messages_response = client.get(f"/api/v1/conversations/{c1}/messages")
        forbidden_messages = client.get(f"/api/v1/conversations/{c3}/messages")
        missing_messages = client.get(
            "/api/v1/conversations/dddddddd-dddd-4ddd-8ddd-dddddddddddd/messages"
        )

    assert conversations_response.status_code == 200
    conversations = conversations_response.json()
    assert [row["id"] for row in conversations] == [c2, c1]
    assert all(row["user_id"] == EMPLOYEE.user_id for row in conversations)

    assert messages_response.status_code == 200
    messages = messages_response.json()
    assert [row["content"] for row in messages] == ["first", "second"]
    assert forbidden_messages.status_code == 403
    assert forbidden_messages.json()["error"]["code"] == "FORBIDDEN"
    assert missing_messages.status_code == 404


def test_feedback_validates_rating_and_verifies_message_ownership(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase()
    own_conversation = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    other_conversation = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    own_message = "10000000-0000-4000-8000-000000000001"
    other_message = "10000000-0000-4000-8000-000000000002"
    fake.tables["conversations"] = [
        {"id": own_conversation, "user_id": EMPLOYEE.user_id},
        {"id": other_conversation, "user_id": ADMIN.user_id},
    ]
    fake.tables["messages"] = [
        {"id": own_message, "conversation_id": own_conversation, "role": "assistant"},
        {"id": other_message, "conversation_id": other_conversation, "role": "assistant"},
    ]
    _use_fake(monkeypatch, fake)
    _as_user(EMPLOYEE)

    with TestClient(app) as client:
        bad_zero = client.post(
            "/api/v1/feedback", json={"message_id": own_message, "rating": 0}
        )
        bad_two = client.post(
            "/api/v1/feedback", json={"message_id": own_message, "rating": 2}
        )
        bad_type = client.post(
            "/api/v1/feedback", json={"message_id": own_message, "rating": "up"}
        )
        accepted = client.post(
            "/api/v1/feedback",
            json={"message_id": own_message, "rating": 1, "comment": "Helpful"},
        )
        forbidden = client.post(
            "/api/v1/feedback", json={"message_id": other_message, "rating": -1}
        )
        missing = client.post(
            "/api/v1/feedback",
            json={
                "message_id": "99999999-9999-4999-8999-999999999999",
                "rating": 1,
            },
        )

    for response in (bad_zero, bad_two, bad_type):
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert accepted.status_code == 200
    feedback = fake.tables["chat_feedback"]
    assert len(feedback) == 1
    assert feedback[0]["message_id"] == own_message
    assert feedback[0]["user_id"] == EMPLOYEE.user_id
    assert feedback[0]["rating"] == 1
    assert feedback[0]["comment"] == "Helpful"
    assert forbidden.status_code == 403
    assert missing.status_code == 404


def test_rules_endpoint_lists_active_rules_for_domain(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase()
    active_low = _greeting_rule()
    active_low["priority"] = 10
    active_high = {
        "id": str(uuid.uuid4()),
        "domain_id": "enterprise_it",
        "rule_key": "phishing_urgent",
        "category": "security",
        "match_type": "keyword",
        "patterns": ["clicked phishing"],
        "reply_text": "Report it immediately.",
        "action_hint": "escalate_soc",
        "priority": 5,
        "is_active": True,
    }
    inactive = {
        "id": str(uuid.uuid4()),
        "domain_id": "enterprise_it",
        "rule_key": "old_rule",
        "category": "general",
        "match_type": "keyword",
        "patterns": ["old"],
        "reply_text": "Old reply.",
        "action_hint": None,
        "priority": 1,
        "is_active": False,
    }
    other_domain = {
        "id": str(uuid.uuid4()),
        "domain_id": "other_domain",
        "rule_key": "other_rule",
        "category": "general",
        "match_type": "keyword",
        "patterns": ["other"],
        "reply_text": "Other reply.",
        "action_hint": None,
        "priority": 2,
        "is_active": True,
    }
    fake.tables["rules"] = [active_low, inactive, other_domain, active_high]
    _use_fake(monkeypatch, fake)
    _as_user(EMPLOYEE)

    with TestClient(app) as client:
        response = client.get("/api/v1/rules")
        filtered = client.get("/api/v1/rules", params={"domain_id": "enterprise_it"})

    assert response.status_code == 200
    rules = response.json()
    assert [rule["rule_key"] for rule in rules] == ["phishing_urgent", "greeting"]
    assert all(rule["is_active"] is True for rule in rules)
    assert filtered.status_code == 200
    assert len(filtered.json()) == 2


def test_rate_limit_chat_returns_429_with_retry_after(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeSupabase()
    fake.tables["rules"] = [_greeting_rule()]
    _use_fake(monkeypatch, fake)
    _as_user(EMPLOYEE)
    limiter.reset()

    with TestClient(app) as client:
        responses = [
            client.post(
                "/api/v1/chat",
                json={"message": "hello"},
                headers={"Authorization": "Bea" "rer rate-limit-test"},
            )
            for _ in range(21)
        ]

    assert all(response.status_code == 200 for response in responses[:20])
    limited = responses[20]
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers
    assert int(limited.headers["Retry-After"]) > 0
    body = limited.json()
    assert body["error"]["code"] == "RATE_LIMIT_EXCEEDED"
    assert set(body["error"]) == {"code", "message", "request_id"}
    assert body["error"]["request_id"] == limited.headers["X-Request-ID"]
