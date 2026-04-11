-- Ensure all class-related tables exist with proper structure
-- Run this in Supabase SQL Editor

-- Create classes table if not exists
CREATE TABLE IF NOT EXISTS classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(10) NOT NULL UNIQUE,
    name TEXT NOT NULL,
    course_name TEXT NOT NULL,
    created_by_email TEXT NOT NULL,
    created_by UUID REFERENCES auth.users(id) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create class_enrollments table if not exists
CREATE TABLE IF NOT EXISTS class_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    class_id UUID REFERENCES classes(id) NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'class_rep', 'admin')),
    is_active BOOLEAN DEFAULT true,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, class_id, is_active)
);

-- Create class_periods table if not exists
CREATE TABLE IF NOT EXISTS class_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id UUID REFERENCES classes(id) NOT NULL,
    name TEXT NOT NULL,
    year INTEGER NOT NULL,
    current_year INTEGER,
    is_active BOOLEAN DEFAULT true,
    semester TEXT DEFAULT 'First Semester',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create channels table if not exists
CREATE TABLE IF NOT EXISTS channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('general', 'announcements', 'assignments', 'discussions')),
    description TEXT,
    class_id UUID REFERENCES classes(id) NOT NULL,
    created_by UUID REFERENCES auth.users(id) NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create student_academic_info table if not exists
CREATE TABLE IF NOT EXISTS student_academic_info (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) NOT NULL UNIQUE,
    course_id UUID REFERENCES classes(id) NOT NULL,
    course_code VARCHAR(20),
    joining_year INTEGER NOT NULL,
    current_year INTEGER DEFAULT 1,
    current_period_id UUID REFERENCES class_periods(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create units table if not exists (ensure it has all required columns)
CREATE TABLE IF NOT EXISTS units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    class_id UUID REFERENCES classes(id) NOT NULL,
    course_id UUID REFERENCES classes(id) NOT NULL,
    period_id UUID REFERENCES class_periods(id) NOT NULL,
    created_by UUID REFERENCES auth.users(id),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS on all tables
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_academic_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE units ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for classes
CREATE POLICY "Users can view classes" ON classes FOR SELECT USING (true);
CREATE POLICY "Users can insert classes" ON classes FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Users can update own classes" ON classes FOR UPDATE USING (created_by = auth.uid());
CREATE POLICY "Users can delete own classes" ON classes FOR DELETE USING (created_by = auth.uid());

-- Create RLS policies for class_enrollments
CREATE POLICY "Users can view enrollments" ON class_enrollments FOR SELECT USING (true);
CREATE POLICY "Users can insert enrollments" ON class_enrollments FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Users can update own enrollments" ON class_enrollments FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Users can delete own enrollments" ON class_enrollments FOR DELETE USING (user_id = auth.uid());

-- Create RLS policies for class_periods
CREATE POLICY "Users can view class periods" ON class_periods FOR SELECT USING (true);
CREATE POLICY "Users can insert class periods" ON class_periods FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Users can update class periods" ON class_periods FOR UPDATE USING (true);
CREATE POLICY "Users can delete class periods" ON class_periods FOR DELETE USING (true);

-- Create RLS policies for channels
CREATE POLICY "Users can view channels" ON channels FOR SELECT USING (true);
CREATE POLICY "Users can insert channels" ON channels FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Users can update own channels" ON channels FOR UPDATE USING (created_by = auth.uid());
CREATE POLICY "Users can delete own channels" ON channels FOR DELETE USING (created_by = auth.uid());

-- Create RLS policies for student_academic_info
CREATE POLICY "Users can view own academic info" ON student_academic_info FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can insert own academic info" ON student_academic_info FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can update own academic info" ON student_academic_info FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Users can delete own academic info" ON student_academic_info FOR DELETE USING (user_id = auth.uid());

-- Grant permissions
GRANT ALL ON classes TO authenticated;
GRANT ALL ON class_enrollments TO authenticated;
GRANT ALL ON class_periods TO authenticated;
GRANT ALL ON channels TO authenticated;
GRANT ALL ON student_academic_info TO authenticated;
GRANT ALL ON units TO authenticated;

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_classes_code ON classes(code);
CREATE INDEX IF NOT EXISTS idx_classes_created_by ON classes(created_by);
CREATE INDEX IF NOT EXISTS idx_class_enrollments_user_id ON class_enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_class_enrollments_class_id ON class_enrollments(class_id);
CREATE INDEX IF NOT EXISTS idx_class_periods_class_id ON class_periods(class_id);
CREATE INDEX IF NOT EXISTS idx_channels_class_id ON channels(class_id);
CREATE INDEX IF NOT EXISTS idx_units_class_id ON units(class_id);
CREATE INDEX IF NOT EXISTS idx_units_period_id ON units(period_id);
