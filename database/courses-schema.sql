-- Courses Schema
-- Separate courses table for better course management and mapping

-- Create courses table
CREATE TABLE IF NOT EXISTS courses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code TEXT UNIQUE NOT NULL, -- e.g., "scm211", "cs001"
    name TEXT NOT NULL, -- e.g., "Mathematics and Computer Science"
    department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    duration INTEGER NOT NULL DEFAULT 4, -- Duration in years
    description TEXT,
    has_groups BOOLEAN DEFAULT TRUE, -- Whether this course has groups or acts as general class
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index on course code for faster lookups
CREATE INDEX IF NOT EXISTS idx_courses_code ON courses(code);

-- Create index on department for faster queries
CREATE INDEX IF NOT EXISTS idx_courses_department ON courses(department_id);

-- Add comments for documentation
COMMENT ON TABLE courses IS 'Academic courses with unique codes and department associations';
COMMENT ON COLUMN courses.code IS 'Unique course code identifier (e.g., scm211, cs001)';
COMMENT ON COLUMN courses.name IS 'Full course name';
COMMENT ON COLUMN courses.duration IS 'Duration of course in years';
COMMENT ON COLUMN courses.has_groups IS 'Whether course has multiple groups or acts as general class';

-- Enable Row Level Security
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Allow authenticated users to read courses
CREATE POLICY "Allow authenticated users to read courses" ON courses
    FOR SELECT USING (auth.role() = 'authenticated');

-- Allow service role to manage courses
CREATE POLICY "Allow service role to manage courses" ON courses
    FOR ALL USING (auth.role() = 'service_role');

-- Insert sample courses (optional - can be removed if using seeding script)
INSERT INTO courses (code, name, department_id, duration, has_groups) VALUES
    ('scm211', 'Mathematics and Computer Science', 
     (SELECT id FROM departments WHERE name = 'Department of Pure and Applied Mathematics' LIMIT 1), 4, true),
    ('cs001', 'Computer Science', 
     (SELECT id FROM departments WHERE name = 'School of Computing and Information Technology' LIMIT 1), 4, true),
    ('eee001', 'Electrical and Electronic Engineering', 
     (SELECT id FROM departments WHERE name = 'School of Electrical, Electronic and Information Engineering' LIMIT 1), 4, false)
ON CONFLICT (code) DO NOTHING;
