-- Check user academic info to understand the courseId being used
-- This will help identify why units aren't showing up

-- Check if user is a class rep (look at classes table)
SELECT 
    c.id as class_id,
    c.course_name,
    c.created_by as user_id,
    u.email,
    u.role as user_role,
    'CLASS_REP' as user_type
FROM classes c
JOIN users u ON c.created_by = u.id
WHERE u.email = 'your_email@example.com'  -- Replace with actual email
ORDER BY c.created_at DESC;

-- Check if user is a student (look at student_academic_info table)
SELECT 
    sai.course_id,
    sai.course_name,
    sai.current_year,
    sai.joining_year,
    sai.current_period_id,
    u.email,
    u.role as user_role,
    'STUDENT' as user_type
FROM student_academic_info sai
JOIN users u ON sai.user_id = u.id
WHERE u.email = 'your_email@example.com'  -- Replace with actual email
ORDER BY sai.created_at DESC;

-- Check what units would be returned for each possible course_id from your data
-- Test with course_id from student_academic_info
WITH test_course_ids AS (
    SELECT 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb' as course_id UNION ALL
    SELECT '5d0affc1-74d4-4ea8-9908-3dd6fd51a455' as course_id UNION ALL
    SELECT 'ff5df27b-e297-4490-8363-a157ee87e5ff' as course_id UNION ALL
    SELECT '72d50014-4eaf-45c2-ac14-ee0e960ec599' as course_id UNION ALL
    SELECT '780729c0-c02a-460a-a171-4f67f302af21' as course_id
)
SELECT 
    tci.course_id,
    u.id as unit_id,
    u.name as unit_name,
    u.code as unit_code,
    u.class_id,
    u.course_id,
    u.period_id,
    CASE 
        WHEN u.class_id = tci.course_id OR u.course_id = tci.course_id 
        THEN 'MATCH_FOUND'
        ELSE 'NO_MATCH'
    END as match_status
FROM test_course_ids tci
LEFT JOIN units u ON (u.class_id = tci.course_id OR u.course_id = tci.course_id)
ORDER BY tci.course_id, u.code;
