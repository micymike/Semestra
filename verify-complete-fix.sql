-- Complete verification of the units and courses fix
-- This tests the entire flow from course lookup to units display

-- 1. Verify the class that was causing the error
SELECT 
    'CLASS_VERIFICATION' as test_type,
    c.id,
    c.course_name,
    c.created_by,
    u.email as creator_email,
    'Class exists - should load as course' as status
FROM classes c
JOIN users u ON c.created_by = u.id
WHERE c.id = '780729c0-c02a-460a-a171-4f67f302af21';

-- 2. Check units that should be displayed for this class
SELECT 
    'UNITS_FOR_THIS_CLASS' as test_type,
    u.id as unit_id,
    u.name as unit_name,
    u.code as unit_code,
    u.class_id,
    u.course_id,
    u.period_id,
    CASE 
        WHEN u.class_id = '780729c0-c02a-460a-a171-4f67f302af21' THEN 'WILL_SHOW_IN_DASHBOARD'
        ELSE 'WONT_SHOW'
    END as dashboard_status
FROM units u
WHERE u.class_id = '780729c0-c02a-460a-a171-4f67f302af21' 
   OR u.course_id = '780729c0-c02a-460a-a171-4f67f302af21'
ORDER BY u.code;

-- 3. Test the exact query the dashboard uses for this class
SELECT 
    'DASHBOARD_QUERY_TEST' as test_type,
    u.id,
    u.name,
    u.code,
    u.class_id,
    u.course_id,
    u.period_id,
    'WILL_BE_RETURNED_BY_DASHBOARD_QUERY' as query_result
FROM units u
WHERE u.class_id = '780729c0-c02a-460a-a171-4f67f302af21' 
   OR u.course_id = '780729c0-c02a-460a-a171-4f67f302af21'
ORDER BY u.code;

-- 4. Check what the getCourseById should return for this class
SELECT 
    'EXPECTED_COURSE_OBJECT' as test_type,
    '780729c0-c02a-460a-a171-4f67f302af21' as id,
    'Mathematics' as code, -- First word of course_name
    'Mathematics and Computer Science' as name,
    'Class created by 2e5c1917-4ddd-4ff7-b6b1-b9fba910f246' as description,
    4 as duration;

-- 5. Check academic periods for this class
SELECT 
    'ACADEMIC_PERIODS' as test_type,
    ap.id,
    ap.name,
    ap.course_id,
    ap.class_id,
    ap.is_active,
    CASE 
        WHEN ap.class_id = '780729c0-c02a-460a-a171-4f67f302af21' THEN 'MATCHES_CLASS'
        WHEN ap.course_id = '780729c0-c02a-460a-a171-4f67f302af21' THEN 'MATCHES_COURSE'
        ELSE 'NO_MATCH'
    END as relationship
FROM academic_periods ap
WHERE ap.class_id = '780729c0-c02a-460a-a171-4f67f302af21' 
   OR ap.course_id = '780729c0-c02a-460a-a171-4f67f302af21'
ORDER BY ap.created_at DESC;

-- 6. Test all problematic IDs from your original units data
WITH problematic_ids AS (
    SELECT 'ff5df27b-e297-4490-8363-a157ee87e5ff' as id UNION ALL
    SELECT '72d50014-4eaf-45c2-ac14-ee0e960ec599' as id UNION ALL
    SELECT '780729c0-c02a-460a-a171-4f67f302af21' as id
)
SELECT 
    'ALL_PROBLEMATIC_IDS' as test_type,
    pi.id,
    CASE 
        WHEN c.id IS NOT NULL THEN 'FOUND_IN_CLASSES'
        WHEN co.id IS NOT NULL THEN 'FOUND_IN_COURSES'
        ELSE 'NOT_FOUND'
    END as location,
    COALESCE(c.course_name, co.name, 'Unknown') as name,
    COUNT(u.id) as units_count
FROM problematic_ids pi
LEFT JOIN classes c ON pi.id = c.id
LEFT JOIN courses co ON pi.id = co.id
LEFT JOIN units u ON (u.class_id = pi.id OR u.course_id = pi.id)
GROUP BY pi.id, c.id, c.course_name, co.id, co.name
ORDER BY pi.id;
