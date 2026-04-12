-- Clean up academic periods to ensure consistency
-- This will help fix the units fetching issue

-- First, let's see what we have:
SELECT 
    ap.id,
    ap.name,
    ap.course_id,
    ap.class_id,
    ap.is_active,
    ap.joining_year,
    ap.current_year,
    ap.semester,
    COUNT(u.id) as units_count
FROM academic_periods ap
LEFT JOIN units u ON u.period_id = ap.id
GROUP BY ap.id, ap.name, ap.course_id, ap.class_id, ap.is_active, ap.joining_year, ap.current_year, ap.semester
ORDER BY ap.created_at DESC;

-- Check which classes actually exist
SELECT 
    c.id,
    c.course_name,
    c.created_by,
    COUNT(u.id) as units_for_class
FROM classes c
LEFT JOIN units u ON u.class_id = c.id
GROUP BY c.id, c.course_name, c.created_by
ORDER BY c.created_at DESC;

-- Update academic periods to set class_id to null for consistency
-- Only keep class_id for periods that actually have corresponding classes
UPDATE academic_periods 
SET class_id = NULL 
WHERE class_id IS NOT NULL 
AND class_id NOT IN (SELECT id FROM classes);

-- For periods that have valid class_id, ensure course_id matches the class's course
UPDATE academic_periods 
SET course_id = c.course_id
FROM classes c
WHERE academic_periods.class_id = c.id
AND academic_periods.course_id != c.course_id;

-- After cleanup, verify the results
SELECT 
    ap.id,
    ap.name,
    ap.course_id,
    ap.class_id,
    ap.is_active,
    CASE 
        WHEN ap.class_id IS NOT NULL THEN 'CLASS_BASED'
        ELSE 'COURSE_BASED'
    END as period_type,
    COUNT(u.id) as units_count
FROM academic_periods ap
LEFT JOIN units u ON u.period_id = ap.id
GROUP BY ap.id, ap.name, ap.course_id, ap.class_id, ap.is_active
ORDER BY ap.created_at DESC;
