-- Check auth schema tables
SELECT count(*) AS auth_table_count FROM pg_tables WHERE schemaname = 'auth';
SELECT tablename FROM pg_tables WHERE schemaname = 'auth' ORDER BY tablename;

-- Check if schema_migrations exists
SELECT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'auth' AND tablename = 'schema_migrations') AS has_schema_migrations;
SELECT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'auth' AND tablename = 'migrations') AS has_migrations;

-- Check storage schema tables
SELECT count(*) AS storage_table_count FROM pg_tables WHERE schemaname = 'storage';
SELECT tablename FROM pg_tables WHERE schemaname = 'storage' ORDER BY tablename;

-- Test search_path as supabase_auth_admin
SET ROLE supabase_auth_admin;
SHOW search_path;
CREATE TABLE IF NOT EXISTS auth._test_migration (id int);
DROP TABLE IF EXISTS auth._test_migration;
RESET ROLE;