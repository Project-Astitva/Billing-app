-- Bill lock rules (PLAN.md §7), enforced by the database itself. Written by hand.
--
-- The billing core (src/server/billing) already checks all of this and gives friendly messages.
-- These triggers are the safety net: even a bug or a hand-written SQL statement cannot change an
-- issued bill. The only changes ever allowed after issue are:
--   - payment_status (unpaid / partly paid / paid), recalculated from payments;
--   - cancelling an unpaid bill (status → cancelled, with who, when and why).
-- A cancelled bill can never change again. Bills are never deleted (drafts are soft-deleted).

CREATE FUNCTION "bills_enforce_locks"() RETURNS trigger AS $$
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
  IF ROW(NEW.number, NEW.date, NEW.due_date, NEW.financial_year, NEW.source, NEW.created_by,
         NEW.customer_id, NEW.place_of_supply, NEW.place_of_supply_code, NEW.gst_type,
         NEW.reverse_charge, NEW.business_snapshot, NEW.customer_snapshot, NEW.terms, NEW.notes,
         NEW.subtotal, NEW.cgst, NEW.sgst, NEW.igst, NEW.round_off, NEW.grand_total,
         NEW.template_version, NEW.logo_version, NEW.issued_at, NEW.issued_by,
         NEW.deleted_at, NEW.deleted_by, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.number, OLD.date, OLD.due_date, OLD.financial_year, OLD.source, OLD.created_by,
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

CREATE TRIGGER "bills_locks"
  BEFORE UPDATE OR DELETE ON "bills"
  FOR EACH ROW EXECUTE FUNCTION "bills_enforce_locks"();


-- Lines can only be added, changed or removed while their bill is a draft.
CREATE FUNCTION "bill_items_enforce_locks"() RETURNS trigger AS $$
DECLARE
  bill_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status::text INTO bill_status FROM "bills" WHERE id = OLD.bill_id;
    IF bill_status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'lines of a % bill cannot be changed', bill_status;
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status::text INTO bill_status FROM "bills" WHERE id = NEW.bill_id;
    IF bill_status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'lines cannot be added to a % bill', bill_status;
    END IF;
    RETURN NEW;
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "bill_items_locks"
  BEFORE INSERT OR UPDATE OR DELETE ON "bill_items"
  FOR EACH ROW EXECUTE FUNCTION "bill_items_enforce_locks"();
