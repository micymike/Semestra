-- Check roles and their search_path
SELECT rolname, rolconfig LIKE '%search_path%' AS has_search_path, rolconfig
FROM pg_roles
WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'supabase_realtime_admin', 'authenticator', 'anon', 'service_role', 'postgres', 'supabase_admin')
ORDER BY rolname;

-- Check if schemas exist
SELECT nspname, nspowner::regrole AS owner
FROM pg_namespace
WHERE nspname IN ('auth', 'storage', 'realtime', '_realtime', 'public', 'graphql_public', 'pgsodium', 'vault', 'extensions')
ORDER BY nspname;

-- Check search_path for key roles
SELECT rolname, setting AS search_path
FROM pg_roles r
LEFT JOIN pg_db_role_setting rs ON rs.setrole = r.oid
CROSS JOIN LATERAL (SELECT unnest(rs.setconfig)) AS s(setting)
WHERE r.rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'supabase_realtime_admin')
AND setting LIKE 'search_path%'
ORDER BY rolname;