-- Seed Simple Schema v2.0 with Demonstration Data
-- Shows how Class Reps create periods and students select them

-- Insert basic courses
INSERT INTO courses (code, name, description, duration) VALUES
('CS101', 'Introduction to Computer Science', 'Fundamentals of programming and computer science concepts', 4),
('CS201', 'Data Structures', 'Advanced data structures and algorithms', 4),
('CS301', 'Database Systems', 'Relational database design and SQL', 4),
('SCM211', 'Mathematics and Computer Science', 'Combined mathematics and computer science program', 4)
ON CONFLICT (code) DO NOTHING;

-- Create sample users (these would normally come from auth)
-- For demonstration, we'll use UUIDs - in reality these come from auth.users

-- Create enrollments with different joining years to show flexibility
-- Students who joined in different years can select appropriate periods
INSERT INTO enrollments (user_id, course_id, joining_year, role) VALUES
-- 2024 cohort (current 2nd year students)
('550e8400-e29b-41d4-a716-44761938430d', (SELECT id FROM courses WHERE code = 'SCM211'), 2024, 'student'),
('550e8400-e29b-41d4-a716-44761938430e', (SELECT id FROM courses WHERE code = 'SCM211'), 2024, 'student'),
-- 2023 cohort (current 3rd year students)
('550e8400-e29b-41d4-a716-44761938430f', (SELECT id FROM courses WHERE code = 'SCM211'), 2023, 'student'),
-- 2025 cohort (current 1st year students)
('550e8400-e29b-41d4-a716-44761938431a', (SELECT id FROM courses WHERE code = 'SCM211'), 2025, 'student'),
-- Class Rep for 2024 cohort
('550e8400-e29b-41d4-a716-44761938431b', (SELECT id FROM courses WHERE code = 'SCM211'), 2024, 'class_rep')
ON CONFLICT (user_id, course_id) DO NOTHING;

