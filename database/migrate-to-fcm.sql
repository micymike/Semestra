-- Migration: Switch from Expo Push Tokens to Firebase Cloud Messaging (FCM) tokens

-- Add fcm_token column if it doesn't exist
ALTER TABLE users ADD COLUMN IF NOT EXISTS fcm_token TEXT;

-- Create index for fcm_token
CREATE INDEX IF NOT EXISTS idx_users_fcm_token ON users(fcm_token) WHERE fcm_token IS NOT NULL;

-- Optional: Migrate existing expo tokens to fcm_token (if you want to preserve them)
-- UPDATE users SET fcm_token = expo_push_token WHERE fcm_token IS NULL AND expo_push_token IS NOT NULL;

-- Optional: Drop the old expo_push_token column after migration is complete
-- ALTER TABLE users DROP COLUMN IF EXISTS expo_push_token;
