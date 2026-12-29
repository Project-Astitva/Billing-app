/**
 * Turns a saved bill into exactly the text the PDF prints – every amount already formatted
 * ("₹11,000.00"), every date already written out ("21 Dec 2026").
 *
 * Kept separate from the PDF layout so it can be unit-tested, and so the Telegram bot can use the
 * same wording in its chat summary.
 *
 * Issued and cancelled bills ALWAYS use their snapshots (the details as they were when issued).
 * Drafts have no snapshot yet, so a draft preview uses the current settings and customer.
 *
 * Bills of an account without GST (Project Cosmox, Project Akshar) are plain invoices: the
 * layout leaves out every GST detail (GSTINs, place of supply, HSN/SAC, tax columns, breakdown).
 */
import type { BusinessSettings, Customer } from "@prisma/client";
import { accountUsesGst, type BillingAccount } from "@/lib/billing/accounts";
import { amountInWords } from "@/lib/billing/amount-in-words";
import { formatDisplayDate, fromDbDate } from "@/lib/billing/dates";
import { formatINR, parseScaled } from "@/lib/billing/money";
import { bpToPercentLabel } from "@/lib/billing/gst";
import {
  businessSnapshotOf,
  customerSnapshotOf,
  type BusinessSnapshot,
  type CustomerSnapshot,
} from "@/server/billing/snapshot";

/** The parts of a bill the PDF needs. A Prisma bill with its items fits this shape. */
export interface InvoiceSource {
  id: string;
  account: BillingAccount;
  status: "draft" | "issued" | "cancelled";
  number: string | null;
  date: Date;
  dueDate: Date | null;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  gstType: "intra" | "inter";
  reverseCharge: boolean;
  businessSnapshot: unknown;
  customerSnapshot: unknown;
  terms: string | null;
  notes: string | null;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  grandTotal: number;
  cancelReason: string | null;
  items: {
    name: string;
    description: string | null;
    hsnSac: string | null;
    qty: { toString(): string };
    unit: string;
    ratePaise: number;
    discountPct: { toString(): string };
    gstRate: { toString(): string };
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
  }[];
}

