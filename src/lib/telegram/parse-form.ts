/**
 * The "one field per line" messages the Telegram bot reads (no database here: this only turns
 * text into pieces; the bot looks up the customer and items and saves through the billing core).
 *
 * A bill:                              A new customer (/newcustomer):
 *   Account : Project Cosmox             Name : Riya Desai
 *   Customer : Riya Desai                Address : 12, Station Road
 *   Bill Date : 28/12/2026               City : Bharuch
 *   GST : Same            (or Inter)     State : Gujarat
 *   Place of Supply : Gujarat            PIN Code : 392001
 *   Item Name : Photo shoot              GSTIN :
 *   Quantity : 2                         Phone : 98250 12345
 *   Rate : 2500                          Email :
 *   GST : 18%
 *
 * - Names of fields are forgiving: "Qty", "Place of Suppy", "item" all work. A field left empty
 *   counts as not given.
 * - "GST" means two things, told apart by the value: "Same"/"Inter" is the kind of GST (CGST + SGST
 *   or IGST), "18%" is an item's rate.
 * - More items: repeat Item Name (then its Quantity, Rate, GST) for each one. Item fields written
 *   before the first Item Name apply to every item ("GST : 18%" once at the top).
 */
import type { BillingAccount } from "@/lib/billing/accounts";
import { isValidIsoDate } from "@/lib/billing/dates";
import { rupeesToPaise } from "@/lib/billing/money";
import { findStateCode, INDIAN_STATES } from "@/lib/billing/states";
import { unitProblem } from "@/lib/billing/units";

// ─── Reading "Key : value" lines ───

interface Field {
  /** As typed, e.g. "Place of Suppy". */
  label: string;
  /** Squashed for matching, e.g. "placeofsuppy". */
  key: string;
  value: string;
}

const FIELD_LINE = /^([A-Za-z][A-Za-z0-9 ./()&%_'-]{0,40}?)\s*[:=]\s*(.*)$/;

/** Bullets/numbers in front ("- ", "1. ") and the hints people copy from the template, like "(Same) or (Inter)". */
function cleanValue(value: string): string {
  const v = value.trim().replace(/^\(([^()]*)\)$/, "$1").trim();
  return /^(-+|_+|\.+|na|n\/a|nil|none)$/i.test(v) ? "" : v;
}

/** Every "Key : value" line. A line without a key is added to the field above it (a long address). */
function readFields(text: string): { fields: Field[]; stray: string[] } {
  const fields: Field[] = [];
  const stray: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();
    if (!line) continue;
    const match = FIELD_LINE.exec(line);
    if (match) {
      fields.push({ label: match[1].trim(), key: match[1].toLowerCase().replace(/[^a-z]/g, ""), value: match[2].trim() });
    } else if (fields.length > 0) {
      const last = fields[fields.length - 1];
      last.value = last.value ? `${last.value}, ${line}` : line;
    } else {
      stray.push(line);
    }
  }
  return { fields, stray };
}

/** True when the message is written as "Key : value" lines (rather than "Bill for …"). */
export function looksLikeFields(text: string): boolean {
  const { fields } = readFields(text);
  return fields.some((f) => billFieldOf(f.key) !== null || customerFieldOf(f.key) !== null);
}

// ─── Values ───

const MULTIPLIER: Record<string, number> = { k: 1_000, thousand: 1_000, l: 100_000, lakh: 100_000, lakhs: 100_000, lac: 100_000, lacs: 100_000 };

/** "2500", "2,500", "₹2,500.50", "Rs. 2500/-", "10k", "1.5 lakh" → paise. null if it isn't an amount. */
export function parseRupees(text: string): number | null {
  const t = text
    .trim()
    .replace(/^(?:₹|rs\.?|inr)\s*/i, "")
    .replace(/\s*\/-\s*$/, "")
    .replace(/\s*(?:₹|rs\.?|inr|rupees?)\s*$/i, "");
  const m = /^((?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?)\s*(k|thousand|lakhs?|lacs?|l)?$/i.exec(t);
  if (!m) return null;
  try {
    const paise = rupeesToPaise(m[1].replace(/,/g, ""));
    return m[2] ? paise * MULTIPLIER[m[2].toLowerCase()] : paise;
  } catch {
    return null;
  }
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A date the Indian way → "YYYY-MM-DD": 28/12/2026, 28-12-26, 28.12.2026, 28 Dec 2026,
 * 28 December, 2026-12-28, today, yesterday. null if it isn't a real date.
 */
export function parseDateText(text: string, today: string): string | null {
  const t = text.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/, "$1");
  const shift = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  if (t === "today") return today;
  if (t === "yesterday") return shift(-1);

  const year = (y: string | undefined) => (y === undefined ? Number(today.slice(0, 4)) : y.length === 2 ? 2000 + Number(y) : Number(y));
  let y: number, m: number, d: number;
  let match: RegExpExecArray | null;
  if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})$/.exec(t))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), year(match[3])];
  } else if ((match = /^(\d{1,2})[\s\-/]*([a-z]{3,9})\.?,?[\s\-/]*(\d{4}|\d{2})?$/.exec(t))) {
    const month = MONTHS.findIndex((name) => match![2].startsWith(name));
    if (month < 0) return null;
    [d, m, y] = [Number(match[1]), month + 1, year(match[3])];
  } else {
    return null;
  }
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isValidIsoDate(iso) ? iso : null;
}

