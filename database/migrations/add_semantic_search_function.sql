-- Add semantic search function for document chunks
-- This enables efficient RAG (Retrieval Augmented Generation)

create or replace function match_document_chunks (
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

-- Create index for faster similarity search
CREATE INDEX IF NOT EXISTS idx_document_embeddings_file_id ON document_embeddings(file_id);

-- Create index for embedding similarity search (if not exists)
-- Note: This requires pgvector extension to be installed
-- CREATE INDEX IF NOT EXISTS idx_document_embeddings_embedding ON document_embeddings USING ivfflat (embedding vector_cosine_ops);

-- Add comment for documentation
COMMENT ON FUNCTION match_document_chunks IS 'Semantic search function for finding most similar document chunks using vector similarity';
