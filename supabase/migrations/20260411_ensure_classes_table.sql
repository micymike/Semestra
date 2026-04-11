-- Ensure classes table exists for class creation
-- Run this in your Supabase SQL editor

-- Create classes table if not exists
CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  course_name TEXT NOT NULL,
  created_by_email TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view classes" ON classes;
DROP POLICY IF EXISTS "Users can insert classes" ON classes;
DROP POLICY IF EXISTS "Users can update classes" ON classes;
DROP POLICY IF EXISTS "Users can delete classes" ON classes;

-- RLS Policies for classes
-- 1. Anyone can read classes
CREATE POLICY "Anyone can read classes" ON classes FOR SELECT USING (true);

-- 2. Class reps can manage their class
CREATE POLICY "Class reps can manage their class" ON classes FOR ALL USING (
  created_by_email = auth.jwt() ->> 'email'
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_classes_code ON classes(code);
CREATE INDEX IF NOT EXISTS idx_classes_created_by ON classes(created_by);

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON classes TO authenticated;
