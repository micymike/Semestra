-- Check database-level settings
SELECT setting FROM pg_settings WHERE name = 'search_path';

-- Check DB-level role settings
SELECT setdatabase::regclass, setrole::regrole, setconfig
FROM pg_db_role_setting
WHERE setrole IN (SELECT oid FROM pg_roles WHERE rolname = 'supabase_auth_admin');

-- Check if supabase_auth_admin can connect and create
SET ROLE supabase_auth_admin;
SHOW search_path;
-- Try exactly what GoTrue does
CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(14) NOT NULL, PRIMARY KEY(version));
RESET ROLE;

-- Check the schema_migrations content
SELECT * FROM auth.schema_migrations ORDER BY version DESC LIMIT 5;