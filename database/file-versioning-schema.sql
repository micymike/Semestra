-- File Versioning Schema for Vault File Management
-- Tracks file versions to prevent students from using outdated materials

-- Create file_versions table
CREATE TABLE IF NOT EXISTS file_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    version TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    cloudinary_public_id TEXT NOT NULL,
    cloudinary_url TEXT NOT NULL,
    file_size BIGINT NOT NULL,
    file_type TEXT NOT NULL,
    uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_latest BOOLEAN NOT NULL DEFAULT false,
    change_log TEXT,
    uploaded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_file_versions_file_id ON file_versions(file_id);
CREATE INDEX idx_file_versions_is_latest ON file_versions(is_latest);
CREATE INDEX idx_file_versions_uploaded_at ON file_versions(uploaded_at);
CREATE INDEX idx_file_versions_version ON file_versions(file_id, version);

-- Create unique constraint to prevent duplicate versions
CREATE UNIQUE INDEX idx_file_versions_unique 
ON file_versions(file_id, version) 
WHERE is_latest = true;

-- Enable RLS (Row Level Security)
ALTER TABLE file_versions ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can view file versions for files in their units
CREATE POLICY "Users can view file versions" ON file_versions
    FOR SELECT USING (
        file_id IN (
            SELECT file_id FROM files 
            WHERE unit_id IN (
                SELECT unit_id FROM unit_enrollments 
                WHERE user_id = auth.uid()
            )
        )
    );

-- File uploaders can manage versions of their files
CREATE POLICY "Uploaders can manage file versions" ON file_versions
    FOR ALL USING (
        uploaded_by = auth.uid() AND
        file_id IN (
            SELECT file_id FROM files 
            WHERE uploaded_by = auth.uid()
        )
    );

-- System can insert file versions (for automated processes)
CREATE POLICY "System can insert file versions" ON file_versions
    FOR INSERT WITH CHECK (true);

-- Create function to get file version history
CREATE OR REPLACE FUNCTION get_file_version_history(
    p_file_id UUID,
    p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
    id UUID,
    version TEXT,
    title TEXT,
    description TEXT,
    cloudinary_public_id TEXT,
    cloudinary_url TEXT,
    file_size BIGINT,
    file_type TEXT,
    uploaded_by UUID,
    uploaded_at TIMESTAMP WITH TIME ZONE,
    is_latest BOOLEAN,
    change_log TEXT
) AS $$
DECLARE
    v_limit_int INTEGER;
BEGIN
    v_limit_int := p_limit;
    
    RETURN QUERY
    SELECT 
        fv.id,
        fv.version,
        fv.title,
        fv.description,
        fv.cloudinary_public_id,
        fv.cloudinary_url,
        fv.file_size,
        fv.file_type,
        fv.uploaded_by,
        fv.uploaded_at,
        fv.is_latest,
        fv.change_log
    FROM file_versions fv
    WHERE fv.file_id = p_file_id
    ORDER BY fv.uploaded_at DESC
    LIMIT v_limit_int;
END;
$$ LANGUAGE plpgsql;

-- Create function to compare file versions
CREATE OR REPLACE FUNCTION compare_file_versions(
    p_file_id UUID,
    p_version1 TEXT,
    p_version2 TEXT
)
RETURNS TABLE (
    version1 TEXT,
    version2 TEXT,
    changes JSONB
) AS $$
DECLARE
    v1_record RECORD;
    v2_record RECORD;
    v_changes JSONB := '{}'::JSONB;
BEGIN
    -- Get version records
    SELECT * INTO v1_record FROM get_file_version_history(p_file_id, 1) 
    WHERE version = p_version1;
    
    SELECT * INTO v2_record FROM get_file_version_history(p_file_id, 1) 
    WHERE version = p_version2;
    
    -- Compare versions
    IF v1_record.title != v2_record.title THEN
        v_changes := jsonb_set(v_changes, 'titleChanged', 'true');
    END IF;
    
    IF v1_record.description != v2_record.description THEN
        v_changes := jsonb_set(v_changes, 'descriptionChanged', 'true');
    END IF;
    
    IF v1_record.file_size != v2_record.file_size THEN
        v_changes := jsonb_set(v_changes, 'fileSizeChanged', 'true');
    END IF;
    
    IF v1_record.file_type != v2_record.file_type THEN
        v_changes := jsonb_set(v_changes, 'fileTypeChanged', 'true');
    END IF;
    
    RETURN QUERY
    SELECT p_version1, p_version2, v_changes;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_file_versions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_file_versions_updated_at
    BEFORE UPDATE ON file_versions
    FOR EACH ROW
    EXECUTE FUNCTION update_file_versions_updated_at();

-- Grant permissions
GRANT SELECT ON file_versions TO authenticated;
GRANT EXECUTE ON FUNCTION get_file_version_history TO authenticated;
GRANT EXECUTE ON FUNCTION compare_file_versions TO authenticated;
GRANT EXECUTE ON FUNCTION update_file_versions_updated_at TO authenticated;

-- Create view for file version statistics
CREATE OR REPLACE VIEW file_version_statistics AS
SELECT 
    fv.file_id,
    COUNT(*) as total_versions,
    COUNT(*) FILTER (WHERE fv.is_latest = true) as latest_versions,
    MAX(fv.uploaded_at) as last_updated,
    SUM(fv.file_size) FILTER (WHERE fv.is_latest = true) as latest_file_size,
    COUNT(DISTINCT fv.uploaded_by) as unique_uploaders
FROM file_versions fv
GROUP BY fv.file_id;

-- Grant view permissions
GRANT SELECT ON file_version_statistics TO authenticated;
