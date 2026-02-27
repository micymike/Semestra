-- Patch to fix announcements join with public.users table
-- This allows PostgREST to resolve the 'author' relation correctly

-- Add foreign key to public.users if not exists
-- Note: author_id already references auth.users(id), which is fine for data integrity,
-- but PostgREST needs a public schema reference for client-side joins.

ALTER TABLE announcements 
DROP CONSTRAINT IF EXISTS announcements_author_id_public_fkey;

ALTER TABLE announcements
ADD CONSTRAINT announcements_author_id_public_fkey
FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE;

-- Ensure RLS allows selecting from users table
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users are viewable by everyone" 
ON users FOR SELECT 
USING (true);
