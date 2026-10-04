-- Verify row counts
SELECT relname AS table_name7, n_live_tup AS row_count
FROM pg_stat_user_tables
WHERE schemaname = 'public'
ORDER BY n_live_tup DESC;

-- Count RLS policies
SELECT count(*) AS total_rls_policies FROM pg_policies WHERE schemaname = 'public';

-- Count constraints
SELECT count(*) AS total_constraints FROM pg_constraint WHERE connamespace = 'public'::regnamespace;

-- Count triggers
SELECT count(*) AS total_triggers FROM pg_trigger WHERE tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace = 'public'::regnamespace);

-- Sample users
SELECT id, email, role, created_at FROM public.users ORDER BY created_at DESC LIMIT 5;