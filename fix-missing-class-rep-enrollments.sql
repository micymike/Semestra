-- Fix missing class_enrollments for existing class reps
-- This script ensures all class reps who created classes are enrolled in class_enrollments

-- First, let's see how many class reps are missing from class_enrollments
SELECT 
    u.id as user_id,
    u.email,
    u.role as user_role,
    COUNT(c.id) as created_classes_count,
    COUNT(ce.class_id) as class_enrollments_count
FROM users u
LEFT JOIN classes c ON c.created_by = u.id
LEFT JOIN class_enrollments ce ON ce.user_id = u.id AND ce.class_id = c.id
WHERE u.role = 'class_rep'
GROUP BY u.id, u.email, u.role
HAVING COUNT(c.id) > COUNT(ce.class_id) OR COUNT(ce.class_id) = 0;

-- Now fix the missing enrollments
INSERT INTO class_enrollments (user_id, class_id, role, is_active, joined_at)
SELECT 
    c.created_by as user_id,
    c.id as class_id,
    'class_rep' as role,
    true as is_active,
    c.created_at as joined_at
FROM classes c
WHERE c.created_by IN (
    SELECT u.id FROM users u WHERE u.role = 'class_rep'
)
AND NOT EXISTS (
    SELECT 1 FROM class_enrollments ce 
    WHERE ce.user_id = c.created_by AND ce.class_id = c.id
);

-- Verify the fix
SELECT 
    u.id as user_id,
    u.email,
    u.role as user_role,
    COUNT(c.id) as created_classes_count,
    COUNT(ce.class_id) as class_enrollments_count
FROM users u
LEFT JOIN classes c ON c.created_by = u.id
LEFT JOIN class_enrollments ce ON ce.user_id = u.id AND ce.class_id = c.id
WHERE u.role = 'class_rep'
GROUP BY u.id, u.email, u.role
HAVING COUNT(c.id) > 0
ORDER BY u.email;
