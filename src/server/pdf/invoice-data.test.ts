import { describe, expect, it } from "vitest";
import type { BusinessSettings, Customer } from "@prisma/client";
import { buildInvoiceData, pdfFileName, type InvoiceSource } from "./invoice-data";
import { renderInvoicePdf } from "./render";

const business = {
  name: "PROJECT ASTITVA",
  gstin: "24DBXPB9325J1Z7",
  address: "11, Riddhi Banglows, Zadeshwar Road",
  city: "Bharuch",
  state: "Gujarat",
  stateCode: "24",
  pincode: "392001",
  phone: "90814 45214",
  email: "Info.projectastitva@gmail.com",
  bankName: "HDFC Bank",
  bankAccountNumber: null,
  bankIfsc: null,
  bankAccountHolder: null,
  logoPath: "/logo.png",
};
const customer = {
  name: "Sample Studio",
  gstin: null,
  address: "Station Road",
  city: "Surat",
  state: "Gujarat",
  stateCode: "24",
  pincode: "395005",
  phone: null,
  email: null,
};

function bill(overrides: Partial<InvoiceSource> = {}): InvoiceSource {
  return {
    id: "bill_abcdef123456",
    account: "astitva",
    status: "issued",
    number: "PA0004",
    date: new Date("2026-12-21T00:00:00Z"),
    dueDate: null,
    placeOfSupply: "Gujarat",
    placeOfSupplyCode: "24",
    gstType: "intra",
    reverseCharge: false,
    businessSnapshot: business,
    customerSnapshot: customer,
    terms: "Standard terms apply.",
    notes: "Thank you for your business!",
    subtotal: 1_100_000,
    cgst: 99_000,
    sgst: 99_000,
    igst: 0,
    roundOff: 0,
    grandTotal: 1_298_000,
    cancelReason: null,
    items: [
      {
        name: "Marketing Reel",
        description: "Create a reel",
        hsnSac: "998361",
        qty: "1",
        unit: "NOS",
        ratePaise: 1_100_000,
        discountPct: "0",
        gstRate: "18",
        taxable: 1_100_000,
        cgst: 99_000,
        sgst: 99_000,
        igst: 0,
        total: 1_298_000,
      },
    ],
    ...overrides,
  };
}

