-- Redefines get_embedded_file_ids (see 20261005_get_embedded_file_ids.sql).
--
-- v1 answered "does this file have ANY embeddings?" — but 17 files had partial
-- embeddings (their job died mid-file on an Azure 429, e.g. 10 of 1695 chunks)
-- and "has ≥1 row" hid them from the cron forever: retrieval silently only
-- searched the embedded prefix of those documents.
--
-- v2 answers "is this file FULLY embedded?": row count must reach the total
-- chunks of the file's most recent embedding job. Files with rows but no job
-- record (legacy data, pre-job-tracking) are treated as complete so the cron
-- never re-embeds the whole library. Files whose rows fall short are returned
-- to the caller as "needing embedding"; reindexFileEmbeddings deletes their
-- rows (deterministic chunk ids would otherwise collide) and re-embeds.

create or replace function public.get_embedded_file_ids(p_file_ids text[])
returns setof text
language sql
stable
as $$
  with latest_jobs as (
    select distinct on (file_id) file_id, total_chunks
    from embedding_jobs
    where file_id = any(p_file_ids)
    order by file_id, created_at desc
  ),
  counts as (
    select file_id, count(*) as row_count
    from document_embeddings
    where file_id = any(p_file_ids)
    group by file_id
  )
  select c.file_id
  from counts c
  left join latest_jobs lj on lj.file_id = c.file_id
  where lj.total_chunks is null
     or c.row_count >= lj.total_chunks;
$$;

grant execute on function public.get_embedded_file_ids(text[]) to service_role;
