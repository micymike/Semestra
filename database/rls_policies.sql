-- Row Level Security (RLS) Policies for Semestra
-- Ensures data isolation between departments/cohorts/units

-- Enable RLS on all tables
ALTER TABLE institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE faculties ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE cohorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE units ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE unit_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE files ENABLE ROW LEVEL SECURITY;
ALTER TABLE discussions ENABLE ROW LEVEL SECURITY;
ALTER TABLE discussion_upvotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE invite_codes ENABLE ROW LEVEL SECURITY;

-- Helper function to check if user is enrolled in a unit
CREATE OR REPLACE FUNCTION user_can_access_unit(unit_uuid UUID, user_uuid UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM unit_enrollments 
        WHERE unit_id = unit_uuid AND user_id = user_uuid
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to check if user belongs to a course group
CREATE OR REPLACE FUNCTION user_can_access_group(group_uuid UUID, user_uuid UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM student_group_assignments sga
        WHERE sga.group_id = group_uuid
          AND sga.student_id = user_uuid
          AND sga.is_active = true
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to get user's department access
CREATE OR REPLACE FUNCTION user_department_access(user_uuid UUID)
RETURNS TABLE(department_id UUID) AS $$
BEGIN
    RETURN QUERY
    SELECT DISTINCT d.id
    FROM departments d
    JOIN faculties f ON d.faculty_id = f.id
    JOIN institutions i ON f.institution_id = i.id
    JOIN cohorts c ON d.id = c.department_id
    JOIN academic_years ay ON c.id = ay.cohort_id
    JOIN semesters s ON ay.id = s.academic_year_id
    JOIN units u ON s.id = u.semester_id
    JOIN unit_enrollments ue ON u.id = ue.unit_id
    WHERE ue.user_id = user_uuid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Institutions: Read-only for authenticated users
CREATE POLICY "Users can view institutions" ON institutions
    FOR SELECT USING (auth.role() = 'authenticated');

-- Faculties: Read-only for users with department access
CREATE POLICY "Users can view faculties" ON faculties
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM user_department_access(auth.uid())
            WHERE department_id = ANY(ARRAY(
                SELECT d.id FROM departments d WHERE d.faculty_id = faculties.id
            ))
        )
    );

-- Departments: Users can only view their own departments
CREATE POLICY "Users can view their departments" ON departments
    FOR SELECT USING (
        id IN (SELECT department_id FROM user_department_access(auth.uid()))
    );

-- Cohorts: Users can only view cohorts in their departments
CREATE POLICY "Users can view their cohorts" ON cohorts
    FOR SELECT USING (
        department_id IN (SELECT department_id FROM user_department_access(auth.uid()))
    );

-- Academic Years: Users can only view years in their cohorts
CREATE POLICY "Users can view their academic years" ON academic_years
    FOR SELECT USING (
        cohort_id IN (
            SELECT c.id FROM cohorts c 
            WHERE c.department_id IN (SELECT department_id FROM user_department_access(auth.uid()))
        )
    );

-- Semesters: Users can only view semesters in their academic years
CREATE POLICY "Users can view their semesters" ON semesters
    FOR SELECT USING (
        academic_year_id IN (
            SELECT ay.id FROM academic_years ay
            JOIN cohorts c ON ay.cohort_id = c.id
            WHERE c.department_id IN (SELECT department_id FROM user_department_access(auth.uid()))
        )
    );

-- Units: Users can only view units they're enrolled in
CREATE POLICY "Users can view enrolled units" ON units
    FOR SELECT USING (user_can_access_unit(id, auth.uid()));

-- Users: Users can view their own profile and others in same units
CREATE POLICY "Users can view own profile" ON users
    FOR SELECT USING (id = auth.uid());

CREATE POLICY "Users can view unit mates" ON users
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM unit_enrollments ue1
            JOIN unit_enrollments ue2 ON ue1.unit_id = ue2.unit_id
            WHERE ue1.user_id = auth.uid() AND ue2.user_id = users.id
        )
    );

-- Unit Enrollments: Users can see enrollments for their units
CREATE POLICY "Users can view unit enrollments" ON unit_enrollments
    FOR SELECT USING (
        user_id = auth.uid() OR 
        user_can_access_unit(unit_id, auth.uid())
    );

