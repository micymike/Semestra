-- File Extraction Service Database Schema (CORRECTED)
-- Run this in your Supabase SQL editor

-- Enable the vector extension for embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- Drop existing tables if they exist (in case of previous failed attempts)
DROP TABLE IF EXISTS file_embeddings CASCADE;
DROP TABLE IF EXISTS embedding_jobs CASCADE;

-- Create file_embeddings table with correct UUID type
CREATE TABLE file_embeddings (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  unit_id UUID NOT NULL,
  chunk_text TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  embedding VECTOR(384), -- sentence-transformers/all-MiniLM-L6-v2 dimensions
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Foreign key constraints
  CONSTRAINT fk_file_embeddings_file_id FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
  CONSTRAINT fk_file_embeddings_unit_id FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE CASCADE
);

-- Create embedding_jobs table for tracking processing status
CREATE TABLE embedding_jobs (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  total_chunks INTEGER NOT NULL DEFAULT 0,
  processed_chunks INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Foreign key constraint
  CONSTRAINT fk_embedding_jobs_file_id FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
);

-- Add extracted_text column to files table if it doesn't exist
ALTER TABLE files 
ADD COLUMN IF NOT EXISTS extracted_text TEXT;

-- Create indexes for better performance
CREATE INDEX idx_file_embeddings_file_id ON file_embeddings(file_id);
CREATE INDEX idx_file_embeddings_unit_id ON file_embeddings(unit_id);
CREATE INDEX idx_file_embeddings_chunk_index ON file_embeddings(chunk_index);
CREATE INDEX idx_embedding_jobs_file_id ON embedding_jobs(file_id);
CREATE INDEX idx_embedding_jobs_status ON embedding_jobs(status);

-- Create vector similarity search index (HNSW for better performance)
CREATE INDEX idx_file_embeddings_vector 
ON file_embeddings USING hnsw (embedding vector_cosine_ops);

-- Create function for semantic search
CREATE OR REPLACE FUNCTION search_similar_content(
  query_embedding VECTOR(384),
  unit_id_filter UUID DEFAULT NULL,
  similarity_threshold FLOAT DEFAULT 0.7,
  max_results INTEGER DEFAULT 10
)
RETURNS TABLE (
  file_id TEXT,
  chunk_text TEXT,
  chunk_index INTEGER,
  similarity FLOAT,
  file_title TEXT,
  file_url TEXT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    fe.file_id,
    fe.chunk_text,
    fe.chunk_index,
    (1 - (fe.embedding <=> query_embedding)) AS similarity,
    f.title AS file_title,
    f.file_url
  FROM file_embeddings fe
  JOIN files f ON fe.file_id = f.id
  WHERE 
    (unit_id_filter IS NULL OR fe.unit_id = unit_id_filter)
    AND (1 - (fe.embedding <=> query_embedding)) >= similarity_threshold
  ORDER BY fe.embedding <=> query_embedding
  LIMIT max_results;
END;
$$ LANGUAGE plpgsql;

-- RLS Policies
ALTER TABLE file_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE embedding_jobs ENABLE ROW LEVEL SECURITY;

-- Policy for service role to manage embeddings
CREATE POLICY "Service role can manage file embeddings" ON file_embeddings
  FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- Policy for service role to manage embedding jobs
CREATE POLICY "Service role can manage embedding jobs" ON embedding_jobs
  FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- Policy for users to read embeddings for their enrolled units
CREATE POLICY "Users can read file embeddings for their units" ON file_embeddings
  FOR SELECT USING (
    unit_id IN (
      SELECT u.id 
      FROM units u
      JOIN courses c ON u.course_id = c.id
      JOIN enrollments e ON c.id = e.course_id
      WHERE e.user_id = auth.uid()
    )
  );

-- Policy for users to read embedding jobs for their files
CREATE POLICY "Users can read embedding jobs for their files" ON embedding_jobs
  FOR SELECT USING (
    file_id IN (
      SELECT f.id 
      FROM files f
      JOIN units u ON f.unit_id = u.id
      JOIN courses c ON u.course_id = c.id
      JOIN enrollments e ON c.id = e.course_id
      WHERE e.user_id = auth.uid()
    )
  );

-- Create trigger to update embedding_jobs.updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_embedding_jobs_updated_at
  BEFORE UPDATE ON embedding_jobs
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Verify the setup
SELECT 'file_embeddings table created successfully' as status
WHERE EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'file_embeddings');

SELECT 'embedding_jobs table created successfully' as status
WHERE EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'embedding_jobs');

COMMENT ON TABLE file_embeddings IS 'Stores text chunks and their vector embeddings for semantic search';
COMMENT ON TABLE embedding_jobs IS 'Tracks the progress of embedding generation jobs';
COMMENT ON FUNCTION search_similar_content IS 'Performs semantic search using vector similarity';