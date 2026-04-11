-- Fix foreign key relationships for student_academic_info table
-- Run this in Supabase SQL Editor

-- First, let's check the current structure of student_academic_info
SELECT 
    column_name, 
    data_type, 
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_name = 'student_academic_info' 
ORDER BY ordinal_position;

-- Check if there's already a foreign key constraint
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
    AND tc.constraint_type = 'FOREIGN KEY';

-- Add foreign key constraint from student_academic_info.course_id to classes.id
-- This will allow the relationship query to work properly
ALTER TABLE student_academic_info 
ADD CONSTRAINT student_academic_info_course_id_fkey 
FOREIGN KEY (course_id) REFERENCES classes(id) ON DELETE CASCADE;

-- Also add foreign key for current_period_id if it doesn't exist
ALTER TABLE student_academic_info 
ADD CONSTRAINT student_academic_info_current_period_id_fkey 
FOREIGN KEY (current_period_id) REFERENCES class_periods(id) ON DELETE SET NULL;

-- Verify the foreign keys were added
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
    AND tc.constraint_type = 'FOREIGN KEY';
