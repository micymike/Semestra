-- Recreate auth.schema_migrations
CREATE TABLE IF NOT EXISTS auth.schema_migrations (version varchar(255) NOT NULL, PRIMARY KEY(version));
ALTER TABLE auth.schema_migrations OWNER TO supabase_auth_admin;

-- Recreate realtime.schema_migrations
CREATE TABLE IF NOT EXISTS realtime.schema_migrations (version bigint NOT NULL, PRIMARY KEY(version));
ALTER TABLE realtime.schema_migrations OWNER TO supabase_realtime_admin;

-- Recreate storage.migrations
CREATE TABLE IF NOT EXISTS storage.migrations (id int NOT NULL, name varchar NOT NULL, hash varchar NOT NULL, PRIMARY KEY(id));
ALTER TABLE storage.migrations OWNER TO supabase_storage_admin;