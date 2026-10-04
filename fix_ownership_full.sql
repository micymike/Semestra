-- Comprehensive ownership fix for auth, storage, realtime schemas

-- AUTH SCHEMA → supabase_auth_admin
ALTER SCHEMA auth OWNER TO supabase_auth_admin;

-- Tables
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'auth' LOOP
    EXECUTE 'ALTER TABLE auth.' || quote_ident(r.tablename) || ' OWNER TO supabase_auth_admin';
  END LOOP;
END $$;

-- Sequences
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'auth' LOOP
    EXECUTE 'ALTER SEQUENCE auth.' || quote_ident(r.sequencename) || ' OWNER TO supabase_auth_admin';
  END LOOP;
END $$;

-- Functions
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT proname, oidvectortypes(proargtypes) AS args FROM pg_proc JOIN pg_namespace ON pronamespace = pg_namespace.oid WHERE nspname = 'auth' LOOP
    EXECUTE 'ALTER FUNCTION auth.' || quote_ident(r.proname) || '(' || r.args || ') OWNER TO supabase_auth_admin';
  END LOOP;
END $$;

-- Types (enums, composites, domains)
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT typname FROM pg_type JOIN pg_namespace ON typnamespace = pg_namespace.oid WHERE nspname = 'auth' AND typtype IN ('e', 'c', 'd') LOOP
    EXECUTE 'ALTER TYPE auth.' || quote_ident(r.typname) || ' OWNER TO supabase_auth_admin';
  END LOOP;
END $$;

-- Views
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT viewname FROM pg_views WHERE schemaname = 'auth' LOOP
    EXECUTE 'ALTER VIEW auth.' || quote_ident(r.viewname) || ' OWNER TO supabase_auth_admin';
  END LOOP;
END $$;

-- Materialized Views
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT matviewname FROM pg_matviews WHERE schemaname = 'auth' LOOP
    EXECUTE 'ALTER MATERIALIZED VIEW auth.' || quote_ident(r.matviewname) || ' OWNER TO supabase_auth_admin';
  END LOOP;
END $$;

-- STORAGE SCHEMA → supabase_storage_admin
ALTER SCHEMA storage OWNER TO supabase_storage_admin;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'storage' LOOP
    EXECUTE 'ALTER TABLE storage.' || quote_ident(r.tablename) || ' OWNER TO supabase_storage_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'storage' LOOP
    EXECUTE 'ALTER SEQUENCE storage.' || quote_ident(r.sequencename) || ' OWNER TO supabase_storage_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT proname, oidvectortypes(proargtypes) AS args FROM pg_proc JOIN pg_namespace ON pronamespace = pg_namespace.oid WHERE nspname = 'storage' LOOP
    EXECUTE 'ALTER FUNCTION storage.' || quote_ident(r.proname) || '(' || r.args || ') OWNER TO supabase_storage_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT typname FROM pg_type JOIN pg_namespace ON typnamespace = pg_namespace.oid WHERE nspname = 'storage' AND typtype IN ('e', 'c', 'd') LOOP
    EXECUTE 'ALTER TYPE storage.' || quote_ident(r.typname) || ' OWNER TO supabase_storage_admin';
  END LOOP;
END $$;

-- REALTIME SCHEMA → supabase_realtime_admin
ALTER SCHEMA realtime OWNER TO supabase_realtime_admin;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'realtime' LOOP
    EXECUTE 'ALTER TABLE realtime.' || quote_ident(r.tablename) || ' OWNER TO supabase_realtime_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'realtime' LOOP
    EXECUTE 'ALTER SEQUENCE realtime.' || quote_ident(r.sequencename) || ' OWNER TO supabase_realtime_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT proname, oidvectortypes(proargtypes) AS args FROM pg_proc JOIN pg_namespace ON pronamespace = pg_namespace.oid WHERE nspname = 'realtime' LOOP
    EXECUTE 'ALTER FUNCTION realtime.' || quote_ident(r.proname) || '(' || r.args || ') OWNER TO supabase_realtime_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT typname FROM pg_type JOIN pg_namespace ON typnamespace = pg_namespace.oid WHERE nspname = 'realtime' AND typtype IN ('e', 'c', 'd') LOOP
    EXECUTE 'ALTER TYPE realtime.' || quote_ident(r.typname) || ' OWNER TO supabase_realtime_admin';
  END LOOP;
END $$;

-- _REALTIME SCHEMA → supabase_realtime_admin
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT nspname FROM pg_namespace WHERE nspname = '_realtime' LOOP
    EXECUTE 'ALTER SCHEMA _realtime OWNER TO supabase_realtime_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = '_realtime' LOOP
    EXECUTE 'ALTER TABLE _realtime.' || quote_ident(r.tablename) || ' OWNER TO supabase_realtime_admin';
  END LOOP;
END $$;

SELECT 'All ownership fixed' AS result;