// ─── A bill ───

export interface FormItem {
  name?: string;
  /** Decimal text, e.g. "2" or "1.5". */
  qty?: string;
  unit?: string;
  ratePaise?: number;
  /** "18"; "0" for no GST. */
  gstRate?: string;
  hsnSac?: string;
  discountPct?: string;
}

export interface BillForm {
  account?: BillingAccount;
  customer?: string;
  /** "YYYY-MM-DD" */
  date?: string;
  dueDate?: string;
  gstType?: "intra" | "inter";
  placeOfSupplyCode?: string;
  notes?: string;
  /** Item fields written before the first Item Name (they apply to every item). */
  defaults: FormItem;
  /** One per Item Name, with the defaults already filled in. */
  items: FormItem[];
}

export type BillFormResult = { ok: true; form: BillForm } | { ok: false; errors: string[] };

type BillField =
  | "account" | "customer" | "date" | "dueDate" | "gst" | "placeOfSupply" | "notes"
  | "name" | "qty" | "unit" | "rate" | "hsnSac" | "discount";

function billFieldOf(key: string): BillField | null {
  if (/^(account|project|firm|company|accountname|from)$/.test(key)) return "account";
  if (/^(customer|customername|party|partyname|client|clientname|billto|to)$/.test(key)) return "customer";
  if (/^(billdate|date|invoicedate|dated)$/.test(key)) return "date";
  if (/^(duedate|due|paybefore)$/.test(key)) return "dueDate";
  if (/^(gst|gsttype|gstrate|gstpercent|tax|taxtype|taxrate|supply|supplytype|igst|cgst)$/.test(key)) return "gst";
  if (/^(placeofsup\w*|pos|supplystate|state)$/.test(key)) return "placeOfSupply";
  if (/^(notes?|remarks?)$/.test(key)) return "notes";
  if (/^(itemname|item|items|itemdescription|product|productname|service|servicename|particulars?|work)$/.test(key)) return "name";
  if (/^(quantity|qty|qnty|nos|no)$/.test(key)) return "qty";
  if (/^(unit|units|uom)$/.test(key)) return "unit";
  if (/^(rate|price|amount|rateperunit|unitprice|cost|charges?)$/.test(key)) return "rate";
  if (/^(hsn|sac|hsnsac|hsncode|saccode|hsnsaccode)$/.test(key)) return "hsnSac";
  if (/^(discount|disc|discountpercent)$/.test(key)) return "discount";
  return null;
}

const LABEL: Record<keyof FormItem, string> = {
  name: "Item Name",
  qty: "Quantity",
  unit: "Unit",
  ratePaise: "Rate",
  gstRate: "GST %",
  hsnSac: "HSN",
  discountPct: "Discount",
};

