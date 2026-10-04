-- Check realtime schema tables
SELECT tablename FROM pg_tables WHERE schemaname = 'realtime' ORDER BY tablename;

-- Check who owns the realtime schema
SELECT n.nspname, n.nspowner::regrole AS owner FROM pg_namespace n WHERE n.nspname = 'realtime';

-- Check realtime schema permissions
SELECT grantee, privilege_type FROM information_schema.schema_privileges WHERE schema_name = 'realtime' ORDER BY grantee, privilege_type;

-- Check if schema_migrations table exists in realtime schema
SELECT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'realtime' AND tablename = 'schema_migrations') AS has_migrations_table;

-- Check realtime users
SELECT rolname, rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname LIKE '%realtime%' OR rolname = 'postgres';