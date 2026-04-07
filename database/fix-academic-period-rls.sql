-- Fix for academic period RLS policy
-- This updates the RLS policy to allow class reps to create periods
-- even if they don't have proper enrollment records

-- Drop existing policy
DROP POLICY IF EXISTS "Class Reps can manage academic periods" ON academic_periods;

-- Create more flexible policy that checks both enrollments and users table
CREATE POLICY "Class Reps can manage academic periods" ON academic_periods
    FOR ALL USING (
        -- Check if user is class rep via enrollments table
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = academic_periods.course_id
            AND e.role = 'class_rep'
        )
        OR
        -- Check if user is class rep via users table (fallback for direct DB assignments)
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role = 'class_rep'
        )
    );

-- Also update the INSERT policy to be more flexible
DROP POLICY IF EXISTS "Class Reps can insert academic periods" ON academic_periods;

CREATE POLICY "Class Reps can insert academic periods" ON academic_periods
    FOR INSERT WITH CHECK (
        -- Check if user is class rep via enrollments table
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = academic_periods.course_id
            AND e.role = 'class_rep'
        )
        OR
        -- Check if user is class rep via users table (fallback for direct DB assignments)
        EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = auth.uid()
            AND u.role = 'class_rep'
        )
    );
