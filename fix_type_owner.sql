-- Check current ownership of auth types
SELECT t.typname, r.rolname AS owner, t.typtype
FROM pg_type t
JOIN pg_namespace n ON t.typnamespace = n.oid
JOIN pg_roles r ON t.typowner = r.oid
WHERE n.nspname = 'auth' AND t.typtype IN ('e', 'c', 'd')
ORDER BY t.typname;

-- Fix ALL types in auth schema
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT typname FROM pg_type JOIN pg_namespace ON typnamespace = pg_namespace.oid WHERE nspname = 'auth' AND typtype = 'e' LOOP
    BEGIN
      EXECUTE 'ALTER TYPE auth.' || quote_ident(r.typname) || ' OWNER TO supabase_auth_admin';
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END $$;

-- Specifically fix factor_type
ALTER TYPE auth.factor_type OWNER TO supabase_auth_admin;

-- Verify
SELECT t.typname, r.rolname AS owner
FROM pg_type t
JOIN pg_namespace n ON t.typnamespace = n.oid
JOIN pg_roles r ON t.typowner = r.oid
WHERE n.nspname = 'auth' AND t.typname = 'factor_type';