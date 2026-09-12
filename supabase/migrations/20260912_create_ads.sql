-- Migration: house / direct-sold ad campaigns + event tracking
--
-- Ads are backend-driven so campaigns can be changed or killed without an app
-- release. They are strictly non-blocking on the client: the app fetches in the
-- background and renders nothing if the fetch fails or returns no campaign.
--
-- Ad creatives for third-party networks (AdMob/AdSense) are NOT proxied through
-- this table — that violates network policy. This table is for Semestra's own
-- or directly-sold campaigns only, plus the config that drives any network ads.

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT,
  image_url TEXT,
  cta_label TEXT,
  -- Either an https URL (opened in the browser) or an in-app route starting
  -- with "/" (e.g. "/ai-tools").
  cta_url TEXT,
  -- Which surface this campaign targets, e.g. 'global_banner'.
  placement TEXT NOT NULL DEFAULT 'global_banner',
  accent_color TEXT DEFAULT '#10b981',
  -- Higher priority tiers are served first; weight rotates within a tier.
  priority INTEGER NOT NULL DEFAULT 0,
  weight INTEGER NOT NULL DEFAULT 1,
  -- NULL/empty means "everyone". Course targeting requires the client to pass
  -- the user's course ids; when it can't, course-targeted rows are skipped.
  target_roles TEXT[] DEFAULT NULL,
  target_course_ids UUID[] DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ DEFAULT now(),
  ends_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_campaigns_serving
  ON ad_campaigns(placement, is_active, priority DESC);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_window
  ON ad_campaigns(starts_at, ends_at);

-- Impressions / clicks / dismissals. Write-only for clients, admin-read for
-- analytics. Never blocks the UI: logging is fire-and-forget.
CREATE TABLE IF NOT EXISTS ad_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click', 'dismiss')),
  placement TEXT,
  platform TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_events_campaign
  ON ad_events(campaign_id, event_type);
CREATE INDEX IF NOT EXISTS idx_ad_events_created_at
  ON ad_events(created_at DESC);

ALTER TABLE ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_events ENABLE ROW LEVEL SECURITY;

-- ── Read/write grants ────────────────────────────────────────────────────────
GRANT SELECT ON public.ad_campaigns TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.ad_campaigns TO authenticated;
GRANT INSERT ON public.ad_events TO anon, authenticated;
GRANT SELECT ON public.ad_events TO authenticated;

-- ── ad_campaigns policies ────────────────────────────────────────────────────

-- Anyone (including signed-out / guest mode) can read campaigns that are live
-- right now. This doubles as a server-side kill switch: deactivating a row or
-- passing its end date removes it from every client immediately.
CREATE POLICY "Public can read live campaigns"
  ON ad_campaigns FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  );

-- Admins can read/manage every campaign, including scheduled and inactive ones.
CREATE POLICY "Admins manage campaigns"
  ON ad_campaigns FOR ALL
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'admin'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'admin'
  ));

-- ── ad_events policies ───────────────────────────────────────────────────────

-- Signed-in clients may only log events against themselves.
CREATE POLICY "Authenticated log own ad events"
  ON ad_events FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Guests log anonymous events (user_id NULL). Impressions are low-stakes; a
-- future hardening pass can route this through the API with rate limiting.
CREATE POLICY "Anonymous log ad events"
  ON ad_events FOR INSERT
  TO anon
  WITH CHECK (user_id IS NULL);

-- Only admins can read the analytics.
CREATE POLICY "Admins read ad events"
  ON ad_events FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role = 'admin'
  ));

-- ── Seed: one safe house campaign ────────────────────────────────────────────
-- Only inserted on a fresh table so re-running never duplicates.
INSERT INTO ad_campaigns (title, body, cta_label, cta_url, placement, accent_color, priority, weight)
SELECT
  'Study Hub',
  'Turn your notes into flashcards and practice quizzes.',
  'Open Study Hub',
  '/ai-tools',
  'global_banner',
  '#10b981',
  10,
  1
WHERE NOT EXISTS (SELECT 1 FROM ad_campaigns);