function accountOf(value: string): BillingAccount | null {
  const v = value.toLowerCase();
  if (/astitva/.test(v)) return "astitva";
  if (/cosmox/.test(v)) return "cosmox";
  if (/akshar/.test(v)) return "akshar";
  return null;
}

/** "Same"/"Inter" → the kind of GST; "18%"/"18"/"no GST" → a rate. Both may be in one value ("18% IGST"). */
function gstValueOf(value: string): { type?: "intra" | "inter"; rate?: string } | null {
  const v = value.toLowerCase().trim();
  const out: { type?: "intra" | "inter"; rate?: string } = {};
  const inter = /\b(inter|interstate|igst|other\s*state|outside|out\s*of\s*state)\b|inter-?state/.test(v);
  const intra = /\b(same|intra|intrastate|local|cgst|sgst|within)\b|intra-?state|same\s*state/.test(v);
  if (inter && intra) return null; // "Same or Inter", copied from the form
  if (inter) out.type = "inter";
  else if (intra) out.type = "intra";

  const percent = /(\d{1,3}(?:\.\d{1,2})?)\s*%/.exec(v) ?? /^(\d{1,3}(?:\.\d{1,2})?)$/.exec(v);
  if (percent) out.rate = String(Number(percent[1]));
  else if (/\b(no|without|nil|zero|exempt)\b/.test(v)) out.rate = "0";

  return out.type || out.rate !== undefined ? out : null;
}

export function parseBillForm(text: string, today: string): BillFormResult {
  const { fields, stray } = readFields(text);
  const errors: string[] = stray.map((line) => `I don't understand "${line}". Write each detail as "Name : value".`);
  const form: BillForm = { defaults: {}, items: [] };
  let current: FormItem = form.defaults;
  const seen = new Set<string>();

  const once = (what: string, label: string) => {
    if (seen.has(what)) {
      errors.push(`${label} is written twice.`);
      return false;
    }
    seen.add(what);
    return true;
  };
  const setItem = <K extends keyof FormItem>(key: K, value: FormItem[K]) => {
    if (current[key] !== undefined) {
      errors.push(
        current === form.defaults
          ? `${LABEL[key]} is written twice before the first Item Name.`
          : `${LABEL[key]} is written twice for "${current.name}". Start every item with its own Item Name.`,
      );
      return;
    }
    current[key] = value;
  };

  for (const field of fields) {
    const kind = billFieldOf(field.key);
    const value = cleanValue(field.value);
    if (!kind) {
      errors.push(`I don't know the field "${field.label}".`);
      continue;
    }
    if (kind === "name") {
      if (!value) continue;
      if (value.length > 200) errors.push(`The item name "${value.slice(0, 30)}…" is too long.`);
      current = { name: value.replace(/\s+/g, " ") };
      form.items.push(current);
      continue;
    }
    if (!value) continue;

    switch (kind) {
      case "account": {
        const account = accountOf(value);
        if (!account) errors.push(`Account: "${value}" isn't one of ours. Write Project Astitva, Project Cosmox or Project Akshar.`);
        else if (once("account", "Account")) form.account = account;
        break;
      }
      case "customer":
        if (once("customer", "Customer")) form.customer = value.replace(/\s+/g, " ");
        break;
      case "date":
      case "dueDate": {
        const label = kind === "date" ? "Bill Date" : "Due Date";
        const iso = parseDateText(value, today);
        if (!iso) errors.push(`${label}: "${value}" isn't a date I understand. Write it like 28/12/2026.`);
        else if (kind === "date" && iso > today) errors.push(`Bill Date can't be in the future (${value}).`);
        else if (once(kind, label)) form[kind] = iso;
        break;
      }
      case "gst": {
        const gst = gstValueOf(value);
        if (!gst) {
          errors.push(`GST: "${value}" – write Same or Inter for the kind of GST, or a rate like 18%.`);
          break;
        }
        if (gst.type && once("gstType", "GST Same/Inter")) form.gstType = gst.type;
        if (gst.rate !== undefined) {
          if (Number(gst.rate) > 100) errors.push(`GST ${gst.rate}% is more than 100%.`);
          else setItem("gstRate", gst.rate);
        }
        break;
      }
      case "placeOfSupply": {
        const code = findStateCode(value);
        if (!code) errors.push(`Place of Supply: I don't know the state "${value}". Write its full name, e.g. Gujarat.`);
        else if (once("placeOfSupply", "Place of Supply")) form.placeOfSupplyCode = code;
        break;
      }
      case "notes":
        if (once("notes", "Notes")) form.notes = value.slice(0, 2000);
        break;
      case "qty": {
        const m = /^(\d+(?:\.\d{1,3})?)\s*([A-Za-z]{1,20})?$/.exec(value.replace(/,/g, ""));
        if (!m || Number(m[1]) <= 0) {
          errors.push(`Quantity: "${value}" should be a number, like 2 or 1.5.`);
          break;
        }
        setItem("qty", String(Number(m[1])));
        if (m[2] && !/^(nos?|pcs?)$/i.test(m[2])) setItem("unit", m[2].toUpperCase());
        break;
      }
      case "unit": {
        const problem = unitProblem(value);
        if (problem) errors.push(`Unit "${value}": ${problem}.`);
        else setItem("unit", value.toUpperCase().slice(0, 20));
        break;
      }
      case "rate": {
        const paise = parseRupees(value);
        if (paise === null) errors.push(`Rate: "${value}" isn't an amount I understand. Write it like 2500 or 2,500.`);
        else setItem("ratePaise", paise);
        break;
      }
      case "hsnSac":
        if (!/^(\d{4}|\d{6}|\d{8})$/.test(value.replace(/\s/g, ""))) errors.push(`HSN "${value}" should be 4, 6 or 8 digits.`);
        else setItem("hsnSac", value.replace(/\s/g, ""));
        break;
      case "discount": {
        const m = /^(\d{1,3}(?:\.\d{1,2})?)\s*%?$/.exec(value);
        if (!m || Number(m[1]) > 100) errors.push(`Discount: "${value}" should be a percent, like 10%.`);
        else setItem("discountPct", String(Number(m[1])));
        break;
      }
    }
  }

  if (fields.some((f) => billFieldOf(f.key) === null)) {
    errors.push("The fields I know: Account, Customer, Bill Date, GST, Place of Supply, Item Name, Quantity, Rate, HSN, Unit, Discount, Notes.");
  }
  if (errors.length) return { ok: false, errors };
  form.items = form.items.map((item) => ({ ...form.defaults, ...item }));
  return { ok: true, form };
}

