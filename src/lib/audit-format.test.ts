import { describe, expect, it } from "vitest";
import { actionLabel, csvCell, csvRow, diffAudit, entityHref } from "./audit-format";
import { balanceDue, paymentStatusFor } from "./billing/payments";

describe("diffAudit", () => {
  it("lists only the fields that changed, nested ones as a.b", () => {
    const before = { name: "Shah Traders", phone: "9825012345", lines: [{ qty: "1" }], updatedAt: "x" };
    const after = { name: "Shah Traders", phone: "9825099999", lines: [{ qty: "2" }], updatedAt: "y" };
    expect(diffAudit(before, after)).toEqual([
      { field: "phone", before: "9825012345", after: "9825099999" },
      { field: "lines.0.qty", before: "1", after: "2" },
    ]);
  });

  it("a new record lists everything it was created with; null shows as (empty)", () => {
    expect(diffAudit(null, { name: "A", gstin: null })).toEqual([
      { field: "name", before: "", after: "A" },
      { field: "gstin", before: "", after: "(empty)" },
    ]);
  });

  it("money in rupees, dates without the time", () => {
    expect(diffAudit({ amountPaid: 0 }, { amountPaid: 500000, payment: { date: "2026-12-28T00:00:00.000Z" } })).toEqual([
      { field: "amountPaid", before: "₹0.00", after: "₹5,000.00" },
      { field: "payment.date", before: "", after: "2026-12-28" },
    ]);
  });

  it("nothing changed → nothing listed", () => {
    expect(diffAudit({ a: 1 }, { a: 1 })).toEqual([]);
    expect(diffAudit(null, null)).toEqual([]);
  });
});

describe("csv", () => {
  it("quotes commas, quotes and new lines", () => {
    expect(csvRow(["a", "b,c", 'say "hi"', "two\nlines", null, 5])).toBe('a,"b,c","say ""hi""","two\nlines",,5');
  });

  it("stops Excel from running formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+91 98250")).toBe("'+91 98250");
    expect(csvCell("@sum")).toBe("'@sum");
  });
});

describe("labels and links", () => {
  it("known actions get plain names, unknown ones stay as they are", () => {
    expect(actionLabel("payment.record")).toBe("Recorded payment");
    expect(actionLabel("something.new")).toBe("something.new");
  });

  it("links to the record's page", () => {
    expect(entityHref("bill", "b1")).toBe("/bills/b1");
    expect(entityHref("user", "u1")).toBe("/admin/users/u1");
    expect(entityHref("bill", null)).toBeNull();
    expect(entityHref("unknown", "x")).toBeNull();
  });
});

describe("payment status", () => {
  it("follows the amount paid", () => {
    expect(paymentStatusFor(0, 1000)).toBe("unpaid");
    expect(paymentStatusFor(1, 1000)).toBe("partly_paid");
    expect(paymentStatusFor(999, 1000)).toBe("partly_paid");
    expect(paymentStatusFor(1000, 1000)).toBe("paid");
  });

  it("balance never goes below zero", () => {
    expect(balanceDue(1000, 400)).toBe(600);
    expect(balanceDue(1000, 1000)).toBe(0);
  });
});
