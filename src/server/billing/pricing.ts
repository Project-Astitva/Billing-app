/**
 * Turns bill lines into the numbers stored in the database, using the GST calculator from step 1
 * (src/lib/billing/gst.ts). Used when a draft is saved and again when it is issued.
 */
import type { BillItem, GstType, Prisma } from "@prisma/client";
import { calculateBill } from "@/lib/billing/gst";
import { UserError } from "@/server/errors";
import type { BillLineInput } from "./schemas";

export interface BillTotals {
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  grandTotal: number;
}

export interface PricedBill {
  /** Ready for `items: { create: rows }` */
  rows: Prisma.BillItemCreateWithoutBillInput[];
  totals: BillTotals;
}

export function priceLines(lines: BillLineInput[], gstType: GstType, roundOff: boolean): PricedBill {
  let calc;
  try {
    calc = calculateBill({ lines, gstType, roundOff });
  } catch (error) {
    // e.g. "Amount is too large" – the calculator's messages are fine to show.
    if (error instanceof RangeError) throw new UserError(error.message);
    throw error;
  }

  const rows = lines.map((line, i) => {
    const result = calc.lines[i];
    return {
      position: i + 1,
      item: line.itemId ? { connect: { id: line.itemId } } : undefined,
      name: line.name,
      description: line.description,
      hsnSac: line.hsnSac,
      qty: line.qty,
      unit: line.unit,
      ratePaise: line.ratePaise,
      discountPct: line.discountPct,
      discountPaise: result.discountPaise,
      taxable: result.taxable,
      gstRate: line.gstRate,
      cgst: result.cgst,
      sgst: result.sgst,
      igst: result.igst,
      total: result.total,
    };
  });

  const { subtotal, cgst, sgst, igst, grandTotal } = calc;
  return { rows, totals: { subtotal, cgst, sgst, igst, roundOff: calc.roundOff, grandTotal } };
}

/** A saved line back into calculator input (Decimal columns → text). */
export function lineInputOf(item: BillItem): BillLineInput {
  return {
    itemId: item.itemId,
    name: item.name,
    description: item.description,
    hsnSac: item.hsnSac,
    qty: item.qty.toString(),
    unit: item.unit,
    ratePaise: item.ratePaise,
    discountPct: item.discountPct.toString(),
    gstRate: item.gstRate.toString(),
  };
}
