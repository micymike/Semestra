-- Convert document_embeddings.embedding from TEXT (JSON string) to vector(384)
-- This enables the search_similar_chunks RPC function to work with the <=> operator

-- Step 1: Add a temporary vector column
ALTER TABLE document_embeddings ADD COLUMN embedding_vec vector(384);

-- Step 2: Migrate existing JSON string embeddings to the vector column
UPDATE document_embeddings
SET embedding_vec = (embedding::text)::vector(384)
WHERE embedding IS NOT NULL AND embedding != '';

-- Step 3: Drop the old text column and rename the new one
ALTER TABLE document_embeddings DROP COLUMN embedding;
ALTER TABLE document_embeddings RENAME COLUMN embedding_vec TO embedding;

-- Step 4: Create an index for faster similarity search
CREATE INDEX IF NOT EXISTS idx_document_embeddings_embedding
  ON document_embeddings USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

-- Step 5: Set NOT NULL on the column
ALTER TABLE document_embeddings ALTER COLUMN embedding SET NOT NULL;
