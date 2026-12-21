-- Operator-granted introductions. These are payment_orders rows with provider
-- 'admin' and amount 0, so credit accounting (paid credits minus reveals) works
-- unchanged. Revenue queries exclude provider 'admin'.
ALTER TABLE payment_orders DROP CONSTRAINT IF EXISTS payment_orders_provider_check;
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_provider_check
  CHECK (provider IN ('razorpay', 'payu', 'upi', 'flowfinance', 'admin'));

DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'payment_orders'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%amount >= 100%'
  LOOP
    EXECUTE format('ALTER TABLE payment_orders DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_amount_floor CHECK (amount >= 100 OR (provider = 'admin' AND amount = 0));
