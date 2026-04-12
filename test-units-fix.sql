-- Test script to verify the units fix is working
-- This will help you debug and confirm units are being fetched correctly

-- 1. First, let's see your current units data with the academic periods they belong to
SELECT 
    u.id as unit_id,
    u.name as unit_name,
    u.code as unit_code,
    u.class_id,
    u.course_id,
    u.period_id,
    ap.name as period_name,
    ap.course_id as period_course_id,
    ap.class_id as period_class_id,
    CASE 
        WHEN u.class_id IS NOT NULL THEN 'HAS_CLASS_ID'
        WHEN u.course_id IS NOT NULL THEN 'HAS_COURSE_ID'
        ELSE 'MISSING_BOTH'
    END as unit_type,
    CASE 
        WHEN u.class_id = ap.course_id THEN 'CLASS_MATCHES_PERIOD_COURSE'
        WHEN u.course_id = ap.course_id THEN 'COURSE_MATCHES_PERIOD_COURSE'
        WHEN u.class_id = ap.class_id THEN 'CLASS_MATCHES_PERIOD_CLASS'
        ELSE 'NO_MATCH'
    END as relationship
FROM units u
LEFT JOIN academic_periods ap ON u.period_id = ap.id
ORDER BY u.created_at DESC;

-- 2. Test the exact query the dashboard uses for different scenarios
-- Scenario 1: User is a student with course_id 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb'
WITH student_course AS (
    SELECT 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb' as course_id
)
SELECT 
    'STUDENT_SCENARIO_1' as scenario,
    u.id,
    u.name,
    u.code,
    u.class_id,
    u.course_id,
    u.period_id,
    CASE 
        WHEN u.class_id = sc.course_id OR u.course_id = sc.course_id THEN 'WILL_SHOW'
        ELSE 'WONT_SHOW'
    END as will_appear
FROM student_course sc
LEFT JOIN units u ON (u.class_id = sc.course_id OR u.course_id = sc.course_id)
ORDER BY u.code;

-- Scenario 2: User is a student with course_id '5d0affc1-74d4-4ea8-9908-3dd6fd51a455'
WITH student_course AS (
    SELECT '5d0affc1-74d4-4ea8-9908-3dd6fd51a455' as course_id
)
SELECT 
    'STUDENT_SCENARIO_2' as scenario,
    u.id,
    u.name,
    u.code,
    u.class_id,
    u.course_id,
    u.period_id,
    CASE 
        WHEN u.class_id = sc.course_id OR u.course_id = sc.course_id THEN 'WILL_SHOW'
        ELSE 'WONT_SHOW'
    END as will_appear
FROM student_course sc
LEFT JOIN units u ON (u.class_id = sc.course_id OR u.course_id = sc.course_id)
ORDER BY u.code;

-- Scenario 3: User is class rep with class_id 'ff5df27b-e297-4490-8363-a157ee87e5ff'
WITH class_rep_class AS (
    SELECT 'ff5df27b-e297-4490-8363-a157ee87e5ff' as class_id
)
SELECT 
    'CLASS_REP_SCENARIO_1' as scenario,
    u.id,
    u.name,
    u.code,
    u.class_id,
    u.course_id,
    u.period_id,
    CASE 
        WHEN u.class_id = crc.class_id OR u.course_id = crc.class_id THEN 'WILL_SHOW'
        ELSE 'WONT_SHOW'
    END as will_appear
FROM class_rep_class crc
LEFT JOIN units u ON (u.class_id = crc.class_id OR u.course_id = crc.class_id)
ORDER BY u.code;

-- 3. Check what academic info the user would have
-- For students (replace with actual email):
SELECT 
    sai.course_id,
    sai.course_name,
    sai.current_year,
    sai.joining_year,
    sai.current_period_id,
    u.email,
    u.role,
    'STUDENT_ACADEMIC_INFO' as info_type
FROM student_academic_info sai
JOIN users u ON sai.user_id = u.id
WHERE u.email = 'your_test_email@example.com'  -- Replace with actual email
ORDER BY sai.created_at DESC;

-- For class reps (replace with actual email):
SELECT 
    c.id as class_id,
    c.course_name,
    c.created_by,
    u.email,
    u.role,
    'CLASS_REP_INFO' as info_type
FROM classes c
JOIN users u ON c.created_by = u.id
WHERE u.email = 'your_test_email@example.com'  -- Replace with actual email
ORDER BY c.created_at DESC;

-- 4. Verify period filtering works correctly
-- Test with period_id '8c210d8f-a860-4613-88b0-7b724a1a8981'
WITH test_period AS (
    SELECT '8c210d8f-a860-4613-88b0-7b724a1a8981' as period_id
)
SELECT 
    'PERIOD_FILTERING_TEST' as test,
    u.id,
    u.name,
    u.code,
    u.period_id,
    CASE 
        WHEN u.period_id = tp.period_id THEN 'ACTIVE_PERIOD_UNITS'
        ELSE 'OTHER_PERIOD_UNITS'
    END as period_category
FROM test_period tp
LEFT JOIN units u ON (u.period_id = tp.period_id OR u.period_id IS NOT NULL)
ORDER BY period_category, u.code;
