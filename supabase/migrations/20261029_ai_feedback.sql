-- AI answer feedback (thumbs up/down) — client syncs best-effort; local
-- AsyncStorage stays source of truth when this table is unavailable.
CREATE TABLE IF NOT EXISTS ai_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES ai_conversations(id) ON DELETE CASCADE,
  message_id UUID REFERENCES ai_messages(id) ON DELETE CASCADE,
  client_key TEXT NOT NULL DEFAULT '',
  feedback TEXT NOT NULL CHECK (feedback IN ('up', 'down')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, client_key)
);

ALTER TABLE ai_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can insert own feedback" ON ai_feedback;
DROP POLICY IF EXISTS "Users can read own feedback" ON ai_feedback;
DROP POLICY IF EXISTS "Users can update own feedback" ON ai_feedback;
DROP POLICY IF EXISTS "Users can delete own feedback" ON ai_feedback;

CREATE POLICY "Users can insert own feedback" ON ai_feedback FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can read own feedback" ON ai_feedback FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can update own feedback" ON ai_feedback FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own feedback" ON ai_feedback FOR DELETE USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON ai_feedback TO authenticated;

CREATE INDEX IF NOT EXISTS idx_ai_feedback_user ON ai_feedback(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_feedback_conversation ON ai_feedback(conversation_id);
