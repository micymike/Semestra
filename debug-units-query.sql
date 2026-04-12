-- Debug query for units not showing in dashboard
-- Based on the data provided, let's check what's happening

-- First, let's see the actual units data
SELECT 
    id,
    name,
    code,
    class_id,
    course_id,
    period_id,
    created_by,
    is_active,
    created_at
FROM units 
ORDER BY created_at DESC;

-- Let's check what the dashboard query is actually doing
-- The dashboard uses this query logic:
-- .from("units")
-- .select("id, name, code, class_id, course_id, period_id")
-- .or(`class_id.eq.${courseId},course_id.eq.${courseId}`)

-- Let's simulate this with a sample course_id
-- Based on your data, let's try with course_id: 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb'

SELECT 
    id,
    name,
    code,
    class_id,
    course_id,
    period_id,
    'MATCH_FOUND' as status
FROM units 
WHERE class_id = 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb' 
   OR course_id = 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb'
ORDER BY code;

-- Let's also check with the other course_id from your data
SELECT 
    id,
    name,
    code,
    class_id,
    course_id,
    period_id,
    'MATCH_FOUND' as status
FROM units 
WHERE class_id = '5d0affc1-74d4-4ea8-9908-3dd6fd51a455' 
   OR course_id = '5d0affc1-74d4-4ea8-9908-3dd6fd51a455'
ORDER BY code;

-- Let's check what academic_info the user might have
-- For students, it queries student_academic_info
SELECT 
    sai.course_id,
    sai.course_name,
    sai.current_year,
    sai.joining_year,
    sai.current_period_id,
    u.role,
    u.email
FROM student_academic_info sai
JOIN users u ON sai.user_id = u.id
WHERE u.email = 'mosesmichael878@gmail.com';  -- Replace with actual email

-- For class reps, it queries classes table
SELECT 
    c.id,
    c.course_name,
    c.created_by,
    u.role,
    u.email
FROM classes c
JOIN users u ON c.created_by = u.id
WHERE u.email = 'mosesmichael878@gmail.com';  -- Replace with actual email

-- Let's check if there are any academic_periods for the courses
SELECT 
    ap.id,
    ap.name,
    ap.course_id,
    ap.class_id,
    ap.is_active,
    ap.joining_year,
    ap.current_year,
    ap.semester
FROM academic_periods ap
WHERE ap.course_id = 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb' 
   OR ap.class_id = 'f1c21edc-6cba-49b4-a7cb-9e196aade4bb'
   OR ap.course_id = '5d0affc1-74d4-4ea8-9908-3dd6fd51a455'
   OR ap.class_id = '5d0affc1-74d4-4ea8-9908-3dd6fd51a455'
ORDER BY ap.created_at DESC;
