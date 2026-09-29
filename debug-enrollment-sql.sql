-- Debug script to check enrollment status
-- Run this in your Supabase SQL editor

-- Get the user ID for mosesmichael878@gmail.com
SELECT id, email FROM auth.users WHERE email = 'mosesmichael878@gmail.com';

-- Check enrollments table for this user
SELECT 
  e.id,
  e.user_id,
  e.unit_id,
  e.role,
  e.is_active,
  e.enrolled_at,
  u.name as unit_name,
  u.code as unit_code
FROM enrollments e
LEFT JOIN units u ON e.unit_id = u.id
WHERE e.user_id = (SELECT id FROM auth.users WHERE email = 'mosesmichael878@gmail.com')
ORDER BY e.enrolled_at DESC;

-- Check classes table for this user (class rep)
SELECT 
  c.id,
  c.code,
  c.name,
  c.created_by,
  c.created_at
FROM classes c
WHERE c.created_by = (SELECT id FROM auth.users WHERE email = 'mosesmichael878@gmail.com')
ORDER BY c.created_at DESC;

-- Check units table for this user
SELECT 
  u.id,
  u.code,
  u.name,
  u.class_id,
  u.created_by,
  u.created_at
FROM units u
WHERE u.created_by = (SELECT id FROM auth.users WHERE email = 'mosesmichael878@gmail.com')
ORDER BY u.created_at DESC;

-- Check unit_enrollments table for this user
SELECT 
  ue.id,
  ue.user_id,
  ue.unit_id,
  ue.role,
  ue.joined_at,
  u.name as unit_name,
  u.code as unit_code
FROM unit_enrollments ue
LEFT JOIN units u ON ue.unit_id = u.id
WHERE ue.user_id = (SELECT id FROM auth.users WHERE email = 'mosesmichael878@gmail.com')
ORDER BY ue.joined_at DESC;

-- Check if there are any enrollment records at all
SELECT COUNT(*) as total_enrollments FROM enrollments;

-- Check if there are any class records at all
SELECT COUNT(*) as total_classes FROM classes;

-- Check if there are any unit records at all
SELECT COUNT(*) as total_units FROM units;

-- Check if there are any unit_enrollments records at all
SELECT COUNT(*) as total_unit_enrollments FROM unit_enrollments;
