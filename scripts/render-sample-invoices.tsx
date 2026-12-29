/**
 * Render example invoices with MADE-UP data, to check the PDF layout:
 *   npm run pdf:samples            → writes PDFs into tmp/invoices/
 *   npm run pdf:samples -- <dir>   → writes them somewhere else
 *
 * Touches no database and uses up no bill numbers. The customers, GSTINs and bank details
 * below are fictional; only our own business details come from the seed defaults.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BusinessSettings, Customer } from "@prisma/client";
import { calculateBill, gstTypeFor, type LineInput } from "../src/lib/billing/gst";
import { gstinCheckChar } from "../src/lib/billing/gstin";
import { stateName } from "../src/lib/billing/states";
import { buildInvoiceData, type InvoiceSource } from "../src/server/pdf/invoice-data";
import { renderInvoicePdf } from "../src/server/pdf/render";
import { businessSnapshotOf, customerSnapshotOf } from "../src/server/billing/snapshot";

const settings = {
  id: 1,
  account: "astitva",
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
  bankAccountNumber: "50200119129881",
  bankIfsc: "HDFC0006442",
  bankAccountHolder: "PROJECT ASTITVA",
  upiQrPath: "/upi-astitva.png",
  logoPath: "/logo.png",
  logoVersion: 1,
  templateVersion: 1,
  defaultTerms: "Standard terms apply.",
  defaultNotes: "Thank you for your business!",
} as BusinessSettings;

/** Project Cosmox: no GST, no logo, its own number series. */
/** Same header as Astitva (every bill has it); its own bank details and QR; no GSTIN. */
const cosmoxSettings = {
  ...settings,
  id: 2,
  account: "cosmox",
  gstin: null,
  bankName: "Axis Bank",
  bankAccountHolder: "Project Cosmox",
  bankAccountNumber: "926020018269151",
  bankIfsc: "UTIB0000450",
  upiQrPath: "/upi-cosmox.png",
} as BusinessSettings;

/** A fictional but correctly formed GSTIN for the given state. */
const fakeGstin = (stateCode: string, pan: string) => {
  const first14 = `${stateCode}${pan}1Z`;
  return first14 + gstinCheckChar(first14);
};

function customer(fields: Partial<Customer> & { name: string; stateCode: string }): Customer {
  return {
    id: "c1",
    gstin: null,
    address: "",
    city: null,
    state: stateName(fields.stateCode)!,
    pincode: null,
    phone: null,
    email: null,
    deletedAt: null,
    deletedById: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...fields,
  };
}

type SampleLine = LineInput & { name: string; description?: string; hsnSac: string | null; unit?: string };

function sampleBill(options: {
  number: string | null;
  status?: InvoiceSource["status"];
  date: string;
  dueDate?: string;
  customer: Customer;
  lines: SampleLine[];
  roundOff?: boolean;
  reverseCharge?: boolean;
  cancelReason?: string;
  /** Default: Project Astitva (with GST). */
  business?: BusinessSettings;
}): InvoiceSource {
  const business = options.business ?? settings;
  const gstType = gstTypeFor(options.customer.stateCode);
  const calc = calculateBill({ lines: options.lines, gstType, roundOff: options.roundOff ?? false });
  const status = options.status ?? "issued";
  return {
    id: "sample0001",
    account: business.account,
    status,
    number: options.number,
    date: new Date(`${options.date}T00:00:00Z`),
    dueDate: options.dueDate ? new Date(`${options.dueDate}T00:00:00Z`) : null,
    placeOfSupply: options.customer.state,
    placeOfSupplyCode: options.customer.stateCode,
    gstType,
    reverseCharge: options.reverseCharge ?? false,
    businessSnapshot: status === "draft" ? null : businessSnapshotOf(business),
    customerSnapshot: status === "draft" ? null : customerSnapshotOf(options.customer),
    terms: status === "draft" ? null : business.defaultTerms,
    notes: status === "draft" ? null : business.defaultNotes,
    subtotal: calc.subtotal,
    cgst: calc.cgst,
    sgst: calc.sgst,
    igst: calc.igst,
    roundOff: calc.roundOff,
    grandTotal: calc.grandTotal,
    cancelReason: options.cancelReason ?? null,
    items: options.lines.map((l, i) => ({
      name: l.name,
      description: l.description ?? null,
      hsnSac: l.hsnSac,
      qty: String(l.qty),
      unit: l.unit ?? "NOS",
      ratePaise: l.ratePaise,
      discountPct: String(l.discountPct ?? 0),
      gstRate: String(l.gstRate),
      taxable: calc.lines[i].taxable,
      cgst: calc.lines[i].cgst,
      sgst: calc.lines[i].sgst,
      igst: calc.lines[i].igst,
      total: calc.lines[i].total,
    })),
  };
}

