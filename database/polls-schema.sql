-- Polls Schema for Bulletin Poll System
-- This schema supports creating, voting on, and managing polls within units

-- Create the polls table
CREATE TABLE IF NOT EXISTS polls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    multiple_choice BOOLEAN NOT NULL DEFAULT false,
    allow_multiple_votes BOOLEAN NOT NULL DEFAULT false,
    end_date TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    closed_at TIMESTAMP WITH TIME ZONE,
    total_votes INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create poll options table
CREATE TABLE IF NOT EXISTS poll_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    votes INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create user votes table
CREATE TABLE IF NOT EXISTS user_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    poll_id UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    poll_option_id UUID NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
    voted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, poll_id, poll_option_id)
);

-- Create indexes for performance
CREATE INDEX idx_polls_unit_id ON polls(unit_id);
CREATE INDEX idx_polls_author_id ON polls(author_id);
CREATE INDEX idx_polls_is_active ON polls(is_active);
CREATE INDEX idx_polls_end_date ON polls(end_date);
CREATE INDEX idx_poll_options_poll_id ON poll_options(poll_id);
CREATE INDEX idx_user_votes_user_id ON user_votes(user_id);
CREATE INDEX idx_user_votes_poll_id ON user_votes(poll_id);
CREATE INDEX idx_user_votes_poll_option_id ON user_votes(poll_option_id);

-- Enable RLS (Row Level Security)
ALTER TABLE polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_votes ENABLE ROW LEVEL SECURITY;

-- RLS Policies for polls
-- Users can view polls for units they're enrolled in
CREATE POLICY "Users can view unit polls" ON polls
    FOR SELECT USING (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid()
        )
    );

-- Class reps and lecturers can create polls
CREATE POLICY "Class reps can create polls" ON polls
    FOR INSERT WITH CHECK (
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid() AND role IN ('class_rep', 'lecturer')
        )
    );

-- Poll authors and lecturers can update polls
CREATE POLICY "Authors can update polls" ON polls
    FOR UPDATE USING (
        author_id = auth.uid() OR 
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid() AND role = 'lecturer'
        )
    );

-- Poll authors and lecturers can delete polls
CREATE POLICY "Authors can delete polls" ON polls
    FOR DELETE USING (
        author_id = auth.uid() OR 
        unit_id IN (
            SELECT unit_id FROM unit_enrollments 
            WHERE user_id = auth.uid() AND role = 'lecturer'
        )
    );

-- RLS Policies for poll options
-- Users can view poll options for polls they can see
CREATE POLICY "Users can view poll options" ON poll_options
    FOR SELECT USING (
        poll_id IN (
            SELECT id FROM polls WHERE unit_id IN (
                SELECT unit_id FROM unit_enrollments 
                WHERE user_id = auth.uid()
            )
        )
    );

-- RLS Policies for user votes
-- Users can view votes for polls they can see
CREATE POLICY "Users can view poll votes" ON user_votes
    FOR SELECT USING (
        poll_id IN (
            SELECT id FROM polls WHERE unit_id IN (
                SELECT unit_id FROM unit_enrollments 
                WHERE user_id = auth.uid()
            )
        )
    );

-- Users can vote in polls they can access
CREATE POLICY "Users can vote in polls" ON user_votes
    FOR INSERT WITH CHECK (
        user_id = auth.uid() AND
        poll_id IN (
            SELECT id FROM polls WHERE 
                unit_id IN (
                    SELECT unit_id FROM unit_enrollments 
                    WHERE user_id = auth.uid()
                ) AND
                is_active = true AND
                (end_date IS NULL OR end_date > NOW())
        )
    );

-- Users can update their own votes
CREATE POLICY "Users can update their votes" ON user_votes
    FOR UPDATE USING (user_id = auth.uid());

-- Users can delete their own votes
CREATE POLICY "Users can delete their votes" ON user_votes
    FOR DELETE USING (user_id = auth.uid());

-- Create function to cast vote on poll
CREATE OR REPLACE FUNCTION cast_vote_on_poll(
    p_user_id UUID,
    p_poll_id UUID,
    p_option_ids UUID[]
)
RETURNS VOID AS $$
DECLARE
    v_poll_record RECORD;
    v_multiple_choice BOOLEAN;
    v_allow_multiple_votes BOOLEAN;
    v_existing_votes INTEGER;
    v_option_count INTEGER;
