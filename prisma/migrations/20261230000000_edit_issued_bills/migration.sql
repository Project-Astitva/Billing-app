-- Editing issued bills (added 30 Dec 2026). Written by hand.
--
-- Until now an issued bill was completely frozen. Now an issued (not cancelled) bill may be
-- edited – customer, dates, place of supply, lines, terms, notes – through the billing core's
-- editIssuedBill(), which keeps the number and the account and logs before/after.
--
-- The lock triggers stay the safety net. The app opens the lock for ONE bill, for ONE
-- transaction, by running
--     SELECT set_config('app.edit_issued_bill', '<bill id>', true)
-- (true = forgotten when the transaction ends; COALESCE because a setting that was never set reads
-- as NULL, and NULL must count as "no edit", never as "allowed"). Any other change to an issued bill – a bug, a
-- hand-written UPDATE, a different bill in the same transaction – is still refused.
-- Even during an edit, the number, account, financial year, issue details and the business
-- snapshot can't change, and a cancelled bill can never change.

ALTER TABLE "bills" ADD COLUMN "edited_at" TIMESTAMP(3),
                    ADD COLUMN "edited_by" TEXT;
ALTER TABLE "bills" ADD CONSTRAINT "bills_edited_by_fkey" FOREIGN KEY ("edited_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Same function as in 20261225000000_accounts, plus the "edit issued bill" case.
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

  -- An approved edit of this issued bill: what's printed may change, its identity may not.
  IF COALESCE(current_setting('app.edit_issued_bill', true), '') = OLD.id THEN
    IF NEW.status <> 'issued' THEN
      RAISE EXCEPTION 'an edit cannot change the status of bill %', OLD.number;
    END IF;
    IF ROW(NEW.number, NEW.financial_year, NEW.source, NEW.account, NEW.created_by,
           NEW.business_snapshot, NEW.template_version, NEW.logo_version, NEW.issued_at, NEW.issued_by,
           NEW.cancelled_at, NEW.cancelled_by, NEW.cancel_reason,
           NEW.deleted_at, NEW.deleted_by, NEW.created_at)
       IS DISTINCT FROM
       ROW(OLD.number, OLD.financial_year, OLD.source, OLD.account, OLD.created_by,
           OLD.business_snapshot, OLD.template_version, OLD.logo_version, OLD.issued_at, OLD.issued_by,
           OLD.cancelled_at, OLD.cancelled_by, OLD.cancel_reason,
           OLD.deleted_at, OLD.deleted_by, OLD.created_at)
    THEN
      RAISE EXCEPTION 'bill % keeps its number, account and issue details when edited', OLD.number;
    END IF;
    IF NEW.customer_id IS NULL OR NEW.customer_snapshot IS NULL THEN
      RAISE EXCEPTION 'an issued bill needs a customer (bill %)', OLD.number;
    END IF;
    RETURN NEW;
  END IF;

  -- Otherwise the bill is issued: everything printed on it is frozen.
  IF ROW(NEW.number, NEW.date, NEW.due_date, NEW.financial_year, NEW.source, NEW.account, NEW.created_by,
         NEW.customer_id, NEW.place_of_supply, NEW.place_of_supply_code, NEW.gst_type,
         NEW.reverse_charge, NEW.business_snapshot, NEW.customer_snapshot, NEW.terms, NEW.notes,
         NEW.subtotal, NEW.cgst, NEW.sgst, NEW.igst, NEW.round_off, NEW.grand_total,
         NEW.template_version, NEW.logo_version, NEW.issued_at, NEW.issued_by,
         NEW.edited_at, NEW.edited_by,
         NEW.deleted_at, NEW.deleted_by, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.number, OLD.date, OLD.due_date, OLD.financial_year, OLD.source, OLD.account, OLD.created_by,
         OLD.customer_id, OLD.place_of_supply, OLD.place_of_supply_code, OLD.gst_type,
         OLD.reverse_charge, OLD.business_snapshot, OLD.customer_snapshot, OLD.terms, OLD.notes,
         OLD.subtotal, OLD.cgst, OLD.sgst, OLD.igst, OLD.round_off, OLD.grand_total,
         OLD.template_version, OLD.logo_version, OLD.issued_at, OLD.issued_by,
         OLD.edited_at, OLD.edited_by,
         OLD.deleted_at, OLD.deleted_by, OLD.created_at)
  THEN
    RAISE EXCEPTION 'bill % is issued and locked – edit it from the app', OLD.number;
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


-- Lines: free on drafts; on an issued bill only during an approved edit of that bill.
CREATE OR REPLACE FUNCTION "bill_items_enforce_locks"() RETURNS trigger AS $$
DECLARE
  bill_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status::text INTO bill_status FROM "bills" WHERE id = OLD.bill_id;
    IF bill_status IS DISTINCT FROM 'draft'
       AND NOT (bill_status = 'issued' AND COALESCE(current_setting('app.edit_issued_bill', true), '') = OLD.bill_id) THEN
      RAISE EXCEPTION 'lines of a % bill cannot be changed', bill_status;
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status::text INTO bill_status FROM "bills" WHERE id = NEW.bill_id;
    IF bill_status IS DISTINCT FROM 'draft'
       AND NOT (bill_status = 'issued' AND COALESCE(current_setting('app.edit_issued_bill', true), '') = NEW.bill_id) THEN
      RAISE EXCEPTION 'lines cannot be added to a % bill', bill_status;
    END IF;
    RETURN NEW;
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql;


-- A new total must still agree with the payments: also check when grand_total changes.
DROP TRIGGER "bills_match_payments" ON "bills";
CREATE CONSTRAINT TRIGGER "bills_match_payments"
  AFTER UPDATE OF "amount_paid", "payment_status", "grand_total" ON "bills"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "bills_check_paid_amount"();
