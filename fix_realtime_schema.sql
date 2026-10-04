-- Create the _realtime schema (needed by realtime service)
CREATE SCHEMA IF NOT EXISTS _realtime;
ALTER SCHEMA _realtime OWNER TO supabase_admin;

-- Grant permissions
GRANT ALL ON SCHEMA _realtime TO supabase_admin;
GRANT USAGE ON SCHEMA _realtime TO postgres;
GRANT ALL ON SCHEMA _realtime TO supabase_realtime_admin;

-- Also ensure realtime schema permissions are correct
GRANT USAGE ON SCHEMA realtime TO postgres;
GRANT ALL ON SCHEMA realtime TO supabase_realtime_admin;

-- Verify
SELECT nspname, nspowner::regrole AS owner FROM pg_namespace WHERE nspname IN ('realtime', '_realtime') ORDER BY nspname;