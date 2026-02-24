-- Cloudinary Setup SQL for Semestra
-- Add unique constraint for file records and update schema for Cloudinary integration

-- Add unique constraint for file records to prevent duplicates
ALTER TABLE files ADD CONSTRAINT files_unit_id_title_unique UNIQUE (unit_id, title);

-- Create indexes for better file search performance
CREATE INDEX idx_files_unit_id_category ON files(unit_id, category);
CREATE INDEX idx_files_uploader_id ON files(uploader_id);
CREATE INDEX idx_files_created_at_desc ON files(created_at DESC);
CREATE INDEX idx_files_download_count_desc ON files(download_count DESC);

-- Add function to update download count
CREATE OR REPLACE FUNCTION increment_download_count(file_uuid UUID)
RETURNS VOID AS $$
BEGIN
    UPDATE files 
    SET download_count = download_count + 1 
    WHERE id = file_uuid;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for audit logging on file operations
CREATE OR REPLACE FUNCTION file_audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_logs (user_id, action, table_name, record_id, new_values)
        VALUES (NEW.uploader_id, 'UPLOAD', 'files', NEW.id, 
                jsonb_build_object(
                    'title', NEW.title,
                    'file_type', NEW.file_type,
                    'category', NEW.category,
                    'unit_id', NEW.unit_id
                ));
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values, new_values)
        VALUES (
            COALESCE(NEW.uploader_id, OLD.uploader_id), 
            'UPDATE', 
            'files', 
            NEW.id,
            jsonb_build_object('title', OLD.title, 'description', OLD.description),
            jsonb_build_object('title', NEW.title, 'description', NEW.description)
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values)
        VALUES (OLD.uploader_id, 'DELETE', 'files', OLD.id, 
                jsonb_build_object('title', OLD.title, 'file_url', OLD.file_url));
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply audit trigger to files table
DROP TRIGGER IF EXISTS files_audit_trigger ON files;
CREATE TRIGGER files_audit_trigger
    AFTER INSERT OR UPDATE OR DELETE ON files
    FOR EACH ROW EXECUTE FUNCTION file_audit_trigger();

-- Function to get file statistics for a unit
CREATE OR REPLACE FUNCTION get_unit_file_stats(unit_uuid UUID)
RETURNS TABLE(
    total_files BIGINT,
    total_size BIGINT,
    by_category JSONB,
    most_downloaded JSONB,
    recent_uploads JSONB
) AS $$
BEGIN
    RETURN QUERY
    WITH file_stats AS (
        SELECT 
            COUNT(*) as total_count,
            COALESCE(SUM(file_size), 0) as total_size,
            jsonb_agg(
                jsonb_build_object(
                    'category', category,
                    'count', COUNT(*),
                    'size', COALESCE(SUM(file_size), 0)
                )
            ) as by_category
        FROM files 
        WHERE unit_id = unit_uuid
    ),
    most_downloaded AS (
        SELECT jsonb_agg(
            jsonb_build_object(
                'id', id,
                'title', title,
                'download_count', download_count
            ) ORDER BY download_count DESC
        ) as most_downloaded
        FROM files 
        WHERE unit_id = unit_uuid 
        AND download_count > 0
        ORDER BY download_count DESC 
        LIMIT 5
    ),
    recent_uploads AS (
        SELECT jsonb_agg(
            jsonb_build_object(
                'id', id,
                'title', title,
                'created_at', created_at,
                'uploader', (SELECT full_name FROM users WHERE id = files.uploader_id)
            ) ORDER BY created_at DESC
        ) as recent_uploads
        FROM files 
        WHERE unit_id = unit_uuid
        ORDER BY created_at DESC 
        LIMIT 5
    )
    SELECT 
        fs.total_count,
        fs.total_size,
        fs.by_category,
        md.most_downloaded,
        ru.recent_uploads
    FROM file_stats fs
    CROSS JOIN most_downloaded md
    CROSS JOIN recent_uploads ru;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to search files within user's enrolled units
