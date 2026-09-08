-- Migration: Enable Realtime for study partner tables
-- This allows live subscriptions for partner requests, partnerships, and chat messages

-- Add tables to the supabase_realtime publication for live subscriptions
ALTER PUBLICATION supabase_realtime ADD TABLE study_partner_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE study_partnerships;
ALTER PUBLICATION supabase_realtime ADD TABLE chat_messages;

-- Note: RLS policies already exist (see 20260628_create_study_partner_tables.sql)
-- Realtime respects RLS, so users will only receive changes for rows they can access