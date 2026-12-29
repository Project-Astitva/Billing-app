import { describe, expect, it } from "vitest";
import { counterKeyFor, formatBillNumber, prefixesClash } from "./bill-number";

describe("formatBillNumber", () => {
  it("makes PA0001-style numbers by default", () => {
    expect(formatBillNumber({ prefix: "PA", digits: 4, sequence: 1 })).toBe("PA0001");
    expect(formatBillNumber({ prefix: "PA", digits: 4, sequence: 123 })).toBe("PA0123");
    // past 9999 it simply grows instead of wrapping around
    expect(formatBillNumber({ prefix: "PA", digits: 4, sequence: 10000 })).toBe("PA10000");
  });

  it("puts the year in the number when numbering resets yearly", () => {
    expect(formatBillNumber({ prefix: "PA", digits: 4, sequence: 7, financialYear: "2026-27" })).toBe("PA/26-27/0007");
  });

  it("keeps to the GST rule of max 16 characters, letters/digits/-/ only", () => {
    expect(() => formatBillNumber({ prefix: "PROJECTASTITVA", digits: 4, sequence: 1 })).toThrow(/16 characters/);
    expect(() => formatBillNumber({ prefix: "P A", digits: 4, sequence: 1 })).toThrow(/only contain/);
    expect(() => formatBillNumber({ prefix: "PA", digits: 4, sequence: 0 })).toThrow();
  });
});

describe("counterKeyFor", () => {
  it("uses one series per account, or one per account and financial year", () => {
    expect(counterKeyFor("astitva", false, "2026-27")).toBe("astitva");
    expect(counterKeyFor("astitva", true, "2026-27")).toBe("astitva:2026-27");
    expect(counterKeyFor("cosmox", false, "2026-27")).toBe("cosmox");
    expect(counterKeyFor("akshar", true, "2026-27")).toBe("akshar:2026-27");
  });
});

describe("prefixesClash", () => {
  it("keeps PA, PC and PAX apart", () => {
    expect(prefixesClash("PA", "PC")).toBe(false);
    expect(prefixesClash("PA", "PAX")).toBe(false);
    expect(prefixesClash("PAX", "PC")).toBe(false);
    expect(formatBillNumber({ prefix: "PAX", digits: 4, sequence: 1 })).toBe("PAX0001");
  });

  it("spots prefixes that could make the same number", () => {
    expect(prefixesClash("PA", "PA")).toBe(true);
    expect(prefixesClash("PA", "pa")).toBe(true);
    expect(prefixesClash("PA", "PA0")).toBe(true); // PA + 00012 = PA0 + 0012
    expect(prefixesClash("PA01", "PA")).toBe(true);
  });
});
