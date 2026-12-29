/**
 * Cancelling an issued bill (PLAN.md §7).
 *
 * - Only issued bills with NO payments (unpaid). Once money is received, the bill is locked;
 *   corrections go through a credit/debit note instead.
 * - A reason is required. The bill keeps its number and stays in the records and in the number
 *   series – that's what GST requires; numbers are never reused.
 * - Drafts are not cancelled, they are deleted (see drafts.ts).
 */
import { writeAudit } from "@/server/audit";
import { UserError } from "@/server/errors";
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
import { cancelReasonSchema, parseInput } from "./schemas";

/** Needs "bills.cancel". */
export async function cancelBill(
  ctx: BillingContext,
  billId: string,
  rawReason: string,
  now: Date = new Date(),
): Promise<BillWithItems> {
  await requireBillingPermission(ctx, "bills.cancel", "cancel bills");
  const reason = parseInput(cancelReasonSchema, rawReason);

  return billingTransaction(async (tx) => {
    const before = await lockBill(tx, ctx, billId);
    if (before.status === "draft") throw new UserError("A draft has no number yet – delete it instead of cancelling");
    if (before.status === "cancelled") throw new UserError(`Bill ${before.number} is already cancelled`);

    const activePayments = await tx.payment.count({ where: { billId, reversedAt: null } });
    if (activePayments > 0 || before.paymentStatus !== "unpaid") {
      throw new UserError(`Bill ${before.number} has payments recorded, so it can't be cancelled. Use a credit note instead.`);
    }

    const after = await tx.bill.update({
      where: { id: billId },
      data: { status: "cancelled", cancelledAt: now, cancelledById: ctx.actor.id, cancelReason: reason },
      include: billWithItems,
    });
    await writeAudit(tx, auditContextOf(ctx), {
      action: "bill.cancel",
      entityType: "bill",
      entityId: billId,
      before: billAuditView(before),
      after: billAuditView(after),
    });
    return after;
  });
}
