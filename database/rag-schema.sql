-- RAG Schema and Vector Storage Setup
-- Adds pgvector support and embedding job tracking

-- Enable pgvector extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "vector";

-- Add embedding job tracking table
CREATE TABLE IF NOT EXISTS embedding_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    file_id UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    total_chunks INTEGER DEFAULT 0,
    processed_chunks INTEGER DEFAULT 0,
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add unique constraint for embedding jobs
CREATE UNIQUE INDEX IF NOT EXISTS embedding_jobs_file_id_unique ON embedding_jobs(file_id);

-- Add indexes for embedding jobs
CREATE INDEX IF NOT EXISTS embedding_jobs_unit_id ON embedding_jobs(unit_id);
CREATE INDEX IF NOT EXISTS embedding_jobs_status ON embedding_jobs(status);
CREATE INDEX IF NOT EXISTS embedding_jobs_created_at ON embedding_jobs(created_at DESC);

-- Update document_embeddings table with better indexes
CREATE INDEX IF NOT EXISTS document_embeddings_unit_id_file_id ON document_embeddings(unit_id, file_id);
CREATE INDEX IF NOT EXISTS document_embeddings_chunk_index ON document_embeddings(file_id, chunk_index);

-- Create vector similarity search index (IVFFlat for large datasets)
CREATE INDEX IF NOT EXISTS document_embeddings_embedding_cosine_idx 
ON document_embeddings 
USING ivfflat (embedding vector_cosine_ops) 
WITH (lists = 100);

-- Function to update embedding job timestamp
CREATE OR REPLACE FUNCTION update_embedding_job_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to embedding_jobs
DROP TRIGGER IF EXISTS update_embedding_job_updated_at_trigger ON embedding_jobs;
CREATE TRIGGER update_embedding_job_updated_at_trigger
    BEFORE UPDATE ON embedding_jobs
    FOR EACH ROW EXECUTE FUNCTION update_embedding_job_updated_at();

-- Function for efficient vector similarity search
CREATE OR REPLACE FUNCTION search_similar_chunks(
    query_vector VECTOR(1536),
    target_unit_id UUID,
    similarity_threshold REAL DEFAULT 0.7,
    max_results INTEGER DEFAULT 10
)
RETURNS TABLE(
    chunk_text TEXT,
    file_id UUID,
    chunk_index INTEGER,
    file_title TEXT,
    similarity REAL,
    embedding_id UUID
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        de.chunk_text,
        de.file_id,
        de.chunk_index,
        f.title as file_title,
        1 - (de.embedding <=> query_vector) as similarity,
        de.id as embedding_id
    FROM document_embeddings de
    JOIN files f ON de.file_id = f.id
    WHERE de.unit_id = target_unit_id
    AND 1 - (de.embedding <=> query_vector) >= similarity_threshold
    ORDER BY similarity DESC
    LIMIT max_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function for hybrid search (vector + keyword)
CREATE OR REPLACE FUNCTION hybrid_search(
    query_text TEXT,
    query_vector VECTOR(1536),
    target_unit_id UUID,
    keyword_weight REAL DEFAULT 0.3,
    vector_weight REAL DEFAULT 0.7,
    max_results INTEGER DEFAULT 10
)
RETURNS TABLE(
    chunk_text TEXT,
    file_id UUID,
    chunk_index INTEGER,
    file_title TEXT,
    combined_score REAL,
    vector_similarity REAL,
    keyword_score REAL
) AS $$
BEGIN
    RETURN QUERY
    WITH vector_results AS (
        SELECT 
            de.chunk_text,
            de.file_id,
            de.chunk_index,
            f.title as file_title,
            1 - (de.embedding <=> query_vector) as vector_similarity
        FROM document_embeddings de
        JOIN files f ON de.file_id = f.id
        WHERE de.unit_id = target_unit_id
        AND 1 - (de.embedding <=> query_vector) > 0.5
        ORDER BY vector_similarity DESC
        LIMIT max_results * 2
    ),
    keyword_results AS (
        SELECT 
            de.chunk_text,
            de.file_id,
            de.chunk_index,
            f.title as file_title,
            CASE 
                WHEN de.chunk_text ILIKE '%' || query_text || '%' THEN 1.0
                WHEN de.chunk_text ILIKE '%' || query_text OR query_text || '%' THEN 0.8
                WHEN query_text = ANY(string_to_array(lower(de.chunk_text), ' ')) THEN 0.6
                ELSE 0.3
            END as keyword_score
        FROM document_embeddings de
        JOIN files f ON de.file_id = f.id
        WHERE de.unit_id = target_unit_id
        AND (
            de.chunk_text ILIKE '%' || query_text || '%' OR
            query_text = ANY(string_to_array(lower(de.chunk_text), ' '))
        )
    )
    SELECT 
        COALESCE(vr.chunk_text, kr.chunk_text) as chunk_text,
        COALESCE(vr.file_id, kr.file_id) as file_id,
        COALESCE(vr.chunk_index, kr.chunk_index) as chunk_index,
        COALESCE(vr.file_title, kr.file_title) as file_title,
        COALESCE(vr.vector_similarity, 0) * vector_weight + 
        COALESCE(kr.keyword_score, 0) * keyword_weight as combined_score,
        COALESCE(vr.vector_similarity, 0) as vector_similarity,
        COALESCE(kr.keyword_score, 0) as keyword_score
    FROM vector_results vr
    FULL OUTER JOIN keyword_results kr ON (
        vr.file_id = kr.file_id AND 
        vr.chunk_index = kr.chunk_index
    )
    ORDER BY combined_score DESC
    LIMIT max_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get embedding statistics
CREATE OR REPLACE FUNCTION get_embedding_statistics(target_unit_id UUID)
RETURNS TABLE(
    total_files BIGINT,
    total_chunks BIGINT,
    avg_chunk_size REAL,
    total_embeddings BIGINT,
    storage_size_mb REAL,
    last_processed TIMESTAMP WITH TIME ZONE,
    processing_jobs INTEGER
) AS $$
BEGIN
    RETURN QUERY
    WITH file_stats AS (
        SELECT 
            COUNT(DISTINCT de.file_id) as total_files,
            COUNT(*) as total_chunks,
            AVG(LENGTH(de.chunk_text)) as avg_chunk_size,
            MAX(de.created_at) as last_processed
        FROM document_embeddings de
        WHERE de.unit_id = target_unit_id
    ),
    job_stats AS (
        SELECT 
            COUNT(*) as processing_jobs
        FROM embedding_jobs ej
        WHERE ej.unit_id = target_unit_id
        AND ej.status = 'processing'
    ),
    storage_stats AS (
        SELECT 
            pg_size_pretty(pg_total_relation_size('document_embeddings')) as storage_size,
            pg_total_relation_size('document_embeddings') as storage_bytes
    )
    SELECT 
        fs.total_files,
        fs.total_chunks,
        fs.avg_chunk_size,
        fs.total_chunks as total_embeddings,
        ss.storage_bytes / (1024.0 * 1024.0) as storage_size_mb,
        fs.last_processed,
        js.processing_jobs
    FROM file_stats fs
    CROSS JOIN job_stats js
    CROSS JOIN storage_stats ss;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to cleanup old embeddings
CREATE OR REPLACE FUNCTION cleanup_old_embeddings(
    target_unit_id UUID,
    days_old INTEGER DEFAULT 365
)
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM document_embeddings 
    WHERE unit_id = target_unit_id 
    AND created_at < NOW() - INTERVAL '1 day' * days_old
    AND file_id NOT IN (
        SELECT DISTINCT file_id FROM document_embeddings 
        WHERE unit_id = target_unit_id 
        AND created_at >= NOW() - INTERVAL '1 day' * days_old
    );
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to reindex embeddings for better performance
CREATE OR REPLACE FUNCTION reindex_embeddings(target_unit_id UUID)
RETURNS VOID AS $$
BEGIN
    -- Reindex the vector index for the specific unit
    REINDEX INDEX document_embeddings_embedding_cosine_idx;
    
    -- Update table statistics
    ANALYZE document_embeddings;
    
    -- Log the reindex operation
    INSERT INTO audit_logs (action, table_name, new_values)
    VALUES ('REINDEX', 'document_embeddings', jsonb_build_object('unit_id', target_unit_id));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Row Level Security for embedding_jobs
ALTER TABLE embedding_jobs ENABLE ROW LEVEL SECURITY;

-- RLS policies for embedding_jobs
CREATE POLICY "Users can view their unit embedding jobs" ON embedding_jobs
    FOR SELECT USING (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid()
        )
    );

