-- Semestra Simple Database Schema v2.0
-- Simplified structure with period management by Class Reps

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Keep existing users table (don't modify)
-- users table already exists from auth

-- Simple courses table
CREATE TABLE IF NOT EXISTS courses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code TEXT UNIQUE NOT NULL, -- e.g., "CS301", "MATH101"
    name TEXT NOT NULL, -- e.g., "Data Structures", "Calculus I"
    description TEXT,
    duration INTEGER DEFAULT 4, -- years
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Academic periods managed by Class Reps
-- Links periods to joining year for proper cohort management
CREATE TABLE IF NOT EXISTS academic_periods (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    joining_year INTEGER NOT NULL, -- e.g., 2024, 2025
    name TEXT NOT NULL, -- e.g., "First Semester", "Second Semester"
    slug TEXT NOT NULL, -- e.g., "first-semester", "second-semester"
    sequence INTEGER NOT NULL, -- 1, 2, 3, etc.
    start_date DATE,
    end_date DATE,
    is_active BOOLEAN DEFAULT TRUE,
    is_archived BOOLEAN DEFAULT FALSE,
    created_by UUID NOT NULL REFERENCES auth.users(id), -- Class Rep who created it
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(course_id, joining_year, slug)
);

-- Student academic info (simplified)
CREATE TABLE IF NOT EXISTS student_academic_info (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    course_code TEXT NOT NULL, -- denormalized for easy access
    course_name TEXT NOT NULL, -- denormalized for easy access
    joining_year INTEGER NOT NULL, -- when student joined the course
    current_year INTEGER NOT NULL, -- current year of study (1, 2, 3, 4)
    current_period_id UUID REFERENCES academic_periods(id) ON DELETE SET NULL, -- current period
    group_name TEXT DEFAULT 'General Class',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

-- Simple units table
CREATE TABLE IF NOT EXISTS units (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    period_id UUID NOT NULL REFERENCES academic_periods(id) ON DELETE CASCADE,
    code TEXT NOT NULL, -- e.g., "CS301"
    name TEXT NOT NULL, -- e.g., "Data Structures"
    description TEXT,
    lecturer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(course_id, period_id, code)
);

-- Simple channels table
CREATE TABLE IF NOT EXISTS channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('general', 'unit', 'announcement')),
    description TEXT,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
    period_id UUID REFERENCES academic_periods(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Simple enrollments table
CREATE TABLE IF NOT EXISTS enrollments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    joining_year INTEGER NOT NULL,
    role TEXT DEFAULT 'student' CHECK (role IN ('student', 'lecturer', 'class_rep')),
    enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, course_id)
);

-- Simple announcements table
CREATE TABLE IF NOT EXISTS announcements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    content TEXT,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
    period_id UUID REFERENCES academic_periods(id) ON DELETE CASCADE,
    channel_id UUID REFERENCES channels(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    priority INTEGER DEFAULT 0,
    is_pinned BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_student_academic_info_user_id ON student_academic_info(user_id);
CREATE INDEX IF NOT EXISTS idx_student_academic_info_course_id ON student_academic_info(course_id);
CREATE INDEX IF NOT EXISTS idx_academic_periods_course_id ON academic_periods(course_id);
CREATE INDEX IF NOT EXISTS idx_academic_periods_joining_year ON academic_periods(joining_year);
CREATE INDEX IF NOT EXISTS idx_academic_periods_active ON academic_periods(is_active, is_archived);
CREATE INDEX IF NOT EXISTS idx_units_course_id ON units(course_id);
CREATE INDEX IF NOT EXISTS idx_units_period_id ON units(period_id);
CREATE INDEX IF NOT EXISTS idx_channels_course_id ON channels(course_id);
CREATE INDEX IF NOT EXISTS idx_channels_period_id ON channels(period_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_user_id ON enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course_id ON enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_joining_year ON enrollments(joining_year);
CREATE INDEX IF NOT EXISTS idx_announcements_course_id ON announcements(course_id);
CREATE INDEX IF NOT EXISTS idx_announcements_period_id ON announcements(period_id);
CREATE INDEX IF NOT EXISTS idx_announcements_author_id ON announcements(author_id);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON announcements(created_at DESC);

-- Enable Row Level Security
ALTER TABLE student_academic_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE units ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Users can see their own academic info
CREATE POLICY "Users can view own academic info" ON student_academic_info
    FOR SELECT USING (auth.uid() = user_id);

-- Users can update their own academic info
CREATE POLICY "Users can update own academic info" ON student_academic_info
    FOR UPDATE USING (auth.uid() = user_id);

-- Users can insert their own academic info
CREATE POLICY "Users can insert own academic info" ON student_academic_info
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can view academic periods for their enrolled courses
CREATE POLICY "Users can view course academic periods" ON academic_periods
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = academic_periods.course_id
            AND e.joining_year = academic_periods.joining_year
        )
    );

-- Class Reps can manage academic periods for their courses
CREATE POLICY "Class Reps can manage academic periods" ON academic_periods
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = academic_periods.course_id
            AND e.role = 'class_rep'
        )
    );

-- Users can view units for their enrolled courses and periods
CREATE POLICY "Users can view enrolled course units" ON units
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = units.course_id
        )
    );

-- Users can view channels for their enrolled courses and periods
CREATE POLICY "Users can view enrolled course channels" ON channels
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = channels.course_id
        )
    );

-- Users can view announcements for their enrolled courses
CREATE POLICY "Users can view enrolled course announcements" ON announcements
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = announcements.course_id
        )
    );

-- Users can view their enrollments
CREATE POLICY "Users can view own enrollments" ON enrollments
    FOR SELECT USING (auth.uid() = user_id);

-- Users can insert their enrollments
CREATE POLICY "Users can insert own enrollments" ON enrollments
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can update their own enrollments (needed for upsert)
CREATE POLICY "Users can update own enrollments" ON enrollments
    FOR UPDATE USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Lecturers can manage their course content
CREATE POLICY "Lecturers can manage course content" ON units
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = units.course_id 
            AND e.role IN ('lecturer', 'class_rep')
        )
    );

CREATE POLICY "Lecturers can manage channels" ON channels
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = channels.course_id 
            AND e.role IN ('lecturer', 'class_rep')
        )
    );

CREATE POLICY "Lecturers can manage announcements" ON announcements
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = announcements.course_id 
            AND e.role IN ('lecturer', 'class_rep')
        )
    );
