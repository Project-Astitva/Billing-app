/**
 * The billing core – the ONE place where bills are created, issued and cancelled.
 *
 * The website (step 5), the Telegram bot (step 7) and the later API all call these functions,
 * so every rule (permissions, numbering, snapshot, lock rules, activity log) is written once.
 * Nothing in this folder knows about web pages, cookies or Telegram.
 */
import "server-only";

export { createDraft, updateDraft, deleteDraft } from "./drafts";
export { issueBill } from "./issue";
export { editIssuedBill } from "./edit-issued";
export { cancelBill } from "./cancel";
export { recordPayment, reversePayment, type PaymentInputRaw } from "./payments";
export { BILL_VIEWS, billSummary, customerBalances, getBill, isBillView, listBills, type BillFilter, type BillView } from "./queries";
export { billFormOptions, type BillFormAccount, type BillFormOptions } from "./form-options";
export type { BillingActor, BillingContext, BillWithItems } from "./context";
export type { DraftInput, DraftInputRaw, BillLineInput } from "./schemas";
export type { BusinessSnapshot, CustomerSnapshot } from "./snapshot";
