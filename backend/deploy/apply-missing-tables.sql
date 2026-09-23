-- Apply ad_campaigns, ad_events, and unit_enrollments migrations

-- 1. ad_campaigns
CREATE TABLE IF NOT EXISTS ad_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT,
  image_url TEXT,
  cta_label TEXT,
  cta_url TEXT,
  placement TEXT NOT NULL DEFAULT 'global_banner',
  accent_color TEXT DEFAULT '#10b981',
  priority INTEGER NOT NULL DEFAULT 0,
  weight INTEGER NOT NULL DEFAULT 1,
  target_roles TEXT[] DEFAULT NULL,
  target_course_ids UUID[] DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ DEFAULT now(),
  ends_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_campaigns_serving ON ad_campaigns(placement, is_active, priority DESC);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_window ON ad_campaigns(starts_at, ends_at);

-- 2. ad_events
CREATE TABLE IF NOT EXISTS ad_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click', 'dismiss')),
  placement TEXT,
  platform TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_events_campaign ON ad_events(campaign_id, event_type);
CREATE INDEX IF NOT EXISTS idx_ad_events_created_at ON ad_events(created_at DESC);

-- 3. RLS for ads
ALTER TABLE ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_events ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.ad_campaigns TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.ad_campaigns TO authenticated;
GRANT INSERT ON public.ad_events TO anon, authenticated;
GRANT SELECT ON public.ad_events TO authenticated;

DROP POLICY IF EXISTS "Public can read live campaigns" ON ad_campaigns;
CREATE POLICY "Public can read live campaigns" ON ad_campaigns FOR SELECT TO anon, authenticated
  USING (is_active = true AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at >= now()));

DROP POLICY IF EXISTS "Admins manage campaigns" ON ad_campaigns;
CREATE POLICY "Admins manage campaigns" ON ad_campaigns FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'admin'));

DROP POLICY IF EXISTS "Authenticated log own ad events" ON ad_events;
CREATE POLICY "Authenticated log own ad events" ON ad_events FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Anonymous log ad events" ON ad_events;
CREATE POLICY "Anonymous log ad events" ON ad_events FOR INSERT TO anon
  WITH CHECK (user_id IS NULL);

DROP POLICY IF EXISTS "Admins read ad events" ON ad_events;
CREATE POLICY "Admins read ad events" ON ad_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'admin'));

-- Seed
INSERT INTO ad_campaigns (title, body, cta_label, cta_url, placement, accent_color, priority, weight)
SELECT 'Study Hub', 'Turn your notes into flashcards and practice quizzes.', 'Open Study Hub', '/ai-tools', 'global_banner', '#10b981', 10, 1
WHERE NOT EXISTS (SELECT 1 FROM ad_campaigns);

-- 4. unit_enrollments
CREATE TABLE IF NOT EXISTS unit_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'class_rep', 'lecturer', 'admin')),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, unit_id)
);

ALTER TABLE unit_enrollments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view unit enrollments" ON unit_enrollments;
CREATE POLICY "Users can view unit enrollments" ON unit_enrollments FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users can insert own unit enrollments" ON unit_enrollments;
CREATE POLICY "Users can insert own unit enrollments" ON unit_enrollments FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own unit enrollments" ON unit_enrollments;
CREATE POLICY "Users can update own unit enrollments" ON unit_enrollments FOR UPDATE USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own unit enrollments" ON unit_enrollments;
CREATE POLICY "Users can delete own unit enrollments" ON unit_enrollments FOR DELETE USING (user_id = auth.uid());

GRANT ALL ON unit_enrollments TO authenticated;
GRANT SELECT ON unit_enrollments TO anon;

CREATE INDEX IF NOT EXISTS idx_unit_enrollments_user_id ON unit_enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_unit_enrollments_unit_id ON unit_enrollments(unit_id);
CREATE INDEX IF NOT EXISTS idx_unit_enrollments_active ON unit_enrollments(user_id, unit_id) WHERE is_active = true;
