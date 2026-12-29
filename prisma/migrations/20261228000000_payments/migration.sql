-- Payments (PLAN.md §8).
--
-- 1. bills.amount_paid: the sum of the bill's active payments, so lists and totals can show the
--    balance without adding up payments every time. The app updates it in the same transaction
--    as the payment; the triggers below make sure it can never disagree with the payments table.
-- 2. payments are never deleted, and the only change ever allowed is reversing a payment once.
-- 3. A payment can only be recorded on an issued bill, and never for more than is still due.

ALTER TABLE "bills" ADD COLUMN "amount_paid" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "bills" ADD CONSTRAINT "bills_amount_paid_range" CHECK ("amount_paid" >= 0 AND "amount_paid" <= "grand_total");

-- Bills that already have payments (none expected, but just in case).
UPDATE "bills" b
SET "amount_paid" = p.total
FROM (SELECT "bill_id", SUM("amount")::int AS total FROM "payments" WHERE "reversed_at" IS NULL GROUP BY "bill_id") p
WHERE p."bill_id" = b."id" AND b."status" = 'issued';

-- "amount > 0" is already checked (payments_amount_chk, from 20261223000100_constraints).
-- The old reversal check only asked for a reason; this one also needs who reversed it, and allows
-- no half-filled reversal. ("reversal_reason" IS NOT NULL is needed: in SQL, a check on NULL passes.)
ALTER TABLE "payments" DROP CONSTRAINT "payments_reversal_reason_chk";
ALTER TABLE "payments" ADD CONSTRAINT "payments_reversal_complete" CHECK (
  ("reversed_at" IS NULL AND "reversed_by" IS NULL AND "reversal_reason" IS NULL)
  OR ("reversed_at" IS NOT NULL AND "reversed_by" IS NOT NULL
      AND "reversal_reason" IS NOT NULL AND length(trim("reversal_reason")) > 0)
);

CREATE FUNCTION "payments_enforce_rules"() RETURNS trigger AS $$
DECLARE
  bill_row "bills"%ROWTYPE;
  already_paid INTEGER;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payments are never deleted – reverse it instead (payment %)', OLD.id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT * INTO bill_row FROM "bills" WHERE "id" = NEW."bill_id";
    IF bill_row."status" <> 'issued' THEN
      RAISE EXCEPTION 'payments can only be recorded on an issued bill (bill %)', NEW."bill_id";
    END IF;
    IF NEW."reversed_at" IS NOT NULL THEN
      RAISE EXCEPTION 'a new payment cannot start out reversed';
    END IF;
    SELECT COALESCE(SUM("amount"), 0) INTO already_paid
      FROM "payments" WHERE "bill_id" = NEW."bill_id" AND "reversed_at" IS NULL;
    IF already_paid + NEW."amount" > bill_row."grand_total" THEN
      RAISE EXCEPTION 'payment is more than the balance due on bill %', bill_row."number";
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: only a one-time reversal.
  IF OLD."reversed_at" IS NOT NULL THEN
    RAISE EXCEPTION 'payment % is already reversed and cannot be changed', OLD.id;
  END IF;
  IF ROW(NEW."id", NEW."bill_id", NEW."amount", NEW."date", NEW."mode", NEW."reference", NEW."recorded_by", NEW."created_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."bill_id", OLD."amount", OLD."date", OLD."mode", OLD."reference", OLD."recorded_by", OLD."created_at")
  THEN
    RAISE EXCEPTION 'a recorded payment cannot be edited – reverse it and record a new one (payment %)', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "payments_rules"
  BEFORE INSERT OR UPDATE OR DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION "payments_enforce_rules"();

CREATE FUNCTION "payments_block_truncate"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'payments cannot be truncated';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "payments_no_truncate"
  BEFORE TRUNCATE ON "payments"
  FOR EACH STATEMENT EXECUTE FUNCTION "payments_block_truncate"();

-- amount_paid and payment_status must always match the bill's active payments.
-- DEFERRABLE INITIALLY DEFERRED: checked at COMMIT, after the app has written both the payment and
-- the bill, so the order of those two writes inside the transaction doesn't matter.
CREATE FUNCTION "bills_check_paid_amount"() RETURNS trigger AS $$
DECLARE
  target TEXT;
  b "bills"%ROWTYPE;
  paid INTEGER;
  expected "PaymentStatus";
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN
    target := NEW."bill_id";
  ELSE
    target := NEW."id";
  END IF;
  SELECT * INTO b FROM "bills" WHERE "id" = target;
  IF NOT FOUND OR b."status" = 'draft' THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(SUM("amount"), 0) INTO paid FROM "payments" WHERE "bill_id" = b."id" AND "reversed_at" IS NULL;
  expected := CASE WHEN paid = 0 THEN 'unpaid'::"PaymentStatus"
                   WHEN paid >= b."grand_total" THEN 'paid'::"PaymentStatus"
                   ELSE 'partly_paid'::"PaymentStatus" END;
  IF b."amount_paid" <> paid OR b."payment_status" <> expected THEN
    RAISE EXCEPTION 'bill % shows % paid (%), but its payments add up to % (%)',
      b."number", b."amount_paid", b."payment_status", paid, expected;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "payments_match_bill"
  AFTER INSERT OR UPDATE ON "payments"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "bills_check_paid_amount"();

CREATE CONSTRAINT TRIGGER "bills_match_payments"
  AFTER UPDATE OF "amount_paid", "payment_status" ON "bills"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "bills_check_paid_amount"();
