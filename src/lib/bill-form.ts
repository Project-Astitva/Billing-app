/**
 * The bill form, as the browser holds it (everything is text, rates in rupees), and how it turns
 * into billing-core input (rates in paise). Used on both sides:
 *   - in the browser, for the live totals while typing;
 *   - on the server, before calling createDraft / updateDraft (which check everything again).
 */
import type { BillingAccount } from "@/lib/billing/accounts";
import { calculateLine, gstTypeFor, type GstType } from "@/lib/billing/gst";
import { DEFAULT_HSN_SAC } from "@/lib/billing/gst-rates";
import { rupeesToPaise } from "@/lib/billing/money";

export interface BillLineFormValues {
  /** Only for React lists; never sent to the database. */
  key: string;
  itemId: string | null;
  name: string;
  description: string;
  hsnSac: string;
  qty: string;
  unit: string;
  /** Rupees, e.g. "11000.50" */
  rate: string;
  discountPct: string;
  gstRate: string;
}

export interface BillFormValues {
  /** "" until the user picks Project Astitva, Project Cosmox or Project Akshar. */
  account: BillingAccount | "";
  customerId: string;
  date: string;
  dueDate: string;
  /** "" = automatic (customer's state) */
  placeOfSupplyCode: string;
  gstType: "auto" | GstType;
  reverseCharge: boolean;
  terms: string;
  notes: string;
  lines: BillLineFormValues[];
}

export function emptyLine(key: string): BillLineFormValues {
  return { key, itemId: null, name: "", description: "", hsnSac: DEFAULT_HSN_SAC, qty: "1", unit: "NOS", rate: "", discountPct: "0", gstRate: "18" };
}

/** Turn form values into billing-core input. Rates that aren't valid amounts come back as errors. */
export function draftInputFromForm(values: BillFormValues) {
  const fieldErrors: Record<string, string> = {};
  const lines = values.lines.map((line, i) => {
    let ratePaise = NaN;
    try {
      ratePaise = rupeesToPaise(line.rate);
    } catch (error) {
      fieldErrors[`lines.${i}.rate`] = error instanceof Error ? error.message.replace(/^Amount/, "Rate") : "Rate looks wrong";
    }
    return {
      itemId: line.itemId,
      name: line.name,
      description: line.description,
      hsnSac: line.hsnSac,
      qty: line.qty,
      unit: line.unit || "NOS",
      ratePaise,
      discountPct: line.discountPct || "0",
      gstRate: line.gstRate,
    };
  });
  if (!values.account) fieldErrors.account = "Choose the account: Project Astitva, Project Cosmox or Project Akshar";
  return {
    input: {
      // An empty account never reaches the billing core: the field error above stops it first.
      account: values.account as BillingAccount,
      customerId: values.customerId || null,
      date: values.date || null,
      dueDate: values.dueDate || null,
      placeOfSupplyCode: values.placeOfSupplyCode || null,
      gstType: values.gstType === "auto" ? null : values.gstType,
      reverseCharge: values.reverseCharge,
      terms: values.terms,
      notes: values.notes,
      lines,
    },
    fieldErrors,
  };
}

/** The billing core names the rate field "ratePaise"; the form calls it "rate". */
export function formFieldErrors(errors: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).map(([k, v]) => [k.replace(/\.ratePaise$/, ".rate"), v]));
}

export interface LivePreview {
  /** false = the account doesn't charge GST: every tax figure is 0. */
  gst: boolean;
  gstType: GstType;
  placeOfSupplyCode: string;
  /** Total per line, or null while that line isn't filled in correctly yet */
  lineTotals: (number | null)[];
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  grandTotal: number;
  complete: boolean;
}

/** Totals while typing. The saved bill is always recalculated on the server. */
export function livePreview(
  values: BillFormValues,
  options: { customerStateCode: string | null; supplierStateCode: string; roundOff: boolean; gst: boolean },
): LivePreview {
  const placeOfSupplyCode = values.placeOfSupplyCode || options.customerStateCode || options.supplierStateCode;
  const gstType = values.gstType === "auto" ? gstTypeFor(placeOfSupplyCode, options.supplierStateCode) : values.gstType;

  let subtotal = 0, cgst = 0, sgst = 0, igst = 0;
  let complete = values.lines.length > 0;
  const lineTotals = values.lines.map((line) => {
    try {
      const r = calculateLine(
        {
          qty: line.qty,
          ratePaise: rupeesToPaise(line.rate),
          discountPct: line.discountPct || "0",
          // Without GST the rate is ignored (the server saves 0%), so a blank GST box is fine too.
          gstRate: options.gst ? line.gstRate : "0",
        },
        gstType,
      );
      subtotal += r.taxable;
      cgst += r.cgst;
      sgst += r.sgst;
      igst += r.igst;
      return r.total;
    } catch {
      complete = false;
      return null;
    }
  });
  const before = subtotal + cgst + sgst + igst;
  const grandTotal = options.roundOff ? Math.floor((before + 50) / 100) * 100 : before;
  return { gst: options.gst, gstType, placeOfSupplyCode, lineTotals, subtotal, cgst, sgst, igst, roundOff: grandTotal - before, grandTotal, complete };
}
