-- Seed Simple Schema with Basic Data
-- Populate new simplified database structure with courses from constants/courses.ts

-- Insert all courses from constants file
INSERT INTO courses (code, name, description, duration) VALUES
('scm211', 'Mathematics and Computer Science', 'Combined mathematics and computer science program', 4),
('smi001', 'Industrial Mathematics', 'Advanced mathematical concepts and applications', 4),
('spcm001', 'Procurement and Contract Management', 'Procurement processes and contract management', 4),
('scm002', 'Supply Chain Management', 'Supply chain optimization and logistics', 4),
('hrm001', 'Human Resource Management', 'Human resource planning and management', 4),
('ent001', 'Entrepreneurship', 'Business startup and management principles', 4),
('com001', 'Commerce', 'Business and commercial studies', 4),
('bbit001', 'Business Information Technology', 'IT systems for business management', 4),
('pm001', 'Project Management', 'Project planning and execution methodologies', 4),
('sm001', 'Strategic Management', 'Strategic business planning and management', 4),
('mcom001', 'Mass Communication', 'Media and communication studies', 4),
('cs001', 'Computer Science', 'Computer science fundamentals and programming', 4),
('eee001', 'Electrical and Electronic Engineering', 'Electrical engineering and electronics', 4),
('med001', 'Medicine and Surgery', 'Medical studies and surgical practices', 4),
('bus001', 'Business Administration', 'Business management and administration', 4),
('law001', 'Law', 'Legal studies and jurisprudence', 4),
('arch001', 'Architecture', 'Architectural design and planning', 4),
('pharm001', 'Pharmacy', 'Pharmaceutical sciences and medicine', 4),
('nurs001', 'Nursing', 'Nursing and healthcare practices', 4)
ON CONFLICT (code) DO NOTHING;

-- Create academic periods for current year
INSERT INTO academic_periods (course_id, joining_year, name, slug, sequence, is_active, created_by)
SELECT 
    c.id,
    2024,
    'First Semester',
    'first-semester',
    1,
    true,
    (SELECT id FROM auth.users LIMIT 1)
FROM courses c 
WHERE c.code IN ('scm211', 'cs001', 'hrm001', 'bus001', 'com001')
ON CONFLICT (course_id, joining_year, slug) DO NOTHING;

INSERT INTO academic_periods (course_id, joining_year, name, slug, sequence, is_active, created_by)
SELECT 
    c.id,
    2024,
    'Second Semester',
    'second-semester',
    2,
    true,
    (SELECT id FROM auth.users LIMIT 1)
FROM courses c 
WHERE c.code IN ('scm211', 'cs001', 'hrm001', 'bus001', 'com001')
ON CONFLICT (course_id, joining_year, slug) DO NOTHING;

-- Create general channels for each course
INSERT INTO channels (id, name, type, description, course_id, created_by, is_active)
SELECT 
    gen_random_uuid(),
    'General',
    'general',
    'General announcements and discussions for all course members',
    c.id,
    (SELECT id FROM auth.users LIMIT 1), -- Will be updated when actual users exist
    TRUE
FROM courses c
ON CONFLICT (id) DO NOTHING;
