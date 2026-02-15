-- Global Search Architecture with GIN Indexes
-- Optimizes full-text search across Units, Announcements, and Vault metadata

-- Enable pg_trgm extension for fuzzy search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Add full-text search columns to existing tables
ALTER TABLE units ADD COLUMN IF NOT EXISTS search_vector tsvector;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS search_vector tsvector;
ALTER TABLE files ADD COLUMN IF NOT EXISTS search_vector tsvector;
ALTER TABLE discussions ADD COLUMN IF NOT EXISTS search_vector tsvector;

-- Create search index tables for better performance
CREATE TABLE IF NOT EXISTS search_index (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    item_id UUID NOT NULL,
    item_type TEXT NOT NULL CHECK (item_type IN ('unit', 'announcement', 'file', 'discussion')),
    unit_id UUID NOT NULL REFERENCES units(id),
    semester_id UUID REFERENCES semesters(id),
    title TEXT NOT NULL,
    content TEXT,
    metadata JSONB,
    tags TEXT[],
    search_vector tsvector,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    is_deleted BOOLEAN DEFAULT FALSE
);

-- Create GIN indexes for full-text search
CREATE INDEX IF NOT EXISTS search_index_search_vector_gin ON search_index USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS search_index_item_type ON search_index (item_type);
CREATE INDEX IF NOT EXISTS search_index_unit_id ON search_index (unit_id);
CREATE INDEX IF NOT EXISTS search_index_semester_id ON search_index (semester_id);
CREATE INDEX IF NOT EXISTS search_index_created_at ON search_index (created_at DESC);
CREATE INDEX IF NOT EXISTS search_index_tags ON search_index USING GIN (tags);

-- Create trigram index for fuzzy search
CREATE INDEX IF NOT EXISTS search_index_title_trgm ON search_index USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS search_index_content_trgm ON search_index USING GIN (content gin_trgm_ops);

-- Function to update search vectors for units
CREATE OR REPLACE FUNCTION update_unit_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector := 
        setweight(to_tsvector('english', COALESCE(NEW.name, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'B') ||
        setweight(to_tsvector('english', COALESCE(NEW.code, '')), 'C');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to update search vectors for announcements
CREATE OR REPLACE FUNCTION update_announcement_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector := 
        setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.content, '')), 'B') ||
        setweight(to_tsvector('english', array_to_string(COALESCE(NEW.file_attachments, ARRAY[]::TEXT[]), ' ')), 'C');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to update search vectors for files
CREATE OR REPLACE FUNCTION update_file_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector := 
        setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'B') ||
        setweight(to_tsvector('english', array_to_string(COALESCE(NEW.tags, ARRAY[]::TEXT[]), ' ')), 'C') ||
        setweight(to_tsvector('english', COALESCE(NEW.category, '')), 'D');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to update search vectors for discussions
CREATE OR REPLACE FUNCTION update_discussion_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector := 
        setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.content, '')), 'B');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply triggers to maintain search vectors
DROP TRIGGER IF EXISTS unit_search_vector_update ON units;
CREATE TRIGGER unit_search_vector_update
    BEFORE INSERT OR UPDATE ON units
    FOR EACH ROW EXECUTE FUNCTION update_unit_search_vector();

DROP TRIGGER IF EXISTS announcement_search_vector_update ON announcements;
CREATE TRIGGER announcement_search_vector_update
    BEFORE INSERT OR UPDATE ON announcements
    FOR EACH ROW EXECUTE FUNCTION update_announcement_search_vector();

DROP TRIGGER IF EXISTS file_search_vector_update ON files;
CREATE TRIGGER file_search_vector_update
    BEFORE INSERT OR UPDATE ON files
    FOR EACH ROW EXECUTE FUNCTION update_file_search_vector();

DROP TRIGGER IF EXISTS discussion_search_vector_update ON discussions;
CREATE TRIGGER discussion_search_vector_update
    BEFORE INSERT OR UPDATE ON discussions
    FOR EACH ROW EXECUTE FUNCTION update_discussion_search_vector();

