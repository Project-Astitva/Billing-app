import type { BillWithItems } from "./context";

/** What the activity log records about a bill (before/after). Short, but enough to see what changed. */
export function billAuditView(bill: BillWithItems) {
  return {
    number: bill.number,
    account: bill.account,
    status: bill.status,
    paymentStatus: bill.paymentStatus,
    amountPaid: bill.amountPaid,
    date: bill.date,
    dueDate: bill.dueDate,
    customerId: bill.customerId,
    /** The customer's details as printed (issued bills only; null on drafts). */
    customer: bill.customerSnapshot,
    placeOfSupplyCode: bill.placeOfSupplyCode,
    gstType: bill.gstType,
    reverseCharge: bill.reverseCharge,
    subtotal: bill.subtotal,
    cgst: bill.cgst,
    sgst: bill.sgst,
    igst: bill.igst,
    roundOff: bill.roundOff,
    grandTotal: bill.grandTotal,
    lines: bill.items.map((l) => ({
      name: l.name,
      hsnSac: l.hsnSac,
      qty: l.qty,
      ratePaise: l.ratePaise,
      discountPct: l.discountPct,
      gstRate: l.gstRate,
      total: l.total,
    })),
    terms: bill.terms,
    notes: bill.notes,
    cancelReason: bill.cancelReason,
    deletedAt: bill.deletedAt,
  };
}
