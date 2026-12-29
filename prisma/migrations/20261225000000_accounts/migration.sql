-- Three accounts (owner's decision, 25 Dec 2026). Written by hand.
--
--   Project Astitva  PA0001…   GST registered (everything that existed before this migration)
--   Project Cosmos   PC0001…   no GST
--   Project Akshar   PAX0001…  no GST
--
-- Every existing bill, setting and bill counter belongs to Astitva.

CREATE TYPE "BillingAccount" AS ENUM ('astitva', 'cosmos', 'akshar');

-- ─── Business settings: one row per account ───
ALTER TABLE "business_settings" DROP CONSTRAINT "business_settings_singleton_chk";
ALTER TABLE "business_settings" ALTER COLUMN "id" DROP DEFAULT;
ALTER TABLE "business_settings" ADD COLUMN "account" "BillingAccount";
UPDATE "business_settings" SET "account" = 'astitva' WHERE "id" = 1;
ALTER TABLE "business_settings" ALTER COLUMN "account" SET NOT NULL;
CREATE UNIQUE INDEX "business_settings_account_key" ON "business_settings"("account");

-- Only Astitva has a GSTIN; Cosmos and Akshar never print one.
ALTER TABLE "business_settings" ALTER COLUMN "gstin" DROP NOT NULL;
ALTER TABLE "business_settings"
  ADD CONSTRAINT "business_settings_gstin_chk" CHECK (("account" = 'astitva') = ("gstin" IS NOT NULL));

-- A logo is optional (Cosmos and Akshar start without one, so they don't print Astitva's).
ALTER TABLE "business_settings" ALTER COLUMN "logo_path" DROP NOT NULL;
ALTER TABLE "business_settings" ALTER COLUMN "logo_path" DROP DEFAULT;

-- Cosmos and Akshar start with Astitva's address, phone, email and default text, and their own
-- name and prefix. Bank account details are not copied: they are entered per account in Settings.
-- (On a brand-new database there is no row 1 yet; the seed creates all three.)
INSERT INTO "business_settings" (
  "id", "account", "name", "gstin", "address", "city", "state", "state_code", "pincode", "phone", "email",
  "bank_name", "bank_account_number", "bank_ifsc", "bank_account_holder",
  "logo_path", "logo_version", "template_version", "default_terms", "default_notes",
  "invoice_prefix", "invoice_digits", "reset_each_financial_year", "round_off_enabled", "updated_at"
)
SELECT v."id", v."account"::"BillingAccount", v."name", NULL, s."address", s."city", s."state", s."state_code",
       s."pincode", s."phone", s."email",
       NULL, NULL, NULL, NULL,
       NULL, 1, s."template_version", s."default_terms", s."default_notes",
       v."prefix", s."invoice_digits", s."reset_each_financial_year", s."round_off_enabled", now()
FROM "business_settings" s
CROSS JOIN (VALUES (2, 'cosmos', 'PROJECT COSMOS', 'PC'), (3, 'akshar', 'PROJECT AKSHAR', 'PAX'))
  AS v("id", "account", "name", "prefix")
WHERE s."id" = 1;

-- ─── Bills ───
ALTER TABLE "bills" ADD COLUMN "account" "BillingAccount" NOT NULL DEFAULT 'astitva';
CREATE INDEX "bills_account_idx" ON "bills"("account");

-- A bill from an account without GST never carries any GST.
ALTER TABLE "bills"
  ADD CONSTRAINT "bills_no_gst_account_chk" CHECK (
    "account" = 'astitva' OR ("cgst" = 0 AND "sgst" = 0 AND "igst" = 0 AND NOT "reverse_charge")
  );

-- ─── Bill counters: one series per account ───
-- "default" → "astitva", "2026-27" → "astitva:2026-27"
UPDATE "bill_counters" SET "key" = 'astitva' WHERE "key" = 'default';
UPDATE "bill_counters" SET "key" = 'astitva:' || "key" WHERE "key" ~ '^[0-9]{4}-[0-9]{2}$';

-- ─── Lock rules: the account is frozen once a bill is issued ───
-- Same function as in 20261224000100_bill_locks, with "account" added to the frozen columns.
CREATE OR REPLACE FUNCTION "bills_enforce_locks"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'bills are never deleted (bill %)', OLD.id;
  END IF;

  -- Drafts can be edited freely, but not cancelled, and a deleted draft can't be issued.
  IF OLD.status = 'draft' THEN
    IF NEW.status = 'cancelled' THEN
      RAISE EXCEPTION 'a draft cannot be cancelled, only deleted (bill %)', OLD.id;
    END IF;
    IF NEW.status = 'issued' AND (OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NOT NULL) THEN
      RAISE EXCEPTION 'a deleted draft cannot be issued (bill %)', OLD.id;
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'bill % is cancelled and cannot be changed', OLD.number;
  END IF;

  -- From here on the bill is issued: everything printed on it is frozen.
  IF ROW(NEW.number, NEW.date, NEW.due_date, NEW.financial_year, NEW.source, NEW.account, NEW.created_by,
         NEW.customer_id, NEW.place_of_supply, NEW.place_of_supply_code, NEW.gst_type,
         NEW.reverse_charge, NEW.business_snapshot, NEW.customer_snapshot, NEW.terms, NEW.notes,
         NEW.subtotal, NEW.cgst, NEW.sgst, NEW.igst, NEW.round_off, NEW.grand_total,
         NEW.template_version, NEW.logo_version, NEW.issued_at, NEW.issued_by,
         NEW.deleted_at, NEW.deleted_by, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.number, OLD.date, OLD.due_date, OLD.financial_year, OLD.source, OLD.account, OLD.created_by,
         OLD.customer_id, OLD.place_of_supply, OLD.place_of_supply_code, OLD.gst_type,
         OLD.reverse_charge, OLD.business_snapshot, OLD.customer_snapshot, OLD.terms, OLD.notes,
         OLD.subtotal, OLD.cgst, OLD.sgst, OLD.igst, OLD.round_off, OLD.grand_total,
         OLD.template_version, OLD.logo_version, OLD.issued_at, OLD.issued_by,
         OLD.deleted_at, OLD.deleted_by, OLD.created_at)
  THEN
    RAISE EXCEPTION 'bill % is issued and locked (use a credit/debit note instead)', OLD.number;
  END IF;

  IF NEW.status = 'draft' THEN
    RAISE EXCEPTION 'issued bill % cannot go back to draft', OLD.number;
  END IF;

  IF NEW.status = 'cancelled' THEN
    -- Only unpaid bills with no active payment may be cancelled.
    IF OLD.payment_status <> 'unpaid' OR NEW.payment_status <> 'unpaid'
       OR EXISTS (SELECT 1 FROM "payments" WHERE "bill_id" = OLD.id AND "reversed_at" IS NULL) THEN
      RAISE EXCEPTION 'bill % has payments and cannot be cancelled', OLD.number;
    END IF;
  ELSIF ROW(NEW.cancelled_at, NEW.cancelled_by, NEW.cancel_reason)
        IS DISTINCT FROM ROW(OLD.cancelled_at, OLD.cancelled_by, OLD.cancel_reason) THEN
    RAISE EXCEPTION 'cancel details can only be set when cancelling (bill %)', OLD.number;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
