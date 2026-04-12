-- Fix RLS policies to support both 'lecturer' and 'class_rep' roles
-- The current policies only allow 'lecturer' role, but the system uses 'class_rep'

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Lecturers can manage announcements" ON announcements;
DROP POLICY IF EXISTS "Lecturers can manage course content" ON units;
DROP POLICY IF EXISTS "Lecturers can manage channels" ON channels;

-- Create new policies that support both roles
CREATE POLICY "Class reps and lecturers can manage announcements" ON announcements
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = announcements.course_id 
            AND e.role IN ('lecturer', 'class_rep')
        )
    );

CREATE POLICY "Class reps and lecturers can manage course content" ON units
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = units.course_id 
            AND e.role IN ('lecturer', 'class_rep')
        )
    );

CREATE POLICY "Class reps and lecturers can manage channels" ON channels
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = channels.course_id 
            AND e.role IN ('lecturer', 'class_rep')
        )
    );

-- Enable RLS on all tables
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE units ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels ENABLE ROW LEVEL SECURITY;
