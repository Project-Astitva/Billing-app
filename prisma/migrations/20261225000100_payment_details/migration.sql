-- Payment details per account (owner's details, 25 Dec 2026). Written by hand.
--
-- 1. The second account is "Project Cosmox" (as on its bank account), not "Cosmos".
-- 2. New settings: account type, PAN and a UPI QR image, printed with the bank details.
-- 3. Each account's bank details and QR. Only empty fields are filled, so nothing an admin
--    has already typed in Settings is overwritten.

-- ─── 1. Cosmos → Cosmox ───
ALTER TYPE "BillingAccount" RENAME VALUE 'cosmos' TO 'cosmox';
UPDATE "bill_counters" SET "key" = 'cosmox' WHERE "key" = 'cosmos';
UPDATE "bill_counters" SET "key" = 'cosmox:' || substr("key", 8) WHERE "key" LIKE 'cosmos:%';
UPDATE "business_settings" SET "name" = 'PROJECT COSMOX' WHERE "account" = 'cosmox' AND "name" = 'PROJECT COSMOS';

-- ─── 2. New columns ───
ALTER TABLE "business_settings" ADD COLUMN "bank_account_type" TEXT;
ALTER TABLE "business_settings" ADD COLUMN "pan" TEXT;
ALTER TABLE "business_settings" ADD COLUMN "upi_qr_path" TEXT;

-- ─── 3. Bank details and QR codes ───
UPDATE "business_settings" SET
  "bank_name" = 'HDFC Bank', "bank_account_holder" = 'PROJECT ASTITVA',
  "bank_account_number" = '50200119129881', "bank_ifsc" = 'HDFC0006442'
WHERE "account" = 'astitva' AND "bank_account_number" IS NULL;

UPDATE "business_settings" SET
  "bank_name" = 'Axis Bank', "bank_account_holder" = 'Project Cosmox',
  "bank_account_number" = '926020018269151', "bank_ifsc" = 'UTIB0000450'
WHERE "account" = 'cosmox' AND "bank_account_number" IS NULL;

UPDATE "business_settings" SET
  "bank_name" = 'ICICI Bank', "bank_account_holder" = 'Project Akshar',
  "bank_account_number" = '180005501322', "bank_ifsc" = 'ICIC0001800'
WHERE "account" = 'akshar' AND "bank_account_number" IS NULL;

UPDATE "business_settings" SET "bank_account_type" = 'Current account' WHERE "bank_account_type" IS NULL;
UPDATE "business_settings" SET "pan" = 'DBXPB9325J' WHERE "account" = 'astitva' AND "pan" IS NULL;
UPDATE "business_settings" SET "pan" = 'AFBPB5149P' WHERE "account" = 'cosmox' AND "pan" IS NULL;

-- The QR images ship with the app (public/upi-*.png), cropped from the owner's QR codes.
UPDATE "business_settings" SET "upi_qr_path" = '/upi-' || "account"::text || '.png' WHERE "upi_qr_path" IS NULL;

-- A PAN, if given, has the standard form ABCDE1234F.
ALTER TABLE "business_settings"
  ADD CONSTRAINT "business_settings_pan_chk" CHECK ("pan" IS NULL OR "pan" ~ '^[A-Z]{5}[0-9]{4}[A-Z]$');