-- Function to sync search index from source tables
CREATE OR REPLACE FUNCTION sync_search_index()
RETURNS TABLE(
    items_synced BIGINT,
    items_updated BIGINT,
    items_deleted BIGINT
) AS $$
DECLARE
    synced_count BIGINT := 0;
    updated_count BIGINT := 0;
    deleted_count BIGINT := 0;
BEGIN
    -- Sync units
    INSERT INTO search_index (item_id, item_type, unit_id, semester_id, title, content, metadata, tags, search_vector)
    SELECT 
        u.id, 'unit', u.id, s.id, u.name, u.description,
        jsonb_build_object('code', u.code, 'lecturer_id', u.lecturer_id),
        ARRAY[]::TEXT[],
        u.search_vector
    FROM units u
    JOIN semesters s ON u.semester_id = s.id
    WHERE NOT EXISTS(SELECT 1 FROM search_index si WHERE si.item_id = u.id AND si.item_type = 'unit')
    ON CONFLICT (item_id, item_type) DO UPDATE SET
        title = EXCLUDED.title,
        content = EXCLUDED.content,
        metadata = EXCLUDED.metadata,
        tags = EXCLUDED.tags,
        search_vector = EXCLUDED.search_vector,
        updated_at = NOW(),
        is_deleted = FALSE;
    
    GET DIAGNOSTICS synced_count = ROW_COUNT;
    
    -- Sync announcements
    INSERT INTO search_index (item_id, item_type, unit_id, semester_id, title, content, metadata, tags, search_vector)
    SELECT 
        a.id, 'announcement', a.unit_id, u.semester_id, a.title, a.content,
        jsonb_build_object('author_id', a.author_id, 'is_pinned', a.is_pinned, 'priority', a.priority),
        ARRAY[]::TEXT[],
        a.search_vector
    FROM announcements a
    JOIN units u ON a.unit_id = u.id
    WHERE NOT EXISTS(SELECT 1 FROM search_index si WHERE si.item_id = a.id AND si.item_type = 'announcement')
    ON CONFLICT (item_id, item_type) DO UPDATE SET
        title = EXCLUDED.title,
        content = EXCLUDED.content,
        metadata = EXCLUDED.metadata,
        tags = EXCLUDED.tags,
        search_vector = EXCLUDED.search_vector,
        updated_at = NOW(),
        is_deleted = FALSE;
    
    GET DIAGNOSTICS updated_count = ROW_COUNT;
    
    -- Sync files
    INSERT INTO search_index (item_id, item_type, unit_id, semester_id, title, content, metadata, tags, search_vector)
    SELECT 
        f.id, 'file', f.unit_id, u.semester_id, f.title, f.description,
        jsonb_build_object('uploader_id', f.uploader_id, 'file_type', f.file_type, 'category', f.category, 'file_size', f.file_size),
        COALESCE(f.tags, ARRAY[]::TEXT[]),
        f.search_vector
    FROM files f
    JOIN units u ON f.unit_id = u.id
    WHERE NOT EXISTS(SELECT 1 FROM search_index si WHERE si.item_id = f.id AND si.item_type = 'file')
    ON CONFLICT (item_id, item_type) DO UPDATE SET
        title = EXCLUDED.title,
        content = EXCLUDED.content,
        metadata = EXCLUDED.metadata,
        tags = EXCLUDED.tags,
        search_vector = EXCLUDED.search_vector,
        updated_at = NOW(),
        is_deleted = FALSE;
    
    -- Sync discussions
    INSERT INTO search_index (item_id, item_type, unit_id, semester_id, title, content, metadata, tags, search_vector)
    SELECT 
        d.id, 'discussion', d.unit_id, u.semester_id, d.title, d.content,
        jsonb_build_object('author_id', d.author_id, 'is_pinned', d.is_pinned, 'upvote_count', d.upvote_count),
        ARRAY[]::TEXT[],
        d.search_vector
    FROM discussions d
    JOIN units u ON d.unit_id = u.id
    WHERE NOT EXISTS(SELECT 1 FROM search_index si WHERE si.item_id = d.id AND si.item_type = 'discussion')
    ON CONFLICT (item_id, item_type) DO UPDATE SET
        title = EXCLUDED.title,
        content = EXCLUDED.content,
        metadata = EXCLUDED.metadata,
        tags = EXCLUDED.tags,
        search_vector = EXCLUDED.search_vector,
        updated_at = NOW(),
        is_deleted = FALSE;
    
    -- Mark deleted items
    UPDATE search_index si
    SET is_deleted = TRUE, updated_at = NOW()
    WHERE (item_type, item_id) IN (
        ('unit', id) FROM units WHERE id NOT IN (SELECT item_id FROM search_index WHERE item_type = 'unit' AND is_deleted = FALSE)
    ) OR (item_type, item_id) IN (
        ('announcement', id) FROM announcements WHERE id NOT IN (SELECT item_id FROM search_index WHERE item_type = 'announcement' AND is_deleted = FALSE)
    ) OR (item_type, item_id) IN (
        ('file', id) FROM files WHERE id NOT IN (SELECT item_id FROM search_index WHERE item_type = 'file' AND is_deleted = FALSE)
    ) OR (item_type, item_id) IN (
        ('discussion', id) FROM discussions WHERE id NOT IN (SELECT item_id FROM search_index WHERE item_type = 'discussion' AND is_deleted = FALSE)
    );
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    
    RETURN QUERY SELECT synced_count, updated_count, deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Main global search function
