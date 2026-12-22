-- Mobile number (10 digits, India) collected on the first sign-up step so we can reach people who stop halfway.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS phone TEXT;
