-- Debug the course ID issue
-- The error shows course ID 72d50014-4eaf-45c2-ac14-ee0e960ec599 not found in courses table

-- Check if this ID exists in courses table
SELECT 
    'COURSES_TABLE' as table_name,
    id,
    code,
    name,
    department,
    faculty
FROM courses 
WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Check if this ID exists in classes table
SELECT 
    'CLASSES_TABLE' as table_name,
    id,
    course_name,
    department,
    faculty,
    created_by
FROM classes 
WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Check what units reference this ID
SELECT 
    'UNITS_REFERENCING_THIS_ID' as reference_type,
    id,
    name,
    code,
    class_id,
    course_id,
    period_id,
    created_by
FROM units 
WHERE class_id = '72d50014-4eaf-45c2-ac14-ee0e960ec599' 
   OR course_id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Check all courses and classes to understand the data structure
SELECT 
    'ALL_COURSES' as table_name,
    id,
    code,
    name,
    department,
    faculty
FROM courses 
ORDER BY name;

SELECT 
    'ALL_CLASSES' as table_name,
    id,
    course_name,
    department,
    faculty,
    created_by
FROM classes 
ORDER BY course_name;

-- Check if there's a relationship between courses and classes
SELECT 
    'COURSE_CLASS_RELATIONSHIP' as relationship,
    c.id as course_id,
    c.name as course_name,
    cl.id as class_id,
    cl.course_name as class_name,
    cl.department as class_department,
    cl.faculty as class_faculty
FROM courses c
FULL OUTER JOIN classes cl ON c.name = cl.course_name
ORDER BY c.name, cl.course_name;
