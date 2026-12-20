-- Widen the provider check to allow Flow Finance hosted checkout.
-- Existing values are untouched; this only adds one allowed provider.
ALTER TABLE payment_orders DROP CONSTRAINT payment_orders_provider_check;
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_provider_check
  CHECK (provider = ANY (ARRAY['razorpay'::text, 'payu'::text, 'upi'::text, 'flowfinance'::text]));
