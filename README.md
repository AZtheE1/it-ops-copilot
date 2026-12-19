# Northstar Labs IT Ops Copilot

> **Northstar Labs IT Ops Copilot — Production-Grade Hybrid AI Support Engine**

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Supabase pgvector](https://img.shields.io/badge/Supabase-pgvector-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Groq](https://img.shields.io/badge/Groq-llama--3.3--70b-F55036)](https://groq.com/)
[![Gemini Embeddings](https://img.shields.io/badge/Gemini-gemini--embedding--001-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![License MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Live Demo

- **Web App:** https://it-ops-copilot-nine.vercel.app
- **API Health:** https://it-ops-copilot.onrender.com/health
- **API Docs:** https://it-ops-copilot.onrender.com/docs

> *Render free tier may take ~30–60s to wake on first request.*

## Screenshots

| <img src="screenshot/app_dashboard.png" alt="Northstar Copilot workspace showing a Tier-1 phishing reply and a grounded VPN error answer" width="100%" /><br />**Copilot workspace** — Tier-1 rule reply and grounded chat. | <img src="screenshot/control_pannel.png" alt="Jump to command palette listing Copilot, Knowledge Docs, Rules, Tickets, Admin Traces, and sample queries" width="100%" /><br />**Command palette** — `⌘K` navigation and sample queries. |
|---|---|
| <img src="screenshot/Rag.png" alt="Tier 3 RAG answer for ERR_VPN_403 with an inline IT-POL-001 citation" width="100%" /><br />**Hybrid RAG answer** — Tier 3 reply with an inline policy citation. | <img src="screenshot/accesscontrol_refusal.png" alt="Refusal reply for a restricted ERR_IAM_610 request from an employee" width="100%" /><br />**Access control** — Restricted error code refused for an employee. |

---

A portfolio-grade hybrid AI support engine built for a fictional organization, **Northstar Labs**. It answers IT support questions by routing every request through the cheapest deterministic layer first, and only reaching for an LLM when needed — with RBAC enforced in SQL, PII redaction before routing, and an audit trail for every request.

> **Current status: v0.5 complete (offline gates green; live eval benchmark pending full golden eval run).** What actually runs today: PII/secret redaction, Supabase JWT verification with server-side `profiles.role` resolution, per-user/IP chat rate limiting (`20/minute`), Tier-1 deterministic rule routing (word-boundary matching + 60s TTL rules cache), Gemini `gemini-embedding-001` query embeddings (768-dim), Tier-2 semantic cache lookup with best-effort hit counting, deterministic Pydantic-validated ticket/SLA tools, Tier-3 hybrid RAG with role-aware SQL retrieval, retrieval gating, prompt-injection guardrails, Groq grounded chat generation with inline citations, conversation/message/feedback persistence, best-effort `audit_traces` logging, `/health`, `/api/v1/chat`, and the protected `/api/v1/*` RBAC routes (105 offline tests passing, `ruff` clean, 45-case golden eval offline gate passing). The Next.js 15 frontend under `frontend/` ports the Stitch slate/indigo 3-column workbench with Supabase Auth (email/password + GitHub & Google OAuth), role-scoped navigation, chat with citation chips and feedback, the collapsible Trace Inspector, and `/docs`, `/rules`, `/tickets`, and `/admin/traces` (`pnpm lint` and `pnpm build` pass). GitHub Actions CI (`.github/workflows/ci.yml`) runs backend, frontend, and secret-scan checks on every push.

---

## Architecture

Every request executes sequentially through the cheapest deterministic layer before touching an LLM. PII redaction, JWT auth + role lookup, rate limiting, the injection guardrail, Tier-1 rules, Tier-2 semantic cache, deterministic ticket/SLA tools, Tier-3 hybrid RAG with Groq generation, persistence, and audit logging are wired in v0.3. The diagram is the full target architecture from [`PROJECT_SPEC.md`](PROJECT_SPEC.md).

```mermaid
flowchart TD
    A["Client<br/>POST /api/v1/chat"] --> B["FastAPI Middleware<br/>CORS · X-Request-ID · rate limit + JWT (v0.3)"]
    B --> C["PII Redaction<br/>keys, tokens, passwords, emails masked"]
    C --> D{"Tier 1 Rules<br/>priority ASC · exact / keyword / regex"}
    D -- HIT --> E["Fixed rule reply<br/>$0.00 · no LLM call"]
    D -- MISS --> F{"Tier 2 Semantic Cache<br/>match_semantic_cache · cosine >= 0.90 · RBAC"}
    F -- HIT --> G["Cached answer + citations"]
    F -- MISS --> H{"Tool Calls<br/>ticket lookup · SLA lookup · create ticket"}
    H -- HIT --> I["Pydantic-validated Supabase query<br/>grounded response"]
    H -- MISS --> J["Tier 3 Hybrid RAG + Groq LLM<br/>pgvector + tsvector + error_codes · RRF<br/>guardrails · openai/gpt-oss-120b"]
    J -- "below threshold" --> K["Safe refusal<br/>no LLM call"]
    E --> L["Audit Traces<br/>tier · rule · latency · PII flag"]
    G --> L
    I --> L
    K --> L
    J --> L
```

**Implemented in v0.3:** `PII Redaction -> Injection Guardrail -> Tier 1 Rules -> Tier 2 Semantic Cache -> Deterministic Tool Calls (ticket/SLA) -> Tier 3 Hybrid RAG + Groq LLM -> Retrieval Gate / Safe Refusal -> Conversation/Message Persistence -> Audit Traces`, with JWT auth and chat rate limiting on every `/api/v1/*` route.

---

## Key Engineering Highlights

- **Domain-agnostic core engine.** Routing, retrieval, guardrails, and providers live in `backend/app/engine/` and know nothing about IT. Domain behavior (rules, documents, prompts, tool registry) is data and config under `backend/app/domains/enterprise_it/` plus the `rules` / `documents` / `document_chunks` tables. Swapping the domain requires zero edits to core engine logic.
- **RBAC enforced inside SQL, before the LLM sees anything.** `match_document_chunks_hybrid` and `match_semantic_cache` apply `access_level = 'public' OR p_user_role = 'it_admin'` inside the `eligible` CTE *before* ranking. An `employee` never receives `IT-ADM-101/102/103` chunks, even if their vector similarity is the highest.
- **Hybrid retrieval with Reciprocal Rank Fusion.** `match_document_chunks_hybrid` fuses three signals — `pgvector` cosine similarity on 768-dim embeddings, PostgreSQL `tsvector` full-text rank, and exact `error_codes text[]` matches — using weighted RRF (`rrf_k`, `p_full_text_weight`, `p_semantic_weight`). Exact codes like `ERR_VPN_403` are boosted rather than left to fuzzy similarity.
- **Deterministic-first cost and latency.** Tier-1 rules answer at $0.00 with no network call; Tier-2 returns cached answers above cosine 0.90; Tier-3 refuses below the relevance threshold instead of asking the LLM to guess.
- **PII and secret redaction before routing.** `redact_pii()` masks AWS key IDs, Groq / Gemini / OpenAI-style keys, bearer tokens, `password=...`, and email addresses before routing, logging, or any provider call.
- **Auditability and offline testing.** Every `/api/v1/chat` request writes an `audit_traces` row (best-effort, so an audit outage never drops a reply), errors use one typed JSON envelope, and unit tests run offline with fakes and mocks — no Supabase or API keys required.
- **Evaluation as a first-class deliverable.** A 45-case golden set (`backend/evals/golden_set.jsonl`) and evaluation harness (`backend/evals/run_eval.py`) validate deterministic routing offline and measure live accuracy, exact error-code hit rate, RBAC leak rate, refusal accuracy, p50 latency, and cost/1k queries (see the [benchmark table](#evaluation-benchmark)).

---

## Tech Stack

| Layer | Technology | Status / Notes |
|---|---|---|
| **Backend** | Python 3.12 + FastAPI + Uvicorn | Async endpoints, OpenAPI docs at `/docs` |
| **Database / Search** | Supabase (PostgreSQL) + `pgvector` + `tsvector` | One database for vectors, full-text search, RLS, tickets, and audit logs |
| **Chat LLM** | Groq API - default `openai/gpt-oss-120b` | OpenAI-compatible endpoint configured via `GROQ_MODEL`; wired in v0.2 via `GroqChatProvider` |
| **Embeddings** | Gemini API — `gemini-embedding-001` | Pinned to **768 dimensions** via `outputDimensionality: 768` (`vector(768)`); backfill wired in v0.1 via `ingest.py` |
| **Validation / Config** | Pydantic v2 + `pydantic-settings` | Typed I/O; env keys validated at call time so offline tests need no `.env` |
| **HTTP Client** | `httpx` | Async Gemini and Groq REST calls |
| **Logging / Observability** | `structlog` (JSON) + `audit_traces` | Request IDs on responses and logs |
| **Frontend** | Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS | v0.4; built from the `stitch_northstar_it_ops_copilot/` design export (slate/indigo, Inter + JetBrains Mono) |
| **Testing / CI** | `pytest` + `pytest-asyncio` + `ruff` + GitHub Actions | 105 offline unit tests; eval + secret-scan CI in `.github/workflows/ci.yml` |

---

## Security Checklist

## Security & Routing Verification

- **JWT auth enforced on all `/api/v1/*`:** `get_current_user()` verifies the Supabase JWT via `auth.get_user()` and resolves `profiles.role` server-side from `sub`; missing or invalid tokens return `401`.
- **RBAC filtered inside SQL before LLM context:** `match_document_chunks_hybrid` and `match_semantic_cache` filter `access_level = 'public' OR p_user_role = 'it_admin'` inside the `eligible` CTE before ranking.
- **PII/secret redaction:** `redact_pii()` masks emails, passwords, bearer tokens, and AWS/Groq/Gemini/OpenAI-style keys before routing, logging, or LLM calls.
- **Prompt-injection refusal:** `check_prompt_injection()` (including base64-decoded blocks) and retrieval gating refuse jailbreaks and unsupported queries with `tier_used = "refusal"` before calling Groq.
- **Rate limiting:** `/api/v1/chat` enforces `20 req/min` per user/IP via `slowapi` with `429 RATE_LIMIT_EXCEEDED` and `Retry-After`.

Summary of [`PROJECT_SPEC.md`](PROJECT_SPEC.md) Section 9 with honest status per milestone:

- [x] **Environment and secrets.** `.env` is gitignored (`.env.*` ignored except `!.env.example`); only `backend/.env.example` with empty values is committed. Every push is preceded by a staged-diff secret scan.
- [x] **Key separation.** `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and `GROQ_API_KEY` stay in `backend/` and are read only through `app/core/config.py`. The frontend receives only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (plus `NEXT_PUBLIC_API_BASE_URL`).
- [x] **RLS and RAG isolation (v0.2-v0.3).** RLS is enabled on all 12 tables with role-aware policies, the RBAC predicate runs inside the retrieval RPC CTE before ranking, and API routes resolve roles server-side from the verified JWT + `profiles.role`.
- [x] **PII and secret masking (v0.1).** `redact_pii()` masks AWS key IDs, Groq / Gemini / OpenAI-style API keys, bearer tokens, `password=...`, and email addresses before routing and audit logging.
- [x] **Input size limits (v0.1).** `message` over 2,000 characters or blank is rejected with a uniform `422 VALIDATION_ERROR`.
- [x] **CORS allowlist (v0.1).** Origins come from `CORS_ORIGINS`; no wildcard is configured.
- [x] **Prompt delimiters and injection refusal (v0.2).** Retrieved chunks are wrapped in `<context>` tags, user text is treated as untrusted data, and prompt-injection/jailbreak patterns are refused before embedding or LLM calls.
- [x] **Auth and role integrity (v0.3).** `get_current_user()` verifies the Supabase JWT via `auth.get_user()` and looks up `profiles.role` server-side from the verified `sub`, defaulting to `employee` when absent; roles are never read from request bodies or user metadata.
- [x] **Rate limits (v0.3).** `/api/v1/chat` is limited to 20 req/min per user/IP with a uniform `429 RATE_LIMIT_EXCEEDED` response and `Retry-After`.
- [x] **XSS-safe rendering (v0.4).** No raw `dangerouslySetInnerHTML` in the frontend; assistant Markdown renders through `react-markdown` + `remark-gfm` with no raw HTML.
- [x] **Supabase free-tier keepalive (v0.5).** Documented in the [Deployment Guide](#deployment-guide) (7-day pause mitigation via scheduled `/health` or Supabase keepalive ping, plus offline test/eval fallback).

---

## Milestone Roadmap

- [x] **v0.1 — Core skeleton, ingestion, and Tier-1 router.** Repo scaffold, spec, migrations and seed data, `config.py`, `supabase_client.py`, `pii.py`, `llm.py` (Gemini embeddings + `ChatProvider` stub), `ingest.py --dry-run`, `router.py` (Tier 1), `/health`, `/api/v1/chat`, offline `test_v01.py`. **Gate:** `ruff` and `pytest` pass, `ingest --dry-run` exits 0, `/health` returns 200, phishing rule beats greeting at lower priority.
- [x] **v0.2 — Tier-2 cache, Tier-3 hybrid RAG, and guardrails.** Full `ingest.py` backfill (24 chunks + 3 cache rows at 768 dims), `retriever.py`, `guardrails.py`, `GroqChatProvider`, `domains/enterprise_it/prompts.yaml`, full `audit_traces` fields, and offline `test_v02.py`. **Gate:** `ruff` and 72 `pytest` tests pass; live smoke verified Tier-1, Tier-2 cache, Tier-3 `ERR_VPN_403` -> `IT-POL-001` with citation, prompt-injection refusal with `injection_flagged: true`, and weak-retrieval refusal before any Groq call.
- [x] **v0.3 - Auth, RBAC, tools, and persistence.** `auth.py` (Supabase JWT + server-side role), `tools.py` (lookup/create ticket, SLA lookup), conversation/message/feedback persistence, protected API routes including `/api/v1/documents`, `/api/v1/rules`, `/api/v1/tickets`, `/api/v1/conversations`, and `/api/v1/admin/traces`, `slowapi` chat rate limiting, and offline `test_v03.py`. **Gate:** `ruff` and 103 `pytest` tests pass; unit coverage confirms `employee` never receives `IT-ADM-*` chunks/docs, `it_admin` does, `INC-1042` returns the exact DB row, and missing/invalid JWTs return `401`. Live RBAC JWT smoke awaits creation of demo Supabase Auth users in the project.
- [x] **v0.4 — Next.js 15 frontend.** Ported the Stitch export's 3-column workbench: sidebar + server-verified role indicator + `/health` pill, chat stream with safe Markdown and inline citation chips, tool-call cards, feedback, collapsible 340px Trace Inspector, `/docs`, `/rules`, `/tickets`, and `/admin/traces` (employee `403 Restricted`). **Gate:** `pnpm lint` and `pnpm build` pass with zero errors; chat connects to FastAPI via `NEXT_PUBLIC_API_BASE_URL`; XSS-safe Markdown with zero `dangerouslySetInnerHTML`.
- [x] **v0.5 — Golden eval suite, CI, and showcase polish.** 45 labeled `golden_set.jsonl` cases, `run_eval.py` (`--mode offline` and `--mode live`), `.github/workflows/ci.yml` (backend, frontend, secret-scan), and deployment documentation. **Gate:** `ruff`, 105 `pytest` tests, `run_eval --mode offline` (45/45), `pnpm lint`, and `pnpm build` pass; live benchmark table awaits `--mode live` against an awake Supabase project.

---

## Evaluation Benchmark

Run with `cd backend && python -m evals.run_eval --mode offline` (deterministic validation) or `--mode live --base-url <url> --employee-jwt <tok> [--admin-jwt <tok>]` against `backend/evals/golden_set.jsonl` (45 cases): 12 Tier-1 rule queries (including the urgent phishing override), 10 exact error-code queries, 8 policy / multi-detail RAG queries, 5 deterministic tool calls, 5 RBAC restriction probes, and 5 unanswerable / prompt-injection traps.

| System Variant | Overall Accuracy | Exact Error-Code Hit | RBAC Leak Rate | Refusal Accuracy | p50 Latency | Est. Cost / 1k Queries |
|---|---|---|---|---|---|---|
| LLM-Only (No RAG) | Pending live run | Pending live run | N/A | Pending live run | Pending live run | Pending live run |
| Naive Vector RAG | Pending live run | Pending live run | Pending live run | Pending live run | Pending live run | Pending live run |
| **Hybrid RRF + Router (Ours)** | Pending live run | Pending live run | Pending live run | Pending live run | Pending live run | Pending live run |

> All live benchmark cells remain **Pending live run** until `python -m evals.run_eval --mode live` is executed against an awake Supabase deployment. No numbers are estimated or invented. The RBAC leak rate for the hybrid design has a hard target of **0%**, enforced in SQL before ranking.

---

## Local Quickstart

### Prerequisites

- Python 3.12+ (tested locally on Python 3.14)
- A Supabase project (Postgres with the `vector` extension available)
- A Gemini API key for embeddings (`gemini-embedding-001`, pinned to 768 dimensions)
- A Groq API key for Tier-3 chat generation

### 1. Create the database schema and seed data

In the Supabase SQL editor, run the migrations **in order** (or apply them with the Supabase CLI):

1. `backend/supabase/migrations/01_schema_and_rpc.sql` — extensions, enums, 12 tables, RLS policies, profile trigger, and the `match_document_chunks_hybrid` / `match_semantic_cache` RPCs.
2. `backend/supabase/migrations/02_seed_data.sql` — `enterprise_it` domain, 18 rules, 10 documents (7 public, 3 `it_admin`), 24 chunks, 3 semantic cache entries, P1–P4 SLA policies, and tickets `INC-1041`–`INC-1050`. Embeddings start as `NULL` on purpose.

### 2. Install dependencies and configure `.env`

```bash
cd backend
python -m venv .venv
# Windows (PowerShell): .venv\Scripts\Activate.ps1
# macOS / Linux:        source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env   # PowerShell: Copy-Item .env.example .env
```

Fill in `backend/.env` (never commit it):

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend-only service role key (bypasses RLS) |
| `GROQ_API_KEY` | Groq API key (used for Tier-3 chat generation) |
| `GROQ_MODEL` | Chat model, default `openai/gpt-oss-120b`; set a model available to your Groq account if needed |
| `GEMINI_API_KEY` | Gemini API key used for embeddings (ingest + chat queries) |
| `GEMINI_EMBED_MODEL` | Embedding model, default `gemini-embedding-001` (pinned to 768 dims via `outputDimensionality`) |
| `DEFAULT_DOMAIN_ID` | Default chat domain, `enterprise_it` |
| `CORS_ORIGINS` | Comma-separated frontend allowlist, default `http://localhost:3000` |

### 3. Check pending embeddings (no API calls, no writes)

```bash
python -m app.ingest --dry-run
```

Expected on a fresh seed: `Pending document_chunks with NULL embedding: 24` and `Pending semantic_cache with NULL embedding: 3`, exit code 0. If `.env` is missing or Supabase is not configured, the CLI prints a clear error and exits 1 instead of faking success.

### 4. Backfill 768-dim embeddings

```bash
python -m app.ingest
```

Calls Gemini per pending row, rejects any vector whose length is not exactly 768, and updates rows idempotently (re-running only touches rows still `NULL`).

### 5. Run the API

```bash
uvicorn app.main:app --reload --port 8000
```

```bash
curl http://localhost:8000/health
# {"status":"ok","version":"0.1.0"}

curl -X POST http://localhost:8000/api/v1/chat \
  -H "Content-Type: application/json" \
  -H "Authorization: <auth_scheme> <supabase_access_token>" \
  -d '{"domain_id":"enterprise_it","conversation_id":null,"message":"hello"}'
# Without a valid JWT, /api/v1/* returns 401 UNAUTHORIZED.
# tier_used = "tier1_rule" (greeting rule). A Tier-1 miss checks Tier-2 cache,
# then ticket/SLA tools, then Tier-3 hybrid RAG; weak retrieval returns
# tier_used = "refusal" without an LLM call.
```

Interactive OpenAPI docs are at `http://localhost:8000/docs`. Every response includes an `X-Request-ID` header; send your own `X-Request-ID` to have it echoed back.

### 6. Lint and test

```bash
cd backend
ruff check .
pytest -q tests/
```

Tests are fully offline: PII redaction, Tier-1 exact/keyword/regex matching, inactive-rule skipping, priority ordering (`"clicked phishing"` at priority 5 beats `"hello"` at priority 10), Gemini dimension validation via `httpx.MockTransport`, prompt-injection detection, retrieval gating, `<context>` formatting, retriever RPC parameters, Tier-2 cache lookup/audit, Tier-3 grounded replies with citations/telemetry, Groq retry and error handling via `httpx.MockTransport`, JWT auth and role resolution, RBAC retrieval/document filtering, deterministic ticket/SLA tools, conversation/message/feedback persistence and ownership, rate limiting `429`, `/health`, and `/api/v1/*` routes against a fake Supabase client.

---

## Deployment Guide

### Backend (`backend/` on Render, Railway, or Fly.io)

1. Set the service root directory to `backend` (or run from repo root with `PYTHONPATH=backend`).
2. Build command: `pip install -r requirements.txt`
3. Start command: `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`
4. Configure environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GROQ_API_KEY`
   - `GROQ_MODEL` (default `openai/gpt-oss-120b`)
   - `GEMINI_API_KEY`
   - `GEMINI_EMBED_MODEL` (default `gemini-embedding-001`)
   - `DEFAULT_DOMAIN_ID` (`enterprise_it`)
   - `CORS_ORIGINS` (comma-separated frontend origin, e.g. `https://your-app.vercel.app`)
5. Verify health after deploy: `GET /health` returns `{"status":"ok","version":"0.1.0"}`.

### Frontend (`frontend/` on Vercel)

1. Import the repository in Vercel and set **Root Directory** to `frontend`.
2. Framework preset: **Next.js** (uses `frontend/pnpm-lock.yaml`).
3. Configure environment variables:
   - `NEXT_PUBLIC_API_BASE_URL` (deployed backend URL, e.g. `https://your-backend.onrender.com`)
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Deploy and verify login + `/health` status pill in the sidebar.

### Supabase Free-Tier 7-Day Pause Mitigation

Supabase free-tier projects automatically pause after 7 days of inactivity, which causes `/api/v1/*` database queries and auth verification to fail until the project is unpaused from the Supabase dashboard. To prevent unexpected pauses:
- Configure a lightweight scheduled ping (e.g., GitHub Actions cron or external uptime monitor) hitting `GET <backend-url>/health` or a Supabase REST endpoint every few days, **or**
- Unpause the project in the Supabase dashboard before running `python -m evals.run_eval --mode live`.
- Offline unit tests (`pytest -q backend/tests/`) and offline evals (`python -m evals.run_eval --mode offline`) require no live Supabase connection.

---

## Repository Layout

```text
.
├── PROJECT_SPEC.md                  # Single source of truth
├── README.md
├── LICENSE
├── ruff.toml                        # line-length 100 + first-party import config
├── .github/workflows/ci.yml         # Backend, frontend, and secret-scan CI
├── frontend/                        # Next.js 15 workbench (pnpm-lock.yaml)
├── stitch_northstar_it_ops_copilot/ # Stitch design export
└── backend/
    ├── .env.example
    ├── requirements.txt
    ├── supabase/migrations/         # 01_schema_and_rpc.sql, 02_seed_data.sql
    ├── app/
    │   ├── main.py                  # FastAPI app, CORS, X-Request-ID, auth, rate limit, API routes
    │   ├── ingest.py                # Embedding backfill CLI (--dry-run)
    │   ├── core/                    # config, supabase_client, auth, pii, errors
    │   ├── engine/                  # schemas, llm (Gemini + Groq), retriever, guardrails, tools, router
    │   └── domains/enterprise_it/   # prompts.yaml + doc backups
    ├── evals/                       # golden_set.jsonl (45 cases) + run_eval.py
    └── tests/                       # Offline unit tests (test_v01.py, test_v02.py, test_v03.py)
```

## License

MIT — see [`LICENSE`](LICENSE).
