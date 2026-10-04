-- Check where schema_migrations exists
SELECT schemaname, tablename FROM pg_tables WHERE tablename = 'schema_migrations';

-- Check storage migrations table
SELECT schemaname, tablename FROM pg_tables WHERE tablename = 'migrations';

-- Drop auth schema_migrations so GoTrue can recreate
DROP TABLE IF EXISTS auth.schema_migrations;

-- Drop storage migrations so storage service can recreate
DROP TABLE IF EXISTS storage.migrations;

-- Also check realtime schema
SELECT schemaname, tablename FROM pg_tables WHERE schemaname = 'realtime' ORDER BY tablename;