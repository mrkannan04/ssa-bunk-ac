-- Add case-insensitive username support for single-account bunk login
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS username VARCHAR(120);

UPDATE users
SET username = LOWER(SPLIT_PART(email, '@', 1))
WHERE username IS NULL AND email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower
    ON users (LOWER(TRIM(username)))
    WHERE username IS NOT NULL;

ALTER TABLE users
    ALTER COLUMN email DROP NOT NULL;
