-- Semester Archival Logic ("The Freeze")
-- Implements automatic semester archival with read-only enforcement

-- Add archival tracking to semesters table
ALTER TABLE semesters ADD COLUMN IF NOT EXISTS freeze_scheduled_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE semesters ADD COLUMN IF NOT EXISTS freeze_completed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE semesters ADD COLUMN IF NOT EXISTS freeze_initiated_by UUID REFERENCES users(id);
ALTER TABLE semesters ADD COLUMN IF NOT EXISTS archive_reason TEXT;

-- Add read-only status to content tables
ALTER TABLE units ADD COLUMN IF NOT EXISTS is_read_only BOOLEAN DEFAULT FALSE;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS is_read_only BOOLEAN DEFAULT FALSE;
ALTER TABLE files ADD COLUMN IF NOT EXISTS is_read_only BOOLEAN DEFAULT FALSE;
ALTER TABLE discussions ADD COLUMN IF NOT EXISTS is_read_only BOOLEAN DEFAULT FALSE;

-- Create archival audit log table
CREATE TABLE IF NOT EXISTS archival_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('freeze_scheduled', 'freeze_completed', 'freeze_cancelled')),
    initiated_by UUID REFERENCES users(id),
    affected_units INTEGER DEFAULT 0,
    affected_announcements INTEGER DEFAULT 0,
    affected_files INTEGER DEFAULT 0,
    affected_discussions INTEGER DEFAULT 0,
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create archival schedules table
CREATE TABLE IF NOT EXISTS archival_schedules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
    scheduled_at TIMESTAMP WITH TIME ZONE NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('freeze', 'cancel_freeze')),
    initiated_by UUID NOT NULL REFERENCES users(id),
    is_executed BOOLEAN DEFAULT FALSE,
    executed_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add indexes for archival operations
CREATE INDEX IF NOT EXISTS semesters_is_archived ON semesters(is_archived);
CREATE INDEX IF NOT EXISTS semesters_freeze_scheduled_at ON semesters(freeze_scheduled_at);
CREATE INDEX IF NOT EXISTS units_is_read_only ON units(is_read_only);
CREATE INDEX IF NOT EXISTS announcements_is_read_only ON announcements(is_read_only);
CREATE INDEX IF NOT EXISTS files_is_read_only ON files(is_read_only);
CREATE INDEX IF NOT EXISTS discussions_is_read_only ON discussions(is_read_only);
CREATE INDEX IF NOT EXISTS archival_logs_semester_id ON archival_logs(semester_id);
CREATE INDEX IF NOT EXISTS archival_logs_created_at ON archival_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS archival_schedules_semester_id ON archival_schedules(semester_id);
CREATE INDEX IF NOT EXISTS archival_schedules_scheduled_at ON archival_schedules(scheduled_at);
CREATE INDEX IF NOT EXISTS archival_schedules_is_executed ON archival_schedules(is_executed);

-- Function to check if semester should be frozen
CREATE OR REPLACE FUNCTION should_freeze_semester(semester_uuid UUID)
RETURNS BOOLEAN AS $$
DECLARE
    semester_end DATE;
    current_date DATE := CURRENT_DATE;
    days_since_end INTEGER;
BEGIN
    SELECT end_date INTO semester_end
    FROM semesters
    WHERE id = semester_uuid;
    
    IF semester_end IS NULL THEN
        RETURN FALSE;
    END IF;
    
    days_since_end := current_date - semester_end;
    
    -- Auto-freeze 30 days after semester ends
    RETURN days_since_end >= 30 AND is_archived = FALSE;
END;
$$ LANGUAGE plpgsql;

-- Function to schedule semester freeze
CREATE OR REPLACE FUNCTION schedule_semester_freeze(
    semester_uuid UUID,
    scheduled_time TIMESTAMP WITH TIME ZONE,
    initiated_by_uuid UUID,
    reason TEXT DEFAULT 'End of semester archival'
)
RETURNS UUID AS $$
DECLARE
    schedule_id UUID;
    semester_exists BOOLEAN;
