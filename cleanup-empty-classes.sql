-- Clean up empty classes - keep only classes that have units
-- Run this in your Supabase SQL editor

-- First, let's see which classes have units
SELECT 
    c.id as class_id,
    c.course_name,
    c.created_at,
    COUNT(u.id) as unit_count
FROM classes c
LEFT JOIN units u ON c.id = u.class_id
WHERE c.created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
GROUP BY c.id, c.course_name, c.created_at
ORDER BY c.created_at;

-- First, let's see what tables reference classes to understand all constraints
SELECT 
    tc.table_name, 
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
WHERE tc.constraint_type = 'FOREIGN KEY' 
    AND ccu.table_name = 'classes';

-- Delete all dependent records for empty classes (handle all foreign key constraints)
-- Delete from channels table
DELETE FROM channels 
WHERE class_id IN (
    SELECT c.id
    FROM classes c
    WHERE c.created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
    AND c.id NOT IN (
        SELECT DISTINCT class_id 
        FROM units 
        WHERE created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
    )
);

-- Delete from class_enrollments table
DELETE FROM class_enrollments 
WHERE class_id IN (
    SELECT c.id
    FROM classes c
    WHERE c.created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
    AND c.id NOT IN (
        SELECT DISTINCT class_id 
        FROM units 
        WHERE created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
    )
);

-- Check the structure of invite_codes table first
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'invite_codes' 
  AND table_schema = 'public'
ORDER BY ordinal_position;

-- Delete from invite_codes table (only if it has class_id column)
-- This will be a conditional delete based on the actual structure

-- Now delete the empty classes
DELETE FROM classes 
WHERE created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
AND id NOT IN (
    SELECT DISTINCT class_id 
    FROM units 
    WHERE created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
);

-- Verify the cleanup
SELECT 
    c.id as class_id,
    c.course_name,
    c.created_at,
    COUNT(u.id) as unit_count
FROM classes c
LEFT JOIN units u ON c.id = u.class_id
WHERE c.created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
GROUP BY c.id, c.course_name, c.created_at
ORDER BY c.created_at;
