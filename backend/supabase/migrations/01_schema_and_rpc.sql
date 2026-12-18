-- ============================================================================
-- 01_schema_and_rpc.sql
-- Enterprise IT Ops Copilot — Supabase PostgreSQL Schema, RLS & Hybrid Search
-- Run in Supabase SQL Editor FIRST (before 02_seed_data.sql).
-- Embedding dimension defaults to 768 (compatible with Gemini text-embedding-004
-- and Ollama nomic-embed-text). Change vector(768) if using 1536-dim models.
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Enums
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('employee', 'it_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE doc_access_level AS ENUM ('public', 'it_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE chat_tier AS ENUM ('tier1_rule', 'tier2_cache', 'tier3_rag_llm', 'tool_call', 'refusal');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ticket_priority AS ENUM ('P1', 'P2', 'P3', 'P4');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ticket_status AS ENUM ('open', 'in_progress', 'waiting_user', 'resolved', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Domains (keeps the core engine domain-agnostic)
CREATE TABLE IF NOT EXISTS domains (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. User Profiles (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email       TEXT UNIQUE NOT NULL,
  full_name   TEXT NOT NULL,
  department  TEXT NOT NULL DEFAULT 'Engineering',
  role        user_role NOT NULL DEFAULT 'employee',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-create profile when a new Supabase Auth user signs up
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'employee' -- Never trust client-supplied role at signup
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Helper: current authenticated user's role
CREATE OR REPLACE FUNCTION current_user_role()
RETURNS user_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT role FROM public.profiles WHERE id = auth.uid()), 'employee'::user_role);
$$;

-- 5. Tier 1 — Deterministic Keyword / Regex Rules
CREATE TABLE IF NOT EXISTS rules (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  domain_id    TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  rule_key     TEXT NOT NULL,
  category     TEXT NOT NULL,
  match_type   TEXT NOT NULL CHECK (match_type IN ('keyword', 'regex', 'exact')),
  patterns     TEXT[] NOT NULL,
  reply_text   TEXT NOT NULL,
  action_hint  TEXT,                    -- e.g. 'open_ticket_modal', 'reset_mfa_link'
  priority     INT NOT NULL DEFAULT 100, -- Lower number runs first
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (domain_id, rule_key)
);

CREATE INDEX IF NOT EXISTS idx_rules_domain_priority ON rules(domain_id, priority) WHERE is_active = TRUE;

-- 6. Tier 2 — Semantic FAQ / Response Cache
CREATE TABLE IF NOT EXISTS semantic_cache (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  domain_id    TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  access_level doc_access_level NOT NULL DEFAULT 'public',
  question     TEXT NOT NULL,
  answer       TEXT NOT NULL,
  citations    JSONB NOT NULL DEFAULT '[]'::jsonb,
  embedding    vector(768),
  hit_count    INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_semantic_cache_embedding
  ON semantic_cache USING hnsw (embedding vector_cosine_ops);

-- 7. Knowledge Documents & Chunks (Tier 3 Hybrid RAG)
CREATE TABLE IF NOT EXISTS documents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  domain_id    TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  doc_code     TEXT NOT NULL,
  title        TEXT NOT NULL,
  category     TEXT NOT NULL,
  access_level doc_access_level NOT NULL DEFAULT 'public',
  version      TEXT NOT NULL DEFAULT '1.0',
  owner_team   TEXT NOT NULL DEFAULT 'IT Operations',
  source_path  TEXT,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (domain_id, doc_code)
);

CREATE TABLE IF NOT EXISTS document_chunks (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  domain_id    TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  access_level doc_access_level NOT NULL DEFAULT 'public',
  chunk_index  INT NOT NULL,
  section      TEXT NOT NULL,
  content      TEXT NOT NULL,
  error_codes  TEXT[] NOT NULL DEFAULT '{}'::text[],
  token_count  INT NOT NULL DEFAULT 0,
  embedding    vector(768),
  fts          tsvector GENERATED ALWAYS AS (
                 setweight(to_tsvector('english', COALESCE(section, '')), 'A') ||
                 setweight(to_tsvector('english', COALESCE(content, '')), 'B')
               ) STORED,
  metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_chunks_fts ON document_chunks USING gin(fts);
CREATE INDEX IF NOT EXISTS idx_chunks_error_codes ON document_chunks USING gin(error_codes);
CREATE INDEX IF NOT EXISTS idx_chunks_domain_access ON document_chunks(domain_id, access_level);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding
  ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- 8. SLA Policies (Deterministic Tool-Call Lookup)
CREATE TABLE IF NOT EXISTS sla_policies (
  priority          ticket_priority PRIMARY KEY,
  label             TEXT NOT NULL,
  first_response_hr NUMERIC(5,2) NOT NULL,
  resolution_hr     NUMERIC(6,2) NOT NULL,
  escalation_team   TEXT NOT NULL,
  examples          TEXT NOT NULL
);

-- 9. Mock IT Tickets (Tool-Calling Target)
CREATE TABLE IF NOT EXISTS tickets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number  TEXT UNIQUE NOT NULL,
  domain_id      TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  user_id        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  category       TEXT NOT NULL,
  priority       ticket_priority NOT NULL DEFAULT 'P3',
  status         ticket_status NOT NULL DEFAULT 'open',
  error_code     TEXT,
  summary        TEXT NOT NULL,
  description    TEXT,
  assigned_to    TEXT NOT NULL DEFAULT 'IT Service Desk',
  sla_due_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tickets_number ON tickets(ticket_number);
CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);

-- 10. Conversations, Messages & Feedback
CREATE TABLE IF NOT EXISTS conversations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  domain_id   TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL DEFAULT 'New IT Chat',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id    UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role               TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content            TEXT NOT NULL,
  tier_used          chat_tier,
  citations          JSONB NOT NULL DEFAULT '[]'::jsonb,
  tool_calls         JSONB NOT NULL DEFAULT '[]'::jsonb,
  latency_ms         INT,
  prompt_tokens      INT DEFAULT 0,
  completion_tokens  INT DEFAULT 0,
  estimated_cost_usd NUMERIC(10,6) DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS chat_feedback (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id  UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating      SMALLINT NOT NULL CHECK (rating IN (-1, 1)),
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (message_id, user_id)
);

-- 11. Observability / Audit Traces
CREATE TABLE IF NOT EXISTS audit_traces (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id          TEXT NOT NULL,
  conversation_id     UUID REFERENCES conversations(id) ON DELETE SET NULL,
  user_id             UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  domain_id           TEXT NOT NULL REFERENCES domains(id),
  user_role_snapshot  user_role NOT NULL,
  tier_fired          chat_tier NOT NULL,
  matched_rule_key    TEXT,
  retrieved_chunk_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  top_score           NUMERIC(6,4),
  pii_redacted        BOOLEAN NOT NULL DEFAULT FALSE,
  injection_flagged   BOOLEAN NOT NULL DEFAULT FALSE,
  latency_ms          INT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Hybrid Search RPC (pgvector + tsvector via Reciprocal Rank Fusion)
-- SECURITY INVOKER ensures caller privileges apply; explicit p_user_role filter
-- guarantees restricted 'it_admin' chunks are NEVER returned to 'employee'.
DROP FUNCTION IF EXISTS match_document_chunks_hybrid(
  TEXT, TEXT, vector, user_role, INT, INT, FLOAT, FLOAT
);
CREATE OR REPLACE FUNCTION match_document_chunks_hybrid(
  p_domain_id         TEXT,
  p_query_text        TEXT,
  p_query_embedding   vector(768),
  p_user_role         user_role DEFAULT 'employee',
  p_match_count       INT DEFAULT 6,
  p_rrf_k             INT DEFAULT 60,
  p_full_text_weight  FLOAT DEFAULT 1.0,
  p_semantic_weight   FLOAT DEFAULT 1.0
)
RETURNS TABLE (
  chunk_id     UUID,
  document_id  UUID,
  doc_code     TEXT,
  doc_title    TEXT,
  section      TEXT,
  content      TEXT,
  error_codes  TEXT[],
  access_level doc_access_level,
  rrf_score    FLOAT,
  vec_sim      FLOAT,
  fts_rank     FLOAT
)
LANGUAGE sql STABLE AS $$
  WITH allowed AS (
    SELECT c.*, d.doc_code, d.title AS doc_title
    FROM document_chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE c.domain_id = p_domain_id
      AND d.is_active = TRUE
      AND (c.access_level = 'public' OR p_user_role = 'it_admin')
  ),
  full_text AS (
    SELECT
      id,
      ts_rank_cd(fts, websearch_to_tsquery('english', p_query_text)) AS rank_score,
      ROW_NUMBER() OVER (ORDER BY ts_rank_cd(fts, websearch_to_tsquery('english', p_query_text)) DESC) AS rank_ix
    FROM allowed
    WHERE fts @@ websearch_to_tsquery('english', p_query_text)
       OR EXISTS (
         SELECT 1 FROM unnest(error_codes) ec
         WHERE p_query_text ILIKE '%' || ec || '%'
       )
    LIMIT p_match_count * 3
  ),
  semantic AS (
    SELECT
      id,
      (1 - (embedding <=> p_query_embedding)) AS sim_score,
      ROW_NUMBER() OVER (ORDER BY embedding <=> p_query_embedding ASC) AS rank_ix
    FROM allowed
    WHERE embedding IS NOT NULL
      AND p_query_embedding IS NOT NULL
    ORDER BY embedding <=> p_query_embedding ASC
    LIMIT p_match_count * 3
  )
  SELECT
    a.id AS chunk_id,
    a.document_id,
    a.doc_code,
    a.doc_title,
    a.section,
    a.content,
    a.error_codes,
    a.access_level,
    (
      COALESCE(p_full_text_weight / (p_rrf_k + ft.rank_ix), 0.0) +
      COALESCE(p_semantic_weight / (p_rrf_k + s.rank_ix), 0.0)
    )::FLOAT AS rrf_score,
    COALESCE(s.sim_score, 0.0)::FLOAT AS vec_sim,
    COALESCE(ft.rank_score, 0.0)::FLOAT AS fts_rank
  FROM allowed a
  LEFT JOIN full_text ft ON ft.id = a.id
  LEFT JOIN semantic s ON s.id = a.id
  WHERE ft.id IS NOT NULL OR s.id IS NOT NULL
  ORDER BY rrf_score DESC
  LIMIT p_match_count;
$$;

-- 13. Tier 2 Semantic Cache Lookup RPC
DROP FUNCTION IF EXISTS match_semantic_cache(
  TEXT, vector, user_role, FLOAT
);
CREATE OR REPLACE FUNCTION match_semantic_cache(
  p_domain_id       TEXT,
  p_query_embedding vector(768),
  p_user_role       user_role DEFAULT 'employee',
  p_min_similarity  FLOAT DEFAULT 0.90
)
RETURNS TABLE (
  id         UUID,
  question   TEXT,
  answer     TEXT,
  citations  JSONB,
  similarity FLOAT
)
LANGUAGE sql STABLE AS $$
  SELECT
    sc.id,
    sc.question,
    sc.answer,
    sc.citations,
    (1 - (sc.embedding <=> p_query_embedding))::FLOAT AS similarity
  FROM semantic_cache sc
  WHERE sc.domain_id = p_domain_id
    AND sc.embedding IS NOT NULL
    AND (sc.expires_at IS NULL OR sc.expires_at > NOW())
    AND (sc.access_level = 'public' OR p_user_role = 'it_admin')
    AND (1 - (sc.embedding <=> p_query_embedding)) >= p_min_similarity
  ORDER BY sc.embedding <=> p_query_embedding ASC
  LIMIT 1;
$$;

-- 14. Row-Level Security (RLS)
ALTER TABLE domains          ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE rules            ENABLE ROW LEVEL SECURITY;
ALTER TABLE semantic_cache   ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents        ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks  ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_policies     ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets          ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations    ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages         ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_feedback    ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_traces     ENABLE ROW LEVEL SECURITY;

-- Public-read config tables for authenticated users
DROP POLICY IF EXISTS "domains_read_auth" ON domains;
CREATE POLICY "domains_read_auth" ON domains FOR SELECT TO authenticated USING (is_active = TRUE);
CREATE POLICY "rules_read_auth"   ON rules   FOR SELECT TO authenticated USING (is_active = TRUE);
CREATE POLICY "sla_read_auth"     ON sla_policies FOR SELECT TO authenticated USING (TRUE);

-- Profiles: users read own profile; admins read all
CREATE POLICY "profiles_read_own"   ON profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR current_user_role() = 'it_admin');
DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid() AND role = current_user_role());

-- Documents & Chunks: RBAC enforced directly in DB
DROP POLICY IF EXISTS "docs_read_rbac" ON documents;
CREATE POLICY "docs_read_rbac" ON documents FOR SELECT TO authenticated
  USING (is_active = TRUE AND (access_level = 'public' OR current_user_role() = 'it_admin'));
DROP POLICY IF EXISTS "chunks_read_rbac" ON document_chunks;
CREATE POLICY "chunks_read_rbac" ON document_chunks FOR SELECT TO authenticated
  USING (access_level = 'public' OR current_user_role() = 'it_admin');
DROP POLICY IF EXISTS "cache_read_rbac" ON semantic_cache;
CREATE POLICY "cache_read_rbac" ON semantic_cache FOR SELECT TO authenticated
  USING (access_level = 'public' OR current_user_role() = 'it_admin');

-- Tickets: users see/create own; admins see/update all
DROP POLICY IF EXISTS "tickets_read_own_or_admin" ON tickets;
CREATE POLICY "tickets_read_own_or_admin" ON tickets FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR current_user_role() = 'it_admin');
DROP POLICY IF EXISTS "tickets_insert_own" ON tickets;
CREATE POLICY "tickets_insert_own" ON tickets FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "tickets_update_admin" ON tickets;
CREATE POLICY "tickets_update_admin" ON tickets FOR UPDATE TO authenticated
  USING (current_user_role() = 'it_admin');

