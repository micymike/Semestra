-- AI custom instructions: free-text behaviour rules (e.g. "Always quiz me after explaining")
-- Stored alongside persona/memory, one row per user.

ALTER TABLE ai_user_memory
  ADD COLUMN IF NOT EXISTS custom_instructions TEXT NOT NULL DEFAULT '';
