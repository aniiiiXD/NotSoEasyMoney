-- Auto-match manual UPI payments by amount: while a UPI order is open, no other
-- open UPI order may have the same payable amount (price plus 1-99 paise).
CREATE UNIQUE INDEX payment_orders_upi_open_amount ON payment_orders (amount)
  WHERE provider = 'upi' AND status IN ('created', 'authorized');
