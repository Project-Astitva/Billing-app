import { describe, expect, it } from "vitest";
import { gstinCheckChar, gstinProblem, gstinSchema, gstinWithStateSchema } from "./gstin";
import { placeOfSupplyLabel, stateName } from "./states";

const BUSINESS = "24DBXPB9325J1Z7"; // Project Astitva
const CUSTOMER = "24BWZPP6496F1ZL"; // from the sample bill

describe("gstin", () => {
  it("accepts real GSTINs", () => {
    expect(gstinProblem(BUSINESS)).toBeNull();
    expect(gstinProblem(CUSTOMER)).toBeNull();
    expect(gstinCheckChar(BUSINESS.slice(0, 14))).toBe("7");
  });

  it("explains what is wrong", () => {
    expect(gstinProblem("24DBXPB9325J1Z")).toBe("length");
    expect(gstinProblem("24DBXPB9325J1X7")).toBe("format"); // 14th char must be Z
    expect(gstinProblem("99DBXPB9325J1Z7")).toBe("state_code");
    expect(gstinProblem("24DBXPB9325J1Z8")).toBe("checksum"); // one-character typo
  });

  it("zod schema trims and upper-cases", () => {
    expect(gstinSchema.parse("  24dbxpb9325j1z7 ")).toBe(BUSINESS);
    const bad = gstinSchema.safeParse("24DBXPB9325J1Z8");
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0].message).toMatch(/check digit/);
  });
});

describe("gstinWithStateSchema", () => {
  it("passes when the GSTIN matches the state", () => {
    expect(gstinWithStateSchema.parse({ gstin: CUSTOMER, stateCode: "24" })).toEqual({ gstin: CUSTOMER, stateCode: "24" });
  });

  it("fails when the GSTIN is from another state", () => {
    const r = gstinWithStateSchema.safeParse({ gstin: CUSTOMER, stateCode: "19" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]).toMatchObject({ path: ["gstin"], message: expect.stringMatching(/state code/) });
  });

  it("allows customers without GSTIN", () => {
    expect(gstinWithStateSchema.parse({ gstin: "", stateCode: "27" }).gstin).toBeNull();
    expect(gstinWithStateSchema.parse({ gstin: null, stateCode: "27" }).gstin).toBeNull();
    expect(gstinWithStateSchema.parse({ stateCode: "27" }).gstin).toBeNull();
  });

  it("rejects unknown state codes", () => {
    expect(gstinWithStateSchema.safeParse({ gstin: "", stateCode: "99" }).success).toBe(false);
  });
});

describe("states", () => {
  it("labels place of supply", () => {
    expect(stateName("24")).toBe("Gujarat");
    expect(placeOfSupplyLabel("24")).toBe("Gujarat (24)");
    expect(() => placeOfSupplyLabel("00")).toThrow();
  });
});
