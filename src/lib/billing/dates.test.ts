import { describe, expect, it } from "vitest";
import { financialYearOf, formatDisplayDate, fromDbDate, isValidIsoDate, toDbDate, todayInIndia } from "./dates";

describe("isValidIsoDate", () => {
  it("accepts real days only", () => {
    expect(isValidIsoDate("2026-12-24")).toBe(true);
    expect(isValidIsoDate("2028-02-29")).toBe(true); // leap year
    expect(isValidIsoDate("2027-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("24/12/2026")).toBe(false);
    expect(isValidIsoDate("2026-12-24T10:00")).toBe(false);
  });
});

describe("todayInIndia", () => {
  it("uses Indian time, not the server's", () => {
    // 20:00 UTC on 23 Dec = 01:30 on 24 Dec in India
    expect(todayInIndia(new Date("2026-12-23T20:00:00Z"))).toBe("2026-12-24");
    // 18:29 UTC = 23:59 in India, still the same day
    expect(todayInIndia(new Date("2026-12-23T18:29:00Z"))).toBe("2026-12-23");
  });
});

describe("toDbDate / fromDbDate", () => {
  it("round-trips without shifting the day", () => {
    expect(fromDbDate(toDbDate("2026-04-01"))).toBe("2026-04-01");
    expect(() => toDbDate("2026-02-30")).toThrow();
  });
});

describe("financialYearOf", () => {
  it("runs April to March", () => {
    expect(financialYearOf("2026-12-24")).toBe("2026-27");
    expect(financialYearOf("2027-03-31")).toBe("2026-27");
    expect(financialYearOf("2027-04-01")).toBe("2027-28");
    expect(financialYearOf("2099-06-01")).toBe("2099-00");
  });
});

describe("formatDisplayDate", () => {
  it("prints dates like the sample bill", () => {
    expect(formatDisplayDate("2026-12-21")).toBe("21 Dec 2026");
    expect(formatDisplayDate("2027-04-01")).toBe("1 Apr 2027");
  });
});
