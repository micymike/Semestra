-- Migration: Create study partner tables
-- Enables partner requests, partnerships, and chat messages

-- Partner requests table
CREATE TABLE IF NOT EXISTS study_partner_requests (
  id TEXT PRIMARY KEY,
  from_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_user_name TEXT NOT NULL,
  to_user_name TEXT NOT NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT now(),
  responded_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_study_partner_requests_from ON study_partner_requests(from_user_id);
CREATE INDEX IF NOT EXISTS idx_study_partner_requests_to ON study_partner_requests(to_user_id);
CREATE INDEX IF NOT EXISTS idx_study_partner_requests_status ON study_partner_requests(status);

-- Partnerships table
CREATE TABLE IF NOT EXISTS study_partnerships (
  id TEXT PRIMARY KEY,
  user1_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user2_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user1_name TEXT NOT NULL,
  user2_name TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT different_users CHECK (user1_id <> user2_id)
);

CREATE INDEX IF NOT EXISTS idx_study_partnerships_user1 ON study_partnerships(user1_id);
CREATE INDEX IF NOT EXISTS idx_study_partnerships_user2 ON study_partnerships(user2_id);

-- Chat messages table
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'text',
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT now(),
  is_read BOOLEAN DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_partner ON chat_messages(partner_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON chat_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_created ON chat_messages(created_at DESC);

-- Enable RLS
ALTER TABLE study_partner_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_partnerships ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- RLS for study_partner_requests
CREATE POLICY "Users can view their own requests"
  ON study_partner_requests FOR SELECT
  USING (auth.uid() = from_user_id OR auth.uid() = to_user_id);

CREATE POLICY "Users can insert requests"
  ON study_partner_requests FOR INSERT
  WITH CHECK (auth.uid() = from_user_id);

CREATE POLICY "Users can update their own requests"
  ON study_partner_requests FOR UPDATE
  USING (auth.uid() = from_user_id OR auth.uid() = to_user_id);

CREATE POLICY "Users can delete their own requests"
  ON study_partner_requests FOR DELETE
  USING (auth.uid() = from_user_id);

-- RLS for study_partnerships
CREATE POLICY "Users can view their own partnerships"
  ON study_partnerships FOR SELECT
  USING (auth.uid() = user1_id OR auth.uid() = user2_id);

CREATE POLICY "Users can insert partnerships"
  ON study_partnerships FOR INSERT
  WITH CHECK (auth.uid() = user1_id OR auth.uid() = user2_id);

CREATE POLICY "Users can update their own partnerships"
  ON study_partnerships FOR UPDATE
  USING (auth.uid() = user1_id OR auth.uid() = user2_id);

-- RLS for chat_messages
CREATE POLICY "Users can view their own messages"
  ON chat_messages FOR SELECT
  USING (auth.uid() = sender_id);

CREATE POLICY "Users can insert messages"
  ON chat_messages FOR INSERT
  WITH CHECK (auth.uid() = sender_id);

CREATE POLICY "Users can update their own messages"
  ON chat_messages FOR UPDATE
  USING (auth.uid() = sender_id);
