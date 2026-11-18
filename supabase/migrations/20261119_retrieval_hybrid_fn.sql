-- Hybrid retrieval pools (ported pattern: sp-ai-assistant hybrid retriever).
--
-- Three candidate sets per query, fused + thresholded in the backend
-- (backend/src/embedding/embedding.service.ts), mirroring the 0.55 / 0.35 /
-- 0.10 cosine / FTS / trigram blend and the evidence-gate threshold:
--   1. vector   — cosine similarity over document_chunks.embedding
--   2. keyword  — ts_rank_cd over search_vector (websearch syntax)
--   3. trigram  — pg_trgm similarity over chunk_text (typo tolerance)
--
-- Scoping lives in the query (uploader_id + optional unit_id), NOT in RLS:
-- callers use the service_role client and pass the authenticated user id.
-- Additive only; safe to apply live.

CREATE OR REPLACE FUNCTION hybrid_search_chunks(
  query_vec text,
  query_text text,
  uid uuid,
  unit_filter uuid,
  v_top integer,
  k_top integer,
  t_top integer
)
RETURNS TABLE (
  pool text,
  chunk_id text,
  file_id text,
  title text,
  content text,
  chunk_index integer,
  vec_score double precision,
  kw_score double precision,
  tg_score double precision
)
LANGUAGE sql
STABLE
AS $$
  -- 1. Vector pool: cosine similarity (pgvector cosine distance).
  (SELECT
    'vector'::text AS pool,
    de.id, de.file_id, f.title, de.chunk_text, de.chunk_index,
    (1 - (de.embedding <=> query_vec::vector))::double precision,
    NULL::double precision,
    NULL::double precision
  FROM document_embeddings de
  JOIN files f ON f.id::text = de.file_id
  WHERE f.uploader_id = uid
    AND de.embedding IS NOT NULL
    AND (unit_filter IS NULL OR f.unit_id = unit_filter)
  ORDER BY de.embedding <=> query_vec::vector
  LIMIT v_top)
  UNION ALL
  (SELECT
    'keyword'::text AS pool,
    de.id, de.file_id, f.title, de.chunk_text, de.chunk_index,
    NULL::double precision,
    ts_rank_cd(de.search_vector, websearch_to_tsquery('english', query_text))::double precision,
    NULL::double precision
  FROM document_embeddings de
  JOIN files f ON f.id::text = de.file_id
  WHERE f.uploader_id = uid
    AND (unit_filter IS NULL OR f.unit_id = unit_filter)
    AND de.search_vector @@ websearch_to_tsquery('english', query_text)
  ORDER BY ts_rank_cd(de.search_vector, websearch_to_tsquery('english', query_text)) DESC
  LIMIT k_top)
  UNION ALL
  (SELECT
    'trigram'::text AS pool,
    de.id, de.file_id, f.title, de.chunk_text, de.chunk_index,
    NULL::double precision,
    NULL::double precision,
    similarity(de.chunk_text, query_text)::double precision
  FROM document_embeddings de
  JOIN files f ON f.id::text = de.file_id
  WHERE f.uploader_id = uid
    AND (unit_filter IS NULL OR f.unit_id = unit_filter)
  ORDER BY de.chunk_text <-> query_text
  LIMIT t_top);
$$;
