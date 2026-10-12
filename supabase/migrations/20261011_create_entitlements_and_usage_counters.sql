-- User entitlements table — synced from RevenueCat by the backend
CREATE TABLE IF NOT EXISTS user_entitlements (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'pro', 'premium')),
  entitlement_id TEXT,
  product_identifier TEXT,
  expiration_date TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT false,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Usage counters table — tracks daily/monthly usage for limit enforcement
CREATE TABLE IF NOT EXISTS usage_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counter_type TEXT NOT NULL CHECK (counter_type IN (
    'ai_messages',
    'flashcard_decks',
    'vault_queries',
    'note_summaries',
    'image_attachments',
    'mock_exams',
    'deep_thinking',
    'guided_learning',
    'podcast_episodes'
  )),
  period TEXT NOT NULL CHECK (period IN ('daily', 'monthly')),
  period_key TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, counter_type, period_key)
);

CREATE INDEX IF NOT EXISTS idx_usage_counters_user_id ON usage_counters(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_counters_lookup ON usage_counters(user_id, counter_type, period_key);

-- Enable RLS on both tables
ALTER TABLE user_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;

-- Users can read their own entitlements (but only the backend service role can write)
CREATE POLICY "users_select_own_entitlements" ON user_entitlements
  FOR SELECT USING (auth.uid() = user_id);

-- Users can read their own usage counters (but only the backend service role can write)
CREATE POLICY "users_select_own_usage_counters" ON usage_counters
  FOR SELECT USING (auth.uid() = user_id);

-- Helper function: get or create a usage counter for a given user/type/period
CREATE OR REPLACE FUNCTION get_or_create_counter(
  p_user_id UUID,
  p_counter_type TEXT,
  p_period TEXT,
  p_period_key TEXT
) RETURNS UUID AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO usage_counters (user_id, counter_type, period, period_key, count)
  VALUES (p_user_id, p_counter_type, p_period, p_period_key, 0)
  ON CONFLICT (user_id, counter_type, period_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM usage_counters
    WHERE user_id = p_user_id AND counter_type = p_counter_type AND period_key = p_period_key;
  END IF;

  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function: increment a usage counter and return the new value
CREATE OR REPLACE FUNCTION increment_counter(
  p_user_id UUID,
  p_counter_type TEXT,
  p_period TEXT,
  p_period_key TEXT
) RETURNS INTEGER AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE usage_counters
  SET count = count + 1, updated_at = now()
  WHERE user_id = p_user_id AND counter_type = p_counter_type AND period_key = p_period_key
  RETURNING count INTO v_count;

  IF v_count IS NULL THEN
    INSERT INTO usage_counters (user_id, counter_type, period, period_key, count)
    VALUES (p_user_id, p_counter_type, p_period, p_period_key, 1)
    RETURNING count INTO v_count;
  END IF;

  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function: check if a user has exceeded a limit
CREATE OR REPLACE FUNCTION check_usage_limit(
  p_user_id UUID,
  p_counter_type TEXT,
  p_period TEXT,
  p_period_key TEXT,
  p_limit INTEGER
) RETURNS BOOLEAN AS $$
DECLARE
  v_count INTEGER;
BEGIN
  SELECT count INTO v_count FROM usage_counters
  WHERE user_id = p_user_id AND counter_type = p_counter_type AND period_key = p_period_key;

  IF v_count IS NULL THEN
    v_count := 0;
  END IF;

  RETURN v_count < p_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;