-- Global app settings (key/value store, service-role access only).
-- RLS enabled with NO policies: only the backend (service role key) can read
-- or write — the anon/authenticated roles get nothing.
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

-- Payments kill switch. Seeded OFF: payments stay disabled until the admin
-- flips them live from the app (Settings → Super Admin Controls).
INSERT INTO system_settings (key, value)
VALUES ('payments_enabled', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Pesapal can report INVALID / REVERSED / PENDING too — the order status
-- writer records real Pesapal statuses, so widen the original CHECK.
ALTER TABLE pesapal_orders DROP CONSTRAINT IF EXISTS pesapal_orders_status_check;
ALTER TABLE pesapal_orders ADD CONSTRAINT pesapal_orders_status_check
  CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'INVALID', 'REVERSED'));
