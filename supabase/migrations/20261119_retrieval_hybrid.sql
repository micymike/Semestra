-- Phase 1 hybrid retrieval substrate (ported pattern: sp-ai-assistant hybrid
-- retriever — vector cosine + Postgres FTS + trigram, fused + thresholded).
--
-- document_embeddings.embedding (pgvector, 384d) already exists and is fully
-- populated; the old backend searchSimilarEmbeddings was a stub that always
-- returned [], so NOTHING ever read these vectors. These indexes make the
-- keyword + fuzzy legs servable; the vector leg needs no index at this
-- corpus size (~27k chunks — exact search is milliseconds).
--
-- Additive only: no column drops, no backfill jobs, safe to apply live.

-- Full-text leg: generated tsvector over chunk text + GIN index.
ALTER TABLE document_embeddings
  ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (to_tsvector('english', COALESCE(chunk_text, ''))) STORED;

CREATE INDEX IF NOT EXISTS document_embeddings_search_vector_idx
  ON document_embeddings USING gin (search_vector);

-- Fuzzy leg: trigram similarity over chunk text (typo tolerance, e.g.
-- "epsilon" vs "epsillon", Swahili/Sheng-adjacent spellings).
CREATE INDEX IF NOT EXISTS document_embeddings_chunk_text_trgm_idx
  ON document_embeddings USING gin (chunk_text gin_trgm_ops);
