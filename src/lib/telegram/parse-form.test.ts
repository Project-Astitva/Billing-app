import { describe, expect, it } from "vitest";
import { findStateCode } from "@/lib/billing/states";
import {
  looksLikeCustomer,
  looksLikeFields,
  missingForNewBill,
  parseBillForm,
  parseCustomerForm,
  parseDateText,
  parseRupees,
} from "./parse-form";

const TODAY = "2026-12-28";

function form(text: string) {
  const result = parseBillForm(text, TODAY);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.form;
}

function errors(text: string) {
  const result = parseBillForm(text, TODAY);
  if (result.ok) throw new Error("expected errors");
  return result.errors.join("\n");
}

describe("parseBillForm", () => {
  it("reads the format from the brief, typo and all", () => {
    const f = form(`Account : Project Cosmox
Customer : Riya Desai
Bill Date : 27/12/2026
GST : (Same)
Place of Suppy : Maharashtra
Item Name : Photo shoot
Quantity : 2
Rate : 2,500
GST : 18%`);
    expect(f).toMatchObject({
      account: "cosmox",
      customer: "Riya Desai",
      date: "2026-12-27",
      gstType: "intra",
      placeOfSupplyCode: "27",
      items: [{ name: "Photo shoot", qty: "2", ratePaise: 250_000, gstRate: "18" }],
    });
    expect(missingForNewBill(f)).toEqual([]);
  });

  it("treats empty fields and the template's hints as not given", () => {
    const f = form("Account : Astitva\nCustomer : Shah Traders\nBill Date :\nGST : \nPlace of Supply : -\nItem Name : Logo\nRate : 5k");
    expect(f.date).toBeUndefined();
    expect(f.gstType).toBeUndefined();
    expect(f.placeOfSupplyCode).toBeUndefined();
    expect(f.items).toEqual([{ name: "Logo", ratePaise: 500_000 }]);
  });

  it("reads several items; fields before the first Item Name apply to all", () => {
    const f = form(`Account: Astitva
Customer: Shah Traders
GST: 18%
Item Name: Website
Rate: 10000
Item Name: Hosting
Qty: 12 months
Rate: 500
GST: 5%`);
    expect(f.items).toEqual([
      { name: "Website", ratePaise: 1_000_000, gstRate: "18" },
      { name: "Hosting", qty: "12", unit: "MONTHS", ratePaise: 50_000, gstRate: "5" },
    ]);
  });

  it("knows Inter, IGST and 'no GST'", () => {
    expect(form("GST : Inter").gstType).toBe("inter");
    expect(form("GST : IGST 18%")).toMatchObject({ gstType: "inter", defaults: { gstRate: "18" } });
    expect(form("GST : no GST").defaults.gstRate).toBe("0");
  });

  it("says what is missing for a new bill", () => {
    expect(missingForNewBill(form("Customer : Riya"))).toEqual([
      expect.stringMatching(/^Account/),
      expect.stringMatching(/^Item Name/),
    ]);
  });

  it("explains every problem at once", () => {
    const text = errors("Account : Bhavu\nColour : red\nBill Date : 31/02/2026\nItem Name : Shoot\nRate : abc\nItem Name : Edit\nRate : 50\nRate : 100");
    expect(text).toMatch(/Account: "Bhavu" isn't one of ours/);
    expect(text).toMatch(/I don't know the field "Colour"/);
    expect(text).toMatch(/Bill Date: "31\/02\/2026" isn't a date/);
    expect(text).toMatch(/Rate: "abc"/);
    expect(text).toMatch(/Rate is written twice for "Edit"/);
    expect(text).toMatch(/The fields I know/);
  });

  it("refuses a future bill date and a copied hint", () => {
    expect(errors("Bill Date : 29/12/2026")).toMatch(/future/);
    expect(errors("GST : (Same) or (Inter)")).toMatch(/write Same or Inter/);
    expect(errors("Item Name : Reels\nUnit : 2")).toMatch(/goes in Quantity/);
  });

  it("tells a bill from a customer", () => {
    expect(looksLikeFields("Rate : 3000")).toBe(true);
    expect(looksLikeFields("hello there")).toBe(false);
    expect(looksLikeCustomer("Name : Riya\nAddress : Station Road\nState : Gujarat")).toBe(true);
    expect(looksLikeCustomer("Customer : Riya")).toBe(false);
    expect(looksLikeCustomer("Customer : Riya\nItem Name : Shoot")).toBe(false);
  });
});

describe("parseCustomerForm", () => {
  it("reads the template, with an address over two lines", () => {
    const result = parseCustomerForm(`Name : Riya Desai
Address : 12, Station Road
Near Bus Stand
City : Bharuch
State : gujarat
PIN Code : 392 001
GSTIN :
Phone : +91 98250 12345
Email :`);
    expect(result).toEqual({
      ok: true,
      customer: {
        name: "Riya Desai",
        gstin: null,
        address: "12, Station Road, Near Bus Stand",
        city: "Bharuch",
        stateCode: "24",
        pincode: "392001",
        phone: "+91 98250 12345",
        email: null,
      },
    });
  });

  it("takes the state from the GSTIN", () => {
    const result = parseCustomerForm("Name : Shah Traders\nAddress : Ring Road\nGSTIN : 27aaacs1234a1z5");
    expect(result.ok && result.customer).toMatchObject({ gstin: "27AAACS1234A1Z5", stateCode: "27" });
  });

  it("lists what is missing", () => {
    const result = parseCustomerForm("City : Surat\nState : Nowhere");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.join("\n")).toMatch(/State: I don't know "Nowhere"[\s\S]*Name is needed[\s\S]*Address is needed/);
  });
});

describe("values", () => {
  it("reads amounts", () => {
    expect(parseRupees("2500")).toBe(250_000);
    expect(parseRupees("₹2,500.50")).toBe(250_050);
    expect(parseRupees("Rs. 2500/-")).toBe(250_000);
    expect(parseRupees("1.5 lakh")).toBe(15_000_000);
    expect(parseRupees("1,00,000")).toBe(10_000_000);
    expect(parseRupees("two thousand")).toBeNull();
  });

  it("reads dates the Indian way", () => {
    expect(parseDateText("28/12/2026", TODAY)).toBe("2026-12-28");
    expect(parseDateText("5-1-26", TODAY)).toBe("2026-01-05");
    expect(parseDateText("2026-12-01", TODAY)).toBe("2026-12-01");
    expect(parseDateText("27th Dec", TODAY)).toBe("2026-12-27");
    expect(parseDateText("1 December 2026", TODAY)).toBe("2026-12-01");
    expect(parseDateText("yesterday", TODAY)).toBe("2026-12-27");
    expect(parseDateText("12/28/2026", TODAY)).toBeNull();
  });

  it("finds states", () => {
    expect(findStateCode("Gujarat")).toBe("24");
    expect(findStateCode("24")).toBe("24");
    expect(findStateCode("Maharashtra (27)")).toBe("27");
    expect(findStateCode("MH")).toBe("27");
    expect(findStateCode("tamil nadu")).toBe("33");
    expect(findStateCode("Maha")).toBe("27");
    expect(findStateCode("Ma")).toBeNull();
    expect(findStateCode("Narnia")).toBeNull();
  });
});