-- Class Rep creates academic periods for their joining year (2024)
INSERT INTO academic_periods (course_id, joining_year, name, slug, sequence, start_date, end_date, created_by) VALUES
-- For 2024 cohort - First Semester (completed)
((SELECT id FROM courses WHERE code = 'SCM211'), 2024, 'First Semester', 'first-semester', 1, '2024-09-01', '2025-01-31', '550e8400-e29b-41d4-a716-44761938431b'),
-- For 2024 cohort - Second Semester (current)
((SELECT id FROM courses WHERE code = 'SCM211'), 2024, 'Second Semester', 'second-semester', 2, '2025-02-01', '2025-07-31', '550e8400-e29b-41d4-a716-44761938431b'),
-- For 2023 cohort - Third Year periods (they're ahead)
((SELECT id FROM courses WHERE code = 'SCM211'), 2023, 'First Semester', 'first-semester', 1, '2024-09-01', '2025-01-31', '550e8400-e29b-41d4-a716-44761938431b'),
((SELECT id FROM courses WHERE code = 'SCM211'), 2023, 'Second Semester', 'second-semester', 2, '2025-02-01', '2025-07-31', '550e8400-e29b-41d4-a716-44761938431b'),
-- For 2025 cohort - First Year periods (they're behind)
((SELECT id FROM courses WHERE code = 'SCM211'), 2025, 'First Semester', 'first-semester', 1, '2025-09-01', '2026-01-31', '550e8400-e29b-41d4-a716-44761938431b')
ON CONFLICT (course_id, joining_year, slug) DO NOTHING;

-- Students select their current period based on their joining year
-- This shows flexibility - students can be in different periods based on their progress

-- 2024 cohort students - currently in Second Semester
INSERT INTO student_academic_info (user_id, course_id, course_code, course_name, joining_year, current_year, current_period_id, group_name) VALUES
('550e8400-e29b-41d4-a716-44761938430d', (SELECT id FROM courses WHERE code = 'SCM211'), 'SCM211', 'Mathematics and Computer Science', 2024, 2, 
    (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2024 AND slug = 'second-semester'), 'General Class'),
('550e8400-e29b-41d4-a716-44761938430e', (SELECT id FROM courses WHERE code = 'SCM211'), 'SCM211', 'Mathematics and Computer Science', 2024, 2,
    (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2024 AND slug = 'second-semester'), 'General Class')
ON CONFLICT (user_id) DO NOTHING;

-- 2023 cohort student - currently in Second Semester (3rd year, ahead)
INSERT INTO student_academic_info (user_id, course_id, course_code, course_name, joining_year, current_year, current_period_id, group_name) VALUES
('550e8400-e29b-41d4-a716-44761938430f', (SELECT id FROM courses WHERE code = 'SCM211'), 'SCM211', 'Mathematics and Computer Science', 2023, 3,
    (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2023 AND slug = 'second-semester'), 'General Class')
ON CONFLICT (user_id) DO NOTHING;

-- 2025 cohort student - currently in First Semester (1st year, behind)
INSERT INTO student_academic_info (user_id, course_id, course_code, course_name, joining_year, current_year, current_period_id, group_name) VALUES
('550e8400-e29b-41d4-a716-44761938431a', (SELECT id FROM courses WHERE code = 'SCM211'), 'SCM211', 'Mathematics and Computer Science', 2025, 1,
    (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2025 AND slug = 'first-semester'), 'General Class')
ON CONFLICT (user_id) DO NOTHING;

-- Create units for each period
-- 2024 cohort - Second Semester units
INSERT INTO units (course_id, period_id, code, name, description) VALUES
((SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2024 AND slug = 'second-semester'),
 'SCM211.2', 'Advanced Algorithms', 'Complex algorithms and analysis'),
((SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2024 AND slug = 'second-semester'),
 'SCM211.3', 'Database Systems', 'SQL and database design')
ON CONFLICT (course_id, period_id, code) DO NOTHING;

-- 2023 cohort - Second Semester units (3rd year level)
INSERT INTO units (course_id, period_id, code, name, description) VALUES
((SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2023 AND slug = 'second-semester'),
 'SCM211.5', 'Machine Learning', 'Introduction to ML algorithms'),
((SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2023 AND slug = 'second-semester'),
 'SCM211.6', 'Software Engineering', 'Advanced software development')
ON CONFLICT (course_id, period_id, code) DO NOTHING;

-- 2025 cohort - First Semester units (1st year level)
INSERT INTO units (course_id, period_id, code, name, description) VALUES
((SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2025 AND slug = 'first-semester'),
 'SCM211.1', 'Programming Fundamentals', 'Basic programming concepts'),
((SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2025 AND slug = 'first-semester'),
 'SCM211.2', 'Discrete Mathematics', 'Logic, sets, and functions')
ON CONFLICT (course_id, period_id, code) DO NOTHING;

-- Create channels for each period
INSERT INTO channels (id, name, type, description, course_id, period_id, created_by, is_active) VALUES
(gen_random_uuid(), 'General', 'general', 'General announcements for 2024 cohort - Second Semester', 
 (SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2024 AND slug = 'second-semester'),
 '550e8400-e29b-41d4-a716-44761938431b', TRUE),
(gen_random_uuid(), 'General', 'general', 'General announcements for 2023 cohort - Second Semester', 
 (SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2023 AND slug = 'second-semester'),
 '550e8400-e29b-41d4-a716-44761938431b', TRUE),
(gen_random_uuid(), 'General', 'general', 'General announcements for 2025 cohort - First Semester', 
 (SELECT id FROM courses WHERE code = 'SCM211'), 
 (SELECT id FROM academic_periods WHERE course_id = (SELECT id FROM courses WHERE code = 'SCM211') AND joining_year = 2025 AND slug = 'first-semester'),
 '550e8400-e29b-41d4-a716-44761938431b', TRUE)
ON CONFLICT (id) DO NOTHING;

-- Create unit channels
INSERT INTO channels (id, name, type, description, course_id, unit_id, period_id, created_by, is_active)
SELECT 
    gen_random_uuid(),
    u.code || ': ' || u.name,
    'unit',
    'Dedicated channel for ' || u.code || ' - ' || u.name,
    u.course_id,
    u.id,
    u.period_id,
    '550e8400-e29b-41d4-a716-44761938431b',
    TRUE
FROM units u
WHERE u.course_id = (SELECT id FROM courses WHERE code = 'SCM211')
ON CONFLICT (id) DO NOTHING;
