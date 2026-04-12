-- Comprehensive fix for announcements RLS policy
-- This addresses multiple potential issues with role checking

-- First, let's drop all existing announcement policies
DROP POLICY IF EXISTS "Lecturers can manage announcements" ON announcements;
DROP POLICY IF EXISTS "Class reps and lecturers can manage announcements" ON announcements;
DROP POLICY IF EXISTS "Users can view announcements" ON announcements;
DROP POLICY IF EXISTS "Enable read access for all users" ON announcements;
DROP POLICY IF EXISTS "Enable insert for authenticated users based on role" ON announcements;

-- Create a comprehensive policy that checks multiple role sources
CREATE POLICY "Comprehensive announcement management" ON announcements
    FOR ALL USING (
        -- Allow if user has class_rep role in users table (global role)
        EXISTS (
            SELECT 1 FROM users 
            WHERE users.id = auth.uid() 
            AND users.role = 'class_rep'
        )
        OR
        -- Allow if user has class_rep role in enrollments table (course-specific)
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = announcements.course_id 
            AND e.role IN ('lecturer', 'class_rep')
            AND e.is_active = true
        )
        OR
        -- Allow if user has class_rep role in class_enrollments table
        EXISTS (
            SELECT 1 FROM class_enrollments ce 
            WHERE ce.user_id = auth.uid() 
            AND ce.class_id = announcements.course_id 
            AND ce.role IN ('lecturer', 'class_rep')
            AND ce.is_active = true
        )
        OR
        -- Allow if user created a class (class rep by definition)
        EXISTS (
            SELECT 1 FROM classes c 
            WHERE c.created_by = auth.uid() 
            AND c.id = announcements.course_id
        )
        OR
        -- Allow reading for any authenticated user (students can read)
        (auth.uid() IS NOT NULL AND TG_OP = 'SELECT')
    );

-- Create a separate policy for students to read announcements
CREATE POLICY "Students can read announcements" ON announcements
    FOR SELECT USING (
        -- Any authenticated user can read announcements
        auth.uid() IS NOT NULL
        AND (
            -- If they're enrolled in the course
            EXISTS (
                SELECT 1 FROM enrollments e 
                WHERE e.user_id = auth.uid() 
                AND e.course_id = announcements.course_id 
                AND e.is_active = true
            )
            OR
            EXISTS (
                SELECT 1 FROM class_enrollments ce 
                WHERE ce.user_id = auth.uid() 
                AND ce.class_id = announcements.course_id 
                AND ce.is_active = true
            )
            OR
            EXISTS (
                SELECT 1 FROM student_academic_info sai 
                WHERE sai.user_id = auth.uid() 
                AND sai.course_id = announcements.course_id 
                AND sai.is_archived = false
            )
        )
    );

-- Ensure RLS is enabled
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;

-- Also fix the users table RLS to ensure role checking works
DROP POLICY IF EXISTS "Users can view own profile" ON users;
DROP POLICY IF EXISTS "Users can update own profile" ON users;

CREATE POLICY "Users can manage own profile" ON users
    FOR ALL USING (auth.uid() = id);

-- Enable RLS on users table
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Grant necessary permissions
GRANT ALL ON announcements TO authenticated;
GRANT ALL ON users TO authenticated;
GRANT SELECT ON enrollments TO authenticated;
GRANT SELECT ON class_enrollments TO authenticated;
GRANT SELECT ON classes TO authenticated;
GRANT SELECT ON student_academic_info TO authenticated;