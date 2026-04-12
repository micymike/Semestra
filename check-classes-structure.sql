-- Check the actual structure of the classes table
SELECT 
    column_name,
    data_type,
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_name = 'classes' 
AND table_schema = 'public'
ORDER BY ordinal_position;

-- Check what's actually in the classes table
SELECT 
    id,
    course_name,
    created_by,
    created_at,
    updated_at
FROM classes 
WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Check all columns in classes table to see what we have
SELECT * FROM classes LIMIT 1;
