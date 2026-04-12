-- Check the actual structure of the enrollments table
-- Run this in your Supabase SQL editor

-- Check enrollments table structure
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'enrollments' 
  AND table_schema = 'public'
ORDER BY ordinal_position;

-- Check what's actually in the enrollments table
SELECT * FROM enrollments LIMIT 5;

-- Check classes table structure
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'classes' 
  AND table_schema = 'public'
ORDER BY ordinal_position;

-- Check units table structure  
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'units' 
  AND table_schema = 'public'
ORDER BY ordinal_position;

-- Check if there are any enrollment records at all
SELECT COUNT(*) as total_enrollments FROM enrollments;

-- Check if there are any class records at all
SELECT COUNT(*) as total_classes FROM classes;

-- Check if there are any unit records at all
SELECT COUNT(*) as total_units FROM units;
