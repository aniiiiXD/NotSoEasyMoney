-- Packs: one paid order can unlock several introductions (credits).
ALTER TABLE payment_orders ADD COLUMN credits INTEGER NOT NULL DEFAULT 1 CHECK (credits BETWEEN 1 AND 100);

-- Manual UPI as a third provider. The customer's UTR is stored on the order and
-- must be unique; bank credit alerts are recorded (amount and UTR only, never
-- the SMS text) so a credit can be matched whichever of the two arrives first.
ALTER TABLE payment_orders DROP CONSTRAINT payment_orders_provider_check;
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_provider_check CHECK (provider IN ('razorpay', 'payu', 'upi'));
ALTER TABLE payment_orders ADD COLUMN upi_utr TEXT UNIQUE CHECK (upi_utr ~ '^[0-9]{12}$');
ALTER TABLE payment_orders ADD COLUMN utr_submitted_at TIMESTAMPTZ;

CREATE TABLE upi_credits (
  utr TEXT PRIMARY KEY CHECK (utr ~ '^[0-9]{12}$'),
  amount INTEGER NOT NULL CHECK (amount > 0),
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  order_id TEXT REFERENCES payment_orders(order_id) ON DELETE SET NULL
);

-- A reveal now spends one credit of an order, so an order may have many reveals.
ALTER TABLE paid_introductions ADD COLUMN id BIGSERIAL;
ALTER TABLE paid_introductions DROP CONSTRAINT paid_introductions_pkey;
ALTER TABLE paid_introductions ADD PRIMARY KEY (id);
CREATE INDEX paid_introductions_order_idx ON paid_introductions(order_id);