CREATE OR REPLACE FUNCTION search_user_files(
    user_uuid UUID,
    search_term TEXT,
    category_filter TEXT DEFAULT NULL,
    limit_count INTEGER DEFAULT 20,
    offset_count INTEGER DEFAULT 0
)
RETURNS TABLE(
    file_id UUID,
    title TEXT,
    description TEXT,
    file_type TEXT,
    category TEXT,
    download_count INTEGER,
    created_at TIMESTAMP WITH TIME ZONE,
    unit_name TEXT,
    uploader_name TEXT,
    relevance_score REAL
) AS $$
BEGIN
    RETURN QUERY
    WITH user_units AS (
        SELECT unit_id FROM unit_enrollments WHERE user_id = user_uuid
    ),
    search_results AS (
        SELECT 
            f.id,
            f.title,
            f.description,
            f.file_type,
            f.category,
            f.download_count,
            f.created_at,
            u.name as unit_name,
            up.full_name as uploader_name,
            -- Simple relevance scoring
            CASE 
                WHEN f.title ILIKE search_term THEN 1.0
                WHEN f.title ILIKE '%' || search_term || '%' THEN 0.8
                WHEN f.description ILIKE search_term THEN 0.6
                WHEN f.description ILIKE '%' || search_term || '%' THEN 0.4
                WHEN search_term = ANY(f.tags) THEN 0.7
                ELSE 0.2
            END as relevance_score
        FROM files f
        JOIN units u ON f.unit_id = u.id
        JOIN users up ON f.uploader_id = up.id
        JOIN user_units uu ON f.unit_id = uu.unit_id
        WHERE 
            (category_filter IS NULL OR f.category = category_filter)
            AND (
                f.title ILIKE '%' || search_term || '%' OR
                f.description ILIKE '%' || search_term || '%' OR
                search_term = ANY(f.tags)
            )
    )
    SELECT 
        id,
        title,
        description,
        file_type,
        category,
        download_count,
        created_at,
        unit_name,
        uploader_name,
        relevance_score
    FROM search_results
    ORDER BY relevance_score DESC, created_at DESC
    LIMIT limit_count
    OFFSET offset_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Update RLS policies for files table to include new functions
DROP POLICY IF EXISTS "Users can view unit files" ON files;
CREATE POLICY "Users can view unit files" ON files
    FOR SELECT USING (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Enrolled users can upload files" ON files;
CREATE POLICY "Enrolled users can upload files" ON files
    FOR INSERT WITH CHECK (
        uploader_id = auth.uid() AND
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Users can update own files" ON files;
CREATE POLICY "Users can update own files" ON files
    FOR UPDATE USING (
        uploader_id = auth.uid() OR
        EXISTS (
            SELECT 1 FROM unit_enrollments 
            WHERE user_id = auth.uid() AND unit_id = files.unit_id 
            AND role IN ('class_rep', 'lecturer')
        )
    );

DROP POLICY IF EXISTS "Users can delete own files" ON files;
CREATE POLICY "Users can delete own files" ON files
    FOR DELETE USING (
        uploader_id = auth.uid() OR
        EXISTS (
            SELECT 1 FROM unit_enrollments 
            WHERE user_id = auth.uid() AND unit_id = files.unit_id 
            AND role IN ('class_rep', 'lecturer')
        )
    );

-- Grant execute permissions on new functions
GRANT EXECUTE ON FUNCTION increment_download_count(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_unit_file_stats(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION search_user_files(UUID, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

-- Add comment for documentation
COMMENT ON TABLE files IS 'Academic files uploaded by users, organized by units with Cloudinary integration';
COMMENT ON COLUMN files.file_url IS 'Cloudinary secure URL for the file';
COMMENT ON COLUMN files.file_type IS 'File type: PDF, IMAGE, DOCUMENT, SLIDES, OTHER';
COMMENT ON COLUMN files.category IS 'Academic category: NOTES, ASSIGNMENT, EXAM, SLIDES, OTHER';
COMMENT ON COLUMN files.tags IS 'Array of searchable tags for the file';
COMMENT ON COLUMN files.download_count IS 'Track file download popularity';
