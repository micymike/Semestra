-- Get all migration versions from cloud DB
SELECT version FROM auth.schema_migrations ORDER BY version;