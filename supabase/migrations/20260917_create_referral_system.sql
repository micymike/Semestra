-- Referral system: Share & Earn
-- Users share their referral code, when 10 people join they get 500 KES

-- Add referral_code and referral stats to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_count INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_reward_paid BOOLEAN DEFAULT FALSE;

-- Referrals table: tracks each individual referral
CREATE TABLE IF NOT EXISTS referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_used TEXT NOT NULL,
  reward_amount INTEGER DEFAULT 50, -- 50 KES per referral
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(referred_id) -- each user can only be referred once
);

-- Enable RLS
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;

-- Users can read their own referrals (as referrer or referred)
CREATE POLICY "Users can read own referrals"
  ON referrals FOR SELECT
  USING (
    referrer_id = auth.uid() OR referred_id = auth.uid()
  );

-- Users can insert referrals (when someone uses their code)
CREATE POLICY "Users can create referrals"
  ON referrals FOR INSERT
  WITH CHECK (referred_id = auth.uid());

-- Users can update their own referral stats
CREATE POLICY "Users can update own referral fields"
  ON users FOR UPDATE
  USING (auth.uid() = id);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE ON referrals TO authenticated;
GRANT UPDATE ON users TO authenticated;

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referred ON referrals(referred_id);
CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code);