-- Simple debug to check enrollment status
-- Run this in your Supabase SQL editor

-- First, get your user ID
SELECT id, email FROM auth.users WHERE email = 'mosesmichael878@gmail.com';

-- Then check enrollments for that user (replace USER_ID with the actual ID from above)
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
WHERE e.user_id = 'USER_ID_HERE'  -- Replace with actual user ID
ORDER BY e.enrolled_at DESC;

-- Check classes you created
SELECT 
  c.id,
  c.code,
  c.name,
  c.created_by,
  c.created_at
FROM classes c
WHERE c.created_by = 'USER_ID_HERE'  -- Replace with actual user ID
ORDER BY c.created_at DESC;

-- Check units you created
SELECT 
  u.id,
  u.code,
  u.name,
  u.class_id,
  u.created_by,
  u.created_at
FROM units u
WHERE u.created_by = 'USER_ID_HERE'  -- Replace with actual user ID
ORDER BY u.created_at DESC;
