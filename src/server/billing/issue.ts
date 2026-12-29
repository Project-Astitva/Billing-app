/**
 * Issuing a bill (PLAN.md §5 and §7): the moment a draft becomes a real invoice (a tax invoice
 * for Project Astitva, a plain invoice without GST for Project Cosmox and Project Akshar).
 *
 * Everything below happens in ONE transaction, so it either all happens or none of it does:
 *   1. lock the draft row and check it can be issued;
 *   2. take the next number from the account's own series in bill_counters
 *      (UPDATE … next_number + 1 … RETURNING), e.g. PA0007, PC0003 or PAX0012;
 *   3. copy business + customer details into the bill (the snapshot) and recalculate totals;
 *   4. mark it issued and write the activity log.
 * If anything fails after step 2, the counter goes back too, so numbers never skip.
 * Two people issuing at the same moment queue on the counter row, so numbers never repeat.
 */
import type { Prisma } from "@prisma/client";
import { accountUsesGst } from "@/lib/billing/accounts";
import { counterKeyFor, formatBillNumber } from "@/lib/billing/bill-number";
import { financialYearOf, fromDbDate, todayInIndia } from "@/lib/billing/dates";
import { gstinProblem } from "@/lib/billing/gstin";
import { writeAudit } from "@/server/audit";
import { UserError, isUniqueViolation } from "@/server/errors";
import { billAuditView } from "./audit-view";
import {
  auditContextOf,
  billingTransaction,
  billWithItems,
  lockBill,
  requireBillingPermission,
  type BillingContext,
  type BillWithItems,
} from "./context";
import { loadSettings } from "./drafts";
import { lineInputOf, priceLines } from "./pricing";
import { businessSnapshotOf, customerSnapshotOf } from "./snapshot";

/**
 * Hand out the next number of a series. The UPDATE locks the counter row until this transaction
 * ends, so a second issuer waits here and then gets the following number.
 */
async function takeNextSequence(tx: Prisma.TransactionClient, key: string, prefix: string): Promise<number> {
  await tx.$executeRaw`
    INSERT INTO "bill_counters" ("key", "prefix", "next_number", "updated_at")
    VALUES (${key}, ${prefix}, 1, now())
    ON CONFLICT ("key") DO NOTHING`;
  const rows = await tx.$queryRaw<{ sequence: number }[]>`
    UPDATE "bill_counters"
    SET "next_number" = "next_number" + 1, "prefix" = ${prefix}, "updated_at" = now()
    WHERE "key" = ${key}
    RETURNING "next_number" - 1 AS "sequence"`;
  return Number(rows[0].sequence);
}

/** Turn a draft into an issued bill with the next number. Needs "bills.create". */
export async function issueBill(ctx: BillingContext, billId: string, now: Date = new Date()): Promise<BillWithItems> {
  await requireBillingPermission(ctx, "bills.create", "issue bills");

  try {
    return await billingTransaction(async (tx) => {
      // 1. Lock and check
      const draft = await lockBill(tx, ctx, billId);
      if (draft.deletedAt) throw new UserError("This draft was deleted and can't be issued");
      if (draft.status !== "draft") throw new UserError(`This bill is already ${draft.status} as ${draft.number}`);
      if (draft.items.length === 0) throw new UserError("Add at least one line before issuing");
      if (!draft.customerId) throw new UserError("Choose a customer before issuing");

      const customer = await tx.customer.findFirst({ where: { id: draft.customerId, deletedAt: null } });
      if (!customer) throw new UserError("The customer on this draft was deleted. Choose another customer.");

      const settings = await loadSettings(tx, draft.account);
      const gst = accountUsesGst(draft.account);
      if (gst && gstinProblem(settings.gstin ?? "")) {
        throw new UserError("Our own GSTIN in Settings is not valid. Fix it before issuing.");
      }
      // Drafts are saved without GST for these accounts; this only guards against a hand-edited row.
      if (!gst && (draft.reverseCharge || draft.items.some((l) => !l.gstRate.isZero()))) {
        throw new UserError("This account doesn't charge GST, but the draft has GST on it. Open it, save it again, then issue.");
      }

      const date = fromDbDate(draft.date);
      const today = todayInIndia(now);
      if (date > today) throw new UserError(`A bill can't be issued with a future date (${date})`);
      if (draft.dueDate && fromDbDate(draft.dueDate) < date) throw new UserError("Due date can't be before the bill date");

      // 2. Number
      const financialYear = financialYearOf(date);
      const series = counterKeyFor(draft.account, settings.resetEachFinancialYear, financialYear);
      const sequence = await takeNextSequence(tx, series, settings.invoicePrefix);

      // Invoices are numbered in date order, so a new bill can't be dated before the last one
      // in its series. (Checked after taking the number: the counter lock means nobody else is
      // issuing in this series right now.)
      const latest = await tx.bill.aggregate({
        _max: { date: true },
        where: {
          status: { not: "draft" },
          account: draft.account,
          ...(settings.resetEachFinancialYear ? { financialYear } : {}),
        },
      });
      const latestDate = latest._max.date ? fromDbDate(latest._max.date) : null;
      if (latestDate && date < latestDate) {
        throw new UserError(
          `Bill date ${date} is before the last issued bill (${latestDate}). Bill numbers must follow date order, so use ${latestDate} or later.`,
        );
      }

      let number: string;
      try {
        number = formatBillNumber({
          prefix: settings.invoicePrefix,
          digits: settings.invoiceDigits,
          sequence,
          financialYear: settings.resetEachFinancialYear ? financialYear : null,
        });
      } catch (error) {
        if (error instanceof RangeError) throw new UserError(error.message);
        throw error;
      }

      // 3. Recalculate from the saved lines (the round-off setting may have changed since the
      //    draft was saved). Lines are only rewritten if a figure differs; this must happen
      //    BEFORE the status changes, because the database refuses line changes on issued bills.
      const priced = priceLines(draft.items.map(lineInputOf), draft.gstType, settings.roundOffEnabled);
      for (const [i, row] of priced.rows.entries()) {
        const saved = draft.items[i];
        const changed = (["discountPaise", "taxable", "cgst", "sgst", "igst", "total"] as const).some(
          (k) => saved[k] !== row[k],
        );
        if (changed) {
          await tx.billItem.update({
            where: { id: saved.id },
            data: {
              discountPaise: row.discountPaise,
              taxable: row.taxable,
              cgst: row.cgst,
              sgst: row.sgst,
              igst: row.igst,
              total: row.total,
            },
          });
        }
      }

      // 4. Issue
      const issued = await tx.bill.update({
        where: { id: billId },
        data: {
          status: "issued",
          paymentStatus: "unpaid",
          number,
          financialYear,
          issuedAt: now,
          issuedById: ctx.actor.id,
          businessSnapshot: { ...businessSnapshotOf(settings) },
          customerSnapshot: { ...customerSnapshotOf(customer) },
          terms: draft.terms ?? settings.defaultTerms,
          notes: draft.notes ?? settings.defaultNotes,
          templateVersion: settings.templateVersion,
          logoVersion: settings.logoVersion,
          ...priced.totals,
        },
        include: billWithItems,
      });

      await writeAudit(tx, auditContextOf(ctx), {
        action: "bill.issue",
        entityType: "bill",
        entityId: billId,
        before: billAuditView(draft),
        after: billAuditView(issued),
      });
      return issued;
    });
  } catch (error) {
    // Only possible if someone changed bill_counters by hand to a number that's already used.
    if (isUniqueViolation(error)) {
      throw new UserError("That bill number is already used. The bill counter needs checking – ask the admin.");
    }
    throw error;
  }
}
