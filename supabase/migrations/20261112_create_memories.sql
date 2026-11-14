-- MemorieS: durable per-user memory (write_memory tool backing store).
-- DRAFT — REVIEW BEFORE APPLY. Not applied to production by the drafting agent.
--
-- Replaces the single 1200-char student.memory textarea (ai_user_memory) with
-- one deduplicated line-fact per row. Server-side only: NestJS queries with
-- the service key + explicit user_id filters; RLS below is the backstop for
-- any direct Supabase access (user_id = auth.uid()).
--
-- pgvector note: self-hosted Supabase at db.semestra.co.ke must have the
-- vector extension available. study_documents.sql already creates it
-- (`create extension if not exists vector`), so this is idempotent — without
-- the extension the CREATE TABLE would fail on vector(384). Check with:
--   select * from pg_extension where extname = 'vector';
--
-- DIMENSIONS NOTE: research suggested vector(1536). The live pipeline is
-- 384-dim (EmbeddingService hardcodes dimensions=384; study_documents.sql and
-- document_embeddings are all vector(384)). Shipping 1536 would make every
-- near-dup insert fail (384-dim literal into a 1536 column) until the
-- embedding call path is changed, so 384 is used throughout. Flip both this
-- file and memories.service.ts (EMBEDDING_DIMENSIONS) to 1536 together if
-- product wants full-dim vectors for memories.
create extension if not exists vector;

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,

  -- One durable line-fact, capped at 280 chars (fits the STUDENT MEMORY block).
  text text not null check (char_length(text) >= 1 and char_length(text) <= 280),

  -- pref=how-to-behave, fact=stable fact, goal=working-toward, context=background
  kind text not null default 'fact'
    check (kind in ('pref', 'fact', 'goal', 'context')),

  -- sha256(normalize(text)) where normalize = trim/collapse/lowercase.
  -- partial unique below enforces exact dedupe among live rows.
  hash text not null check (char_length(hash) = 64),

  -- Reused for near-duplicate (cosine > 0.92) merges. NULL when the
  -- embedding provider was unavailable — the row still persists.
  embedding vector(384),

  -- Provenance for audit/debug. No FK: conversation ids come from the
  -- client/agent and may predate ai_conversations rows.
  source_conversation_id uuid,

  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Soft delete: rows stay for audit + dedupe history, invisible to list/export.
  deleted_at timestamptz
);

-- Exact dedupe: one live row per (user, hash). Deleted rows re-open the slot.
create unique index if not exists uniq_memories_user_hash_live
  on public.memories (user_id, hash) where deleted_at is null;

create index if not exists idx_memories_user_created
  on public.memories (user_id, created_at desc) where deleted_at is null;

-- Cosine neighbours for near-dup detection (requires pgvector >= 0.5).
create index if not exists idx_memories_embedding_hnsw
  on public.memories using hnsw (embedding vector_cosine_ops)
  where embedding is not null and deleted_at is null;

-- updated_at maintenance (no cross-table side effects, unlike Zidia triggers).
create or replace function public.memories_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_memories_set_updated_at on public.memories;
create trigger trg_memories_set_updated_at
  before update on public.memories
  for each row execute function public.memories_set_updated_at();

alter table public.memories enable row level security;

drop policy if exists "memories_own_select" on public.memories;
create policy "memories_own_select" on public.memories
  for select using (auth.uid() = user_id);
drop policy if exists "memories_own_insert" on public.memories;
create policy "memories_own_insert" on public.memories
  for insert with check (auth.uid() = user_id);
drop policy if exists "memories_own_update" on public.memories;
create policy "memories_own_update" on public.memories
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "memories_own_delete" on public.memories;
create policy "memories_own_delete" on public.memories
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Quota: one 200 MB cap covering documents + embeddings + memories.
-- files.file_size covers vault uploads; study_documents.char_count is the
-- byte estimate for study docs; vectors are counted at 384*4 = 1536 bytes
-- each (float32); chunk text + memory text at octet_length. Embeddings are
-- attributed via files.uploader_id since document_embeddings has no user_id.
-- ---------------------------------------------------------------------------

create or replace function public.quota_breakdown(p_user_id uuid)
returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'files_bytes', coalesce((
      select sum(file_size) from public.files where uploader_id = p_user_id
    ), 0),
    'study_documents_bytes', coalesce((
      select sum(char_count) from public.study_documents where user_id = p_user_id
    ), 0) + coalesce((
      select count(*) * 1536 + sum(octet_length(content))
      from public.study_document_chunks where user_id = p_user_id
    ), 0),
    'embeddings_bytes', coalesce((
      select count(*) * 1536 + sum(octet_length(chunk_text))
      from public.document_embeddings
      where file_id in (select id from public.files where uploader_id = p_user_id)
    ), 0),
    'memories_bytes', coalesce((
      select sum(octet_length(text) + case when embedding is null then 0 else 1536 end)
      from public.memories where user_id = p_user_id and deleted_at is null
    ), 0)
  );
$$;

create or replace function public.quota_bytes(p_user_id uuid)
returns bigint
language sql stable
as $$
  select
    coalesce((select sum(file_size) from public.files where uploader_id = p_user_id), 0)::bigint
    + coalesce((select sum(char_count) from public.study_documents where user_id = p_user_id), 0)::bigint
    + coalesce((select count(*) * 1536 + sum(octet_length(content))
        from public.study_document_chunks where user_id = p_user_id), 0)::bigint
    + coalesce((select count(*) * 1536 + sum(octet_length(chunk_text))
        from public.document_embeddings
        where file_id in (select id from public.files where uploader_id = p_user_id)), 0)::bigint
    + coalesce((select sum(octet_length(text) + case when embedding is null then 0 else 1536 end)
        from public.memories where user_id = p_user_id and deleted_at is null), 0)::bigint;
$$;

grant execute on function public.quota_breakdown(uuid) to authenticated, service_role;
grant execute on function public.quota_bytes(uuid) to authenticated, service_role;

-- Nearest live memory within user's own rows — the >0.92 merge target.
create or replace function public.match_memories(
  p_user_id uuid,
  p_query_embedding vector(384),
  p_match_count integer default 1,
  p_min_similarity float default 0.92
)
returns table (id uuid, text text, version integer, similarity float)
language sql stable
as $$
  select m.id, m.text, m.version, 1 - (m.embedding <=> p_query_embedding) as similarity
  from public.memories m
  where m.user_id = p_user_id
    and m.deleted_at is null
    and m.embedding is not null
    and 1 - (m.embedding <=> p_query_embedding) > p_min_similarity
  order by m.embedding <=> p_query_embedding
  limit p_match_count;
$$;

grant execute on function public.match_memories(uuid, vector, integer, float) to authenticated, service_role;
