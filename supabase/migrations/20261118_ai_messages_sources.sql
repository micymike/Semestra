-- Tutor answer sources: notes consulted for an AI reply (@-mentioned,
-- attached, or vault-retrieved), rendered as "Sources" chips under the answer.
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS sources JSONB;