BEGIN
    -- Get poll details
    SELECT multiple_choice, allow_multiple_votes, is_active, end_date
    INTO v_multiple_choice, v_allow_multiple_votes, v_poll_record.is_active, v_poll_record.end_date
    FROM polls
    WHERE id = p_poll_id
    FOR UPDATE;
    
    -- Check if poll exists and is active
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Poll not found';
    END IF;
    
    IF NOT v_poll_record.is_active OR (v_poll_record.end_date IS NOT NULL AND v_poll_record.end_date <= NOW()) THEN
        RAISE EXCEPTION 'Poll is not active for voting';
    END IF;
    
    -- Get existing vote count for this user
    SELECT COUNT(*) INTO v_existing_votes
    FROM user_votes
    WHERE user_id = p_user_id AND poll_id = p_poll_id;
    
    -- Validate voting rules
    IF NOT v_multiple_choice AND array_length(p_option_ids, 1) > 1 THEN
        RAISE EXCEPTION 'Multiple options not allowed for single choice poll';
    END IF;
    
    IF NOT v_allow_multiple_votes AND v_existing_votes > 0 THEN
        RAISE EXCEPTION 'Multiple votes not allowed';
    END IF;
    
    -- Validate option count
    SELECT COUNT(*) INTO v_option_count
    FROM poll_options
    WHERE id = ANY(p_option_ids) AND poll_id = p_poll_id;
    
    IF v_option_count != array_length(p_option_ids, 1) THEN
        RAISE EXCEPTION 'Invalid option IDs';
    END IF;
    
    -- If multiple votes not allowed, remove existing votes
    IF NOT v_allow_multiple_votes THEN
        DELETE FROM user_votes
        WHERE user_id = p_user_id AND poll_id = p_poll_id;
    END IF;
    
    -- Insert new votes
    INSERT INTO user_votes (user_id, poll_id, poll_option_id)
    SELECT p_user_id, p_poll_id, unnest(p_option_ids)
    ON CONFLICT (user_id, poll_id, poll_option_id) DO NOTHING;
    
    -- Update vote counts
    UPDATE poll_options
    SET votes = votes + 1
    WHERE id = ANY(p_option_ids);
    
    -- Update total votes
    UPDATE polls
    SET total_votes = total_votes + array_length(p_option_ids, 1)
    WHERE id = p_poll_id;
    
END;
$$ LANGUAGE plpgsql;

-- Create function to get poll results
CREATE OR REPLACE FUNCTION get_poll_results(p_poll_id UUID)
RETURNS TABLE (
    option_id UUID,
    option_text TEXT,
    votes INTEGER,
    vote_percentage DECIMAL(5,2)
) AS $$
DECLARE
    v_total_votes INTEGER;
BEGIN
    -- Get total votes for the poll
    SELECT total_votes INTO v_total_votes
    FROM polls
    WHERE id = p_poll_id;
    
    -- Return results with percentages
    RETURN QUERY
    SELECT 
        po.id,
        po.text,
        po.votes,
        CASE 
            WHEN v_total_votes > 0 THEN 
                ROUND((po.votes::DECIMAL / v_total_votes::DECIMAL) * 100, 2)
            ELSE 0 
        END as vote_percentage
    FROM poll_options po
    WHERE po.poll_id = p_poll_id
    ORDER BY po.votes DESC;
END;
$$ LANGUAGE plpgsql;

-- Create function to get user's votes in a poll
CREATE OR REPLACE FUNCTION get_user_votes(p_user_id UUID, p_poll_id UUID)
RETURNS TABLE (
    option_id UUID,
    option_text TEXT,
    voted_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        po.id,
        po.text,
        uv.voted_at
    FROM user_votes uv
    JOIN poll_options po ON uv.poll_option_id = po.id
    WHERE uv.user_id = p_user_id AND uv.poll_id = p_poll_id;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_polls_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_polls_updated_at
    BEFORE UPDATE ON polls
    FOR EACH ROW
    EXECUTE FUNCTION update_polls_updated_at();

-- Create view for poll statistics
CREATE OR REPLACE VIEW poll_statistics AS
SELECT 
    p.unit_id,
    COUNT(*) as total_polls,
    COUNT(*) FILTER (WHERE p.is_active = true) as active_polls,
    COUNT(*) FILTER (WHERE p.is_active = false) as closed_polls,
    SUM(p.total_votes) as total_votes_cast,
    AVG(p.total_votes) as avg_votes_per_poll,
    COUNT(DISTINCT p.author_id) as unique_poll_creators
FROM polls p
GROUP BY p.unit_id;

-- Grant permissions
GRANT SELECT ON polls TO authenticated;
GRANT SELECT ON poll_options TO authenticated;
GRANT SELECT ON user_votes TO authenticated;
GRANT SELECT ON poll_statistics TO authenticated;
GRANT EXECUTE ON FUNCTION cast_vote_on_poll TO authenticated;
GRANT EXECUTE ON FUNCTION get_poll_results TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_votes TO authenticated;
