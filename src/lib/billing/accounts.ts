/**
 * The three accounts a bill can be made from. Each has its own bank details, terms and number
 * series in Settings:
 *
 *   Project Astitva  PA0001…   GST registered: tax invoices with CGST/SGST or IGST
 *   Project Cosmox   PC0001…   not GST registered: plain invoices, no GST anywhere
 *   Project Akshar   PAX0001…  not GST registered: plain invoices, no GST anywhere
 *
 * Every bill has the same header (logo, name, address, phone, email): Project Astitva's.
 * It is edited once, on Astitva's settings, and Cosmox and Akshar bills print it too.
 *
 * The account is chosen when a bill is started and can be changed while it is a draft.
 * Once issued it is fixed (the database refuses the change).
 *
 * The keys match the BillingAccount enum in prisma/schema.prisma. Safe to use in the browser.
 */

export const ACCOUNTS = ["astitva", "cosmox", "akshar"] as const;

export type BillingAccount = (typeof ACCOUNTS)[number];

export interface AccountInfo {
  /** Full name, e.g. "Project Astitva" */
  label: string;
  /** Short name for tight spaces, e.g. "Astitva" */
  short: string;
  /** true = GST registered: GST is worked out and printed. false = no GST at all. */
  gst: boolean;
}

export const ACCOUNT_INFO: Record<BillingAccount, AccountInfo> = {
  astitva: { label: "Project Astitva", short: "Astitva", gst: true },
  cosmox: { label: "Project Cosmox", short: "Cosmox", gst: false },
  akshar: { label: "Project Akshar", short: "Akshar", gst: false },
};

export function isBillingAccount(value: unknown): value is BillingAccount {
  return typeof value === "string" && (ACCOUNTS as readonly string[]).includes(value);
}

/** The account whose logo, name and address are printed at the top of every bill. */
export const HEADER_ACCOUNT: BillingAccount = "astitva";

export function accountUsesGst(account: BillingAccount): boolean {
  return ACCOUNT_INFO[account].gst;
}
