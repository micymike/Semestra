-- Persistent AI tutor reference attachments ( NotebookLM-style ):
-- a doc the student attaches rides along with EVERY message in the
-- conversation, survives reloads and device switches, and is queried
-- with hybrid retrieval (cosine + BM25 + LLM rerank) instead of being
-- stuffed into the prompt.

create table if not exists ai_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  conversation_id uuid references ai_conversations(id) on delete cascade,
  name text not null,
  char_count integer not null default 0,
  chunk_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists ai_attachment_chunks (
  id uuid primary key default gen_random_uuid(),
  attachment_id uuid not null references ai_attachments(id) on delete cascade,
  chunk_index integer not null,
  chunk_text text not null,
  embedding double precision[] not null,
  unique (attachment_id, chunk_index)
);

create index if not exists idx_ai_attachment_chunks_attachment
  on ai_attachment_chunks (attachment_id);
create index if not exists idx_ai_attachments_conversation
  on ai_attachments (conversation_id);

alter table ai_attachments enable row level security;
alter table ai_attachment_chunks enable row level security;

drop policy if exists "ai_attachments_select_own" on ai_attachments;
create policy "ai_attachments_select_own" on ai_attachments
  for select using (auth.uid() = user_id);

drop policy if exists "ai_attachments_insert_own" on ai_attachments;
create policy "ai_attachments_insert_own" on ai_attachments
  for insert with check (auth.uid() = user_id);

drop policy if exists "ai_attachments_update_own" on ai_attachments;
create policy "ai_attachments_update_own" on ai_attachments
  for update using (auth.uid() = user_id);

drop policy if exists "ai_attachments_delete_own" on ai_attachments;
create policy "ai_attachments_delete_own" on ai_attachments
  for delete using (auth.uid() = user_id);

drop policy if exists "ai_attachment_chunks_select_own" on ai_attachment_chunks;
create policy "ai_attachment_chunks_select_own" on ai_attachment_chunks
  for select using (
    exists (
      select 1 from ai_attachments a
      where a.id = attachment_id and a.user_id = auth.uid()
    )
  );