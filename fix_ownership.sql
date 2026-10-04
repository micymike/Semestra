-- Fix ownership for auth schema
ALTER SCHEMA auth OWNER TO supabase_auth_admin;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'auth' LOOP
    EXECUTE 'ALTER TABLE auth.' || quote_ident(r.tablename) || ' OWNER TO supabase_auth_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'auth' LOOP
    EXECUTE 'ALTER SEQUENCE auth.' || quote_ident(r.sequencename) || ' OWNER TO supabase_auth_admin';
  END LOOP;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT routine_name FROM information_schema.routines WHERE routine_schema = 'auth' LOOP
    EXECUTE 'ALTER FUNCTION auth.' || quote_ident(r.routine_name) || '() OWNER TO supabase_auth_admin';
  END LOOP;
END $$;

-- Fix ownership for storage schema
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

-- Fix ownership for realtime schema
ALTER SCHEMA realtime OWNER TO supabase_realtime_admin;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'realtime' LOOP
    EXECUTE 'ALTER TABLE realtime.' || quote_ident(r.tablename) || ' OWNER TO supabase_realtime_admin';
  END LOOP;
END $$;

-- Fix ownership for _realtime schema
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

SELECT 'Ownership fixed' AS result;