-- Fix missing course record for announcements foreign key
-- This inserts the missing course record that exists in classes but not in courses

-- First, let's see what's in classes vs courses
SELECT 'Classes table:' as info, id, course_name, created_by FROM classes WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';
SELECT 'Courses table:' as info, id, name, created_by FROM courses WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Insert the missing course record
INSERT INTO courses (
  id, 
  code, 
  name, 
  description, 
  duration,
  created_by,
  created_at,
  updated_at
) VALUES (
  '72d50014-4eaf-45c2-ac14-ee0e960ec599',
  'MASSCOMM',
  'Mass Communication',
  'Class created by mosesmichael878@gmail.com',
  4,
  '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246',
  NOW(),
  NOW()
) ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  code = EXCLUDED.code,
  description = EXCLUDED.description,
  updated_at = NOW();

-- Verify the course was inserted
SELECT 'After insert - Courses table:' as info, id, name, code, created_by FROM courses WHERE id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- Also check if there are any enrollments that need to be updated to point to this course
SELECT 'Related enrollments:' as info, id, user_id, course_id, role FROM enrollments WHERE course_id = '72d50014-4eaf-45c2-ac14-ee0e960ec599';

-- If there are no enrollments, create one for the class rep
INSERT INTO enrollments (
  id,
  user_id, 
  course_id, 
  role,
  created_at,
  updated_at
) VALUES (
  gen_random_uuid(),
  '2e5c1917-4ddd-4ff7-b6b1-b9fba910f246',
  '72d50014-4eaf-45c2-ac14-ee0e960ec599',
  'class_rep',
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;
