-- Podcast library (Oct 10) — saved episodes per student.
-- Backend writes with the service key (bypasses RLS); owners read own rows.
CREATE TABLE IF NOT EXISTS podcasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled episode',
  source_file_id TEXT,
  source_title TEXT,
  audio_url TEXT NOT NULL,
  r2_key TEXT,
  duration_seconds INTEGER DEFAULT 0,
  script_chars INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ready',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE podcasts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own podcasts" ON podcasts;
CREATE POLICY "Users read own podcasts"
  ON podcasts FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own podcasts" ON podcasts;
CREATE POLICY "Users insert own podcasts"
  ON podcasts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own podcasts" ON podcasts;
CREATE POLICY "Users delete own podcasts"
  ON podcasts FOR DELETE
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, DELETE ON podcasts TO authenticated;

CREATE INDEX IF NOT EXISTS idx_podcasts_user ON podcasts(user_id, created_at DESC);
