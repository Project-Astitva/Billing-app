import { describe, expect, it } from "vitest";
import { INPUT_RULES, cleanDecimal, formatPhone, normalizePhone, type InputRule } from "./input-rules";

const clean = (rule: keyof typeof INPUT_RULES, raw: string) => INPUT_RULES[rule].clean(raw);
const check = (rule: keyof typeof INPUT_RULES, value: string) => {
  const r: InputRule = INPUT_RULES[rule];
  return r.check ? r.check(value) : null;
};

describe("phone", () => {
  it("keeps only the 10 digits, dropping +91, 91 or a leading 0", () => {
    expect(clean("phone", "98250abc12345")).toBe("9825012345");
    expect(clean("phone", "+91 98250 12345")).toBe("9825012345");
    expect(clean("phone", "919825012345")).toBe("9825012345");
    expect(clean("phone", "09825012345")).toBe("9825012345");
    expect(clean("phone", "022 4970 2210")).toBe("2249702210");
    expect(clean("phone", "98250123456789")).toBe("9825012345");
  });
  it("needs exactly 10 digits", () => {
    expect(check("phone", "9825012345")).toBeNull();
    expect(check("phone", "982501234")).toMatch(/10 digits/);
  });
  it("normalizes without cutting (the server checks the length)", () => {
    expect(normalizePhone("+91 98250 12345")).toBe("9825012345");
    expect(normalizePhone("12345678901234")).toBe("12345678901234");
  });
  it("shows 10 digits as 5 + 5", () => {
    expect(formatPhone("9081445214")).toBe("90814 45214");
    expect(formatPhone("90814 45214")).toBe("90814 45214");
  });
});

describe("numbers", () => {
  it("allows digits and one decimal point with a fixed number of decimals", () => {
    expect(cleanDecimal("1a2.3.45", 8, 2)).toBe("12.34");
    expect(cleanDecimal("11,000.50", 8, 2)).toBe("11000.50");
    expect(cleanDecimal("123456789", 8, 2)).toBe("12345678");
    expect(cleanDecimal("5.", 8, 2)).toBe("5.");
    expect(cleanDecimal("7.9", 3, 0)).toBe("7");
  });
  it("money: no letters, at most 2 decimals, not above what the app can store", () => {
    expect(clean("money", "₹ 1,250.755")).toBe("1250.75");
    expect(check("money", "1250.75")).toBeNull();
    expect(check("money", "5.")).toMatch(/amount like/);
    expect(check("money", "99999999")).toMatch(/too large/);
  });
  it("percentages: 0 to 100 with 2 decimals", () => {
    expect(clean("gstRate", "18%")).toBe("18");
    expect(clean("gstRate", "12.555")).toBe("12.55");
    expect(clean("gstRate", "1000")).toBe("100");
    expect(check("gstRate", "28")).toBeNull();
    expect(check("gstRate", "0")).toBeNull();
    expect(check("discount", "100.5")).toMatch(/0 to 100/);
  });
  it("quantity: more than 0, up to 3 decimals", () => {
    expect(clean("qty", "2.5005 kg")).toBe("2.500");
    expect(check("qty", "0")).toMatch(/more than 0/);
    expect(check("qty", "0.5")).toBeNull();
  });
});

describe("codes", () => {
  it("PIN code: 6 digits, not starting with 0", () => {
    expect(clean("pincode", "392 001x")).toBe("392001");
    expect(check("pincode", "392001")).toBeNull();
    expect(check("pincode", "39200")).toMatch(/6 digits/);
    expect(check("pincode", "092001")).toMatch(/6 digits/);
  });
  it("GSTIN: capitals and digits only, then the full check", () => {
    expect(clean("gstin", "24dbxpb-9325j 1z7")).toBe("24DBXPB9325J1Z7");
    expect(check("gstin", "24DBXPB9325J1Z7")).toBeNull();
    expect(check("gstin", "24DBXPB9325J1Z8")).toMatch(/check digit/);
    expect(check("gstin", "24DBXPB")).toMatch(/15 characters/);
  });
  it("IFSC, account number and HSN/SAC", () => {
    expect(clean("ifsc", "hdfc 0006442")).toBe("HDFC0006442");
    expect(check("ifsc", "HDFC1006442")).toMatch(/IFSC/);
    expect(clean("bankAccount", "5020-0119-1298 81")).toBe("50200119129881");
    expect(check("bankAccount", "12345")).toMatch(/6–20/);
    expect(clean("hsnSac", "9983-61")).toBe("998361");
    expect(check("hsnSac", "99836")).toMatch(/4, 6 or 8/);
  });
});

describe("text", () => {
  it("names and cities have no digits", () => {
    expect(clean("city", "Bharuch 2")).toBe("Bharuch ");
    expect(clean("personName", "Riya D'Souza-Shah 9")).toBe("Riya D'Souza-Shah ");
    expect(clean("city", "અમદાવાદ")).toBe("અમદાવાદ");
  });
  it("units, usernames, prefixes and emails", () => {
    expect(clean("unit", "sq.ft#")).toBe("SQ.FT");
    expect(check("unit", "HRS")).toBeNull();
    expect(check("unit", "2")).toMatch(/goes in Quantity/);
    expect(clean("username", "Riya Shah!")).toBe("riyashah");
    expect(check("username", "ab")).toMatch(/at least 3/);
    expect(clean("invoicePrefix", "pa x/26")).toBe("PAX/26");
    expect(clean("email", " info@shah.in ")).toBe("info@shah.in");
    expect(check("email", "info@shah")).toMatch(/Email/);
    expect(check("email", "info@shah.in")).toBeNull();
  });
});
