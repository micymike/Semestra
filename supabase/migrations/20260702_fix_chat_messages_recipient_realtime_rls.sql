-- Fix study partner chat policies for the production chat_messages shape.
-- In this table, partner_id stores the recipient user id, not the study_partnerships.id.
-- Realtime respects RLS, so both users must be allowed to SELECT the same row.

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own messages" ON chat_messages;
DROP POLICY IF EXISTS "Users can view partnership messages" ON chat_messages;
DROP POLICY IF EXISTS "Users can view direct partner chat messages" ON chat_messages;
DROP POLICY IF EXISTS "Users can insert messages" ON chat_messages;
DROP POLICY IF EXISTS "Users can insert direct partner chat messages" ON chat_messages;
DROP POLICY IF EXISTS "Users can update their own messages" ON chat_messages;
DROP POLICY IF EXISTS "Users can update received messages" ON chat_messages;

CREATE POLICY "Users can view direct partner chat messages"
  ON chat_messages FOR SELECT
  USING (
    auth.uid() = sender_id
    OR partner_id = auth.uid()::text
  );

CREATE POLICY "Users can insert direct partner chat messages"
  ON chat_messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1
      FROM study_partnerships
      WHERE is_active = true
        AND (
          (user1_id = auth.uid() AND user2_id::text = chat_messages.partner_id)
          OR
          (user2_id = auth.uid() AND user1_id::text = chat_messages.partner_id)
        )
    )
  );

-- RLS decides which rows can be updated; column privileges restrict what can change.
-- Clients only need read-state updates, so authenticated users may update is_read only.
REVOKE UPDATE ON chat_messages FROM authenticated;
GRANT UPDATE (is_read) ON chat_messages TO authenticated;

CREATE POLICY "Users can update received messages"
  ON chat_messages FOR UPDATE
  USING (partner_id = auth.uid()::text)
  WITH CHECK (partner_id = auth.uid()::text);

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE chat_messages;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
END $$;
