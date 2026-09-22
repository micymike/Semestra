-- AI User Memory: stores imported personality and memory from external AI chatbots
-- One row per user, upserted on save

CREATE TABLE IF NOT EXISTS ai_user_memory (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  persona TEXT NOT NULL DEFAULT '',
  memory TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS: users can only read/write their own row
ALTER TABLE ai_user_memory ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read their own AI memory"
  ON ai_user_memory FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own AI memory"
  ON ai_user_memory FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own AI memory"
  ON ai_user_memory FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own AI memory"
  ON ai_user_memory FOR DELETE
  USING (auth.uid() = user_id);
