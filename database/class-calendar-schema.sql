-- Class Calendar Schema for Deadline Extraction Service
-- This table stores extracted deadlines from announcements

-- Create the class_calendar table
CREATE TABLE IF NOT EXISTS class_calendar (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    due_date TIMESTAMP WITH TIME ZONE NOT NULL,
    due_time TIME,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    announcement_id UUID REFERENCES announcements(id) ON DELETE SET NULL,
    priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
    category TEXT NOT NULL CHECK (category IN ('assignment', 'exam', 'project', 'meeting', 'other')),
    extracted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    confidence_score DECIMAL(3,2) NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 1),
    is_ai_extracted BOOLEAN NOT NULL DEFAULT true,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_class_calendar_unit_id ON class_calendar(unit_id);
CREATE INDEX idx_class_calendar_due_date ON class_calendar(due_date);
CREATE INDEX idx_class_calendar_status ON class_calendar(status);
CREATE INDEX idx_class_calendar_category ON class_calendar(category);
CREATE INDEX idx_class_calendar_announcement_id ON class_calendar(announcement_id);

-- Create a unique constraint to prevent duplicate deadlines
CREATE UNIQUE INDEX idx_class_calendar_unique_deadline 
ON class_calendar(unit_id, title, due_date) 
WHERE status = 'active';

-- Enable RLS (Row Level Security)
ALTER TABLE class_calendar ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can view deadlines for units they're enrolled in
CREATE POLICY "Users can view unit deadlines" ON class_calendar
    FOR SELECT USING (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid()
        )
    );

-- Class reps and lecturers can manage deadlines for their units
CREATE POLICY "Class reps can manage deadlines" ON class_calendar
    FOR ALL USING (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid() AND role IN ('class_rep', 'lecturer')
        )
    );

-- System can insert AI-extracted deadlines
CREATE POLICY "System can insert AI deadlines" ON class_calendar
    FOR INSERT WITH CHECK (is_ai_extracted = true);

-- Create a function to update the updated_at timestamp
CREATE OR REPLACE FUNCTION update_class_calendar_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update updated_at
CREATE TRIGGER update_class_calendar_updated_at
    BEFORE UPDATE ON class_calendar
    FOR EACH ROW
    EXECUTE FUNCTION update_class_calendar_updated_at();

-- Create a function to get upcoming deadlines for a unit
CREATE OR REPLACE FUNCTION get_upcoming_deadlines(
    p_unit_id UUID,
    p_days_ahead INTEGER DEFAULT 30
)
RETURNS TABLE (
    id UUID,
    title TEXT,
    description TEXT,
    due_date TIMESTAMP WITH TIME ZONE,
    due_time TIME,
    priority TEXT,
    category TEXT,
    confidence_score DECIMAL(3,2),
    is_ai_extracted BOOLEAN,
    status TEXT,
    days_until_deadline INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        cc.id,
        cc.title,
        cc.description,
        cc.due_date,
        cc.due_time,
        cc.priority,
        cc.category,
        cc.confidence_score,
        cc.is_ai_extracted,
        cc.status,
        (cc.due_date::date - CURRENT_DATE) AS days_until_deadline
    FROM class_calendar cc
    WHERE cc.unit_id = p_unit_id
        AND cc.status = 'active'
        AND cc.due_date BETWEEN NOW() AND (NOW() + INTERVAL '1 day' * p_days_ahead)
    ORDER BY cc.due_date ASC;
END;
$$ LANGUAGE plpgsql;

-- Create a function to clean up old completed deadlines
CREATE OR REPLACE FUNCTION cleanup_old_deadlines()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM class_calendar 
    WHERE status = 'completed' 
        AND due_date < NOW() - INTERVAL '90 days';
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Create a view for deadline statistics
CREATE OR REPLACE VIEW deadline_statistics AS
SELECT 
    unit_id,
    category,
    priority,
    COUNT(*) as total_deadlines,
    COUNT(*) FILTER (WHERE status = 'active') as active_deadlines,
    COUNT(*) FILTER (WHERE status = 'completed') as completed_deadlines,
    COUNT(*) FILTER (WHERE is_ai_extracted = true) as ai_extracted_deadlines,
    AVG(confidence_score) as avg_confidence_score
FROM class_calendar
GROUP BY unit_id, category, priority;

-- Grant permissions
GRANT SELECT ON class_calendar TO authenticated;
GRANT SELECT ON deadline_statistics TO authenticated;
GRANT EXECUTE ON FUNCTION get_upcoming_deadlines TO authenticated;
GRANT EXECUTE ON FUNCTION cleanup_old_deadlines TO service_role;
