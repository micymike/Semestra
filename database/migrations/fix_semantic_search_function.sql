-- Fix semantic search function name
-- The function should be named search_similar_chunks instead of match_document_chunks

DROP FUNCTION IF EXISTS match_document_chunks;

CREATE OR REPLACE FUNCTION search_similar_chunks (
  query_embedding vector(384),
  match_file_id uuid,
  match_count int default 5
)
returns table (
  id uuid,
  file_id uuid,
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