const suratCustomer = customer({
  name: "SAMPLE CREATIVE STUDIO",
  gstin: fakeGstin("24", "AAAAA1111A"),
  address: "C-1, 1201, First Floor, Sample Complex, Ughat Road, Jahangirabad",
  city: "Surat",
  pincode: "395005",
  stateCode: "24",
});

const mumbaiCustomer = customer({
  name: "Example Media Pvt Ltd",
  gstin: fakeGstin("27", "BBBBB2222B"),
  address: "4th Floor, Example House, Andheri East",
  city: "Mumbai",
  pincode: "400069",
  stateCode: "27",
  phone: "98200 00000",
});

const samples: Record<string, InvoiceSource> = {
  // The same bill as docs/sample-bill.pdf (with made-up customer details), with the fixes.
  "1-like-the-sample": sampleBill({
    number: "PA0004",
    date: "2026-12-21",
    customer: suratCustomer,
    lines: [
      { name: "Marketing Reel", description: "Create a reel & post it on Amazing Bharuch", hsnSac: "998361", qty: 1, ratePaise: 1_100_000, gstRate: 18 },
    ],
  }),
  // Other state → IGST; several lines, a discount, two GST rates, round-off, due date.
  "2-other-state-igst": sampleBill({
    number: "PA0005",
    date: "2026-12-22",
    dueDate: "2027-01-05",
    customer: mumbaiCustomer,
    roundOff: true,
    lines: [
      { name: "Website design", description: "5-page responsive website", hsnSac: "998314", qty: 1, ratePaise: 4_500_000, gstRate: 18 },
      { name: "Photo shoot", description: "Product photography, half day", hsnSac: "998386", qty: "4.5", unit: "HRS", ratePaise: 250_050, discountPct: 10, gstRate: 18 },
      { name: "Printed brochures", hsnSac: "4911", qty: 500, ratePaise: 1_275, gstRate: 5 },
    ],
  }),
  // Big amounts must not break mid-number.
  "3-large-amounts": sampleBill({
    number: "PA0006",
    date: "2026-12-23",
    customer: suratCustomer,
    lines: [
      { name: "Annual marketing retainer", description: "Jan–Dec 2027", hsnSac: "998361", qty: 12, ratePaise: 7_500_000, gstRate: 18 },
      { name: "Event management", hsnSac: "998596", qty: 1, ratePaise: 99_99_999_00, discountPct: "2.5", gstRate: 18 },
    ],
  }),
  // Many lines → second page.
  "4-many-lines": sampleBill({
    number: "PA0007",
    date: "2026-12-24",
    customer: mumbaiCustomer,
    lines: Array.from({ length: 28 }, (_, i) => ({
      name: `Social media post ${i + 1}`,
      description: i % 3 === 0 ? "Design + caption + scheduling for Instagram and Facebook" : undefined,
      hsnSac: "998361",
      qty: 1,
      ratePaise: 150_000 + i * 2_500,
      gstRate: 18,
    })),
  }),
  "5-cancelled": sampleBill({
    number: "PA0008",
    status: "cancelled",
    date: "2026-12-24",
    customer: suratCustomer,
    cancelReason: "Issued to the wrong customer",
    lines: [{ name: "Logo design", hsnSac: "998391", qty: 1, ratePaise: 800_000, gstRate: 18 }],
  }),
  "6-draft": sampleBill({
    number: null,
    status: "draft",
    date: "2026-12-24",
    customer: suratCustomer,
    lines: [{ name: "Logo design", hsnSac: "998391", qty: 1, ratePaise: 800_000, gstRate: 18 }],
  }),
  // Project Cosmox: no GST anywhere (plain "INVOICE", no GSTIN, HSN, tax columns or breakdown).
  "7-cosmox-no-gst": sampleBill({
    number: "PC0001",
    date: "2026-12-24",
    business: cosmoxSettings,
    customer: mumbaiCustomer,
    roundOff: true,
    lines: [
      { name: "Website design", description: "5-page responsive website", hsnSac: null, qty: 1, ratePaise: 4_500_000, gstRate: 0 },
      { name: "Photo shoot", hsnSac: null, qty: "4.5", unit: "HRS", ratePaise: 250_050, discountPct: 10, gstRate: 0 },
    ],
  }),
};

async function main() {
  const outDir = path.resolve(process.argv[2] ?? "tmp/invoices");
  mkdirSync(outDir, { recursive: true });
  for (const [name, bill] of Object.entries(samples)) {
    const fallback =
      bill.status === "draft" ? { settings: bill.account === "astitva" ? settings : cosmoxSettings, customer: suratCustomer } : undefined;
    const pdf = await renderInvoicePdf(buildInvoiceData(bill, fallback));
    const file = path.join(outDir, `${name}.pdf`);
    writeFileSync(file, pdf);
    console.log(`${file}  (${Math.round(pdf.length / 1024)} KB)`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
