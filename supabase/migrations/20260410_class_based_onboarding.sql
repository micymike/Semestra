-- Class-based onboarding migration
-- Run this in your Supabase SQL editor

-- 1. Create classes table (class codes created by class_rep)
CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  course_name TEXT NOT NULL,
  created_by_email TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Add class_id to academic_periods
ALTER TABLE academic_periods 
ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES classes(id);

-- 3. Add class_id to units
ALTER TABLE units 
ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES classes(id);

-- 4. Add class_id to announcements
ALTER TABLE announcements 
ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES classes(id);

-- 5. Add class_id to files
ALTER TABLE files 
ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES classes(id);

-- 6. Add class_id to channels
ALTER TABLE channels 
ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES classes(id);

-- 7. Create class_enrollments table (replaces enrollments for class-based logic)
CREATE TABLE IF NOT EXISTS class_enrollments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  class_id UUID NOT NULL REFERENCES classes(id),
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'class_rep', 'admin')),
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE(user_id, class_id)
);

-- 8. Create class_periods table (for semester management)
CREATE TABLE IF NOT EXISTS class_periods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  class_id UUID NOT NULL REFERENCES classes(id),
  name TEXT NOT NULL,
  year INTEGER NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_periods ENABLE ROW LEVEL SECURITY;

-- RLS Policies for classes
CREATE POLICY "Users can read classes" ON classes FOR SELECT USING (true);
CREATE POLICY "Class reps can manage their class" ON classes FOR ALL USING (
  created_by_email = auth.jwt() ->> 'email'
);

-- RLS Policies for class_enrollments
CREATE POLICY "Users can read their enrollments" ON class_enrollments FOR SELECT USING (
  user_id = auth.uid()
);
CREATE POLICY "Users can enroll in classes" ON class_enrollments FOR INSERT WITH CHECK (
  user_id = auth.uid()
);

-- RLS Policies for class_periods
CREATE POLICY "Members can read class periods" ON class_periods FOR SELECT USING (true);
CREATE POLICY "Class reps can manage periods" ON class_periods FOR ALL USING (
  class_id IN (SELECT id FROM classes WHERE created_by_email = auth.jwt() ->> 'email')
);

-- Insert admin user as class_rep (if not exists)
-- Admin email: mosesmichael878@gmail.com
