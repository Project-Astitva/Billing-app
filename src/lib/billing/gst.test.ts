import { describe, expect, it } from "vitest";
import { bpToPercentLabel, calculateBill, calculateLine, gstTypeFor } from "./gst";

describe("gstTypeFor", () => {
  it("is intra (CGST+SGST) when place of supply is Gujarat", () => {
    expect(gstTypeFor("24")).toBe("intra");
  });
  it("is inter (IGST) for any other state", () => {
    expect(gstTypeFor("27")).toBe("inter");
    expect(gstTypeFor("19")).toBe("inter");
  });
});

describe("calculateBill – sample bill (docs/sample-bill.pdf)", () => {
  // Marketing Reel, qty 1, ₹11,000, 18% GST, customer in Gujarat.
  const bill = calculateBill({
    lines: [{ qty: 1, ratePaise: 1_100_000, gstRate: 18 }],
    gstType: "intra",
    roundOff: false,
  });

  it("matches the sample's numbers", () => {
    expect(bill.subtotal).toBe(1_100_000); // ₹11,000.00
    expect(bill.cgst).toBe(99_000); // ₹990.00
    expect(bill.sgst).toBe(99_000); // ₹990.00
    expect(bill.igst).toBe(0);
    expect(bill.grandTotal).toBe(1_298_000); // ₹12,980.00
    expect(bill.roundOff).toBe(0);
    expect(bill.lines[0].total).toBe(1_298_000);
  });

  it("builds the statutory breakdown", () => {
    expect(bill.breakdown).toEqual([
      { gstRateBp: 1800, gstRateLabel: "18", taxable: 1_100_000, cgst: 99_000, sgst: 99_000, igst: 0, totalTax: 198_000 },
    ]);
  });
});

describe("calculateBill – out-of-state customer", () => {
  it("uses IGST at the full rate and no CGST/SGST", () => {
    const bill = calculateBill({
      lines: [{ qty: 1, ratePaise: 1_100_000, gstRate: 18 }],
      gstType: "inter",
      roundOff: false,
    });
    expect(bill.igst).toBe(198_000);
    expect(bill.cgst).toBe(0);
    expect(bill.sgst).toBe(0);
    expect(bill.grandTotal).toBe(1_298_000);
    expect(bill.breakdown[0]).toMatchObject({ igst: 198_000, cgst: 0, sgst: 0, totalTax: 198_000 });
  });
});

describe("calculateLine", () => {
  it("applies discount before tax", () => {
    // 2 × ₹5,000 = ₹10,000, 10% off = ₹9,000 taxable, 18% = ₹1,620
    const line = calculateLine({ qty: 2, ratePaise: 500_000, discountPct: 10, gstRate: 18 }, "intra");
    expect(line.grossPaise).toBe(1_000_000);
    expect(line.discountPaise).toBe(100_000);
    expect(line.taxable).toBe(900_000);
    expect(line.cgst).toBe(81_000);
    expect(line.sgst).toBe(81_000);
    expect(line.total).toBe(1_062_000);
  });

  it("handles fractional quantity without float errors", () => {
    // 1.5 × ₹333.33 = ₹499.995 → ₹500.00 (half-up)
    const line = calculateLine({ qty: "1.5", ratePaise: 33_333, gstRate: 18 }, "inter");
    expect(line.grossPaise).toBe(50_000);
    expect(line.igst).toBe(9_000);
  });

  it("gives equal CGST and SGST even when the total tax is an odd number of paise", () => {
    // ₹10.01 at 18% → full tax 180.18 paise; each half 90.09 → 90 paise
    const line = calculateLine({ qty: 1, ratePaise: 1001, gstRate: 18 }, "intra");
    expect(line.cgst).toBe(90);
    expect(line.sgst).toBe(90);
    expect(line.total).toBe(1001 + 180);
  });

  it("rounds half-up to the paisa", () => {
    // ₹0.50 at 5% IGST = 2.5 paise → 3
    expect(calculateLine({ qty: 1, ratePaise: 50, gstRate: 5 }, "inter").igst).toBe(3);
    // ₹0.49 at 5% IGST = 2.45 paise → 2
    expect(calculateLine({ qty: 1, ratePaise: 49, gstRate: 5 }, "inter").igst).toBe(2);
  });

  it("supports 5% intra (2.5% + 2.5%) and 0% GST", () => {
    const five = calculateLine({ qty: 1, ratePaise: 100_000, gstRate: "5" }, "intra");
    expect(five.cgst).toBe(2_500);
    expect(five.sgst).toBe(2_500);
    const zero = calculateLine({ qty: 3, ratePaise: 100_000, gstRate: 0 }, "intra");
    expect(zero.cgst + zero.sgst + zero.igst).toBe(0);
    expect(zero.total).toBe(300_000);
  });

  it("accepts Prisma Decimal-style strings", () => {
    const line = calculateLine({ qty: "1.000", ratePaise: 100_000, discountPct: "0.00", gstRate: "18.00" }, "intra");
    expect(line.total).toBe(118_000);
  });

  it("a 100% discount gives a zero line", () => {
    const line = calculateLine({ qty: 1, ratePaise: 100_000, discountPct: 100, gstRate: 18 }, "intra");
    expect(line.taxable).toBe(0);
    expect(line.total).toBe(0);
  });

  it("rejects bad input", () => {
    const ok = { qty: 1, ratePaise: 100, gstRate: 18 };
    expect(() => calculateLine({ ...ok, qty: 0 }, "intra")).toThrow(/more than 0/);
    expect(() => calculateLine({ ...ok, qty: -1 }, "intra")).toThrow(/non-negative/);
    expect(() => calculateLine({ ...ok, qty: "1.2345" }, "intra")).toThrow(/3 decimal/);
    expect(() => calculateLine({ ...ok, qty: "abc" }, "intra")).toThrow();
    expect(() => calculateLine({ ...ok, ratePaise: 10.5 }, "intra")).toThrow(/whole number/);
    expect(() => calculateLine({ ...ok, ratePaise: -100 }, "intra")).toThrow(/negative/);
    expect(() => calculateLine({ ...ok, discountPct: 101 }, "intra")).toThrow(/Discount/);
    expect(() => calculateLine({ ...ok, gstRate: 101 }, "intra")).toThrow(/GST/);
    expect(() => calculateLine({ ...ok, gstRate: Number.NaN }, "intra")).toThrow();
  });

  it("rejects totals too large for the database", () => {
    expect(() => calculateLine({ qty: 1000, ratePaise: 100_000_000, gstRate: 18 }, "intra")).toThrow(/too large/);
  });
});

