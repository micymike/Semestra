-- Test script to verify the course ID fix
-- This will help confirm the getCourseById fix works

-- Test the exact ID that was causing the error
SELECT 
    'TESTING_PROBLEMATIC_ID' as test_case,
    '72d50014-4eaf-45c2-ac14-ee0e960ec599' as test_id;

-- Check if this ID exists in classes table (it should)
SELECT 
    'CLASSES_TABLE_CHECK' as check_type,
    id,
    course_name,
    created_by,
    created_at
FROM classes 
WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Check if this ID exists in courses table (it probably doesn't)
SELECT 
    'COURSES_TABLE_CHECK' as check_type,
    id,
    code,
    name,
    description,
    duration
FROM courses 
WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Verify the units that reference this ID
SELECT 
    'UNITS_REFERENCE_CHECK' as check_type,
    u.id as unit_id,
    u.name as unit_name,
    u.code as unit_code,
    u.class_id,
    u.course_id,
    u.period_id,
    u.created_at,
    CASE 
        WHEN u.class_id = '72d50014-4eaf-45c2-ac14-ee0e960ec599' THEN 'MATCHES_CLASS_ID'
        WHEN u.course_id = '72d50014-4eaf-45c2-ac14-ee0e960ec599' THEN 'MATCHES_COURSE_ID'
        ELSE 'NO_MATCH'
    END as reference_type
FROM units u
WHERE u.class_id = '72d50014-4eaf-45c2-ac14-ee0e960ec599' 
   OR u.course_id = '72d50014-4eaf-45c2-ac14-ee0e960ec599'
ORDER BY u.created_at DESC;

-- Test what the fixed getCourseById should return
SELECT 
    'EXPECTED_COURSE_OBJECT' as result_type,
    '72d50014-4eaf-45c2-ac14-ee0e960ec599' as id,
    'Mass Communication' as code, -- First word of course_name
    'Mass Communication' as name, -- From course_name
    'Class created by [user_id]' as description, -- From created_by
    4 as duration; -- Default duration

-- Check all other class IDs that might have similar issues
SELECT 
    'ALL_CLASS_IDS' as audit_type,
    id,
    course_name,
    created_by,
    CASE 
        WHEN id IN (SELECT id FROM courses) THEN 'EXISTS_IN_BOTH'
        ELSE 'ONLY_IN_CLASSES'
    END as status
FROM classes 
ORDER BY course_name;
