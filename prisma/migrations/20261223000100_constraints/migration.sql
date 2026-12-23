-- Rules that schema.prisma cannot express. Written by hand.

-- ─── Users: email and Telegram id unique only among NON-deleted users ───
-- (so a soft-deleted user's email can be reused by a new user)
CREATE UNIQUE INDEX "users_email_active_key"
  ON "users" ("email") WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "users_telegram_user_id_active_key"
  ON "users" ("telegram_user_id")
  WHERE "deleted_at" IS NULL AND "telegram_user_id" IS NOT NULL;

ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lowercase_chk" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "users_telegram_user_id_digits_chk" CHECK ("telegram_user_id" ~ '^[0-9]+$');

-- ─── Business settings: only one row, id = 1 ───
ALTER TABLE "business_settings"
  ADD CONSTRAINT "business_settings_singleton_chk" CHECK ("id" = 1),
  ADD CONSTRAINT "business_settings_invoice_digits_chk" CHECK ("invoice_digits" BETWEEN 1 AND 10);

-- ─── Money and rate sanity checks (money is integer paise) ───
ALTER TABLE "items"
  ADD CONSTRAINT "items_rate_paise_chk" CHECK ("rate_paise" >= 0),
  ADD CONSTRAINT "items_gst_rate_chk" CHECK ("gst_rate" >= 0 AND "gst_rate" <= 100);

ALTER TABLE "bill_items"
  ADD CONSTRAINT "bill_items_qty_chk" CHECK ("qty" > 0),
  ADD CONSTRAINT "bill_items_rate_paise_chk" CHECK ("rate_paise" >= 0),
  ADD CONSTRAINT "bill_items_discount_pct_chk" CHECK ("discount_pct" >= 0 AND "discount_pct" <= 100),
  ADD CONSTRAINT "bill_items_gst_rate_chk" CHECK ("gst_rate" >= 0 AND "gst_rate" <= 100),
  ADD CONSTRAINT "bill_items_amounts_chk" CHECK (
    "taxable" >= 0 AND "cgst" >= 0 AND "sgst" >= 0 AND "igst" >= 0 AND "total" >= 0
  );

ALTER TABLE "bills"
  ADD CONSTRAINT "bills_amounts_chk" CHECK (
    "subtotal" >= 0 AND "cgst" >= 0 AND "sgst" >= 0 AND "igst" >= 0 AND "grand_total" >= 0
  ),
  -- A draft never has a number; an issued or cancelled bill always has one.
  ADD CONSTRAINT "bills_number_matches_status_chk" CHECK (
    ("status" = 'draft' AND "number" IS NULL) OR ("status" <> 'draft' AND "number" IS NOT NULL)
  ),
  ADD CONSTRAINT "bills_cancel_reason_chk" CHECK (
    "status" <> 'cancelled' OR ("cancel_reason" IS NOT NULL AND length(trim("cancel_reason")) > 0)
  );

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "payments_reversal_reason_chk" CHECK (
    "reversed_at" IS NULL OR ("reversal_reason" IS NOT NULL AND length(trim("reversal_reason")) > 0)
  );

ALTER TABLE "bill_counters"
  ADD CONSTRAINT "bill_counters_next_number_chk" CHECK ("next_number" >= 1);

-- ─── Activity log is append-only ───
-- Neon gives the app a single owner role, and an owner cannot have its own UPDATE/DELETE
-- revoked reliably, so a trigger enforces it instead: any UPDATE or DELETE on audit_log fails.
CREATE FUNCTION "audit_log_block_changes"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_log_no_update_delete"
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION "audit_log_block_changes"();

CREATE TRIGGER "audit_log_no_truncate"
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_log_block_changes"();
