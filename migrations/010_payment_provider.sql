-- Orders can come from more than one payment gateway. Existing rows are Razorpay.
ALTER TABLE payment_orders ADD COLUMN provider TEXT NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay', 'payu'));
