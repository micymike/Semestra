-- Migration: Migrate from Cloudinary to R2 Storage
-- This migration adds support for R2 storage while maintaining Cloudinary compatibility

-- Add new columns for R2 storage support
ALTER TABLE files 
ADD COLUMN IF NOT EXISTS storage_provider TEXT DEFAULT 'cloudinary' CHECK (storage_provider IN ('cloudinary', 'r2')),
ADD COLUMN IF NOT EXISTS r2_key TEXT,
ADD COLUMN IF NOT EXISTS r2_etag TEXT,
ADD COLUMN IF NOT EXISTS r2_last_modified TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS migration_status TEXT DEFAULT 'pending' CHECK (migration_status IN ('pending', 'migrating', 'completed', 'failed')),
ADD COLUMN IF NOT EXISTS migration_error TEXT;

-- Add index for migration tracking
CREATE INDEX IF NOT EXISTS idx_files_migration_status ON files(migration_status);
CREATE INDEX IF NOT EXISTS idx_files_storage_provider ON files(storage_provider);
CREATE INDEX IF NOT EXISTS idx_files_r2_key ON files(r2_key) WHERE r2_key IS NOT NULL;

-- Function to extract R2 key from Cloudinary public_id
CREATE OR REPLACE FUNCTION extract_r2_key_from_cloudinary_public_id(public_id TEXT)
RETURNS TEXT AS $$
BEGIN
  -- Extract unit ID and filename from Cloudinary public_id
  -- Format: unitId/timestamp_filename
  IF public_id IS NULL OR public_id = '' THEN
    RETURN NULL;
  END IF;
  
  -- Replace Cloudinary path separators with R2 path format
  RETURN REPLACE(public_id, '/', '/');
END;
$$ LANGUAGE plpgsql;