/** What a NEW bill still needs before it can be saved (customer and items are checked against the database later). */
export function missingForNewBill(form: BillForm): string[] {
  const missing: string[] = [];
  if (!form.account) missing.push("Account – Project Astitva, Project Cosmox or Project Akshar");
  if (!form.customer) missing.push("Customer – the customer's name");
  if (form.items.length === 0) missing.push("Item Name – what the bill is for (then its Quantity and Rate)");
  return missing;
}

// ─── A new customer ───

export interface CustomerForm {
  name: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  stateCode: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
}

export type CustomerFormResult = { ok: true; customer: CustomerForm } | { ok: false; errors: string[] };

type CustomerField = keyof CustomerForm;

function customerFieldOf(key: string): CustomerField | null {
  if (/^(name|customer|customername|party|partyname|client|clientname|businessname|company|firm)$/.test(key)) return "name";
  if (/^(gstin|gst|gstno|gstnumber|gstinno|gstinnumber)$/.test(key)) return "gstin";
  if (/^(address|addr|addressline|fulladdress)$/.test(key)) return "address";
  if (/^(city|town|village|district)$/.test(key)) return "city";
  if (/^(state|statename)$/.test(key)) return "stateCode";
  if (/^(pin|pincode|pinno|zip|zipcode|postalcode|postcode)$/.test(key)) return "pincode";
  if (/^(phone|mobile|mobileno|mobilenumber|phoneno|phonenumber|contact|contactno|whatsapp|mob|ph)$/.test(key)) return "phone";
  if (/^(email|mail|emailid|emailaddress)$/.test(key)) return "email";
  return null;
}