describe("calculateBill – several lines and rates", () => {
  const bill = calculateBill({
    lines: [
      { qty: 1, ratePaise: 1_000_000, gstRate: 18 }, // tax 1,80,000
      { qty: 2, ratePaise: 250_000, gstRate: 5 }, // ₹5,000, tax 25,000
      { qty: 1, ratePaise: 300_000, gstRate: 18, discountPct: 50 }, // ₹1,500, tax 27,000
    ],
    gstType: "intra",
    roundOff: false,
  });

  it("sums lines", () => {
    expect(bill.subtotal).toBe(1_000_000 + 500_000 + 150_000);
    expect(bill.cgst).toBe(90_000 + 12_500 + 13_500);
    expect(bill.sgst).toBe(bill.cgst);
    expect(bill.totalTax).toBe(bill.cgst * 2);
    expect(bill.grandTotal).toBe(bill.subtotal + bill.totalTax);
  });

  it("groups the breakdown by rate, lowest first", () => {
    expect(bill.breakdown.map((r) => r.gstRateLabel)).toEqual(["5", "18"]);
    expect(bill.breakdown[1].taxable).toBe(1_150_000);
    expect(bill.breakdown[1].totalTax).toBe(207_000);
  });

  it("breakdown totals equal bill totals", () => {
    const taxable = bill.breakdown.reduce((a, r) => a + r.taxable, 0);
    const tax = bill.breakdown.reduce((a, r) => a + r.totalTax, 0);
    expect(taxable).toBe(bill.subtotal);
    expect(tax).toBe(bill.totalTax);
  });
});

describe("calculateBill – round off", () => {
  const base = { gstType: "inter" as const };

  it("rounds down below 50 paise", () => {
    // ₹100.34 + 18% = ₹118.4012 → 11840 paise; rounded → 11800, round off −40
    const bill = calculateBill({ ...base, lines: [{ qty: 1, ratePaise: 10_034, gstRate: 18 }], roundOff: true });
    expect(bill.totalBeforeRoundOff).toBe(11_840);
    expect(bill.grandTotal).toBe(11_800);
    expect(bill.roundOff).toBe(-40);
  });

  it("rounds up at 50 paise", () => {
    const bill = calculateBill({ ...base, lines: [{ qty: 1, ratePaise: 1_050, gstRate: 0 }], roundOff: true });
    expect(bill.grandTotal).toBe(1_100);
    expect(bill.roundOff).toBe(50);
  });

  it("does nothing when switched off", () => {
    const bill = calculateBill({ ...base, lines: [{ qty: 1, ratePaise: 10_034, gstRate: 18 }], roundOff: false });
    expect(bill.grandTotal).toBe(11_840);
    expect(bill.roundOff).toBe(0);
  });

  it("needs at least one line", () => {
    expect(() => calculateBill({ ...base, lines: [], roundOff: false })).toThrow(/at least one/);
  });
});

describe("bpToPercentLabel", () => {
  it("formats rates", () => {
    expect(bpToPercentLabel(1800)).toBe("18");
    expect(bpToPercentLabel(250)).toBe("2.5");
    expect(bpToPercentLabel(25)).toBe("0.25");
    expect(bpToPercentLabel(0)).toBe("0");
  });
});
