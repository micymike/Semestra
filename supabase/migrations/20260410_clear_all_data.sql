-- Clear all data from tables (run this in Supabase SQL Editor)
-- Order matters to respect foreign key constraints

-- Delete in reverse order of dependencies
DELETE FROM file_embeddings;
DELETE FROM embedding_jobs;
DELETE FROM document_embeddings;
DELETE FROM discussion_upvotes;
DELETE FROM user_votes;
DELETE FROM push_tokens;
DELETE FROM audit_logs;
DELETE FROM archival_logs;
DELETE FROM archival_schedules;
DELETE FROM group_enrollment_history;
DELETE FROM student_group_assignments;
DELETE FROM invite_codes;
DELETE FROM student_academic_info;
DELETE FROM class_enrollments;
DELETE FROM class_periods;
DELETE FROM classes;
DELETE FROM files;
DELETE FROM channels;
DELETE FROM announcements;
DELETE FROM units;
DELETE FROM academic_periods;
DELETE FROM enrollments;
DELETE FROM users

-- Note: Don't delete from 'users' table as it contains auth users
-- If you need to reset onboarding progress:
DELETE FROM onboarding_progress;

-- Verify deletion
SELECT 'academic_periods' as table_name, count(*) as rows_remaining FROM academic_periods
UNION ALL
SELECT 'units', count(*) FROM units
UNION ALL
SELECT 'announcements', count(*) FROM announcements
UNION ALL
SELECT 'files', count(*) FROM files
UNION ALL
SELECT 'channels', count(*) FROM channels
UNION ALL
SELECT 'enrollments', count(*) FROM enrollments
UNION ALL
SELECT 'classes', count(*) FROM classes
UNION ALL
SELECT 'class_enrollments', count(*) FROM class_enrollments;