BEGIN
    -- Check if semester exists and is not already archived
    SELECT EXISTS(SELECT 1 FROM semesters WHERE id = semester_uuid AND is_archived = FALSE)
    INTO semester_exists;
    
    IF NOT semester_exists THEN
        RAISE EXCEPTION 'Semester not found or already archived';
    END IF;
    
    -- Create schedule record
    INSERT INTO archival_schedules (semester_id, scheduled_at, action, initiated_by)
    VALUES (semester_uuid, scheduled_time, 'freeze', initiated_by_uuid)
    RETURNING id INTO schedule_id;
    
    -- Update semester record
    UPDATE semesters
    SET freeze_scheduled_at = scheduled_time,
        freeze_initiated_by = initiated_by_uuid,
        archive_reason = reason
    WHERE id = semester_uuid;
    
    -- Log the scheduling
    INSERT INTO archival_logs (semester_id, action, initiated_by, metadata)
    VALUES (semester_uuid, 'freeze_scheduled', initiated_by_uuid, 
            jsonb_build_object('scheduled_at', scheduled_time, 'reason', reason));
    
    RETURN schedule_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Main freeze execution function
CREATE OR REPLACE FUNCTION execute_semester_freeze(semester_uuid UUID)
RETURNS TABLE(
    units_frozen INTEGER,
    announcements_frozen INTEGER,
    files_frozen INTEGER,
    discussions_frozen INTEGER,
    success BOOLEAN,
    error_message TEXT
) AS $$
DECLARE
    unit_count INTEGER := 0;
    announcement_count INTEGER := 0;
    file_count INTEGER := 0;
    discussion_count INTEGER := 0;
    freeze_error TEXT := '';
BEGIN
    -- Begin transaction for atomic operation
    BEGIN
        -- Freeze all units in the semester
        UPDATE units 
        SET is_read_only = TRUE 
        WHERE semester_id = semester_uuid AND is_read_only = FALSE;
        
        GET DIAGNOSTICS unit_count = ROW_COUNT;
        
        -- Freeze all announcements in these units
        UPDATE announcements 
        SET is_read_only = TRUE 
        WHERE unit_id IN (
            SELECT id FROM units WHERE semester_id = semester_uuid
        ) AND is_read_only = FALSE;
        
        GET DIAGNOSTICS announcement_count = ROW_COUNT;
        
        -- Freeze all files in these units
        UPDATE files 
        SET is_read_only = TRUE 
        WHERE unit_id IN (
            SELECT id FROM units WHERE semester_id = semester_uuid
        ) AND is_read_only = FALSE;
        
        GET DIAGNOSTICS file_count = ROW_COUNT;
        
        -- Freeze all discussions in these units
        UPDATE discussions 
        SET is_read_only = TRUE 
        WHERE unit_id IN (
            SELECT id FROM units WHERE semester_id = semester_uuid
        ) AND is_read_only = FALSE;
        
        GET DIAGNOSTICS discussion_count = ROW_COUNT;
        
        -- Mark semester as archived
        UPDATE semesters
        SET is_archived = TRUE,
            freeze_completed_at = NOW(),
            is_current = FALSE
        WHERE id = semester_uuid;
        
        -- Update schedule record
        UPDATE archival_schedules
        SET is_executed = TRUE,
            executed_at = NOW()
        WHERE semester_id = semester_uuid AND action = 'freeze' AND is_executed = FALSE;
        
        -- Log successful completion
        INSERT INTO archival_logs (
            semester_id, action, initiated_by, 
            affected_units, affected_announcements, affected_files, affected_discussions,
            metadata
        )
        VALUES (
            semester_uuid, 'freeze_completed', (SELECT freeze_initiated_by FROM semesters WHERE id = semester_uuid),
            unit_count, announcement_count, file_count, discussion_count,
            jsonb_build_object('completed_at', NOW())
        );
        
        RETURN QUERY SELECT unit_count, announcement_count, file_count, discussion_count, TRUE::BOOLEAN, NULL::TEXT;
        
    EXCEPTION WHEN OTHERS THEN
        freeze_error := SQLERRM;
        
        -- Log the error
        INSERT INTO archival_logs (semester_id, action, metadata)
        VALUES (semester_uuid, 'freeze_cancelled', 
                jsonb_build_object('error', freeze_error, 'failed_at', NOW()));
        
        RETURN QUERY SELECT 0, 0, 0, 0, FALSE::BOOLEAN, freeze_error;
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to cancel scheduled freeze
CREATE OR REPLACE FUNCTION cancel_semester_freeze(
    semester_uuid UUID,
    cancelled_by UUID,
    reason TEXT DEFAULT 'Freeze cancelled by administrator'
)
RETURNS BOOLEAN AS $$
DECLARE
    schedule_exists BOOLEAN;
