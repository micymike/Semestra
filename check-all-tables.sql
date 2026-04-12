-- Check all tables that might contain enrollment data
-- Run this in your Supabase SQL editor

-- List all tables in the database
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name LIKE '%enroll%' 
ORDER BY table_name;

-- Also check for any tables with 'unit' in the name
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name LIKE '%unit%' 
ORDER BY table_name;

-- Check if unit_enrollments table exists and has data
SELECT COUNT(*) as unit_enrollments_count FROM unit_enrollments;

-- Check a few records from unit_enrollments if it exists
SELECT * FROM unit_enrollments LIMIT 3;

-- Check your user ID first
SELECT id, email FROM auth.users WHERE email = 'mosesmichael878@gmail.com';
