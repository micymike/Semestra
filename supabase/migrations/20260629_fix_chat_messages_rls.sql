-- Migration: Fix chat_messages RLS - allow both partners to read messages
-- The old policy only let the sender view messages, but both users in a partnership need to see them

-- Drop the old restrictive view policy
DROP POLICY IF EXISTS "Users can view their own messages" ON chat_messages;

-- Create new policy that allows both partners to read
CREATE POLICY "Users can view partnership messages"
  ON chat_messages FOR SELECT
  USING (
    auth.uid() = sender_id
    OR
    EXISTS (
      SELECT 1 FROM study_partnerships
      WHERE study_partnerships.id = chat_messages.partner_id
      AND (study_partnerships.user1_id = auth.uid() OR study_partnerships.user2_id = auth.uid())
      AND study_partnerships.is_active = true
    )
  );