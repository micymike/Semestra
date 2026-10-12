-- Pesapal orders table — tracks payment orders initiated via Pesapal
CREATE TABLE IF NOT EXISTS pesapal_orders (
  order_tracking_id TEXT PRIMARY KEY,
  merchant_reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pesapal_orders_user_id ON pesapal_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_pesapal_orders_merchant_ref ON pesapal_orders(merchant_reference);

ALTER TABLE pesapal_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_select_own_pesapal_orders" ON pesapal_orders
  FOR SELECT USING (auth.uid() = user_id);