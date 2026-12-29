import { describe, expect, it } from "vitest";
import { gstinCheckChar } from "@/lib/billing/gstin";
import { parseCustomerText } from "./customer-ocr";

const gstinFor = (state: string, pan = "AAAAA1111A") => `${state}${pan}1Z` + gstinCheckChar(`${state}${pan}1Z`);
const SHAH = gstinFor("24");

describe("parseCustomerText", () => {
  it("reads a GST portal 'Search Taxpayer' screenshot", () => {
    const text = `
Search Taxpayer
GSTIN/UIN of the Taxpayer : ${SHAH}
Legal Name of Business  RAJESH KUMAR SHAH
Trade Name  SHAH TRADERS
Effective Date of registration  01/07/2017
Constitution of Business  Proprietorship
GSTIN / UIN Status  Active
State Jurisdiction  State - Gujarat, Division - Surat
Principal Place of Business  12, STATION ROAD, NEAR CLOCK TOWER, SURAT, Surat, Gujarat, 395003`;
    const { values, warnings } = parseCustomerText(text);
    expect(values).toEqual({
      name: "SHAH TRADERS",
      gstin: SHAH,
      address: "12, STATION ROAD, NEAR CLOCK TOWER",
      city: "Surat",
      stateCode: "24",
      pincode: "395003",
      phone: "",
      email: "",
    });
    expect(warnings).toEqual([expect.stringMatching(/legal name is "RAJESH KUMAR SHAH"/)]);
  });

  it("reads a visiting card: numbers and address, but leaves an unlabelled name for the person", () => {
    const text = `SHAH TRADERS
Rajesh Shah
Mob: +91 98250 12345
Email: Info@ShahTraders.in
GSTIN: ${SHAH}
Shop 4, Rajhans Complex, Ring Road,
Surat - 395002, Gujarat`;
    const { values, found } = parseCustomerText(text);
    expect(values).toEqual({
      name: "",
      gstin: SHAH,
      address: "Shop 4, Rajhans Complex, Ring Road",
      city: "Surat",
      stateCode: "24",
      pincode: "395002",
      phone: "98250 12345",
      email: "info@shahtraders.in",
    });
    expect(found).toBe(7);
  });

  it("uses an 'M/s.' line as the name", () => {
    expect(parseCustomerText("To,\nM/s. Patel Enterprises\nBharuch").values.name).toBe("Patel Enterprises");
  });

  it("fixes common OCR mix-ups in a GSTIN (A for 4, I for 1, O for 0, S for 5, spaces)", () => {
    const misread = SHAH.replace(/^24/, "2A").replace("1111", "1I11").replace(/(.{5})/, "$1 ");
    const first = parseCustomerText(`GSTIN : ${misread}`);
    expect(first.values.gstin).toBe(SHAH);
    expect(first.warnings).toEqual([]);

    const uttarakhand = gstinFor("05", "ABCDE1234F");
    expect(parseCustomerText(`GST No. ${uttarakhand.replace(/^05/, "OS")}`).values).toMatchObject({ gstin: uttarakhand, stateCode: "05" });
  });

  it("copes with what real OCR produced: one extra character, and Z read as 7", () => {
    // Text tesseract.js gave for the test screenshots (GSTIN 24AAAAA1111A1Z2)
    expect(parseCustomerText("GSTIN/UIN of the Taxpayer  24AAAAA1T111A1Z2").values.gstin).toBe(SHAH);
    expect(parseCustomerText("GSTIN: 24AAAAA1111A172").values.gstin).toBe(SHAH);
  });

  it("doesn't turn ordinary words into a GSTIN", () => {
    const { values } = parseCustomerText("Thank you for your business with SHAH TRADERS PVT LTD SURAT GUJARAT INDIA");
    expect(values.gstin).toBe("");
  });

  it("keeps a GSTIN with a wrong check digit, with a warning, and doesn't take its state", () => {
    const wrong = SHAH.slice(0, 14) + (SHAH[14] === "A" ? "B" : "A");
    const { values, warnings } = parseCustomerText(`GSTIN: ${wrong}\nAddress: 5, MG Road, Pune, Maharashtra 411001`);
    expect(values.gstin).toBe(wrong);
    expect(values.stateCode).toBe("27");
    expect(warnings).toEqual([expect.stringMatching(/doesn't pass the GSTIN check/)]);
  });

  it("sets the state from the GSTIN and warns when the address says another state", () => {
    const { values, warnings } = parseCustomerText(`GSTIN ${gstinFor("27")}\nAddress: 3, Ring Road, Surat, Gujarat - 395002`);
    expect(values.stateCode).toBe("27");
    expect(values.city).toBe("Surat");
    expect(warnings).toEqual([expect.stringMatching(/Gujarat.*Maharashtra/)]);
  });

  it("doesn't take a phone number or a date for the PIN code", () => {
    const { values } = parseCustomerText("Call 98250 12345 on 01/07/2017\nB-12, Shrinathji Society, Zadeshwar\nBharuch 392011");
    expect(values).toMatchObject({ phone: "98250 12345", pincode: "392011", city: "Bharuch", stateCode: null });
    expect(values.address).toBe("B-12, Shrinathji Society, Zadeshwar");
  });

  it("finds nothing in a plain chat message, and invents nothing", () => {
    const { values, found } = parseCustomerText("Hi, please send the bill today. Thanks!\n10:42 PM");
    expect(found).toBe(0);
    expect(values.stateCode).toBeNull();
  });

  it("reads labelled city, state and PIN lines, and a landline when there is no mobile", () => {
    const { values } = parseCustomerText(
      "Name: Mumbai Media House\nAddress: 3rd Floor, Kamala Mills\nLower Parel\nCity: MUMBAI\nState: Maharashtra\nPin Code: 400 013\nTel: 022 49702210",
    );
    expect(values).toEqual({
      name: "Mumbai Media House",
      gstin: "",
      address: "3rd Floor, Kamala Mills, Lower Parel",
      city: "Mumbai",
      stateCode: "27",
      pincode: "400013",
      phone: "022 49702210",
      email: "",
    });
  });
});