CREATE OR REPLACE FUNCTION global_search(
    search_query TEXT,
    user_uuid UUID,
    filters JSONB DEFAULT '{}'::JSONB,
    limit_count INTEGER DEFAULT 20,
    offset_count INTEGER DEFAULT 0
)
RETURNS TABLE(
    item_id UUID,
    item_type TEXT,
    unit_id UUID,
    semester_id UUID,
    title TEXT,
    content_snippet TEXT,
    metadata JSONB,
    tags TEXT[],
    relevance_score REAL,
    created_at TIMESTAMP WITH TIME ZONE,
    highlight_title TEXT,
    highlight_content TEXT
) AS $$
DECLARE
    query_tsvector tsvector;
    item_types TEXT[];
    unit_ids UUID[];
    semester_ids UUID[];
    include_archived BOOLEAN := FALSE;
BEGIN
    -- Parse filters
    item_types := COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(filters->'item_types')),
        ARRAY['unit', 'announcement', 'file', 'discussion']::TEXT[]
    );
    
    unit_ids := COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(filters->'unit_ids')::UUID),
        ARRAY[]::UUID[]
    );
    
    semester_ids := COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(filters->'semester_ids')::UUID),
        ARRAY[]::UUID[]
    );
    
    include_archived := COALESCE((filters->>'include_archived')::BOOLEAN, FALSE);
    
    -- Create search vector from query
    query_tsvector := to_tsvector('english', search_query);
    
    -- Perform search with user access control
    RETURN QUERY
    WITH user_units AS (
        SELECT DISTINCT unit_id FROM unit_enrollments WHERE user_id = user_uuid
    ),
    search_results AS (
        SELECT 
            si.*,
            ts_rank(si.search_vector, query_tsvector) as rank,
            ts_headline('english', si.title, query_tsvector) as highlight_title,
            ts_headline('english', si.content, query_tsvector, 'MaxWords=30, MinWords=5, ShortWord=3, StartSel=<mark>, StopSel=</mark>') as highlight_content,
            CASE 
                WHEN si.search_vector @@ query_tsvector THEN 1.0
                WHEN si.title % search_query THEN 0.8
                WHEN si.content % search_query THEN 0.6
                ELSE 0.3
            END as relevance_score
        FROM search_index si
        JOIN user_units uu ON si.unit_id = uu.unit_id
        WHERE si.item_type = ANY(item_types)
        AND si.is_deleted = FALSE
        AND (cardinality(unit_ids) = 0 OR si.unit_id = ANY(unit_ids))
        AND (cardinality(semester_ids) = 0 OR si.semester_id = ANY(semester_ids))
        AND (
            si.search_vector @@ query_tsvector OR
            si.title % search_query OR
            si.content % search_query OR
            search_query = ANY(si.tags)
        )
        AND (
            include_archived = TRUE OR
            NOT EXISTS(SELECT 1 FROM semesters s WHERE s.id = si.semester_id AND s.is_archived = TRUE)
        )
    )
    SELECT 
        sr.item_id,
        sr.item_type,
        sr.unit_id,
        sr.semester_id,
        sr.title,
        CASE 
            WHEN LENGTH(sr.content) > 200 THEN SUBSTRING(sr.content, 1, 200) || '...'
            ELSE sr.content
        END as content_snippet,
        sr.metadata,
        sr.tags,
        (sr.rank * sr.relevance_score) as relevance_score,
        sr.created_at,
        sr.highlight_title,
        sr.highlight_content
    FROM search_results sr
    ORDER BY relevance_score DESC, sr.created_at DESC
    LIMIT limit_count
    OFFSET offset_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Advanced search with semantic search integration
