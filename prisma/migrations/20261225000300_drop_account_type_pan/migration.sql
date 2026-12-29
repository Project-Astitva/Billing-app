-- Bills no longer print the bank account type or the PAN, so the two settings are removed.
-- (Added earlier today in 20261225000100_payment_details; never on production.)
ALTER TABLE "business_settings" DROP CONSTRAINT IF EXISTS "business_settings_pan_chk";
ALTER TABLE "business_settings" DROP COLUMN "bank_account_type";
ALTER TABLE "business_settings" DROP COLUMN "pan";
