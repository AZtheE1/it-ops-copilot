-- 01_schema_and_rpc.sql
-- Northstar Labs IT Ops Copilot — schema, RLS, and hybrid retrieval RPCs.
-- Source of truth: PROJECT_SPEC.md Section 5.

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type user_role as enum ('employee', 'it_admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type doc_access_level as enum ('public', 'it_admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type chat_tier as enum ('tier1_rule', 'tier2_cache', 'tier3_rag_llm', 'tool_call', 'refusal');
exception when duplicate_object then null; end $$;

do $$ begin
  create type ticket_priority as enum ('P1', 'P2', 'P3', 'P4');
exception when duplicate_object then null; end $$;

do $$ begin
  create type ticket_status as enum ('open', 'in_progress', 'waiting_user', 'resolved', 'closed');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Tables (12)
-- ---------------------------------------------------------------------------

-- 1. domains
create table if not exists domains (
  id          text primary key,
  name        text not null,
  description text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 2. profiles (role is always server-side; never taken from signup metadata)
create table if not exists profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  full_name  text,
  department text,
  role       user_role not null default 'employee',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. rules (Tier-1 deterministic router)
create table if not exists rules (
  id          uuid primary key default gen_random_uuid(),
  domain_id   text not null references domains (id) on delete cascade,
  rule_key    text not null,
  category    text not null,
  match_type  text not null check (match_type in ('keyword', 'regex', 'exact')),
  patterns    text[] not null default '{}',
  reply_text  text not null,
  action_hint text,
  priority    integer not null default 100,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (domain_id, rule_key)
);

create index if not exists idx_rules_domain_active_priority
  on rules (domain_id, is_active, priority);

-- 4. semantic_cache (Tier-2, 768-dim embeddings)
create table if not exists semantic_cache (
  id           uuid primary key default gen_random_uuid(),
  domain_id    text not null references domains (id) on delete cascade,
  access_level doc_access_level not null default 'public',
  question     text not null,
  answer       text not null,
  citations    jsonb not null default '[]'::jsonb,
  embedding    vector(768),
  hit_count    integer not null default 0,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz
);

-- 5. documents
create table if not exists documents (
  id           uuid primary key default gen_random_uuid(),
  domain_id    text not null references domains (id) on delete cascade,
  doc_code     text not null unique,
  title        text not null,
  category     text,
  access_level doc_access_level not null default 'public',
  version      text,
  owner_team   text,
  source_path  text,
  is_active    boolean not null default true,
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

-- 6. document_chunks (pgvector + generated tsvector full-text index)
create table if not exists document_chunks (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references documents (id) on delete cascade,
  domain_id    text not null references domains (id) on delete cascade,
  access_level doc_access_level not null default 'public',
  chunk_index  integer not null,
  section      text not null,
  content      text not null,
  error_codes  text[] not null default '{}',
  token_count  integer,
  embedding    vector(768),
  fts          tsvector generated always as (
                 to_tsvector(
                   'english',
                   coalesce(section, '') || ' ' || coalesce(content, '')
                 )
               ) stored,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index if not exists idx_chunks_domain on document_chunks (domain_id);
create index if not exists idx_chunks_fts on document_chunks using gin (fts);
create index if not exists idx_chunks_error_codes on document_chunks using gin (error_codes);
create index if not exists idx_chunks_embedding
  on document_chunks using hnsw (embedding vector_cosine_ops);
create index if not exists idx_cache_embedding
  on semantic_cache using hnsw (embedding vector_cosine_ops);

-- 7. sla_policies
create table if not exists sla_policies (
  priority          ticket_priority primary key,
  label             text not null,
  first_response_hr numeric(6, 2) not null,
  resolution_hr     numeric(6, 2) not null,
  escalation_team   text not null,
  examples          text[] not null default '{}'
);

-- 8. tickets
create table if not exists tickets (
  id              uuid primary key default gen_random_uuid(),
  ticket_number   text not null unique,
  domain_id       text not null references domains (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete set null,
  requester_name  text,
  requester_email text,
  category        text,
  priority        ticket_priority not null default 'P3',
  status          ticket_status not null default 'open',
  error_code      text,
  summary         text not null,
  description     text,
  assigned_to     text,
  sla_due_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_tickets_user on tickets (user_id);

-- 9. conversations
create table if not exists conversations (
  id         uuid primary key default gen_random_uuid(),
  domain_id  text not null references domains (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. messages
create table if not exists messages (
  id                  uuid primary key default gen_random_uuid(),
  conversation_id     uuid not null references conversations (id) on delete cascade,
  role                text not null check (role in ('user', 'assistant', 'system')),
  content             text not null,
  tier_used           chat_tier,
  citations           jsonb not null default '[]'::jsonb,
  tool_calls          jsonb not null default '[]'::jsonb,
  latency_ms          integer,
  prompt_tokens       integer,
  completion_tokens   integer,
  estimated_cost_usd  numeric(12, 6),
  created_at          timestamptz not null default now()
);

create index if not exists idx_messages_conversation on messages (conversation_id, created_at);

-- 11. chat_feedback
create table if not exists chat_feedback (
  id         uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages (id) on delete cascade,
  user_id    uuid references auth.users (id) on delete set null,
  rating     integer not null check (rating in (-1, 1)),
  comment    text,
  created_at timestamptz not null default now()
);

-- 12. audit_traces
create table if not exists audit_traces (
  id                   uuid primary key default gen_random_uuid(),
  request_id           text not null,
  conversation_id      uuid,
  user_id              uuid,
  domain_id            text,
  user_role_snapshot   user_role,
  tier_fired           chat_tier not null,
  matched_rule_key     text,
  retrieved_chunk_ids  uuid[] not null default '{}',
  top_score            double precision,
  pii_redacted         boolean not null default false,
  injection_flagged    boolean not null default false,
  latency_ms           integer,
  created_at           timestamptz not null default now()
);

create index if not exists idx_audit_traces_created on audit_traces (created_at desc);
create index if not exists idx_audit_traces_request on audit_traces (request_id);

-- ---------------------------------------------------------------------------
-- Auth helper: profile bootstrap trigger
-- ---------------------------------------------------------------------------
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into profiles (id, email, full_name, department, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'department', ''),
    'employee'::user_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS: enabled on all 12 tables
-- ---------------------------------------------------------------------------
create or replace function is_it_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles p where p.id = auth.uid() and p.role = 'it_admin'
  );
$$;

alter table domains enable row level security;
alter table profiles enable row level security;
alter table rules enable row level security;
alter table semantic_cache enable row level security;
alter table documents enable row level security;
alter table document_chunks enable row level security;
alter table sla_policies enable row level security;
alter table tickets enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table chat_feedback enable row level security;
alter table audit_traces enable row level security;

drop policy if exists domains_read on domains;
create policy domains_read on domains for select to authenticated using (is_active);

drop policy if exists profiles_read_own on profiles;
create policy profiles_read_own on profiles for select to authenticated
  using (id = (select auth.uid()) or is_it_admin());
drop policy if exists profiles_update_own on profiles;
create policy profiles_update_own on profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists rules_read_active on rules;
create policy rules_read_active on rules for select to authenticated using (is_active);
drop policy if exists rules_admin_all on rules;
create policy rules_admin_all on rules for all to authenticated
  using (is_it_admin()) with check (is_it_admin());

drop policy if exists cache_read_scoped on semantic_cache;
create policy cache_read_scoped on semantic_cache for select to authenticated
  using (access_level = 'public' or is_it_admin());
drop policy if exists cache_admin_all on semantic_cache;
create policy cache_admin_all on semantic_cache for all to authenticated
  using (is_it_admin()) with check (is_it_admin());

drop policy if exists documents_read_scoped on documents;
create policy documents_read_scoped on documents for select to authenticated
  using (is_active and (access_level = 'public' or is_it_admin()));
drop policy if exists documents_admin_all on documents;
create policy documents_admin_all on documents for all to authenticated
  using (is_it_admin()) with check (is_it_admin());

drop policy if exists chunks_read_scoped on document_chunks;
create policy chunks_read_scoped on document_chunks for select to authenticated
  using (access_level = 'public' or is_it_admin());
drop policy if exists chunks_admin_all on document_chunks;
create policy chunks_admin_all on document_chunks for all to authenticated
  using (is_it_admin()) with check (is_it_admin());

drop policy if exists sla_read on sla_policies;
create policy sla_read on sla_policies for select to authenticated using (true);

drop policy if exists tickets_read_own on tickets;
create policy tickets_read_own on tickets for select to authenticated
  using (user_id = (select auth.uid()) or is_it_admin());
drop policy if exists tickets_insert_own on tickets;
create policy tickets_insert_own on tickets for insert to authenticated
  with check (user_id = (select auth.uid()) or is_it_admin());
drop policy if exists tickets_admin_update on tickets;
create policy tickets_admin_update on tickets for update to authenticated
  using (is_it_admin()) with check (is_it_admin());

drop policy if exists conversations_own on conversations;
create policy conversations_own on conversations for all to authenticated
  using (user_id = (select auth.uid()) or is_it_admin())
  with check (user_id = (select auth.uid()) or is_it_admin());

drop policy if exists messages_own on messages;
create policy messages_own on messages for all to authenticated
  using (
    exists (
      select 1 from conversations c
      where c.id = messages.conversation_id
        and (c.user_id = (select auth.uid()) or is_it_admin())
    )
  )
  with check (
    exists (
      select 1 from conversations c
      where c.id = messages.conversation_id
        and (c.user_id = (select auth.uid()) or is_it_admin())
    )
  );

drop policy if exists feedback_own on chat_feedback;
create policy feedback_own on chat_feedback for all to authenticated
  using (user_id = (select auth.uid()) or is_it_admin())
  with check (user_id = (select auth.uid()) or is_it_admin());

drop policy if exists audit_admin_read on audit_traces;
create policy audit_admin_read on audit_traces for select to authenticated
  using (is_it_admin());

-- ---------------------------------------------------------------------------
-- RPC 1: Hybrid RAG retrieval (pgvector + tsvector + exact error_codes via RRF)
-- Security invariant: RBAC filter runs inside the `eligible` CTE BEFORE ranking.
-- ---------------------------------------------------------------------------
create or replace function match_document_chunks_hybrid(
  p_domain_id        text,
  p_query_text       text,
  p_query_embedding  vector(768),
  p_user_role        user_role,
  p_match_count      integer default 6,
  p_rrf_k            integer default 60,
  p_full_text_weight double precision default 1.0,
  p_semantic_weight  double precision default 1.0
)
returns table (
  chunk_id     uuid,
  document_id  uuid,
  doc_code     text,
  doc_title    text,
  section      text,
  content      text,
  error_codes  text[],
  access_level doc_access_level,
  rrf_score    double precision,
  vec_sim      double precision,
  fts_rank     double precision
)
language sql
stable
security definer
set search_path = public
as $$
  with eligible as (
    select
      c.id, c.document_id, c.section, c.content, c.error_codes,
      c.access_level, c.embedding, c.fts,
      d.doc_code, d.title as doc_title
    from document_chunks c
    join documents d on d.id = c.document_id
    where c.domain_id = p_domain_id
      and d.is_active
      and (c.access_level = 'public' or p_user_role = 'it_admin')
  ),
  vec_ranked as (
    select
      e.id,
      (1 - (e.embedding <=> p_query_embedding))::double precision as vec_sim,
      row_number() over (order by e.embedding <=> p_query_embedding) as rnk
    from eligible e
    where e.embedding is not null
    order by e.embedding <=> p_query_embedding
    limit greatest(p_match_count * 4, 20)
  ),
  fts_ranked as (
    select
      e.id,
      (
        ts_rank_cd(e.fts, websearch_to_tsquery('english', coalesce(p_query_text, '')))
        + case
            when exists (
              select 1 from unnest(e.error_codes) as ec
              where ec <> '' and upper(coalesce(p_query_text, '')) like '%' || upper(ec) || '%'
            ) then 1.0
            else 0.0
          end
      )::double precision as fts_rank,
      row_number() over (
        order by
          ts_rank_cd(e.fts, websearch_to_tsquery('english', coalesce(p_query_text, ''))) desc,
          e.id
      ) as rnk
    from eligible e
    where e.fts @@ websearch_to_tsquery('english', coalesce(p_query_text, ''))
       or exists (
            select 1 from unnest(e.error_codes) as ec
            where ec <> '' and upper(coalesce(p_query_text, '')) like '%' || upper(ec) || '%'
          )
  ),
  fused as (
    select
      coalesce(v.id, f.id) as id,
      v.vec_sim,
      f.fts_rank,
      coalesce(p_semantic_weight / (p_rrf_k + v.rnk), 0)
        + coalesce(p_full_text_weight / (p_rrf_k + f.rnk), 0) as rrf_score
    from vec_ranked v
    full outer join fts_ranked f on f.id = v.id
  )
  select
    e.id,
    e.document_id,
    e.doc_code,
    e.doc_title,
    e.section,
    e.content,
    e.error_codes,
    e.access_level,
    fused.rrf_score::double precision,
    fused.vec_sim,
    fused.fts_rank
  from fused
  join eligible e on e.id = fused.id
  order by fused.rrf_score desc
  limit p_match_count;
$$;

-- ---------------------------------------------------------------------------
-- RPC 2: Semantic cache lookup (RBAC filtered, threshold default 0.90)
-- ---------------------------------------------------------------------------
create or replace function match_semantic_cache(
  p_domain_id       text,
  p_query_embedding vector(768),
  p_user_role       user_role,
  p_min_similarity  double precision default 0.90
)
returns table (
  id         uuid,
  question   text,
  answer     text,
  citations  jsonb,
  similarity double precision
)
language sql
stable
security definer
set search_path = public
as $$
  with eligible as (
    select sc.id, sc.question, sc.answer, sc.citations, sc.embedding
    from semantic_cache sc
    where sc.domain_id = p_domain_id
      and (sc.expires_at is null or sc.expires_at > now())
      and (sc.access_level = 'public' or p_user_role = 'it_admin')
      and sc.embedding is not null
  )
  select
    e.id,
    e.question,
    e.answer,
    e.citations,
    (1 - (e.embedding <=> p_query_embedding))::double precision as similarity
  from eligible e
  where (1 - (e.embedding <=> p_query_embedding)) >= p_min_similarity
  order by e.embedding <=> p_query_embedding
  limit 1;
$$;

-- Backend uses service_role (bypasses RLS); grant execute to API roles as well.
grant execute on function match_document_chunks_hybrid(
  text, text, vector, user_role, integer, integer, double precision, double precision
) to anon, authenticated, service_role;

grant execute on function match_semantic_cache(text, vector, user_role, double precision)
  to anon, authenticated, service_role;
