-- Mood Indigo event: did the member say they are attending? NULL = not asked yet, 1 = yes, 0 = no.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS mood_indigo SMALLINT;
