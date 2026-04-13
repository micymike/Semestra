-- Seed courses from courses-with-uuids.json
-- This will populate the courses table with all available courses

INSERT INTO public.courses (id, code, name, faculty, department, created_at, updated_at) VALUES 
  ('a6b5200b-5508-4842-bd79-97dafe604275', 'scm211', 'Mathematics and Computer Science', 'College of Pure and Applied Sciences', 'Department of Pure and Applied Mathematics', NOW(), NOW()),
  ('5851e0c9-67e4-4ee0-ac20-acd21c84427b', 'smi001', 'Industrial Mathematics', 'College of Pure and Applied Sciences', 'Department of Pure and Applied Mathematics', NOW(), NOW()),
  ('ab430a9d-5a9e-4dbe-a797-f9f5c39f35ef', 'spcm001', 'Procurement and Contract Management', 'College of Human Resource Development', 'School of Entrepreneurship, Procurement and Management', NOW(), NOW()),
  ('cbe757fc-7092-40e2-909f-eb4013f9256d', 'scm002', 'Supply Chain Management', 'College of Human Resource Development', 'School of Entrepreneurship, Procurement and Management', NOW(), NOW()),
  ('c177fc96-0735-4c20-a48e-821078078896', 'hrm001', 'Human Resource Management', 'College of Human Resource Development', 'School of Business', NOW(), NOW()),
  ('88e1177c-91f6-4b07-86be-166599c41d50', 'ent001', 'Entrepreneurship', 'College of Human Resource Development', 'School of Business', NOW(), NOW()),
  ('dea5958e-fae0-46af-8ce9-e84daec3c7f1', 'com001', 'Commerce', 'College of Human Resource Development', 'School of Business', NOW(), NOW()),
  ('49aa3d17-f826-4225-9b80-12310c001ad9', 'bbit001', 'Business Information Technology', 'College of Human Resource Development', 'School of Business', NOW(), NOW()),
  ('bad34d81-678a-49f2-ac16-7a2bf2606aff', 'pm001', 'Project Management', 'College of Human Resource Development', 'School of Entrepreneurship, Procurement and Management', NOW(), NOW()),
  ('97315e10-7042-4efb-8752-e26be51923cf', 'sm001', 'Strategic Management', 'College of Human Resource Development', 'School of Business', NOW(), NOW()),
  ('4b565665-342d-402b-bb71-5b250e41fbca', 'mcom001', 'Mass Communication', 'College of Human Resource Development', 'School of Communication and Development Studies', NOW(), NOW()),
  ('18670972-4d14-47fe-be5c-da971746659f', 'cs001', 'Computer Science', 'College of Pure and Applied Sciences', 'School of Computing and Information Technology', NOW(), NOW()),
  ('95806ffd-c807-493a-87fc-de03c5f461b8', 'eee001', 'Electrical and Electronic Engineering', 'College of Engineering and Technology', 'School of Electrical, Electronic and Information Engineering', NOW(), NOW()),
  ('258a1c25-8004-47dc-8343-af4bc0ad9f5c', 'med001', 'Medicine and Surgery', 'College of Health Sciences', 'School of Medicine', NOW(), NOW()),
  ('2f85cfe4-6368-4500-80df-6ead1ca1a9da', 'bus001', 'Business Administration', 'College of Human Resource Development', 'School of Business', NOW(), NOW()),
  ('f4254f0d-9396-48b2-a277-43970365a827', 'law001', 'Law', 'College of Law', 'School of Law', NOW(), NOW()),
  ('338bfad0-fd24-4267-8b94-671605ec8e3f', 'arch001', 'Architecture', 'College of Engineering and Technology', 'School of Architecture and Building Sciences', NOW(), NOW()),
  ('ecb7f69d-b270-45e5-b8a0-af304caed441', 'pharm001', 'Pharmacy', 'College of Health Sciences', 'School of Pharmacy', NOW(), NOW()),
  ('2d3fa77c-ae1a-4580-b258-91ad9f008b0f', 'nurs001', 'Nursing', 'College of Health Sciences', 'School of Nursing', NOW(), NOW())
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  code = EXCLUDED.code,
  faculty = EXCLUDED.faculty,
  department = EXCLUDED.department,
  updated_at = NOW();

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_courses_code ON courses(code);
CREATE INDEX IF NOT EXISTS idx_courses_faculty ON courses(faculty);
CREATE INDEX IF NOT EXISTS idx_courses_department ON courses(department);

-- Verify the courses were inserted
SELECT 
  code,
  name,
  faculty,
  department,
  created_at,
  updated_at
FROM courses 
ORDER BY code;
