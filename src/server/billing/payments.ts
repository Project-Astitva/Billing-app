/**
 * Recording and reversing payments (PLAN.md §8).
 *
 * - Recording needs "payments.record". Only issued bills, and never more than the balance due.
 *   Split payments are fine: record each part separately.
 * - Reversing is for admins only and needs a reason. The payment row stays, marked as reversed –
 *   payments are never deleted or edited. To fix a wrong payment: reverse it, record the right one.
 * - After either, the bill's amount_paid and payment_status are worked out again from its active
 *   payments, in the same transaction. With no active payment left, the bill is "unpaid" again and
 *   can be cancelled again.
 *
 * The bill row is locked first (lockBill), so two people recording at the same moment can't both
 * squeeze in a payment that together is more than the balance.
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isValidIsoDate, toDbDate, todayInIndia } from "@/lib/billing/dates";
import { formatINR, MAX_PAISE } from "@/lib/billing/money";
import { balanceDue, PAYMENT_MODES, paymentStatusFor, type PaymentMode } from "@/lib/billing/payments";
import { writeAudit } from "@/server/audit";
import { UserError } from "@/server/errors";
import { auditContextOf, billingTransaction, lockBill, requireBillingPermission, type BillingContext } from "./context";
import { optionalText, parseInput } from "./schemas";

const MODES = Object.keys(PAYMENT_MODES) as [PaymentMode, ...PaymentMode[]];

export const paymentInputSchema = z.object({
  /** In paise, e.g. 500000 = ₹5,000.00 (the form converts rupees first). */
  amountPaise: z
    .number({ message: "Enter the amount received" })
    .int("Amount can have at most 2 decimals")
    .positive("Amount must be more than 0")
    .max(MAX_PAISE, "Amount is too large"),
  /** "YYYY-MM-DD", the day the money came in. */
  date: z.string().trim().refine(isValidIsoDate, "Enter a valid date"),
  mode: z.enum(MODES, { message: "Choose how it was paid" }),
  /** UPI transaction id, cheque number, bank reference… */
  reference: optionalText(100),
});

export type PaymentInputRaw = z.input<typeof paymentInputSchema>;

export const reversalReasonSchema = z
  .string()
  .trim()
  .min(3, "Please give a reason for reversing")
  .max(500, "Reason is too long");

/** What the activity log keeps about a payment. */
function paymentAuditView(p: { id: string; amount: number; date: Date; mode: string; reference: string | null }) {
  return { paymentId: p.id, amount: p.amount, date: p.date, mode: p.mode, reference: p.reference };
}

/** Work out the bill's paid amount and status again from its active payments, and save them. */
async function refreshPaidAmount(tx: Prisma.TransactionClient, billId: string, grandTotal: number) {
  const { _sum } = await tx.payment.aggregate({ where: { billId, reversedAt: null }, _sum: { amount: true } });
  const amountPaid = _sum.amount ?? 0;
  const paymentStatus = paymentStatusFor(amountPaid, grandTotal);
  await tx.bill.update({ where: { id: billId }, data: { amountPaid, paymentStatus } });
  return { amountPaid, paymentStatus };
}

/** Needs "payments.record". Returns the new payment and the bill's new paid amount and status. */
export async function recordPayment(ctx: BillingContext, billId: string, raw: PaymentInputRaw, now: Date = new Date()) {
  await requireBillingPermission(ctx, "payments.record", "record payments");
  const input = parseInput(paymentInputSchema, raw);
  if (input.date > todayInIndia(now)) {
    throw new UserError("The payment date can't be in the future");
  }

  return billingTransaction(async (tx) => {
    const bill = await lockBill(tx, ctx, billId);
    if (bill.status === "draft") throw new UserError("Issue the bill first – payments are recorded against issued bills");
    if (bill.status === "cancelled") throw new UserError(`Bill ${bill.number} is cancelled, so no payment can be recorded`);

    const due = balanceDue(bill.grandTotal, bill.amountPaid);
    if (due === 0) throw new UserError(`Bill ${bill.number} is already fully paid`);
    if (input.amountPaise > due) {
      throw new UserError(`That's more than the balance due (${formatINR(due)}). Record at most ${formatINR(due)}.`);
    }

    const payment = await tx.payment.create({
      data: {
        billId,
        amount: input.amountPaise,
        date: toDbDate(input.date),
        mode: input.mode,
        reference: input.reference,
        recordedById: ctx.actor.id,
      },
    });
    const after = await refreshPaidAmount(tx, billId, bill.grandTotal);

    // Logged against the bill, so the bill's history shows its payments.
    await writeAudit(tx, auditContextOf(ctx), {
      action: "payment.record",
      entityType: "bill",
      entityId: billId,
      before: { number: bill.number, amountPaid: bill.amountPaid, paymentStatus: bill.paymentStatus },
      after: { number: bill.number, ...after, payment: paymentAuditView(payment) },
    });
    return { payment, number: bill.number, ...after };
  });
}

/** Admins only, reason required. The payment stays in the records, marked as reversed. */
export async function reversePayment(ctx: BillingContext, paymentId: string, rawReason: string, now: Date = new Date()) {
  if (!isAdmin(ctx.actor)) {
    await writeAudit(db, auditContextOf(ctx), { action: "auth.forbidden", after: { needed: "admin", attempted: "reverse payments" } });
    throw new UserError("Only an admin can reverse a payment");
  }
  const reason = parseInput(reversalReasonSchema, rawReason);

  return billingTransaction(async (tx) => {
    const found = await tx.payment.findUnique({ where: { id: paymentId }, select: { billId: true } });
    if (!found) throw new UserError("Payment not found");
    const bill = await lockBill(tx, ctx, found.billId);

    // Read again now that the bill is locked: someone may have reversed it a moment ago.
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.reversedAt) throw new UserError("This payment is already reversed");

    await tx.payment.update({
      where: { id: paymentId },
      data: { reversedAt: now, reversedById: ctx.actor.id, reversalReason: reason },
    });
    const after = await refreshPaidAmount(tx, bill.id, bill.grandTotal);

    await writeAudit(tx, auditContextOf(ctx), {
      action: "payment.reverse",
      entityType: "bill",
      entityId: bill.id,
      before: { number: bill.number, amountPaid: bill.amountPaid, paymentStatus: bill.paymentStatus },
      after: { number: bill.number, ...after, payment: paymentAuditView(payment), reason },
    });
    return { number: bill.number, ...after };
  });
}
