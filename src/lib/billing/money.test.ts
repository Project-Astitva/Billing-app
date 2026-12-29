import { describe, expect, it } from "vitest";
import { MAX_PAISE, formatINR, paiseToRupeesInput, parseScaled, rupeesToPaise, scaledToDecimalString } from "./money";

describe("formatINR", () => {
  it("uses Indian grouping", () => {
    expect(formatINR(10_000_000)).toBe("₹1,00,000.00");
    expect(formatINR(1_100_000)).toBe("₹11,000.00");
    expect(formatINR(1_298_000)).toBe("₹12,980.00");
    expect(formatINR(1_234_567_801)).toBe("₹1,23,45,678.01");
    expect(formatINR(99_900)).toBe("₹999.00");
  });

  it("handles zero, paise and negatives", () => {
    expect(formatINR(0)).toBe("₹0.00");
    expect(formatINR(5)).toBe("₹0.05");
    expect(formatINR(-40)).toBe("-₹0.40");
  });

  it("can leave out the ₹ sign", () => {
    expect(formatINR(10_000_000, { symbol: false })).toBe("1,00,000.00");
  });

  it("rejects non-integers", () => {
    expect(() => formatINR(10.5)).toThrow();
  });
});

describe("rupeesToPaise", () => {
  it("parses typed amounts without float errors", () => {
    expect(rupeesToPaise("11000")).toBe(1_100_000);
    expect(rupeesToPaise("11,000.50")).toBe(1_100_050);
    expect(rupeesToPaise("₹ 0.1")).toBe(10);
    expect(rupeesToPaise(0.29)).toBe(29); // 0.29 * 100 in floats is 28.999999999999996
  });

  it("rejects bad amounts", () => {
    expect(() => rupeesToPaise("10.005")).toThrow(/2 decimal/);
    expect(() => rupeesToPaise("-5")).toThrow();
    expect(() => rupeesToPaise("abc")).toThrow();
    expect(() => rupeesToPaise("")).toThrow();
  });
});

describe("parseScaled", () => {
  it("scales decimals to integers", () => {
    expect(parseScaled("1.5", 3)).toBe(1500);
    expect(parseScaled("18.00", 2)).toBe(1800);
    expect(parseScaled("1.500", 2)).toBe(150); // trailing zeros are fine
    expect(parseScaled(2.5, 2)).toBe(250);
    expect(parseScaled("7.", 2)).toBe(700);
  });

  it("rejects exponent notation from tiny floats", () => {
    expect(() => parseScaled(1e-7, 3)).toThrow();
  });

  it("knows the DB limit", () => {
    expect(MAX_PAISE).toBe(2 ** 31 - 1);
  });
});

describe("scaledToDecimalString", () => {
  it("is the reverse of parseScaled", () => {
    expect(scaledToDecimalString(1500, 3)).toBe("1.5");
    expect(scaledToDecimalString(1800, 2)).toBe("18");
    expect(scaledToDecimalString(5, 3)).toBe("0.005");
    expect(scaledToDecimalString(0, 2)).toBe("0");
    for (const text of ["0.25", "12.5", "999999999.999"]) {
      expect(scaledToDecimalString(parseScaled(text, 3), 3)).toBe(text);
    }
  });
});

describe("paiseToRupeesInput", () => {
  it("round-trips with rupeesToPaise", () => {
    expect(paiseToRupeesInput(1_100_050)).toBe("11000.50");
    expect(paiseToRupeesInput(5)).toBe("0.05");
    expect(rupeesToPaise(paiseToRupeesInput(123_456_789))).toBe(123_456_789);
  });
});