CREATE OR REPLACE FUNCTION hybrid_global_search(
    search_query TEXT,
    user_uuid UUID,
    query_vector VECTOR(1536),
    filters JSONB DEFAULT '{}'::JSONB,
    limit_count INTEGER DEFAULT 20,
    offset_count INTEGER DEFAULT 0
)
RETURNS TABLE(
    item_id UUID,
    item_type TEXT,
    unit_id UUID,
    semester_id UUID,
    title TEXT,
    content_snippet TEXT,
    metadata JSONB,
    tags TEXT[],
    text_relevance REAL,
    vector_similarity REAL,
    combined_score REAL,
    created_at TIMESTAMP WITH TIME ZONE,
    highlight_title TEXT,
    highlight_content TEXT
) AS $$
DECLARE
    query_tsvector tsvector;
    item_types TEXT[];
    unit_ids UUID[];
    semester_ids UUID[];
    include_archived BOOLEAN := FALSE;
BEGIN
    -- Parse filters (same as global_search)
    item_types := COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(filters->'item_types')),
        ARRAY['unit', 'announcement', 'file', 'discussion']::TEXT[]
    );
    
    unit_ids := COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(filters->'unit_ids')::UUID),
        ARRAY[]::UUID[]
    );
    
    semester_ids := COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(filters->'semester_ids')::UUID),
        ARRAY[]::UUID[]
    );
    
    include_archived := COALESCE((filters->>'include_archived')::BOOLEAN, FALSE);
    
    query_tsvector := to_tsvector('english', search_query);
    
    -- Perform hybrid search
    RETURN QUERY
    WITH user_units AS (
        SELECT DISTINCT unit_id FROM unit_enrollments WHERE user_id = user_uuid
    ),
    text_search AS (
        SELECT 
            si.*,
            ts_rank(si.search_vector, query_tsvector) as text_rank,
            ts_headline('english', si.title, query_tsvector) as highlight_title,
            ts_headline('english', si.content, query_tsvector, 'MaxWords=30, MinWords=5, ShortWord=3, StartSel=<mark>, StopSel=</mark>') as highlight_content
        FROM search_index si
        JOIN user_units uu ON si.unit_id = uu.unit_id
        WHERE si.item_type = ANY(item_types)
        AND si.is_deleted = FALSE
        AND (cardinality(unit_ids) = 0 OR si.unit_id = ANY(unit_ids))
        AND (cardinality(semester_ids) = 0 OR si.semester_id = ANY(semester_ids))
        AND si.search_vector @@ query_tsvector
        AND (
            include_archived = TRUE OR
            NOT EXISTS(SELECT 1 FROM semesters s WHERE s.id = si.semester_id AND s.is_archived = TRUE)
        )
    ),
    vector_search AS (
        SELECT 
            de.file_id as item_id,
            'file' as item_type,
            f.unit_id,
            u.semester_id,
            f.title,
            f.description as content,
            jsonb_build_object('uploader_id', f.uploader_id, 'file_type', f.file_type, 'category', f.category) as metadata,
            f.tags,
            1 - (de.embedding <=> query_vector) as vector_similarity
        FROM document_embeddings de
        JOIN files f ON de.file_id = f.id
        JOIN units u ON f.unit_id = u.id
        JOIN user_units uu ON u.unit_id = uu.unit_id
        WHERE 1 - (de.embedding <=> query_vector) > 0.5
        AND (cardinality(unit_ids) = 0 OR u.unit_id = ANY(unit_ids))
        AND (cardinality(semester_ids) = 0 OR u.semester_id = ANY(semester_ids))
        AND (
            include_archived = TRUE OR
            NOT EXISTS(SELECT 1 FROM semesters s WHERE s.id = u.semester_id AND s.is_archived = TRUE)
        )
    ),
    combined_results AS (
        SELECT 
            COALESCE(ts.item_id, vs.item_id) as item_id,
            COALESCE(ts.item_type, vs.item_type) as item_type,
            COALESCE(ts.unit_id, vs.unit_id) as unit_id,
            COALESCE(ts.semester_id, vs.semester_id) as semester_id,
            COALESCE(ts.title, vs.title) as title,
            COALESCE(ts.content, vs.content) as content,
            COALESCE(ts.metadata, vs.metadata) as metadata,
            COALESCE(ts.tags, vs.tags) as tags,
            COALESCE(ts.text_rank, 0) as text_relevance,
            COALESCE(vs.vector_similarity, 0) as vector_similarity,
            COALESCE(ts.highlight_title, ts.title) as highlight_title,
            COALESCE(ts.highlight_content, ts.content) as highlight_content
        FROM text_search ts
        FULL OUTER JOIN vector_search vs ON (
            ts.item_id = vs.item_id AND 
            ts.item_type = vs.item_type
        )
    )
    SELECT 
        cr.item_id,
        cr.item_type,
        cr.unit_id,
        cr.semester_id,
        cr.title,
        CASE 
            WHEN LENGTH(cr.content) > 200 THEN SUBSTRING(cr.content, 1, 200) || '...'
            ELSE cr.content
        END as content_snippet,
        cr.metadata,
        cr.tags,
        cr.text_relevance,
        cr.vector_similarity,
        (cr.text_relevance * 0.6 + cr.vector_similarity * 0.4) as combined_score,
        (SELECT created_at FROM search_index si WHERE si.item_id = cr.item_id AND si.item_type = cr.item_type LIMIT 1),
        cr.highlight_title,
        cr.highlight_content
    FROM combined_results cr
    WHERE cr.text_relevance > 0 OR cr.vector_similarity > 0.5
    ORDER BY combined_score DESC
    LIMIT limit_count
    OFFSET offset_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Search suggestions function
