ALTER TABLE ai_conversations
  ADD COLUMN IF NOT EXISTS guided_session JSONB;
