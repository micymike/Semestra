-- Create unit_enrollments table (was a "ghost table" referenced in code but never created)
-- This fixes the 404 errors on GET /rest/v1/unit_enrollments queries

CREATE TABLE IF NOT EXISTS unit_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'class_rep', 'lecturer', 'admin')),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, unit_id)
);

-- Enable RLS
ALTER TABLE unit_enrollments ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Users can view unit enrollments" ON unit_enrollments
    FOR SELECT USING (true);

CREATE POLICY "Users can insert own unit enrollments" ON unit_enrollments
    FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own unit enrollments" ON unit_enrollments
    FOR UPDATE USING (user_id = auth.uid());

CREATE POLICY "Users can delete own unit enrollments" ON unit_enrollments
    FOR DELETE USING (user_id = auth.uid());

-- Grant permissions
GRANT ALL ON unit_enrollments TO authenticated;
GRANT SELECT ON unit_enrollments TO anon;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_unit_enrollments_user_id ON unit_enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_unit_enrollments_unit_id ON unit_enrollments(unit_id);
CREATE INDEX IF NOT EXISTS idx_unit_enrollments_active ON unit_enrollments(user_id, unit_id) WHERE is_active = true;