-- Tutor chat images: persist a durable URL per message so uploaded images
-- survive app reloads (local cache URIs do not).
ALTER TABLE ai_messages ADD COLUMN IF NOT EXISTS image_url TEXT;