-- Conversations & Messages: strict owner isolation
DROP POLICY IF EXISTS "conv_owner_all" ON conversations;
CREATE POLICY "conv_owner_all" ON conversations FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "msg_owner_all" ON messages;
CREATE POLICY "msg_owner_all" ON messages FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()));

-- Feedback: owner manages own
DROP POLICY IF EXISTS "feedback_owner_all" ON chat_feedback;
CREATE POLICY "feedback_owner_all" ON chat_feedback FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Audit traces: admins only (backend writes via service_role)
DROP POLICY IF EXISTS "audit_read_admin" ON audit_traces;
CREATE POLICY "audit_read_admin" ON audit_traces FOR SELECT TO authenticated
  USING (current_user_role() = 'it_admin');

-- 15. Lock SECURITY DEFINER / role-parameter RPCs strictly to backend service_role
REVOKE ALL ON FUNCTION match_document_chunks_hybrid(
  TEXT, TEXT, vector, user_role, INT, INT, FLOAT, FLOAT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION match_document_chunks_hybrid(
  TEXT, TEXT, vector, user_role, INT, INT, FLOAT, FLOAT
) TO service_role;

REVOKE ALL ON FUNCTION match_semantic_cache(
  TEXT, vector, user_role, FLOAT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION match_semantic_cache(
  TEXT, vector, user_role, FLOAT
) TO service_role;