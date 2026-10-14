-- Tutor mastery (Oct 14) — per-topic mastery from guided learning sessions.
-- Client syncs fire-and-forget from lib/study-session.ts (AsyncStorage stays
-- the offline source of truth). Powers the Progress "Tutor Mastery" section
-- + the daily study nudge ("continue with algebra today?").
CREATE TABLE IF NOT EXISTS user_topic_mastery (
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  topic_key TEXT NOT NULL,
  topic_name TEXT NOT NULL DEFAULT '',
  unit_code TEXT,
  mastery REAL NOT NULL DEFAULT 0 CHECK (mastery >= 0 AND mastery <= 1),
  attempts INTEGER NOT NULL DEFAULT 0,
  correct_attempts INTEGER NOT NULL DEFAULT 0,
  hints_used INTEGER NOT NULL DEFAULT 0,
  last_studied TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  misconceptions TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (user_id, topic_key)
);

ALTER TABLE user_topic_mastery ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own mastery" ON user_topic_mastery;
CREATE POLICY "Users read own mastery"
  ON user_topic_mastery FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users write own mastery" ON user_topic_mastery;
CREATE POLICY "Users write own mastery"
  ON user_topic_mastery FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own mastery" ON user_topic_mastery;
CREATE POLICY "Users update own mastery"
  ON user_topic_mastery FOR UPDATE
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE ON user_topic_mastery TO authenticated;

CREATE INDEX IF NOT EXISTS idx_mastery_user_studied
  ON user_topic_mastery(user_id, last_studied DESC);