export interface InvoiceLine {
  name: string;
  description: string | null;
  hsnSac: string;
  qty: string;
  rate: string;
  discount: string;
  gstRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

export interface InvoiceData {
  status: InvoiceSource["status"];
  /** false = no GST anywhere on the bill (Project Cosmox, Project Akshar). */
  gst: boolean;
  /** "TAX INVOICE" with GST, "INVOICE" without. */
  title: string;
  /** What the title area shows as the invoice number ("PA0001", or "DRAFT"). */
  number: string;
  /** For the download file name, e.g. "PA0001.pdf". */
  fileName: string;
  date: string;
  dueDate: string | null;
  placeOfSupply: string;
  reverseCharge: "Yes" | "No";
  gstType: InvoiceSource["gstType"];
  business: BusinessSnapshot & { addressLine: string };
  customer: (CustomerSnapshot & { addressLines: string[]; stateLine: string }) | null;
  lines: InvoiceLine[];
  totals: { subtotal: string; cgst: string; sgst: string; igst: string; roundOff: string | null; grandTotal: string };
  amountInWords: string;
  breakdown: { rate: string; taxable: string; cgst: string; sgst: string; igst: string; totalTax: string }[];
  /** Payment details, shown once an account number or IFSC is entered. */
  bank: {
    name: string | null;
    accountNumber: string | null;
    ifsc: string | null;
    holder: string | null;
  } | null;
  /** UPI QR image (path inside public/) printed under the bank details, or null. */
  upiQrPath: string | null;
  terms: string | null;
  notes: string | null;
  cancelReason: string | null;
}

/** For drafts only: where the business and customer details come from before there's a snapshot. */
export interface DraftFallback {
  settings: BusinessSettings;
  customer: Customer | null;
}

const percent = (value: { toString(): string }) => `${bpToPercentLabel(parseScaled(value.toString(), 2))}%`;
const join = (parts: (string | null | undefined)[], separator = ", ") =>
  parts.filter((p) => p && p.trim()).join(separator);

function quantity(qty: { toString(): string }, unit: string): string {
  const text = qty
    .toString()
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
  return unit && unit !== "NOS" ? `${text} ${unit}` : text;
}

/**
 * File name for a bill's PDF: the customer's name and the bill number, e.g. "Mumbai Media House PA0003.pdf".
 * Characters Windows and macOS don't allow in file names (/ \ : * ? " < > |) become spaces, so
 * "PA/26-27/0001" and "M/S Shah Traders" are safe. A draft has no number yet: "draft-ab12cd34.pdf".
 */
export function pdfFileName(number: string | null, customerName: string | null, billId: string): string {
  if (!number) return `draft-${billId.slice(-8)}.pdf`;
  const safe = (text: string) => text.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  const name = customerName ? safe(customerName).slice(0, 80).trim() : "";
  const billNumber = number.replace(/\//g, "-");
  return name ? `${name} ${billNumber}.pdf` : `${billNumber}.pdf`;
}

export function buildInvoiceData(bill: InvoiceSource, fallback?: DraftFallback): InvoiceData {
  const isDraft = bill.status === "draft";

  let business: BusinessSnapshot;
  let customer: CustomerSnapshot | null;
  if (isDraft) {
    if (!fallback) throw new Error("A draft preview needs the current settings and customer");
    business = businessSnapshotOf(fallback.settings);
    customer = fallback.customer ? customerSnapshotOf(fallback.customer) : null;
  } else {
    if (!bill.businessSnapshot || !bill.customerSnapshot) throw new Error(`Bill ${bill.number} has no snapshot`);
    business = bill.businessSnapshot as BusinessSnapshot;
    customer = bill.customerSnapshot as CustomerSnapshot;
  }

  // Group lines by GST rate for the statutory breakdown table, lowest rate first.
  const byRate = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const item of bill.items) {
    const bp = parseScaled(item.gstRate.toString(), 2);
    const row = byRate.get(bp) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    row.taxable += item.taxable;
    row.cgst += item.cgst;
    row.sgst += item.sgst;
    row.igst += item.igst;
    byRate.set(bp, row);
  }
  const breakdown = [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bp, r]) => ({
      rate: `${bpToPercentLabel(bp)}% GST`,
      taxable: formatINR(r.taxable),
      cgst: formatINR(r.cgst),
      sgst: formatINR(r.sgst),
      igst: formatINR(r.igst),
      totalTax: formatINR(r.cgst + r.sgst + r.igst),
    }));

  const hasBank = !!(business.bankAccountNumber || business.bankIfsc);

  const gst = accountUsesGst(bill.account);

  return {
    status: bill.status,
    gst,
    title: gst ? "TAX INVOICE" : "INVOICE",
    number: bill.number ?? "DRAFT",
    fileName: pdfFileName(bill.number, customer?.name ?? null, bill.id),
    date: formatDisplayDate(fromDbDate(bill.date)),
    dueDate: bill.dueDate ? formatDisplayDate(fromDbDate(bill.dueDate)) : null,
    placeOfSupply: `${bill.placeOfSupply} (${bill.placeOfSupplyCode})`,
    reverseCharge: bill.reverseCharge ? "Yes" : "No",
    gstType: bill.gstType,
    business: {
      ...business,
      // State codes ("Gujarat (24)") are GST codes, so bills without GST show just the state.
      addressLine: join([
        business.address,
        business.city,
        gst ? `${business.state} (${business.stateCode})` : business.state,
        business.pincode,
      ]),
    },
    customer: customer && {
      ...customer,
      // The state comes from the customer's state field – never typed into the address
      // (the sample bill's "Gujarat-395005, West Bengal" mistake can't happen).
      addressLines: [customer.address, join([customer.city, customer.pincode], " – ")].filter((l) => l.trim()),
      stateLine: gst ? `${customer.state} (${customer.stateCode})` : customer.state,
    },
    lines: bill.items.map((item) => ({
      name: item.name,
      description: item.description,
      hsnSac: item.hsnSac ?? "–", // optional; same blank mark as the discount column
      qty: quantity(item.qty, item.unit),
      rate: formatINR(item.ratePaise),
      discount: parseScaled(item.discountPct.toString(), 2) === 0 ? "–" : percent(item.discountPct),
      gstRate: percent(item.gstRate),
      cgst: formatINR(item.cgst),
      sgst: formatINR(item.sgst),
      igst: formatINR(item.igst),
      total: formatINR(item.total),
    })),
    totals: {
      subtotal: formatINR(bill.subtotal),
      cgst: formatINR(bill.cgst),
      sgst: formatINR(bill.sgst),
      igst: formatINR(bill.igst),
      roundOff: bill.roundOff === 0 ? null : (bill.roundOff > 0 ? "+" : "") + formatINR(bill.roundOff),
      grandTotal: formatINR(bill.grandTotal),
    },
    amountInWords: amountInWords(bill.grandTotal),
    breakdown: gst ? breakdown : [],
    bank: hasBank
      ? {
          name: business.bankName,
          accountNumber: business.bankAccountNumber,
          ifsc: business.bankIfsc,
          holder: business.bankAccountHolder,
        }
      : null,
    upiQrPath: business.upiQrPath ?? null,
    terms: bill.terms ?? (isDraft ? (fallback?.settings.defaultTerms ?? null) : null),
    notes: bill.notes ?? (isDraft ? (fallback?.settings.defaultNotes ?? null) : null),
    cancelReason: bill.cancelReason,
  };
}