/** True when the fields are a customer's (Name, Address…) and none of them are a bill's. */
export function looksLikeCustomer(text: string): boolean {
  const { fields } = readFields(text);
  const billOnly = fields.some((f) => {
    const kind = billFieldOf(f.key);
    return kind !== null && kind !== "customer" && kind !== "gst" && kind !== "placeOfSupply" && customerFieldOf(f.key) === null;
  });
  // "Customer : X" alone is half a bill, not a new customer: it takes an Address or a "Name" field.
  return !billOnly && fields.some((f) => customerFieldOf(f.key) === "address" || (customerFieldOf(f.key) === "name" && f.key !== "customer"));
}

export function parseCustomerForm(text: string): CustomerFormResult {
  const { fields, stray } = readFields(text);
  const errors: string[] = stray.map((line) => `I don't understand "${line}". Write each detail as "Name : value".`);
  const out: CustomerForm = { name: null, gstin: null, address: null, city: null, stateCode: null, pincode: null, phone: null, email: null };
  let stateText: string | null = null;

  for (const field of fields) {
    const kind = customerFieldOf(field.key);
    const value = cleanValue(field.value);
    if (!kind) {
      errors.push(`I don't know the field "${field.label}".`);
      continue;
    }
    if (!value) continue;
    if (kind !== "address" && out[kind] !== null) {
      errors.push(`${field.label} is written twice.`);
      continue;
    }
    if (kind === "stateCode") {
      stateText = value;
      const code = findStateCode(value);
      if (code) out.stateCode = code;
      else errors.push(`State: I don't know "${value}". Write its full name, e.g. Gujarat.`);
    } else if (kind === "gstin") {
      out.gstin = value.replace(/\s/g, "").toUpperCase();
    } else if (kind === "pincode") {
      out.pincode = value.replace(/\s/g, "");
    } else if (kind === "address") {
      out.address = out.address ? `${out.address}, ${value}` : value;
    } else {
      out[kind] = value.replace(/\s+/g, " ");
    }
  }

  // No state written, but a GSTIN: its first 2 digits are the state.
  if (!out.stateCode && !stateText && out.gstin) {
    const code = out.gstin.slice(0, 2);
    if (INDIAN_STATES.some((s) => s.code === code)) out.stateCode = code;
  }

  if (fields.some((f) => customerFieldOf(f.key) === null)) {
    errors.push("The fields I know: Name, Address, City, State, PIN Code, GSTIN, Phone, Email.");
  }
  if (!out.name) errors.push("Name is needed – the customer's name as it should be printed on bills.");
  if (!out.address) errors.push("Address is needed.");
  if (!out.stateCode && !stateText) errors.push("State is needed, e.g. Gujarat.");
  return errors.length ? { ok: false, errors } : { ok: true, customer: out };
}

// ─── What the bot sends as templates ───

export const BILL_TEMPLATE = [
  "Account : ",
  "Customer : ",
  "Bill Date : ",
  "GST : Same",
  "Place of Supply : ",
  "Item Name : ",
  "Quantity : 1",
  "Rate : ",
  "GST : 18%",
].join("\n");

export const BILL_FORM_HELP = [
  "Needed: Account, Customer, Item Name and Rate.",
  "Left empty: Bill Date is today, Quantity is 1, GST Same/Inter and Place of Supply follow the customer's state.",
  "Project Astitva bills also need GST % for each item. Project Cosmox and Project Akshar have no GST, so GST lines are ignored.",
  "A saved item needs only its Item Name: its rate and GST come from Items.",
  "More items: repeat Item Name, Quantity, Rate and GST for each one.",
  "Also possible: HSN (998361 if left out), Unit, Discount, Due Date, Notes.",
].join("\n");

export const CUSTOMER_TEMPLATE = [
  "/newcustomer",
  "Name : ",
  "Address : ",
  "City : ",
  "State : Gujarat",
  "PIN Code : ",
  "GSTIN : ",
  "Phone : ",
  "Email : ",
].join("\n");

export const CUSTOMER_FORM_HELP =
  "Needed: Name, Address and State (a GSTIN gives the state too). City, PIN Code, GSTIN, Phone and Email are optional.";
