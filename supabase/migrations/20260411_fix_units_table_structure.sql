-- Fix units table structure to ensure consistency
-- Run this in your Supabase SQL editor

-- Drop and recreate units table with correct structure
DROP TABLE IF EXISTS units CASCADE;

CREATE TABLE units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  class_id UUID REFERENCES classes(id),
  course_id UUID REFERENCES courses(id),
  period_id UUID REFERENCES academic_periods(id),
  created_by UUID REFERENCES auth.users(id),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE units ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view units" ON units;
DROP POLICY IF EXISTS "Users can insert units" ON units;
DROP POLICY IF EXISTS "Users can update units" ON units;
DROP POLICY IF EXISTS "Users can delete units" ON units;

-- RLS Policies for units
-- 1. Anyone can read active units
CREATE POLICY "Anyone can read active units" ON units FOR SELECT USING (
  is_active = true
);

-- 2. Class reps and admins can create units
CREATE POLICY "Class reps can create units" ON units FOR INSERT WITH CHECK (
  -- User must be authenticated
  auth.uid() IS NOT NULL AND
  -- Must be class rep or admin
  (
    -- Class reps: created_by must be the user
    created_by = auth.uid()
  ) OR
    -- Admins: can create for any unit
    auth.jwt() ->> 'email' IN ('mosesmichael878@gmail.com')
  )
);

-- 3. Only creators or admins can update units
CREATE POLICY "Creators or admins can update units" ON units FOR UPDATE USING (
  created_by = auth.uid() OR 
  auth.jwt() ->> 'email' IN ('mosesmichael878@gmail.com')
);

-- 4. Only creators or admins can delete units
CREATE POLICY "Creators or admins can delete units" ON units FOR DELETE USING (
  created_by = auth.uid() OR 
  auth.jwt() ->> 'email' IN ('mosesmichael878@gmail.com')
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_units_class_id ON units(class_id);
CREATE INDEX IF NOT EXISTS idx_units_course_id ON units(course_id);
CREATE INDEX IF NOT EXISTS idx_units_period_id ON units(period_id);
CREATE INDEX IF NOT EXISTS idx_units_created_by ON units(created_by);
CREATE INDEX IF NOT EXISTS idx_units_active ON units(is_active);

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON units TO authenticated;
