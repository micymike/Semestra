-- Fix RLS Policy for Files Table
-- This policy allows authenticated users to read files for units they're enrolled in

-- First, drop any existing policies on the files table
DROP POLICY IF EXISTS "Users can view files" ON files;
DROP POLICY IF EXISTS "Users can insert files" ON files;
DROP POLICY IF EXISTS "Users can update files" ON files;
DROP POLICY IF EXISTS "Users can delete files" ON files;

-- Create a policy that allows authenticated users to read files
-- if they are enrolled in the unit
CREATE POLICY "Users can view files" ON files
FOR SELECT USING (
  auth.role() = 'authenticated' AND
  unit_id IN (
    SELECT unit_id FROM unit_enrollments 
    WHERE user_id = auth.uid()
  )
);

-- Create a policy that allows authenticated users to insert files
-- if they are enrolled in the unit
CREATE POLICY "Users can insert files" ON files
FOR INSERT WITH CHECK (
  auth.role() = 'authenticated' AND
  uploader_id = auth.uid() AND
  unit_id IN (
    SELECT unit_id FROM unit_enrollments 
    WHERE user_id = auth.uid()
  )
);

-- Create a policy that allows users to update their own files
CREATE POLICY "Users can update own files" ON files
FOR UPDATE USING (
  auth.role() = 'authenticated' AND
  uploader_id = auth.uid()
);

-- Create a policy that allows users to delete their own files
CREATE POLICY "Users can delete own files" ON files
FOR DELETE USING (
  auth.role() = 'authenticated' AND
  uploader_id = auth.uid()
);

-- Alternative: Simple policy that allows any authenticated user to read files
-- Uncomment this if you want simpler access control
/*
DROP POLICY IF EXISTS "Users can view files" ON files;
CREATE POLICY "Users can view files" ON files
FOR SELECT USING (auth.role() = 'authenticated');
*/
