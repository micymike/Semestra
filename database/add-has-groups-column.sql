-- Migration script to add has_groups column to courses table
-- Run this script to update existing database

-- Add has_groups column to courses table
ALTER TABLE courses 
ADD COLUMN IF NOT EXISTS has_groups BOOLEAN DEFAULT TRUE;

-- Add comment for the new column
COMMENT ON COLUMN courses.has_groups IS 'Whether course has multiple groups or acts as general class';

-- Update existing courses to have groups by default (can be changed by admin)
UPDATE courses 
SET has_groups = TRUE 
WHERE has_groups IS NULL;

-- Create index for better performance on has_groups queries
CREATE INDEX IF NOT EXISTS idx_courses_has_groups ON courses(has_groups);

-- Verify the column was added
SELECT column_name, data_type, column_default 
FROM information_schema.columns 
WHERE table_name = 'courses' AND column_name = 'has_groups';
