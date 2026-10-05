-- Fix for getFilesNeedingEmbedding() in backend/src/supabase/supabase.service.ts
--
-- The old implementation queried document_embeddings with
--   .select('file_id').in('file_id', [<all file ids>])
-- which fails in three ways at scale:
--   1. The URL grows with the file count (~5.4KB at 130 files) and the
--      response headers echo it back (Content-Location) -> >4KB response
--      headers -> nginx "upstream sent too big header" (HTTP 502).
--   2. PostgREST caps responses at 1000 rows, so the "already embedded"
--      skip set was silently truncated (~12 files instead of ~138).
--   3. The caller swallowed query errors (const { data } = ...), so any
--      failure looked like "0 files already embedded" and the cron
--      re-processed the same 10 oldest files forever, never reaching
--      files that genuinely needed embeddings.
--
-- This RPC takes the id list in the POST body (no URL/header growth)
-- and returns at most one row per distinct file id (<=1000 rows).

create or replace function public.get_embedded_file_ids(p_file_ids text[])
returns setof text
language sql
stable
as $$
  select distinct file_id
  from public.document_embeddings
  where file_id = any(p_file_ids)
$$;

grant execute on function public.get_embedded_file_ids(text[]) to service_role;
