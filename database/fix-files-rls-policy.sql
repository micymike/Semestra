-- Fix RLS policy to allow regular users to upload files
-- Allow all enrolled users to upload files (not just class reps)

-- Drop existing restrictive policy
DROP POLICY IF EXISTS "Class Reps can manage files" ON files;

-- Create new policy that allows all enrolled users to insert files
CREATE POLICY "Users can upload files" ON files
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = files.course_id
        )
    );

-- Allow class reps and lecturers to update/delete files
CREATE POLICY "Class Reps can manage files" ON files
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = files.course_id 
            AND e.role IN ('class_rep', 'lecturer')
        )
    );

CREATE POLICY "Class Reps can delete files" ON files
    FOR DELETE USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = files.course_id 
            AND e.role IN ('class_rep', 'lecturer')
        )
    );

-- Allow all enrolled users to update their own files (title, description, etc)
CREATE POLICY "Users can update own files" ON files
    FOR UPDATE USING (
        uploader_id = auth.uid()
    );
