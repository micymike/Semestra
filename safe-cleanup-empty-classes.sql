-- Safe cleanup script - run step by step to avoid errors
-- Run this in your Supabase SQL editor

-- Step 1: See current classes and their unit counts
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

-- Step 2: See which tables reference classes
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

-- Step 3: Check invite_codes table structure
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'invite_codes' 
  AND table_schema = 'public'
ORDER BY ordinal_position;

-- Step 4: Delete channels for empty classes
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

-- Step 5: Delete class enrollments for empty classes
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

-- Step 5b: Delete class_periods for empty classes
DELETE FROM class_periods 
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

-- Step 5c: Delete academic_periods for empty classes
DELETE FROM academic_periods 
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

-- Step 5d: Delete announcements for empty classes
DELETE FROM announcements 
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

-- Step 5e: Delete files for empty classes
DELETE FROM files 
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

-- Step 6: Delete invite_codes for empty classes (they reference units, not classes directly)
DELETE FROM invite_codes 
WHERE unit_id IN (
    SELECT u.id
    FROM units u
    WHERE u.class_id IN (
        SELECT c.id
        FROM classes c
        WHERE c.created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
        AND c.id NOT IN (
            SELECT DISTINCT class_id 
            FROM units 
            WHERE created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
        )
    )
);

-- Step 7: Finally delete the empty classes
DELETE FROM classes 
WHERE created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
AND id NOT IN (
    SELECT DISTINCT class_id 
    FROM units 
    WHERE created_by = '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246'
);

-- Step 8: Verify the cleanup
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
