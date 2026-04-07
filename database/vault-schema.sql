-- Semestra Vault (Files) Schema
-- Part of Course Channel Integration

-- Enable pgvector extension for AI search
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    uploader_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    file_url TEXT NOT NULL,
    file_type TEXT NOT NULL,
    file_size BIGINT DEFAULT 0,
    category TEXT CHECK (category IN ('NOTES', 'CATS', 'ASSIGNMENTS', 'PAST_PAPERS', 'REFERENCES', 'EXAM', 'OTHER')),
    tags TEXT[] DEFAULT '{}',
    public_id TEXT, -- Cloudinary public_id
    processing_status TEXT DEFAULT 'pending' CHECK (processing_status IN ('pending', 'processing', 'completed', 'failed')),
    is_starred BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- AI Embedding Jobs
CREATE TABLE IF NOT EXISTS embedding_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    file_id TEXT REFERENCES files(id) ON DELETE CASCADE,
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    total_chunks INTEGER DEFAULT 0,
    processed_chunks INTEGER DEFAULT 0,
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Vector Embeddings for AI
CREATE TABLE IF NOT EXISTS document_embeddings (
    id TEXT PRIMARY KEY,
    file_id TEXT NOT NULL,
    unit_id UUID NOT NULL,
    chunk_text TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    embedding TEXT, -- JSON string for embeddings (nullable for now)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_files_unit_id ON files(unit_id);
CREATE INDEX IF NOT EXISTS idx_files_category ON files(category);
CREATE INDEX IF NOT EXISTS idx_files_uploader_id ON files(uploader_id);
CREATE INDEX IF NOT EXISTS idx_document_embeddings_file_id ON document_embeddings(file_id);
CREATE INDEX IF NOT EXISTS idx_document_embeddings_unit_id ON document_embeddings(unit_id);

-- RLS Policies
ALTER TABLE files ENABLE ROW LEVEL SECURITY;
ALTER TABLE embedding_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_embeddings ENABLE ROW LEVEL SECURITY;

-- Users can view files for their enrolled courses
CREATE POLICY "Users can view course files" ON files
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = files.course_id
        )
    );

-- Class Reps can manage files for their courses
CREATE POLICY "Class Reps can manage files" ON files
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = files.course_id 
            AND e.role IN ('class_rep', 'lecturer')
        )
    );

-- Embeddings RLS
CREATE POLICY "Users can view course embeddings" ON document_embeddings
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = (SELECT course_id FROM units WHERE id = document_embeddings.unit_id)
        )
    );

-- Allow anon/authenticated to read embeddings (for AI context)
CREATE POLICY "Anyone can read document embeddings" ON document_embeddings
    FOR SELECT USING (
        auth.role() IN ('authenticated', 'anon', 'service_role')
    );

-- Allow service role to insert embeddings
CREATE POLICY "Service can insert document embeddings" ON document_embeddings
    FOR INSERT WITH CHECK (
        auth.role() = 'service_role'
    );

-- Embedding Jobs RLS
-- Allow all roles to read embedding jobs
CREATE POLICY "Anyone can read embedding jobs" ON embedding_jobs
    FOR SELECT USING (
        auth.role() IN ('authenticated', 'anon', 'service_role')
    );

-- Allow authenticated and service role to insert
CREATE POLICY "Users can create embedding jobs" ON embedding_jobs
    FOR INSERT WITH CHECK (
        auth.role() IN ('authenticated', 'service_role')
    );

-- Allow service role to update/delete
CREATE POLICY "Service can manage embedding jobs" ON embedding_jobs
    FOR ALL USING (
        auth.role() = 'service_role'
    );

-- Public users join for display names (matching ChannelService fix)
ALTER TABLE files
ADD CONSTRAINT files_uploader_id_public_fkey
FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE CASCADE;
