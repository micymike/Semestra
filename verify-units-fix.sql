-- Verification script to check if units are now being fetched correctly
-- Run this after implementing the fix

-- 1. Check what user role and academic info they have
-- Replace 'user_email@example.com' with actual email to test

-- For Class Reps:
SELECT 
    'CLASS_REP' as user_type,
    c.id as course_id_used_in_query,
    c.course_name,
    u.email,
    u.role,
    'Units that should appear:' as description,
    COUNT(u.id) as expected_units
FROM classes c
JOIN users u ON c.created_by = u.id
LEFT JOIN units un ON un.class_id = c.id
WHERE u.email = 'user_email@example.com'  -- Replace with actual email
GROUP BY c.id, c.course_name, u.email, u.role;

-- For Students:
SELECT 
    'STUDENT' as user_type,
    sai.course_id as course_id_used_in_query,
    sai.course_name,
    u.email,
    u.role,
    'Units that should appear:' as description,
    COUNT(un.id) as expected_units
FROM student_academic_info sai
JOIN users u ON sai.user_id = u.id
LEFT JOIN units un ON (un.class_id = sai.course_id OR un.course_id = sai.course_id)
WHERE u.email = 'user_email@example.com'  -- Replace with actual email
GROUP BY sai.course_id, sai.course_name, u.email, u.role;

-- 2. Show actual units that would be returned for each course_id from your data
WITH debug_query AS (
    SELECT 
        'f1c21edc-6cba-49b4-a7cb-9e196aade4bb' as course_id, 'Test Course 1' as course_name UNION ALL
    SELECT '5d0affc1-74d4-4ea8-9908-3dd6fd51a455', 'Test Course 2' UNION ALL
    SELECT 'ff5df27b-e297-4490-8363-a157ee87e5ff', 'Test Course 3' UNION ALL
    SELECT '72d50014-4eaf-45c2-ac14-ee0e960ec599', 'Test Course 4' UNION ALL
    SELECT '780729c0-c02a-460a-a171-4f67f302af21', 'Test Course 5'
)
SELECT 
    dq.course_name,
    u.id,
    u.name,
    u.code,
    u.class_id,
    u.course_id,
    u.period_id,
    CASE 
        WHEN u.class_id = dq.course_id THEN 'MATCHES_CLASS_ID'
        WHEN u.course_id = dq.course_id THEN 'MATCHES_COURSE_ID'
        ELSE 'NO_MATCH'
    END as match_type,
    CASE 
        WHEN u.class_id = dq.course_id OR u.course_id = dq.course_id THEN 'WILL_SHOW'
        ELSE 'WONT_SHOW'
    END as will_appear
FROM debug_query dq
LEFT JOIN units u ON (u.class_id = dq.course_id OR u.course_id = dq.course_id)
ORDER BY dq.course_name, u.code;

-- 3. Check for any units with null course_id that might cause issues
SELECT 
    id,
    name,
    code,
    class_id,
    course_id,
    period_id,
    'WARNING: course_id is null' as issue
FROM units 
WHERE course_id IS NULL
ORDER BY created_at DESC;

-- 4. Verify all units have created_by set (for RLS policies)
SELECT 
    id,
    name,
    code,
    created_by,
    CASE 
        WHEN created_by IS NULL THEN 'MISSING_CREATED_BY'
        ELSE 'OK'
    END as status
FROM units 
ORDER BY created_at DESC;
