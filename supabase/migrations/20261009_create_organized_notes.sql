-- Organized notes table — lets users sync their study notes across devices
CREATE TABLE IF NOT EXISTS organized_notes (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  folder TEXT NOT NULL DEFAULT 'General',
  tags TEXT[] NOT NULL DEFAULT '{}',
  label TEXT NOT NULL DEFAULT 'Study',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL DEFAULT 'device',
  unit_id UUID,
  class_id UUID,
  upload_type TEXT DEFAULT 'text',
  file_id TEXT,
  file_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_organized_notes_user_id ON organized_notes(user_id);

-- Enable RLS
ALTER TABLE organized_notes ENABLE ROW LEVEL SECURITY;

-- Users can only see their own notes
CREATE POLICY "users_select_own_notes" ON organized_notes
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "users_insert_own_notes" ON organized_notes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "users_update_own_notes" ON organized_notes
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "users_delete_own_notes" ON organized_notes
  FOR DELETE USING (auth.uid() = user_id);