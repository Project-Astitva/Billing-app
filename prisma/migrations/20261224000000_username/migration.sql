-- Sign in with a username instead of an email. Written by hand.
-- (Safe to rename: there were no users yet when this was made.)

DROP INDEX "users_email_active_key";
ALTER TABLE "users" DROP CONSTRAINT "users_email_lowercase_chk";

ALTER TABLE "users" RENAME COLUMN "email" TO "username";

-- Unique only among NON-deleted users, so a soft-deleted user's username can be reused.
CREATE UNIQUE INDEX "users_username_active_key"
  ON "users" ("username") WHERE "deleted_at" IS NULL;

-- Same rule as src/lib/auth/username.ts: lower-case, 3–32 chars of a-z 0-9 . _ -
ALTER TABLE "users"
  ADD CONSTRAINT "users_username_format_chk" CHECK ("username" ~ '^[a-z0-9][a-z0-9._-]{2,31}$');
