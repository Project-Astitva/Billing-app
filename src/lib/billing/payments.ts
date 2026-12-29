/**
 * Small payment rules shared by the server and the pages (PLAN.md §8). No database here.
 */

export const PAYMENT_MODES = {
  upi: "UPI",
  bank: "Bank transfer",
  cash: "Cash",
  cheque: "Cheque",
} as const;

export type PaymentMode = keyof typeof PAYMENT_MODES;

export function isPaymentMode(value: unknown): value is PaymentMode {
  return typeof value === "string" && Object.hasOwn(PAYMENT_MODES, value);
}

export type PaymentStatus = "unpaid" | "partly_paid" | "paid";

/** What a bill's payment status is, from how much of it has been paid (both in paise). */
export function paymentStatusFor(paidPaise: number, grandTotalPaise: number): PaymentStatus {
  if (paidPaise <= 0) return "unpaid";
  return paidPaise >= grandTotalPaise ? "paid" : "partly_paid";
}

/** Balance still due, never below zero. */
export function balanceDue(grandTotalPaise: number, paidPaise: number): number {
  return Math.max(grandTotalPaise - paidPaise, 0);
}
