/**
 * Editing an issued bill (added 30 Dec 2026, "for now", while customers still ask for changes).
 *
 * Anyone who may edit drafts ("bills.edit") may edit an issued bill. What stays fixed:
 *   - the bill number and the account (the number belongs to that account's series);
 *   - the financial year, so the bill date can move only within it, and only as far as keeps
 *     bill numbers in date order (not before the bill issued just before it, not after the next one);
 *   - our own details as they were on the day of issue (business snapshot);
 *   - cancelled bills: never editable.
 * What is refreshed: the customer's details are copied again from the customer list, so fixing a
 * customer's address and then saving the bill puts the new address on it.
 * If payments are recorded, the new total can't be less than what's already paid; the payment
 * status is worked out again (e.g. a paid bill whose total went up becomes partly paid).
 *
 * The database refuses changes to issued bills unless the app opens the lock for this one bill in
 * this one transaction (see prisma/migrations/20261230000000_edit_issued_bills).
 */
import { ACCOUNT_INFO } from "@/lib/billing/accounts";
import { financialYearOf, fromDbDate, todayInIndia } from "@/lib/billing/dates";
import { formatINR } from "@/lib/billing/money";
import { paymentStatusFor } from "@/lib/billing/payments";
import { writeAudit } from "@/server/audit";
import { UserError, ValidationError } from "@/server/errors";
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
import { loadSettings, resolveDraft } from "./drafts";
import { draftInputSchema, parseInput, type DraftInputRaw } from "./schemas";
import { customerSnapshotOf } from "./snapshot";

/** Needs "bills.edit". Same input as a draft; returns the edited bill. */
export async function editIssuedBill(
  ctx: BillingContext,
  billId: string,
  raw: DraftInputRaw,
  now: Date = new Date(),
): Promise<BillWithItems> {
  await requireBillingPermission(ctx, "bills.edit", "edit bills");
  const input = parseInput(draftInputSchema, raw);

  return billingTransaction(async (tx) => {
    const before = await lockBill(tx, ctx, billId);
    if (before.status === "draft") throw new UserError("This bill is still a draft – save it as a draft instead");
    if (before.status === "cancelled") throw new UserError(`Bill ${before.number} is cancelled and can't be edited`);

    if (input.account !== before.account) {
      throw new ValidationError({
        account: `${before.number} is a ${ACCOUNT_INFO[before.account].label} bill. The account can't change after issue.`,
      });
    }
    if (!input.customerId) throw new ValidationError({ customerId: "Choose a customer" });
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, deletedAt: null } });
    if (!customer) throw new ValidationError({ customerId: "Customer not found" });

    const settings = await loadSettings(tx, before.account);
    const { fields, rows } = await resolveDraft(tx, input, settings, now);

    // ── Date: same financial year, not in the future, and still in number order ──
    const date = fromDbDate(fields.date);
    if (date > todayInIndia(now)) throw new ValidationError({ date: "The bill date can't be in the future" });
    if (financialYearOf(date) !== before.financialYear) {
      throw new ValidationError({ date: `The date must stay in financial year ${before.financialYear}` });
    }
    if (date !== fromDbDate(before.date)) {
      const siblings = { account: before.account, status: { not: "draft" as const }, id: { not: billId } };
      const [earlier, later] = await Promise.all([
        tx.bill.aggregate({ _max: { date: true }, where: { ...siblings, issuedAt: { lt: before.issuedAt! } } }),
        tx.bill.aggregate({ _min: { date: true }, where: { ...siblings, issuedAt: { gt: before.issuedAt! } } }),
      ]);
      const min = earlier._max.date ? fromDbDate(earlier._max.date) : null;
      const max = later._min.date ? fromDbDate(later._min.date) : null;
      if (min && date < min) {
        throw new ValidationError({ date: `Can't be before ${min}, the date of the bill issued just before this one` });
      }
      if (max && date > max) {
        throw new ValidationError({ date: `Can't be after ${max}, the date of the bill issued just after this one` });
      }
    }

    // ── Payments already received ──
    if (fields.grandTotal < before.amountPaid) {
      throw new UserError(
        `${formatINR(before.amountPaid)} is already paid on this bill, so the new total (${formatINR(fields.grandTotal)}) can't be less. ` +
          "Reverse a payment first if needed.",
      );
    }

    // ── Save: open the database lock for this bill, in this transaction only ──
    await tx.$queryRaw`SELECT set_config('app.edit_issued_bill', ${billId}, true)`;
    await tx.billItem.deleteMany({ where: { billId } });
    const after = await tx.bill.update({
      where: { id: billId },
      data: {
        ...fields, // its account is the bill's own (checked above)
        customerSnapshot: { ...customerSnapshotOf(customer) },
        terms: input.terms ?? settings.defaultTerms,
        notes: input.notes ?? settings.defaultNotes,
        amountPaid: before.amountPaid,
        paymentStatus: paymentStatusFor(before.amountPaid, fields.grandTotal),
        editedAt: now,
        editedById: ctx.actor.id,
        items: { create: rows },
      },
      include: billWithItems,
    });

    await writeAudit(tx, auditContextOf(ctx), {
      action: "bill.edit_issued",
      entityType: "bill",
      entityId: billId,
      before: billAuditView(before),
      after: billAuditView(after),
    });
    return after;
  });
}
