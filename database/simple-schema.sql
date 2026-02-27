-- Semestra Simple Database Schema (1NF - First Normal Form)
-- Clean, normalized structure without complex hierarchies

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

-- Simple student academic info (flat structure)
CREATE TABLE IF NOT EXISTS student_academic_info (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    course_code TEXT NOT NULL, -- denormalized for easy access
    course_name TEXT NOT NULL, -- denormalized for easy access
    joining_year INTEGER NOT NULL,
    current_year INTEGER NOT NULL,
    current_period TEXT NOT NULL, -- e.g., "First Semester", "Second Semester"
    group_name TEXT DEFAULT 'General Class',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id) -- one record per user
);

-- Simple units table
CREATE TABLE IF NOT EXISTS units (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    code TEXT NOT NULL, -- e.g., "CS301"
    name TEXT NOT NULL, -- e.g., "Data Structures"
    description TEXT,
    period TEXT NOT NULL, -- e.g., "First Semester", "Second Semester"
    year INTEGER NOT NULL, -- e.g., 2, 3, 4
    lecturer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(course_id, code, period, year)
);

-- Simple channels table
CREATE TABLE IF NOT EXISTS channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('general', 'unit', 'announcement')),
    description TEXT,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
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
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
    role TEXT DEFAULT 'student' CHECK (role IN ('student', 'lecturer', 'class_rep')),
    enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, course_id),
    UNIQUE(user_id, unit_id)
);

-- Simple announcements table
CREATE TABLE IF NOT EXISTS announcements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    content TEXT,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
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
CREATE INDEX IF NOT EXISTS idx_units_course_id ON units(course_id);
CREATE INDEX IF NOT EXISTS idx_units_period ON units(period);
CREATE INDEX IF NOT EXISTS idx_units_year ON units(year);
CREATE INDEX IF NOT EXISTS idx_channels_course_id ON channels(course_id);
CREATE INDEX IF NOT EXISTS idx_channels_unit_id ON channels(unit_id);
CREATE INDEX IF NOT EXISTS idx_channels_type ON channels(type);
CREATE INDEX IF NOT EXISTS idx_enrollments_user_id ON enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course_id ON enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_unit_id ON enrollments(unit_id);
CREATE INDEX IF NOT EXISTS idx_announcements_course_id ON announcements(course_id);
CREATE INDEX IF NOT EXISTS idx_announcements_unit_id ON announcements(unit_id);
CREATE INDEX IF NOT EXISTS idx_announcements_author_id ON announcements(author_id);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON announcements(created_at DESC);

-- Enable Row Level Security
ALTER TABLE student_academic_info ENABLE ROW LEVEL SECURITY;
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

-- Users can view units for their enrolled courses
CREATE POLICY "Users can view enrolled course units" ON units
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = units.course_id
        )
    );

-- Users can view channels for their enrolled courses
CREATE POLICY "Users can view enrolled course channels" ON channels
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND (
                e.course_id = channels.course_id 
                OR e.unit_id = channels.unit_id
            )
        )
    );

-- Users can view announcements for their enrolled courses
CREATE POLICY "Users can view enrolled course announcements" ON announcements
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND (
                e.course_id = announcements.course_id 
                OR e.unit_id = announcements.unit_id
            )
        )
    );

-- Users can view their enrollments
CREATE POLICY "Users can view own enrollments" ON enrollments
    FOR SELECT USING (auth.uid() = user_id);

-- Users can insert their enrollments
CREATE POLICY "Users can insert own enrollments" ON enrollments
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Lecturers can manage their course content
CREATE POLICY "Lecturers can manage course content" ON units
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = units.course_id 
            AND e.role = 'lecturer'
        )
    );

CREATE POLICY "Lecturers can manage channels" ON channels
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = channels.course_id 
            AND e.role = 'lecturer'
        )
    );

CREATE POLICY "Lecturers can manage announcements" ON announcements
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM enrollments e 
            WHERE e.user_id = auth.uid() 
            AND e.course_id = announcements.course_id 
            AND e.role = 'lecturer'
        )
    );