CREATE POLICY "System can create embedding jobs" ON embedding_jobs
    FOR INSERT WITH CHECK (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid()
        )
    );

CREATE POLICY "System can update embedding jobs" ON embedding_jobs
    FOR UPDATE USING (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid()
        )
    );

-- Grant permissions
GRANT EXECUTE ON FUNCTION search_similar_chunks TO authenticated;
GRANT EXECUTE ON FUNCTION hybrid_search TO authenticated;
GRANT EXECUTE ON FUNCTION get_embedding_statistics TO authenticated;
GRANT EXECUTE ON FUNCTION cleanup_old_embeddings TO authenticated;
GRANT EXECUTE ON FUNCTION reindex_embeddings TO authenticated;

-- Add comments for documentation
COMMENT ON TABLE embedding_jobs IS 'Tracks the progress of document embedding generation jobs';
COMMENT ON COLUMN embedding_jobs.status IS 'Job status: pending, processing, completed, failed';
COMMENT ON COLUMN embedding_jobs.total_chunks IS 'Total number of chunks to process';
COMMENT ON COLUMN embedding_jobs.processed_chunks IS 'Number of chunks successfully processed';

COMMENT ON FUNCTION search_similar_chunks IS 'Performs vector similarity search on document embeddings';
COMMENT ON FUNCTION hybrid_search IS 'Combines vector similarity with keyword matching for better results';
COMMENT ON FUNCTION get_embedding_statistics IS 'Returns comprehensive statistics about embeddings for a unit';

-- Create view for embedding job monitoring
CREATE OR REPLACE VIEW embedding_job_status AS
SELECT 
    ej.id,
    ej.file_id,
    ej.unit_id,
    ej.status,
    ej.total_chunks,
    ej.processed_chunks,
    CASE 
        WHEN ej.total_chunks = 0 THEN 0
        ELSE ROUND((ej.processed_chunks::NUMERIC / ej.total_chunks::NUMERIC) * 100, 2)
    END as progress_percentage,
    ej.error,
    ej.created_at,
    ej.updated_at,
    f.title as file_title,
    u.name as unit_name
FROM embedding_jobs ej
JOIN files f ON ej.file_id = f.id
JOIN units u ON ej.unit_id = u.id;

-- Grant access to the view
GRANT SELECT ON embedding_job_status TO authenticated;

COMMENT ON VIEW embedding_job_status IS 'Monitor embedding job progress with file and unit context';
