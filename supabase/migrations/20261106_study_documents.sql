-- Study Documents (chat with your documents): user-private library + chunks.
-- Embeddings are 384-dim (Azure text-embedding-3-small with dimensions=384),
-- matching the existing EmbeddingService output.
create extension if not exists vector;

create table if not exists public.study_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null,
  char_count integer not null default 0,
  chunk_count integer not null default 0,
  processed_chunks integer not null default 0,
  status text not null default 'processing',
  created_at timestamptz not null default now()
);

create table if not exists public.study_document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.study_documents(id) on delete cascade,
  user_id uuid not null,
  chunk_index integer not null,
  content text not null,
  embedding vector(384) not null
);
create index if not exists idx_study_chunks_doc on public.study_document_chunks(document_id);

alter table public.study_documents enable row level security;
alter table public.study_document_chunks enable row level security;

drop policy if exists "study_docs_own_select" on public.study_documents;
create policy "study_docs_own_select" on public.study_documents
  for select using (auth.uid() = user_id);
drop policy if exists "study_docs_own_write" on public.study_documents;
create policy "study_docs_own_write" on public.study_documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "study_chunks_own_select" on public.study_document_chunks;
create policy "study_chunks_own_select" on public.study_document_chunks
  for select using (auth.uid() = user_id);
drop policy if exists "study_chunks_own_write" on public.study_document_chunks;
create policy "study_chunks_own_write" on public.study_document_chunks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.match_study_chunks(
  p_user_id uuid,
  p_document_id uuid,
  p_query_embedding vector(384),
  p_match_count integer
)
returns table (chunk_index integer, content text, similarity float)
language sql stable
as $$
  select
    c.chunk_index,
    c.content,
    1 - (c.embedding <=> p_query_embedding) as similarity
  from public.study_document_chunks c
  where c.user_id = p_user_id
    and c.document_id = p_document_id
    and 1 - (c.embedding <=> p_query_embedding) > 0.3
  order by c.embedding <=> p_query_embedding
  limit p_match_count;
$$;

grant execute on function public.match_study_chunks(uuid, uuid, vector, integer) to authenticated, service_role;
