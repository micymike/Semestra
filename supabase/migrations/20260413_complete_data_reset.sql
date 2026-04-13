-- COMPLETE DATA RESET - DELETE ALL DATA FROM ALL TABLES
-- WARNING: This will delete ALL data in the database!

-- Disable RLS temporarily to allow deletion
ALTER TABLE public.announcements DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.invite_codes DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_enrollments DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_academic_info DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.files DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.units DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_periods DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_periods DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_progress DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tokens DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_group_assignments DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_enrollment_history DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.archival_logs DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.archival_schedules DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_upvotes DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_embeddings DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.embedding_jobs DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_embeddings DISABLE ROW LEVEL SECURITY;

-- Delete all data from all tables (in correct order to avoid foreign key constraints)
DELETE FROM public.announcements;
DELETE FROM public.discussion_upvotes;
DELETE FROM public.enrollments;
DELETE FROM public.class_enrollments;
DELETE FROM public.student_academic_info;
DELETE FROM public.student_group_assignments;
DELETE FROM public.group_enrollment_history;
DELETE FROM public.onboarding_progress;
DELETE FROM public.push_tokens;
DELETE FROM public.invite_codes;
DELETE FROM public.files;
DELETE FROM public.file_embeddings;
DELETE FROM public.document_embeddings;
DELETE FROM public.embedding_jobs;
DELETE FROM public.channels;
DELETE FROM public.units;
DELETE FROM public.class_periods;
DELETE FROM public.academic_periods;
DELETE FROM public.classes;
DELETE FROM public.courses;
DELETE FROM public.audit_logs;
DELETE FROM public.archival_logs;
DELETE FROM public.archival_schedules;

-- Reset auto-increment sequences (only for tables that actually have them)
ALTER SEQUENCE IF EXISTS public.announcements_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.invite_codes_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.enrollments_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.class_enrollments_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.student_academic_info_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.classes_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.units_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.class_periods_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.channels_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.academic_periods_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.courses_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.onboarding_progress_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.push_tokens_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.student_group_assignments_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.group_enrollment_history_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.audit_logs_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.archival_logs_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.archival_schedules_id_seq RESTART WITH 1;
ALTER SEQUENCE IF EXISTS public.discussion_upvotes_id_seq RESTART WITH 1;

-- Re-enable RLS
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_academic_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_group_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_enrollment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archival_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archival_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_upvotes ENABLE ROW LEVEL SECURITY;

-- Clear storage buckets (if they exist)
-- Note: You may need to manually clear storage buckets in Supabase dashboard
-- or use the Supabase client library to delete files

COMMIT;
