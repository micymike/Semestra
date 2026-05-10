-- AI Tool Executions Tracking Table
-- Tracks usage of AI tutor tools for analytics and improvement

CREATE TABLE IF NOT EXISTS ai_tool_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    tool VARCHAR(20) NOT NULL, -- '/thinking', '/agents', '/human'
    input_length INTEGER NOT NULL,
    output_length INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_ai_tool_executions_user_id ON ai_tool_executions(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_tool_executions_tool ON ai_tool_executions(tool);
CREATE INDEX IF NOT EXISTS idx_ai_tool_executions_timestamp ON ai_tool_executions(timestamp DESC);

-- Tool usage statistics view
CREATE OR REPLACE VIEW ai_tool_stats AS
SELECT 
    tool,
    COUNT(*) as usage_count,
    AVG(duration_ms) as avg_duration_ms,
    MAX(duration_ms) as max_duration_ms,
    MIN(duration_ms) as min_duration_ms,
    AVG(input_length) as avg_input_length,
    AVG(output_length) as avg_output_length,
    MAX(timestamp) as last_used
FROM ai_tool_executions 
GROUP BY tool
ORDER BY usage_count DESC;

-- User tool preferences view
CREATE OR REPLACE VIEW user_tool_preferences AS
SELECT 
    user_id,
    tool,
    COUNT(*) as usage_count,
    AVG(duration_ms) as avg_duration_ms,
    COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (PARTITION BY user_id) as usage_percentage
FROM ai_tool_executions 
GROUP BY user_id, tool
ORDER BY usage_count DESC;