CREATE OR REPLACE FUNCTION get_search_suggestions(
    partial_query TEXT,
    user_uuid UUID,
    limit_count INTEGER DEFAULT 10
)
RETURNS TABLE(
    suggestion TEXT,
    item_type TEXT,
    frequency INTEGER
) AS $$
BEGIN
    RETURN QUERY
    WITH user_units AS (
        SELECT DISTINCT unit_id FROM unit_enrollments WHERE user_id = user_uuid
    ),
    search_terms AS (
        SELECT 
            si.title as term,
            si.item_type,
            COUNT(*) as frequency
        FROM search_index si
        JOIN user_units uu ON si.unit_id = uu.unit_id
        WHERE si.is_deleted = FALSE
        AND si.title % partial_query
        GROUP BY si.title, si.item_type
        ORDER BY frequency DESC, si.title
        LIMIT limit_count
    )
    SELECT 
        st.term,
        st.item_type,
        st.frequency
    FROM search_terms st;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant permissions
GRANT EXECUTE ON FUNCTION global_search TO authenticated;
GRANT EXECUTE ON FUNCTION hybrid_global_search TO authenticated;
GRANT EXECUTE ON FUNCTION get_search_suggestions TO authenticated;
GRANT EXECUTE ON FUNCTION sync_search_index TO authenticated;

-- Add comments for documentation
COMMENT ON TABLE search_index IS 'Unified search index for all content types with optimized full-text search';
COMMENT ON FUNCTION global_search IS 'Main search function with user access control and filtering';
COMMENT ON FUNCTION hybrid_global_search IS 'Combines full-text search with vector similarity for better results';
COMMENT ON FUNCTION sync_search_index IS 'Keeps search index synchronized with source tables';
