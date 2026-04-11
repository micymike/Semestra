-- Fix course_code constraint in student_academic_info table
-- Run this in Supabase SQL Editor

-- First, check if the column exists and what constraints it has
-- This will help us understand the current state

-- Option 1: If the column exists with NOT NULL constraint, make it nullable
ALTER TABLE student_academic_info ALTER COLUMN course_code DROP NOT NULL;

-- Option 2: If the column doesn't exist at all, add it as nullable
-- ALTER TABLE student_academic_info ADD COLUMN course_code VARCHAR(20);

-- Option 3: If the column exists but we want to ensure it's properly defined
-- ALTER TABLE student_academic_info ALTER COLUMN course_code TYPE VARCHAR(20);

-- Verify the changes
SELECT column_name, is_nullable, data_type 
FROM information_schema.columns 
WHERE table_name = 'student_academic_info' 
AND column_name = 'course_code';
