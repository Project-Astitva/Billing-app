import { describe, expect, it } from "vitest";
import { ValidationError } from "@/server/errors";
import { cancelReasonSchema, draftInputSchema, parseInput } from "./schemas";

const line = { name: " Website design ", hsnSac: "998314", qty: "1", ratePaise: 1_000_000, gstRate: 18 };

describe("draftInputSchema", () => {
  it("cleans up a draft and fills defaults", () => {
    const result = parseInput(draftInputSchema, { account: "astitva", lines: [{ ...line, qty: "1.500", unit: "hrs" }] });
    expect(result).toMatchObject({
      customerId: null,
      date: null,
      placeOfSupplyCode: null,
      gstType: null,
      reverseCharge: false,
      terms: null,
      lines: [{ name: "Website design", qty: "1.5", unit: "HRS", discountPct: "0", gstRate: "18", itemId: null }],
    });
  });

  it("names the field and the line for each problem", () => {
    try {
      parseInput(draftInputSchema, { account: "astitva", lines: [line, { ...line, hsnSac: "-" }] });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).fieldErrors).toEqual({ "lines.1.hsnSac": "HSN/SAC must be 4, 6 or 8 digits" });
      expect((error as ValidationError).message).toBe("Line 2: HSN/SAC must be 4, 6 or 8 digits");
    }
  });

  it("rejects bad values", () => {
    const bad = (patch: object) => draftInputSchema.safeParse({ account: "astitva", lines: [{ ...line, ...patch }] }).success;
    expect(bad({ qty: "0" })).toBe(false);
    expect(bad({ qty: "1.0005" })).toBe(false); // more than 3 decimals
    expect(bad({ qty: "-1" })).toBe(false);
    expect(bad({ ratePaise: 10.5 })).toBe(false); // money must be whole paise
    expect(bad({ ratePaise: -1 })).toBe(false);
    expect(bad({ gstRate: "101" })).toBe(false);
    expect(bad({ discountPct: "100.01" })).toBe(false);
    expect(bad({ name: "  " })).toBe(false);
    expect(bad({ hsnSac: "12345" })).toBe(false);
    expect(bad({ unit: "2" })).toBe(false); // a number in the Unit box
    expect(draftInputSchema.safeParse({ account: "astitva", lines: [] }).success).toBe(false);
    expect(draftInputSchema.safeParse({ account: "astitva", lines: [line], date: "2026-02-30" }).success).toBe(false);
    expect(draftInputSchema.safeParse({ account: "astitva", lines: [line], placeOfSupplyCode: "99" }).success).toBe(false);
  });

  it("accepts edge values", () => {
    const ok = (patch: object) => draftInputSchema.safeParse({ account: "astitva", lines: [{ ...line, ...patch }] }).success;
    expect(ok({ qty: "0.001", gstRate: "0", discountPct: "100" })).toBe(true);
    expect(ok({ hsnSac: "9983" })).toBe(true);
    expect(ok({ hsnSac: "99831400" })).toBe(true);
    expect(ok({ hsnSac: "" })).toBe(true); // HSN/SAC is optional
    expect(ok({ hsnSac: null })).toBe(true);
    expect(draftInputSchema.parse({ account: "astitva", lines: [{ ...line, hsnSac: "  " }] }).lines[0].hsnSac).toBeNull();
    expect(ok({ ratePaise: 0 })).toBe(true);
  });
});

describe("cancelReasonSchema", () => {
  it("needs a real reason", () => {
    expect(cancelReasonSchema.safeParse("  ").success).toBe(false);
    expect(cancelReasonSchema.parse("  Wrong customer ")).toBe("Wrong customer");
  });
});
