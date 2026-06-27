-- Fix semantic search function name and type mismatches
-- document_embeddings.file_id is TEXT, not UUID

DROP FUNCTION IF EXISTS match_document_chunks;
DROP FUNCTION IF EXISTS search_similar_chunks;

CREATE OR REPLACE FUNCTION search_similar_chunks (
  query_embedding vector(384),
  match_file_id text,
  match_count int default 5
)
returns table (
  id text,
  file_id text,
  chunk_text text,
  chunk_index int,
  similarity float
)
language sql
as $$
  select
    id,
    file_id,
    chunk_text,
    chunk_index,
    1 - (embedding <=> query_embedding) as similarity
  from document_embeddings
  where file_id = match_file_id
  order by embedding <=> query_embedding
  limit match_count;
$$;

-- Add comment for documentation
COMMENT ON FUNCTION search_similar_chunks IS 'Semantic search function for finding most similar document chunks using vector similarity';
