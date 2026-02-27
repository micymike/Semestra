-- Reset Database - Keep only users table, drop everything else
-- WARNING: This will delete all data except user accounts

-- Drop all tables in reverse order of dependencies
DROP TABLE IF EXISTS announcements CASCADE;
DROP TABLE IF EXISTS enrollments CASCADE;
DROP TABLE IF EXISTS channels CASCADE;
DROP TABLE IF EXISTS units CASCADE;
DROP TABLE IF EXISTS student_academic_info CASCADE;
DROP TABLE IF EXISTS courses CASCADE;

-- Drop complex hierarchical tables
DROP TABLE IF EXISTS semesters CASCADE;
DROP TABLE IF EXISTS academic_years CASCADE;
DROP TABLE IF EXISTS cohorts CASCADE;
DROP TABLE IF EXISTS departments CASCADE;
DROP TABLE IF EXISTS faculties CASCADE;
DROP TABLE IF EXISTS institutions CASCADE;

-- Drop other complex tables
DROP TABLE IF EXISTS course_groups CASCADE;
DROP TABLE IF EXISTS unit_enrollments CASCADE;
DROP TABLE IF EXISTS file_versions CASCADE;
DROP TABLE IF EXISTS files CASCADE;
DROP TABLE IF EXISTS discussions CASCADE;
DROP TABLE IF EXISTS polls CASCADE;
DROP TABLE IF EXISTS poll_options CASCADE;
DROP TABLE IF EXISTS poll_votes CASCADE;
DROP TABLE IF EXISTS search_index CASCADE;
DROP TABLE IF EXISTS global_search CASCADE;
DROP TABLE IF EXISTS class_calendar CASCADE;
DROP TABLE IF EXISTS archival CASCADE;

-- Drop any remaining tables
DROP TABLE IF EXISTS academic_configs CASCADE;
DROP TABLE IF EXISTS onboarding_steps CASCADE;
DROP TABLE IF EXISTS user_units CASCADE;

-- Note: users table is preserved as it's managed by Supabase Auth
-- The auth.users table should NOT be dropped
