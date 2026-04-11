-- Fix foreign key constraint in student_academic_info to point to classes table
-- Run this in Supabase SQL Editor

-- Drop the existing foreign key constraint that points to non-existent courses table
ALTER TABLE student_academic_info DROP CONSTRAINT IF EXISTS student_academic_info_course_id_fkey;

-- Add the correct foreign key constraint pointing to classes table
ALTER TABLE student_academic_info 
ADD CONSTRAINT student_academic_info_course_id_fkey 
FOREIGN KEY (course_id) REFERENCES classes(id) ON DELETE CASCADE;

-- Verify the constraint was added correctly
SELECT
    tc.constraint_name,
    tc.constraint_type,
    kcu.column_name,
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
    ON tc.constraint_name = kcu.constraint_name
    AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
    ON ccu.constraint_name = tc.constraint_name
    AND ccu.table_schema = tc.table_schema
WHERE tc.table_name = 'student_academic_info'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'course_id';
