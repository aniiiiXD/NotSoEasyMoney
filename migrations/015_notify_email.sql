-- A contact email per member so we can send "someone liked you" / "it's a match" notices.
-- Google members get theirs filled in at their next sign-in; password members are backfilled now.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE app_users u SET email = lower(p.email) FROM password_accounts p WHERE p.user_id = u.user_id AND u.email IS NULL;
