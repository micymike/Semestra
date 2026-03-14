-- Create a limited service role key for file operations only
-- This key can only access the files table, not the entire database

-- 1. Go to Supabase Dashboard → Settings → API
-- 2. Click "Generate new API key"
-- 3. Set name to "files_service_role_key"
-- 4. Add permissions:
--    - SELECT on files table
--    - INSERT on files table
--    - UPDATE on files table (where uploader_id matches user)
--    - DELETE on files table (where uploader_id matches user)
-- 5. Copy the generated key and use it as EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY

-- SQL to create limited role (run in Supabase SQL Editor):
CREATE ROLE files_service_role;
GRANT USAGE ON SCHEMA public TO files_service_role;
GRANT SELECT ON files TO files_service_role;
GRANT INSERT ON files TO files_service_role;
GRANT UPDATE ON files TO files_service_role;
GRANT DELETE ON files TO files_service_role;
GRANT USAGE ON SEQUENCE files_id_seq TO files_service_role;

-- Generate key for this role
-- This would be your new limited service role key
