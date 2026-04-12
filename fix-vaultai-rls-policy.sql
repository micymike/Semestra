-- Fix VaultAI RLS Policy - Allow users to read extracted_text from files in their units

-- First, let's see what policies currently exist
-- SELECT * FROM pg_policies WHERE tablename = 'files';

-- Drop any existing restrictive policies that might block extracted_text access
DROP POLICY IF EXISTS "Users can view files in their units" ON public.files;

-- Create a comprehensive policy that allows users to read files in their enrolled units
CREATE POLICY "Users can view files in their enrolled units" ON public.files
FOR SELECT USING (
  -- User can access files if they're enrolled in the same unit
  unit_id IN (
    SELECT unit_id FROM class_enrollments 
    WHERE user_id = auth.uid()
  )
  -- OR if they're the uploader
  OR uploader_id = auth.uid()
  -- OR if they're admin/class_rep with broader access
  OR EXISTS (
    SELECT 1 FROM users 
    WHERE id = auth.uid() 
    AND role IN ('admin', 'class_rep')
  )
);

-- Also ensure users can read the extracted_text specifically
CREATE POLICY "Users can read extracted text in their units" ON public.files
FOR SELECT USING (
  unit_id IN (
    SELECT unit_id FROM class_enrollments 
    WHERE user_id = auth.uid()
  )
);

-- Enable RLS on the files table (if not already enabled)
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;

-- Grant necessary permissions
GRANT SELECT ON public.files TO authenticated;
