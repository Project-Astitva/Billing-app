import { describe, expect, it } from "vitest";
import { draftInputFromForm, emptyLine, formFieldErrors, livePreview, type BillFormValues } from "./bill-form";

function form(patch: Partial<BillFormValues> = {}): BillFormValues {
  return {
    account: "astitva",
    customerId: "c1",
    date: "2026-12-24",
    dueDate: "",
    placeOfSupplyCode: "",
    gstType: "auto",
    reverseCharge: false,
    terms: "",
    notes: "",
    lines: [{ ...emptyLine("a"), name: "Reel", hsnSac: "998361", rate: "11,000" }],
    ...patch,
  };
}

describe("draftInputFromForm", () => {
  it("turns rupees into paise and blanks into 'automatic'", () => {
    const { input, fieldErrors } = draftInputFromForm(form());
    expect(fieldErrors).toEqual({});
    expect(input).toMatchObject({ account: "astitva", customerId: "c1", dueDate: null, placeOfSupplyCode: null, gstType: null });
    expect(input.lines[0]).toMatchObject({ ratePaise: 1_100_000, qty: "1", gstRate: "18", discountPct: "0" });
  });

  it("reports a bad rate on the right line", () => {
    const { fieldErrors } = draftInputFromForm(form({ lines: [emptyLine("a"), { ...emptyLine("b"), rate: "abc" }] }));
    expect(Object.keys(fieldErrors)).toEqual(["lines.0.rate", "lines.1.rate"]);
  });

  it("asks for the account when none is chosen", () => {
    const { fieldErrors } = draftInputFromForm(form({ account: "" }));
    expect(fieldErrors.account).toMatch(/Project Astitva, Project Cosmox or Project Akshar/);
  });

  it("maps the core's field names back to the form's", () => {
    expect(formFieldErrors({ "lines.2.ratePaise": "x", customerId: "y" })).toEqual({ "lines.2.rate": "x", customerId: "y" });
  });
});

describe("livePreview", () => {
  const opts = { supplierStateCode: "24", roundOff: false, gst: true };

  it("same state → CGST + SGST", () => {
    const p = livePreview(form(), { ...opts, customerStateCode: "24" });
    expect(p).toMatchObject({ gstType: "intra", subtotal: 1_100_000, cgst: 99_000, sgst: 99_000, grandTotal: 1_298_000, complete: true });
  });

  it("other state → IGST; place of supply and GST type can be chosen", () => {
    expect(livePreview(form(), { ...opts, customerStateCode: "27" })).toMatchObject({ gstType: "inter", igst: 198_000 });
    expect(livePreview(form({ placeOfSupplyCode: "27" }), { ...opts, customerStateCode: "24" }).gstType).toBe("inter");
    expect(livePreview(form({ gstType: "inter" }), { ...opts, customerStateCode: "24" }).gstType).toBe("inter");
  });

  it("skips unfinished lines and rounds off when enabled", () => {
    const p = livePreview(form({ lines: [{ ...emptyLine("a"), rate: "10.50" }, emptyLine("b")] }), { ...opts, customerStateCode: "24", roundOff: true });
    expect(p.lineTotals).toEqual([1240, null]);
    expect(p).toMatchObject({ grandTotal: 1200, roundOff: -40, complete: false });
  });

  it("without GST (Cosmox, Akshar): no tax, whatever the GST box says", () => {
    const p = livePreview(form({ account: "cosmox" }), { ...opts, customerStateCode: "27", gst: false });
    expect(p).toMatchObject({ gst: false, subtotal: 1_100_000, cgst: 0, sgst: 0, igst: 0, grandTotal: 1_100_000, complete: true });
    const blankRate = form({ lines: [{ ...emptyLine("a"), rate: "500", gstRate: "" }] });
    expect(livePreview(blankRate, { ...opts, customerStateCode: "24", gst: false })).toMatchObject({ grandTotal: 50_000, complete: true });
  });
});