-- Function to migrate a single file from Cloudinary to R2
CREATE OR REPLACE FUNCTION migrate_file_to_r2(file_id TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  file_record RECORD;
  r2_key TEXT;
BEGIN
  -- Get file record
  SELECT * INTO file_record FROM files WHERE id = file_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'File not found: %', file_id;
  END IF;
  
  -- Skip if already migrated
  IF file_record.storage_provider = 'r2' AND file_record.migration_status = 'completed' THEN
    RETURN TRUE;
  END IF;
  
  -- Update migration status
  UPDATE files 
  SET migration_status = 'migrating', 
      storage_provider = 'r2'
  WHERE id = file_id;
  
  -- Generate R2 key from Cloudinary public_id
  r2_key := extract_r2_key_from_cloudinary_public_id(file_record.public_id);
  
  IF r2_key IS NULL THEN
    -- Generate new R2 key if public_id is not available
    r2_key := format('units/%s/%s_%s', 
                     file_record.unit_id, 
                     EXTRACT(EPOCH FROM file_record.created_at), 
                     REPLACE(file_record.title, ' ', '_'));
  END IF;
  
  -- Update file with R2 information
  UPDATE files 
  SET r2_key = r2_key,
      migration_status = 'completed',
      migration_error = NULL,
      updated_at = NOW()
  WHERE id = file_id;
  
  RETURN TRUE;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error and update status
    UPDATE files 
    SET migration_status = 'failed', 
        migration_error = SQLERRM,
        updated_at = NOW()
    WHERE id = file_id;
    
    RETURN FALSE;
END;
$$ LANGUAGE plpgsql;

-- Function to migrate all files from Cloudinary to R2
CREATE OR REPLACE FUNCTION migrate_all_files_to_r2(batch_size INTEGER DEFAULT 100)
RETURNS TABLE(total_files BIGINT, migrated_files BIGINT, failed_files BIGINT) AS $$
DECLARE
  batch_files RECORD;
  migration_result BOOLEAN;
  total_count BIGINT := 0;
  migrated_count BIGINT := 0;
  failed_count BIGINT := 0;
BEGIN
  -- Count total files to migrate
  SELECT COUNT(*) INTO total_count 
  FROM files 
  WHERE storage_provider = 'cloudinary' OR migration_status = 'pending';
  
  -- Process files in batches
  FOR batch_files IN 
    SELECT id 
    FROM files 
    WHERE storage_provider = 'cloudinary' OR migration_status = 'pending'
    ORDER BY created_at DESC
    LIMIT batch_size
  LOOP
    -- Migrate individual file
    BEGIN
      migration_result := migrate_file_to_r2(batch_files.id);
      
      IF migration_result THEN
        migrated_count := migrated_count + 1;
      ELSE
        failed_count := failed_count + 1;
      END IF;
    EXCEPTION
      WHEN OTHERS THEN
        failed_count := failed_count + 1;
    END;
  END LOOP;
  
  RETURN QUERY SELECT total_count, migrated_count, failed_count;
END;
$$ LANGUAGE plpgsql;

-- Function to get migration progress
CREATE OR REPLACE FUNCTION get_migration_progress()
RETURNS TABLE(
  total_files BIGINT,
  pending_files BIGINT,
  migrating_files BIGINT,
  completed_files BIGINT,
  failed_files BIGINT,
  completion_percentage NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COUNT(*) as total_files,
    COUNT(*) FILTER (WHERE migration_status = 'pending') as pending_files,
    COUNT(*) FILTER (WHERE migration_status = 'migrating') as migrating_files,
    COUNT(*) FILTER (WHERE migration_status = 'completed') as completed_files,
    COUNT(*) FILTER (WHERE migration_status = 'failed') as failed_files,
    CASE 
      WHEN COUNT(*) > 0 THEN 
        ROUND((COUNT(*) FILTER (WHERE migration_status = 'completed')::NUMERIC / COUNT(*)::NUMERIC) * 100, 2)
      ELSE 0 
    END as completion_percentage
  FROM files;
END;
$$ LANGUAGE plpgsql;

-- Function to update file URL for R2 files
CREATE OR REPLACE FUNCTION update_r2_file_url(file_id TEXT, new_url TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  UPDATE files 
  SET file_url = new_url,
      r2_last_modified = NOW(),
      updated_at = NOW()
  WHERE id = file_id AND storage_provider = 'r2';
  
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql;

-- Trigger to automatically set R2 key when storage provider is changed
CREATE OR REPLACE FUNCTION set_r2_key_on_provider_change()
RETURNS TRIGGER AS $$
BEGIN
  -- When switching to R2, generate key if not present
  IF NEW.storage_provider = 'r2' AND NEW.r2_key IS NULL THEN
    NEW.r2_key := extract_r2_key_from_cloudinary_public_id(NEW.public_id);
    
    IF NEW.r2_key IS NULL THEN
      NEW.r2_key := format('units/%s/%s_%s', 
                           NEW.unit_id, 
                           EXTRACT(EPOCH FROM NEW.created_at), 
                           REPLACE(NEW.title, ' ', '_'));
    END IF;
  END IF;
  
  -- Reset migration status when provider changes
  IF OLD.storage_provider != NEW.storage_provider THEN
    NEW.migration_status := 'pending';
    NEW.migration_error := NULL;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger
DROP TRIGGER IF EXISTS trigger_set_r2_key_on_provider_change ON files;
CREATE TRIGGER trigger_set_r2_key_on_provider_change
  BEFORE UPDATE ON files
  FOR EACH ROW
  EXECUTE FUNCTION set_r2_key_on_provider_change();

-- View for migration monitoring
CREATE OR REPLACE VIEW migration_status AS
SELECT 
  storage_provider,
  migration_status,
  COUNT(*) as file_count,
  SUM(file_size) as total_size,
  MIN(created_at) as oldest_file,
  MAX(created_at) as newest_file
FROM files
GROUP BY storage_provider, migration_status
ORDER BY storage_provider, migration_status;

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION migrate_file_to_r2(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION migrate_all_files_to_r2(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION get_migration_progress() TO service_role;
GRANT EXECUTE ON FUNCTION update_r2_file_url(TEXT, TEXT) TO service_role;
GRANT SELECT ON migration_status TO service_role;

-- Comments for documentation
COMMENT ON COLUMN files.storage_provider IS 'Storage provider: cloudinary or r2';
COMMENT ON COLUMN files.r2_key IS 'R2 object key (path within bucket)';
COMMENT ON COLUMN files.r2_etag IS 'R2 object ETag for versioning';
COMMENT ON COLUMN files.r2_last_modified IS 'Last modified timestamp from R2';
COMMENT ON COLUMN files.migration_status IS 'Migration status: pending, migrating, completed, failed';
COMMENT ON COLUMN files.migration_error IS 'Error message if migration failed';

-- Initial data: Set all existing files to cloudinary provider
UPDATE files 
SET storage_provider = 'cloudinary', migration_status = 'pending'
WHERE storage_provider IS NULL;

COMMIT;
