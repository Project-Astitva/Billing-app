-- HSN/SAC is optional on items and bill lines. Lines without one print "-" on the bill.
ALTER TABLE "items" ALTER COLUMN "hsn_sac" DROP NOT NULL;
ALTER TABLE "bill_items" ALTER COLUMN "hsn_sac" DROP NOT NULL;