describe("buildInvoiceData", () => {
  it("formats an issued bill like the sample", () => {
    const data = buildInvoiceData(bill());
    expect(data).toMatchObject({
      number: "PA0004",
      fileName: "Sample Studio PA0004.pdf",
      date: "21 Dec 2026",
      dueDate: null,
      placeOfSupply: "Gujarat (24)",
      reverseCharge: "No",
      amountInWords: "Twelve Thousand Nine Hundred and Eighty Rupees Only",
      totals: { subtotal: "₹11,000.00", cgst: "₹990.00", sgst: "₹990.00", roundOff: null, grandTotal: "₹12,980.00" },
      breakdown: [{ rate: "18% GST", taxable: "₹11,000.00", cgst: "₹990.00", sgst: "₹990.00", totalTax: "₹1,980.00" }],
      lines: [{ hsnSac: "998361", qty: "1", rate: "₹11,000.00", discount: "–", gstRate: "18%", total: "₹12,980.00" }],
    });
    expect(data.business.addressLine).toBe("11, Riddhi Banglows, Zadeshwar Road, Bharuch, Gujarat (24), 392001");
    // The customer's state always comes from the state field
    expect(data.customer).toMatchObject({ addressLines: ["Station Road", "Surat – 395005"], stateLine: "Gujarat (24)" });
    // No account number/IFSC entered yet → no bank block
    expect(data.bank).toBeNull();
  });

  it("prints a dash for a line without HSN/SAC", () => {
    const [first] = bill().items;
    const data = buildInvoiceData(bill({ items: [{ ...first, hsnSac: null }] }));
    expect(data.lines[0].hsnSac).toBe("–");
  });

  it("uses the snapshot, not current data, for issued bills", () => {
    const settings = { ...business, name: "CHANGED NAME" } as unknown as BusinessSettings;
    const data = buildInvoiceData(bill(), { settings, customer: null });
    expect(data.business.name).toBe("PROJECT ASTITVA");
  });

  it("previews a draft from current settings, marked DRAFT", () => {
    const settings = { ...business, defaultTerms: "Pay in 7 days", defaultNotes: "Thanks" } as unknown as BusinessSettings;
    const data = buildInvoiceData(
      bill({ status: "draft", number: null, businessSnapshot: null, customerSnapshot: null, terms: null, notes: null }),
      { settings, customer: customer as unknown as Customer },
    );
    expect(data).toMatchObject({ status: "draft", number: "DRAFT", fileName: "draft-ef123456.pdf", terms: "Pay in 7 days" });
    expect(() => buildInvoiceData(bill({ status: "draft", number: null }))).toThrow(/needs the current settings/);
  });

  it("shows discounts, units, decimals, round-off and multiple rates", () => {
    const data = buildInvoiceData(
      bill({
        gstType: "inter",
        roundOff: 37,
        reverseCharge: true,
        number: "PA/26-27/0001",
        items: [
          { ...bill().items[0], qty: "4.500", unit: "HRS", discountPct: "10", gstRate: "18" },
          { ...bill().items[0], gstRate: "2.5" },
          { ...bill().items[0], gstRate: "18" },
        ],
      }),
    );
    expect(data.lines[0]).toMatchObject({ qty: "4.5 HRS", discount: "10%" });
    expect(data.lines[1].gstRate).toBe("2.5%");
    expect(data.totals.roundOff).toBe("+₹0.37");
    expect(data.reverseCharge).toBe("Yes");
    expect(data.fileName).toBe("Sample Studio PA-26-27-0001.pdf");
    expect(data.breakdown.map((r) => r.rate)).toEqual(["2.5% GST", "18% GST"]);
    expect(data.breakdown[1].taxable).toBe("₹22,000.00"); // two 18% lines grouped
  });

  it("is a tax invoice with GST for Project Astitva", () => {
    expect(buildInvoiceData(bill())).toMatchObject({ gst: true, title: "TAX INVOICE" });
  });

  it("leaves out all GST for Project Cosmox / Project Akshar: plain INVOICE, no breakdown", () => {
    const [first] = bill().items;
    const data = buildInvoiceData(
      bill({
        account: "cosmox",
        number: "PC0001",
        cgst: 0,
        sgst: 0,
        grandTotal: 1_100_000,
        businessSnapshot: { ...business, gstin: null },
        customerSnapshot: { ...customer, gstin: "24AAAAA1111A1Z5" },
        items: [{ ...first, hsnSac: null, gstRate: "0", cgst: 0, sgst: 0, total: 1_100_000 }],
      }),
    );
    expect(data).toMatchObject({
      gst: false,
      title: "INVOICE",
      number: "PC0001",
      fileName: "Sample Studio PC0001.pdf",
      breakdown: [],
      totals: { subtotal: "₹11,000.00", grandTotal: "₹11,000.00" },
      amountInWords: "Eleven Thousand Rupees Only",
    });
    expect(data.business.gstin).toBeNull();
    // GST state codes are left out too
    expect(data.business.addressLine).toBe("11, Riddhi Banglows, Zadeshwar Road, Bharuch, Gujarat, 392001");
    expect(data.customer?.stateLine).toBe("Gujarat");
  });

  it("renders a bill without GST", async () => {
    const [first] = bill().items;
    const pdf = await renderInvoicePdf(
      buildInvoiceData(
        bill({
          account: "akshar",
          number: "PAX0001",
          cgst: 0,
          sgst: 0,
          grandTotal: 1_100_000,
          businessSnapshot: { ...business, gstin: null },
          items: [{ ...first, hsnSac: null, gstRate: "0", cgst: 0, sgst: 0, total: 1_100_000 }],
        }),
      ),
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);

  it("shows bank details once they are entered", () => {
    const data = buildInvoiceData(bill({ businessSnapshot: { ...business, bankAccountNumber: "123", bankIfsc: "HDFC0000001" } }));
    // An older snapshot (issued before the QR existed) still works
    expect(data.bank).toEqual({ name: "HDFC Bank", accountNumber: "123", ifsc: "HDFC0000001", holder: null });
    expect(data.upiQrPath).toBeNull();
  });

  it("prints the full payment details and the account's UPI QR", () => {
    const data = buildInvoiceData(
      bill({
        businessSnapshot: {
          ...business,
          bankAccountNumber: "50200119129881",
          bankIfsc: "HDFC0006442",
          bankAccountHolder: "PROJECT ASTITVA",
          upiQrPath: "/upi-astitva.png",
        },
      }),
    );
    expect(data.bank).toEqual({
      name: "HDFC Bank",
      holder: "PROJECT ASTITVA",
      accountNumber: "50200119129881",
      ifsc: "HDFC0006442",
    });
    expect(data.upiQrPath).toBe("/upi-astitva.png");
  });
});

describe("renderInvoicePdf", () => {
  it("embeds the UPI QR image when there is one", async () => {
    const plain = await renderInvoicePdf(buildInvoiceData(bill()));
    const withQr = await renderInvoicePdf(
      buildInvoiceData(bill({ businessSnapshot: { ...business, logoPath: null, upiQrPath: "/upi-akshar.png" } })),
    );
    const withoutLogo = await renderInvoicePdf(buildInvoiceData(bill({ businessSnapshot: { ...business, logoPath: null } })));
    expect(withQr.subarray(0, 5).toString()).toBe("%PDF-");
    expect(withQr.length).toBeGreaterThan(withoutLogo.length); // the QR image is in the file
    expect(plain.length).toBeGreaterThan(10_000);
  }, 30_000);

  it("produces a real PDF", async () => {
    const pdf = await renderInvoicePdf(buildInvoiceData(bill()));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(10_000);
  }, 30_000);
});

describe("pdfFileName", () => {
  it("is the customer's name and the bill number", () => {
    expect(pdfFileName("PA0003", "Mumbai Media House", "x")).toBe("Mumbai Media House PA0003.pdf");
  });
  it("leaves out characters a file name can't have", () => {
    expect(pdfFileName("PA/26-27/0001", 'M/S Shah: "Traders"?', "x")).toBe("M S Shah Traders PA-26-27-0001.pdf");
  });
  it("keeps names in other languages, and shortens very long ones", () => {
    expect(pdfFileName("PC0002", "શાહ ટ્રેડર્સ", "x")).toBe("શાહ ટ્રેડર્સ PC0002.pdf");
    expect(pdfFileName("PA0001", "A".repeat(200), "x")).toBe(`${"A".repeat(80)} PA0001.pdf`);
  });
  it("is just the number without a customer, and a draft name before issuing", () => {
    expect(pdfFileName("PA0001", null, "x")).toBe("PA0001.pdf");
    expect(pdfFileName(null, "Mumbai Media House", "cl0000ef123456")).toBe("draft-ef123456.pdf");
  });
});