-- Announcements: Users can view announcements scoped to their group + period.
-- For unit announcements (unit_id not null), user must also be enrolled in that unit.
CREATE POLICY "Users can view group announcements" ON announcements
    FOR SELECT USING (
        user_can_access_group(group_id, auth.uid())
        AND (unit_id IS NULL OR user_can_access_unit(unit_id, auth.uid()))
    );

-- Announcements: Only class reps can create announcements for their group.
-- For unit announcements, class rep must also be enrolled in that unit.
CREATE POLICY "Class reps can create group announcements" ON announcements
    FOR INSERT WITH CHECK (
        author_id = auth.uid()
        AND user_can_access_group(group_id, auth.uid())
        AND EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid() AND u.role = 'class_rep'
        )
        AND (unit_id IS NULL OR user_can_access_unit(unit_id, auth.uid()))
    );

-- Announcements: Class reps can update/delete their own announcements (within their group)
CREATE POLICY "Class reps can update own group announcements" ON announcements
    FOR UPDATE USING (
        author_id = auth.uid()
        AND user_can_access_group(group_id, auth.uid())
        AND EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid() AND u.role = 'class_rep'
        )
    );

CREATE POLICY "Class reps can delete own group announcements" ON announcements
    FOR DELETE USING (
        author_id = auth.uid()
        AND user_can_access_group(group_id, auth.uid())
        AND EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid() AND u.role = 'class_rep'
        )
    );

-- Files: Users can only view files in their units
CREATE POLICY "Users can view unit files" ON files
    FOR SELECT USING (user_can_access_unit(unit_id, auth.uid()));

-- Files: Enrolled users can upload files
CREATE POLICY "Enrolled users can upload files" ON files
    FOR INSERT WITH CHECK (
        uploader_id = auth.uid() AND
        user_can_access_unit(unit_id, auth.uid())
    );

-- Discussions: Users can view discussions in their units
CREATE POLICY "Users can view unit discussions" ON discussions
    FOR SELECT USING (user_can_access_unit(unit_id, auth.uid()));

-- Discussions: Enrolled users can create discussions
CREATE POLICY "Enrolled users can create discussions" ON discussions
    FOR INSERT WITH CHECK (
        author_id = auth.uid() AND
        user_can_access_unit(unit_id, auth.uid()) AND
        is_locked = false
    );

-- Discussion Upvotes: Users can only upvote in their units
CREATE POLICY "Users can upvote discussions" ON discussion_upvotes
    FOR ALL USING (
        user_id = auth.uid() AND
        user_can_access_unit(discussion_id, auth.uid())
    );

-- Document Embeddings: Users can only access embeddings from their units
CREATE POLICY "Users can access unit embeddings" ON document_embeddings
    FOR SELECT USING (user_can_access_unit(unit_id, auth.uid()));

-- Audit Logs: Users can only view their own audit logs
CREATE POLICY "Users can view own audit logs" ON audit_logs
    FOR SELECT USING (user_id = auth.uid());

-- Invite Codes: Users can only view active codes for their units
CREATE POLICY "Users can view unit invite codes" ON invite_codes
    FOR SELECT USING (
        user_can_access_unit(unit_id, auth.uid()) AND
        is_active = true AND
        (expires_at IS NULL OR expires_at > NOW())
    );

-- Note: Platform-wide admin override policies intentionally removed.
-- Production roles are limited to: student, class_rep.

-- Function to automatically log changes
CREATE OR REPLACE FUNCTION audit_trigger_function()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_logs (user_id, action, table_name, record_id, new_values)
        VALUES (auth.uid(), 'INSERT', TG_TABLE_NAME, NEW.id, to_jsonb(NEW));
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values, new_values)
        VALUES (auth.uid(), 'UPDATE', TG_TABLE_NAME, NEW.id, to_jsonb(OLD), to_jsonb(NEW));
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO audit_logs (user_id, action, table_name, record_id, old_values)
        VALUES (auth.uid(), 'DELETE', TG_TABLE_NAME, OLD.id, to_jsonb(OLD));
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply audit triggers to critical tables
CREATE TRIGGER audit_announcements_trigger
    AFTER INSERT OR UPDATE OR DELETE ON announcements
    FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();

CREATE TRIGGER audit_files_trigger
    AFTER INSERT OR UPDATE OR DELETE ON files
    FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();

CREATE TRIGGER audit_discussions_trigger
    AFTER INSERT OR UPDATE OR DELETE ON discussions
    FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();

CREATE TRIGGER audit_unit_enrollments_trigger
    AFTER INSERT OR UPDATE OR DELETE ON unit_enrollments
    FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();
