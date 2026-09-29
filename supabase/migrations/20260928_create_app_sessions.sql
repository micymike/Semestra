-- App Session Tracking — log every app open/close to measure engagement
CREATE TABLE IF NOT EXISTS app_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email TEXT,
  session_start TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  session_end TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER DEFAULT 0,
  platform TEXT,
  app_version TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE app_sessions ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if re-running (idempotent)
DROP POLICY IF EXISTS "Users can insert own app sessions" ON app_sessions;
DROP POLICY IF EXISTS "Users can update own app sessions" ON app_sessions;
DROP POLICY IF EXISTS "Super admins can read all app sessions" ON app_sessions;

-- Any authenticated user can insert their own session logs
CREATE POLICY "Users can insert own app sessions"
  ON app_sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id OR user_id IS NULL);

-- Users can update their own sessions (to set session_end)
CREATE POLICY "Users can update own app sessions"
  ON app_sessions FOR UPDATE
  USING (auth.uid() = user_id OR user_id IS NULL);

-- Super admins can read all app sessions
CREATE POLICY "Super admins can read all app sessions"
  ON app_sessions FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'super_admin')
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE ON app_sessions TO authenticated;

-- Indexes for fast dashboard queries
CREATE INDEX IF NOT EXISTS idx_app_sessions_created ON app_sessions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_sessions_user ON app_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_app_sessions_start ON app_sessions(session_start DESC);
