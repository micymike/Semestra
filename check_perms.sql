-- Check schema permissions
SELECT
  n.nspname AS schema,
  r.rolname AS role,
  pg_catalog.has_schema_privilege(r.oid, n.oid, 'USAGE') AS can_usage,
  pg_catalog.has_schema_privilege(r.oid, n.oid, 'CREATE') AS can_create
FROM pg_namespace n
CROSS JOIN pg_roles r
WHERE n.nspname IN ('auth', 'storage', 'realtime', '_realtime', 'public')
AND r.rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'supabase_realtime_admin', 'authenticator', 'anon', 'service_role')
ORDER BY n.nspname, r.rolname;

-- Check ACL on schemas
SELECT nspname, nspacl FROM pg_namespace WHERE nspname IN ('auth', 'storage', 'realtime') ORDER BY nspname;