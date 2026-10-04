-- Check search_path for realtime admin
SHOW search_path;

-- Check search_path for supabase_realtime_admin specifically
SELECT rolname, rolconfig FROM pg_roles WHERE rolname = 'supabase_realtime_admin';

-- Check ACL on realtime schema
SELECT nspname, nspacl FROM pg_namespace WHERE nspname = 'realtime';

-- Check grants on realtime schema using aclexplode
SELECT nspname, 
       (aclexplode(nspacl)).grantee::regrole AS grantee,
       (aclexplode(nspacl)).privilege_type AS privilege,
       (aclexplode(nspacl)).is_grantable AS grantable
FROM pg_namespace WHERE nspname = 'realtime';

-- Check schema_migrations content
SELECT count(*) AS migration_count FROM realtime.schema_migrations;

-- Check the first few migrations
SELECT * FROM realtime.schema_migrations ORDER BY version LIMIT 5;