BEGIN
    -- Check if there's a pending freeze schedule
    SELECT EXISTS(
        SELECT 1 FROM archival_schedules 
        WHERE semester_id = semester_uuid AND action = 'freeze' AND is_executed = FALSE
    ) INTO schedule_exists;
    
    IF NOT schedule_exists THEN
        RETURN FALSE;
    END IF;
    
    -- Cancel the schedule
    UPDATE archival_schedules
    SET is_executed = TRUE,
        executed_at = NOW(),
        error_message = reason
    WHERE semester_id = semester_uuid AND action = 'freeze' AND is_executed = FALSE;
    
    -- Clear semester freeze scheduling
    UPDATE semesters
    SET freeze_scheduled_at = NULL,
        freeze_initiated_by = NULL,
        archive_reason = NULL
    WHERE id = semester_uuid;
    
    -- Log the cancellation
    INSERT INTO archival_logs (semester_id, action, initiated_by, metadata)
    VALUES (semester_uuid, 'freeze_cancelled', cancelled_by,
            jsonb_build_object('reason', reason, 'cancelled_at', NOW()));
    
    RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check for pending freezes (for cron job)
CREATE OR REPLACE FUNCTION check_pending_freezes()
RETURNS TABLE(
    semester_id UUID,
    semester_name TEXT,
    scheduled_at TIMESTAMP WITH TIME ZONE,
    days_overdue INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.id,
        s.name,
        sc.scheduled_at,
        EXTRACT(DAY FROM NOW() - sc.scheduled_at) as days_overdue
    FROM archival_schedules sc
    JOIN semesters s ON sc.semester_id = s.id
    WHERE sc.action = 'freeze' 
    AND sc.is_executed = FALSE 
    AND sc.scheduled_at <= NOW()
    ORDER BY sc.scheduled_at;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to auto-freeze eligible semesters (for cron job)
CREATE OR REPLACE FUNCTION auto_freeze_eligible_semesters()
RETURNS TABLE(
    semester_id UUID,
    semester_name TEXT,
    success BOOLEAN,
    error_message TEXT
) AS $$
DECLARE
    semester_record RECORD;
    freeze_result RECORD;
BEGIN
    -- Find semesters that should be frozen
    FOR semester_record IN 
        SELECT id, name 
        FROM semesters 
        WHERE should_freeze_semester(id) AND freeze_scheduled_at IS NULL
    LOOP
        -- Schedule freeze for 7 days from now
        DECLARE
            scheduled_time TIMESTAMP WITH TIME ZONE := NOW() + INTERVAL '7 days';
            system_user UUID := '00000000-0000-0000-0000-000000000000'::UUID; -- System user ID
        BEGIN
            PERFORM schedule_semester_freeze(
                semester_record.id, 
                scheduled_time, 
                system_user, 
                'Automatic freeze - 30 days after semester end'
            );
            
            RETURN QUERY SELECT semester_record.id, semester_record.name, TRUE::BOOLEAN, NULL::TEXT;
            
        EXCEPTION WHEN OTHERS THEN
            RETURN QUERY SELECT semester_record.id, semester_record.name, FALSE::BOOLEAN, SQLERRM;
        END;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Read-only enforcement functions
CREATE OR REPLACE FUNCTION enforce_read_only_permissions()
RETURNS TRIGGER AS $$
BEGIN
    -- Check if the parent unit is read-only
    IF TG_TABLE_NAME = 'announcements' THEN
        IF EXISTS(SELECT 1 FROM units WHERE id = NEW.unit_id AND is_read_only = TRUE) THEN
            RAISE EXCEPTION 'Cannot modify announcement in read-only unit';
        END IF;
    ELSIF TG_TABLE_NAME = 'files' THEN
        IF EXISTS(SELECT 1 FROM units WHERE id = NEW.unit_id AND is_read_only = TRUE) THEN
            RAISE EXCEPTION 'Cannot upload file to read-only unit';
        END IF;
    ELSIF TG_TABLE_NAME = 'discussions' THEN
        IF EXISTS(SELECT 1 FROM units WHERE id = NEW.unit_id AND is_read_only = TRUE) THEN
            RAISE EXCEPTION 'Cannot create discussion in read-only unit';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply read-only enforcement triggers
CREATE TRIGGER enforce_announcements_read_only
    BEFORE INSERT OR UPDATE ON announcements
    FOR EACH ROW EXECUTE FUNCTION enforce_read_only_permissions();

CREATE TRIGGER enforce_files_read_only
    BEFORE INSERT OR UPDATE ON files
    FOR EACH ROW EXECUTE FUNCTION enforce_read_only_permissions();

CREATE TRIGGER enforce_discussions_read_only
    BEFORE INSERT OR UPDATE ON discussions
    FOR EACH ROW EXECUTE FUNCTION enforce_read_only_permissions();

-- Prevent deletion in read-only contexts
CREATE OR REPLACE FUNCTION prevent_deletion_in_read_only()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_TABLE_NAME = 'announcements' THEN
        IF EXISTS(SELECT 1 FROM units u JOIN announcements a ON u.id = a.unit_id 
                  WHERE a.id = OLD.id AND u.is_read_only = TRUE) THEN
            RAISE EXCEPTION 'Cannot delete announcement from read-only unit';
        END IF;
    ELSIF TG_TABLE_NAME = 'files' THEN
        IF EXISTS(SELECT 1 FROM units u JOIN files f ON u.id = f.unit_id 
                  WHERE f.id = OLD.id AND u.is_read_only = TRUE) THEN
            RAISE EXCEPTION 'Cannot delete file from read-only unit';
        END IF;
    ELSIF TG_TABLE_NAME = 'discussions' THEN
        IF EXISTS(SELECT 1 FROM units u JOIN discussions d ON u.id = d.unit_id 
                  WHERE d.id = OLD.id AND u.is_read_only = TRUE) THEN
            RAISE EXCEPTION 'Cannot delete discussion from read-only unit';
        END IF;
    END IF;
    
    RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply deletion prevention triggers
CREATE TRIGGER prevent_announcements_deletion_read_only
    BEFORE DELETE ON announcements
    FOR EACH ROW EXECUTE FUNCTION prevent_deletion_in_read_only();

CREATE TRIGGER prevent_files_deletion_read_only
    BEFORE DELETE ON files
    FOR EACH ROW EXECUTE FUNCTION prevent_deletion_in_read_only();

CREATE TRIGGER prevent_discussions_deletion_read_only
    BEFORE DELETE ON discussions
    FOR EACH ROW EXECUTE FUNCTION prevent_deletion_in_read_only();

-- Grant permissions
GRANT EXECUTE ON FUNCTION should_freeze_semester TO authenticated;
GRANT EXECUTE ON FUNCTION schedule_semester_freeze TO authenticated;
GRANT EXECUTE ON FUNCTION execute_semester_freeze TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_semester_freeze TO authenticated;
GRANT EXECUTE ON FUNCTION check_pending_freezes TO authenticated;
GRANT EXECUTE ON FUNCTION auto_freeze_eligible_semesters TO authenticated;

-- Add comments for documentation
COMMENT ON TABLE archival_logs IS 'Tracks all archival operations and their results';
COMMENT ON TABLE archival_schedules IS 'Schedules future archival operations';
COMMENT ON COLUMN semesters.is_archived IS 'Indicates if semester is archived and read-only';
COMMENT ON COLUMN units.is_read_only IS 'Enforces read-only access to archived content';
COMMENT ON FUNCTION execute_semester_freeze IS 'Main function to freeze a semester and make it read-only';
