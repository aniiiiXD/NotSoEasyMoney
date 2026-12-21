-- When a member last opened the app, so recently active people can be ranked slightly higher.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
