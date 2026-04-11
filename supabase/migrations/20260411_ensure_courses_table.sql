-- Ensure courses table exists for unit references
-- Run this in your Supabase SQL editor

-- Create courses table if not exists
CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;

-- RLS Policies for courses
-- 1. Anyone can read courses
CREATE POLICY "Anyone can read courses" ON courses FOR SELECT USING (true);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_courses_code ON courses(code);

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON courses TO authenticated;
