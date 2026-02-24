-- Onboarding Schema
-- Tracks user progress through onboarding flow

-- Onboarding Progress Table
CREATE TABLE IF NOT EXISTS onboarding_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    step TEXT NOT NULL CHECK (step IN ('welcome', 'profile_setup', 'course_selection', 'academic_info', 'group_selection', 'complete')),
    completed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    skipped BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, step)
);

-- Indexes for Performance
CREATE INDEX IF NOT EXISTS idx_onboarding_progress_user_id ON onboarding_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_progress_step ON onboarding_progress(step);
CREATE INDEX IF NOT EXISTS idx_onboarding_progress_completed_at ON onboarding_progress(completed_at);

-- Enable RLS (Row Level Security)
ALTER TABLE onboarding_progress ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view their own onboarding progress" ON onboarding_progress
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can manage their own onboarding progress" ON onboarding_progress
    FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all onboarding progress" ON onboarding_progress
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM users 
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- Function to get user's onboarding status
CREATE OR REPLACE FUNCTION get_user_onboarding_status(p_user_id UUID)
RETURNS TABLE (
    step TEXT,
    completed_at TIMESTAMP WITH TIME ZONE,
    skipped BOOLEAN,
    is_completed BOOLEAN
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        op.step,
        op.completed_at,
        op.skipped,
        true as is_completed
    FROM onboarding_progress op
    WHERE op.user_id = p_user_id
    ORDER BY 
        CASE op.step
            WHEN 'welcome' THEN 1
            WHEN 'profile_setup' THEN 2
            WHEN 'course_selection' THEN 3
            WHEN 'academic_info' THEN 4
            WHEN 'group_selection' THEN 5
            WHEN 'complete' THEN 6
            ELSE 7
        END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get onboarding completion percentage
CREATE OR REPLACE FUNCTION get_onboarding_progress_percentage(p_user_id UUID)
RETURNS NUMERIC AS $$
DECLARE
    total_steps INTEGER := 5; -- welcome, profile_setup, course_selection, academic_info, group_selection
    completed_steps INTEGER;
BEGIN
    SELECT COUNT(*) INTO completed_steps
    FROM onboarding_progress
    WHERE user_id = p_user_id 
    AND step IN ('welcome', 'profile_setup', 'course_selection', 'academic_info', 'group_selection')
    AND skipped = false;
    
    RETURN CASE 
        WHEN total_steps = 0 THEN 0
        ELSE ROUND((completed_steps::NUMERIC / total_steps::NUMERIC) * 100, 2)
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to mark onboarding step as completed
CREATE OR REPLACE FUNCTION complete_onboarding_step(
    p_user_id UUID,
    p_step TEXT,
    p_skipped BOOLEAN DEFAULT false
)
RETURNS BOOLEAN AS $$
BEGIN
    INSERT INTO onboarding_progress (
        user_id, step, completed_at, skipped
    ) VALUES (
        p_user_id, p_step, NOW(), p_skipped
    )
    ON CONFLICT (user_id, step) 
    DO UPDATE SET 
        completed_at = NOW(),
        skipped = p_skipped,
        updated_at = NOW();
    
    RETURN true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant permissions for functions
GRANT EXECUTE ON FUNCTION get_user_onboarding_status TO authenticated;
GRANT EXECUTE ON FUNCTION get_onboarding_progress_percentage TO authenticated;
GRANT EXECUTE ON FUNCTION complete_onboarding_step TO authenticated;

-- Update timestamp trigger function
CREATE OR REPLACE FUNCTION update_onboarding_progress_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger
CREATE TRIGGER update_onboarding_progress_updated_at 
    BEFORE UPDATE ON onboarding_progress 
    FOR EACH ROW 
    EXECUTE FUNCTION update_onboarding_progress_updated_at();

-- Add comments for documentation
COMMENT ON TABLE onboarding_progress IS 'Tracks user progress through onboarding steps';
COMMENT ON FUNCTION get_user_onboarding_status IS 'Returns the onboarding status for a specific user';
COMMENT ON FUNCTION get_onboarding_progress_percentage IS 'Calculates the percentage of onboarding completion';
COMMENT ON FUNCTION complete_onboarding_step IS 'Marks an onboarding step as completed or skipped';
