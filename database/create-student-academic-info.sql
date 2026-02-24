-- Student Academic Info Schema
-- This table stores student's academic configuration and course selections

-- Create the student_academic_info table
CREATE TABLE IF NOT EXISTS student_academic_info (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    academic_year_id UUID REFERENCES academic_years(id) ON DELETE SET NULL,
    academic_period_id UUID REFERENCES academic_periods(id) ON DELETE SET NULL,
    group_name TEXT,
    joining_year INTEGER,
    current_year INTEGER,
    current_period TEXT,
    selected_academic_year TEXT,
    selected_group TEXT,
    course_id UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE(user_id) -- One academic record per user
);

-- Create indexes for performance
CREATE INDEX idx_student_academic_info_user_id ON student_academic_info(user_id);
CREATE INDEX idx_student_academic_info_academic_year_id ON student_academic_info(academic_year_id);
CREATE INDEX idx_student_academic_info_academic_period_id ON student_academic_info(academic_period_id);

-- Enable RLS (Row Level Security)
ALTER TABLE student_academic_info ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can only view their own academic info
CREATE POLICY "Users can view own academic info" ON student_academic_info
    FOR SELECT USING (user_id = auth.uid());

-- Users can only update their own academic info
CREATE POLICY "Users can update own academic info" ON student_academic_info
    FOR UPDATE USING (user_id = auth.uid());

-- Users can insert their own academic info
CREATE POLICY "Users can insert own academic info" ON student_academic_info
    FOR INSERT WITH CHECK (user_id = auth.uid());

-- Users can delete their own academic info
CREATE POLICY "Users can delete own academic info" ON student_academic_info
    FOR DELETE USING (user_id = auth.uid());

-- Create trigger to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION update_student_academic_info_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_student_academic_info_updated_at
    BEFORE UPDATE ON student_academic_info
    FOR EACH ROW
    EXECUTE FUNCTION update_student_academic_info_updated_at();
