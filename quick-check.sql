-- Quick check of table structure and data
-- Run this in your Supabase SQL editor

-- Check enrollments table structure
\d enrollments;

-- Or if \d doesn't work, try this:
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'enrollments' 
ORDER BY ordinal_position;

-- Check what's in enrollments
SELECT * FROM enrollments LIMIT 3;

-- Check your user ID
SELECT id, email FROM auth.users WHERE email = 'mosesmichael878@gmail.com';

-- Check classes you created
SELECT id, code, name, created_by FROM classes 
WHERE created_by = (SELECT id FROM auth.users WHERE email = 'mosesmichael878@gmail.com');

-- Check units you created  
SELECT id, code, name, created_by FROM units 
WHERE created_by = (SELECT id FROM auth.users WHERE email = 'mosesmichael878@gmail.com');
