/**
 * GST calculation for a bill.
 *
 * Rules (PLAN.md §6):
 * - Same state as the supplier (Gujarat, 24) → "intra": CGST + SGST, each = rate / 2.
 * - Different state → "inter": IGST = full rate.
 * - Per line: taxable = qty × rate − discount. Tax is worked out per line, then summed.
 * - All money is integer paise. Rounding is "half up" to the nearest paisa.
 *
 * To avoid floating-point errors, qty / discount % / GST % are converted to whole numbers first:
 *   qty  "1.5"  → 1500  thousandths
 *   rate "18"   → 1800  hundredths of a percent ("basis points")
 * and all multiplication is done with BigInt.
 */
import { assertPaise, parseScaled } from "./money";

export type GstType = "intra" | "inter";

export const SUPPLIER_STATE_CODE = "24"; // Gujarat

/** Same state → intra (CGST+SGST); different state → inter (IGST). */
export function gstTypeFor(placeOfSupplyCode: string, supplierStateCode = SUPPLIER_STATE_CODE): GstType {
  return placeOfSupplyCode === supplierStateCode ? "intra" : "inter";
}

export interface LineInput {
  /** Quantity, up to 3 decimals. Pass Prisma Decimals as `.toString()`. */
  qty: string | number;
  /** Price per unit in paise. */
  ratePaise: number;
  /** Discount percent, up to 2 decimals. Default 0. */
  discountPct?: string | number;
  /** GST percent, up to 2 decimals, e.g. 18 or "2.5". */
  gstRate: string | number;
}

export interface LineResult {
  qtyMilli: number;
  ratePaise: number;
  discountBp: number;
  gstRateBp: number;
  /** qty × rate, before discount */
  grossPaise: number;
  discountPaise: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface RateBreakdown {
  gstRateBp: number;
  /** e.g. "18" or "2.5" – for labels like "18% GST" */
  gstRateLabel: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export interface BillCalculation {
  gstType: GstType;
  lines: LineResult[];
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  /** subtotal + all taxes, before rounding to the rupee */
  totalBeforeRoundOff: number;
  /** Amount added (+) or removed (−) to reach a whole rupee. 0 when round-off is off. */
  roundOff: number;
  grandTotal: number;
  /** "GST Tax Breakdown (Statutory)" table, one row per GST rate, lowest rate first. */
  breakdown: RateBreakdown[];
}

/** a × b ÷ c, rounded half-up. All inputs non-negative integers. */
function mulDivRound(a: number, b: number, c: number): number {
  const result = (2n * BigInt(a) * BigInt(b) + BigInt(c)) / (2n * BigInt(c));
  return Number(result);
}

/** 1800 → "18", 250 → "2.5", 25 → "0.25" */
export function bpToPercentLabel(bp: number): string {
  const whole = Math.floor(bp / 100);
  const fraction = String(bp % 100).padStart(2, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export function calculateLine(input: LineInput, gstType: GstType): LineResult {
  const qtyMilli = parseScaled(input.qty, 3, "Quantity");
  const discountBp = parseScaled(input.discountPct ?? 0, 2, "Discount %");
  const gstRateBp = parseScaled(input.gstRate, 2, "GST %");
  const ratePaise = input.ratePaise;

  assertPaise(ratePaise);
  if (qtyMilli === 0) throw new RangeError("Quantity must be more than 0");
  if (discountBp > 10_000) throw new RangeError("Discount % cannot be more than 100");
  if (gstRateBp > 10_000) throw new RangeError("GST % cannot be more than 100");

  const grossPaise = mulDivRound(ratePaise, qtyMilli, 1000);
  const discountPaise = mulDivRound(grossPaise, discountBp, 10_000);
  const taxable = grossPaise - discountPaise;

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (gstType === "intra") {
    // Each half is rounded on its own, so CGST and SGST are always equal.
    cgst = mulDivRound(taxable, gstRateBp, 20_000);
    sgst = cgst;
  } else {
    igst = mulDivRound(taxable, gstRateBp, 10_000);
  }
  const total = taxable + cgst + sgst + igst;
  assertPaise(total);

  return { qtyMilli, ratePaise, discountBp, gstRateBp, grossPaise, discountPaise, taxable, cgst, sgst, igst, total };
}

export function calculateBill(input: {
  lines: LineInput[];
  gstType: GstType;
  /** Round the grand total to the nearest rupee (settings.roundOffEnabled). */
  roundOff: boolean;
}): BillCalculation {
  if (input.lines.length === 0) throw new RangeError("A bill needs at least one line");

  const lines = input.lines.map((line) => calculateLine(line, input.gstType));
  const sum = (pick: (l: LineResult) => number) => lines.reduce((acc, l) => acc + pick(l), 0);

  const subtotal = sum((l) => l.taxable);
  const cgst = sum((l) => l.cgst);
  const sgst = sum((l) => l.sgst);
  const igst = sum((l) => l.igst);
  const totalTax = cgst + sgst + igst;
  const totalBeforeRoundOff = subtotal + totalTax;

  // Round half-up to whole rupees: ₹10.49 → ₹10, ₹10.50 → ₹11.
  const grandTotal = input.roundOff
    ? Math.floor((totalBeforeRoundOff + 50) / 100) * 100
    : totalBeforeRoundOff;
  const roundOff = grandTotal - totalBeforeRoundOff;
  assertPaise(grandTotal);

  const byRate = new Map<number, RateBreakdown>();
  for (const l of lines) {
    const row = byRate.get(l.gstRateBp) ?? {
      gstRateBp: l.gstRateBp,
      gstRateLabel: bpToPercentLabel(l.gstRateBp),
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
    };
    row.taxable += l.taxable;
    row.cgst += l.cgst;
    row.sgst += l.sgst;
    row.igst += l.igst;
    row.totalTax += l.cgst + l.sgst + l.igst;
    byRate.set(l.gstRateBp, row);
  }
  const breakdown = [...byRate.values()].sort((a, b) => a.gstRateBp - b.gstRateBp);

  return {
    gstType: input.gstType,
    lines,
    subtotal,
    cgst,
    sgst,
    igst,
    totalTax,
    totalBeforeRoundOff,
    roundOff,
    grandTotal,
    breakdown,
  };
}
