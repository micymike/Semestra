-- Fix VaultAI RLS Policy - Allow users to read extracted_text from files in their units

-- Drop old/broken policies
DROP POLICY IF EXISTS "Users can view files in their units" ON public.files;
DROP POLICY IF EXISTS "Users can view course files" ON public.files;
DROP POLICY IF EXISTS "Users can read extracted text in their units" ON public.files;
DROP POLICY IF EXISTS "Users can view files in their enrolled units" ON public.files;

-- Create a comprehensive policy that allows users to read files in their enrolled units
CREATE POLICY "Users can view files in their enrolled units" ON public.files
FOR SELECT USING (
  -- User can access files if enrolled in the class that owns the unit
  unit_id IN (
    SELECT u.id FROM units u
    JOIN class_enrollments ce ON u.class_id = ce.class_id
    WHERE ce.user_id = auth.uid() AND ce.is_active = true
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

-- Enable RLS on the files table (if not already enabled)
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;

-- Grant necessary permissions
GRANT SELECT ON public.files TO authenticated;
