/**
 * Reading a bill request typed in Telegram (PLAN.md §11, "fixed format first"). No database here:
 * this only turns the text into pieces; the bot then looks up the customer and items.
 *
 *   Bill for Shah Traders, website design, 10000 + 18% GST
 *   Cosmox bill for Riya Desai, photo shoot, 2 x 2500
 *   Bill for Shah Traders
 *   Website design, 10,000 + 18% GST
 *   Logo design 5k + 18%
 *   Hosting                       ← a saved item: its own rate and GST are used
 *
 * - First line: "[Astitva|Cosmox|Akshar] bill for <customer>", optionally followed by the first
 *   item after a comma. Every further line is one more item.
 * - An item: "<name>, [<qty> x] <amount> [+ <gst>% GST | no GST]". Commas are optional.
 * - Amounts: 10000, 10,000, ₹10,000.50, Rs 10000, 10k, 1.5 lakh. They are BEFORE GST.
 */
import type { BillingAccount } from "@/lib/billing/accounts";
import { rupeesToPaise } from "@/lib/billing/money";

export interface ParsedLine {
  /** What was typed for the item, e.g. "website design". */
  name: string;
  /** Decimal text, "1" when not given. */
  qty: string;
  /** null → take the saved item's rate. */
  ratePaise: number | null;
  /** "18", "0" (no GST), or null → take the saved item's rate. */
  gstRate: string | null;
}

export interface ParsedBill {
  account: BillingAccount;
  customer: string;
  lines: ParsedLine[];
}

export type ParseResult = { ok: true; bill: ParsedBill } | { ok: false; error: string };

export const BILL_FORMAT_HELP = [
  "Send a bill like this:",
  "Bill for Shah Traders, website design, 10000 + 18% GST",
  "",
  "More items: one per line under the first.",
  "Other accounts: start with Cosmox or Akshar, e.g. Cosmox bill for Riya Desai, photo shoot, 2 x 2500",
  "Amounts are before GST: 10000, 10,000, 10k or 1.5 lakh. A saved item needs no amount.",
].join("\n");

const FIRST_LINE = /^(?:(?:project\s+)?(astitva|cosmox|akshar)\s*[:\-]?\s+)?bill\s+(?:for|to)\s*:?\s+(.+)$/i;

/** Split on commas, but not the ones inside numbers like 1,00,000. */
function splitOnCommas(text: string): string[] {
  return text
    .split(/(?<!\d),|,(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const GST_PERCENT = /[\s,]*(?:\+|plus|with|@)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*%\s*(?:gst|igst)?\s*$/i;
const NO_GST = /[\s,]*(?:\+\s*)?(?:no|without|nil|zero)\s+gst\s*$/i;
const AMOUNT =
  /(?:^|[\s,])(?:(\d+(?:\.\d{1,3})?)\s*[x*×]\s*)?(?:₹|rs\.?|inr)?\s*((?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?)\s*(k|thousand|lakhs?|lacs?|l)?\s*$/i;

const MULTIPLIER: Record<string, number> = { k: 1_000, thousand: 1_000, l: 100_000, lakh: 100_000, lakhs: 100_000, lac: 100_000, lacs: 100_000 };

/** One item line → its parts, or a message saying what's wrong. */
export function parseLine(raw: string): ParsedLine | string {
  let text = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();

  let gstRate: string | null = null;
  const gst = GST_PERCENT.exec(text);
  if (gst) {
    gstRate = gst[1];
    text = text.slice(0, gst.index);
  } else {
    const none = NO_GST.exec(text);
    if (none) {
      gstRate = "0";
      text = text.slice(0, none.index);
    }
  }

  let qty = "1";
  let ratePaise: number | null = null;
  const amount = AMOUNT.exec(text);
  if (amount) {
    try {
      const unit = amount[3]?.toLowerCase();
      ratePaise = rupeesToPaise(amount[2].replace(/,/g, "")) * (unit ? MULTIPLIER[unit] : 1);
    } catch {
      return `"${amount[2]}" is not an amount I understand`;
    }
    if (amount[1]) qty = amount[1];
    text = text.slice(0, amount.index);
  } else if (gstRate !== null) {
    return `I see the GST but no amount in "${raw.trim()}"`;
  }

  const name = text.replace(/[\s,:;\-–]+$/, "").replace(/\s+/g, " ").trim();
  if (!name) return `What is "${raw.trim()}" for? Start with the item name, e.g. "website design, 10000"`;
  if (name.length > 200) return "The item name is too long";
  return { name, qty, ratePaise, gstRate };
}

export function parseBillMessage(message: string): ParseResult {
  const rows = message
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  const first = FIRST_LINE.exec(rows[0] ?? "");
  if (!first) return { ok: false, error: BILL_FORMAT_HELP };

  const account = (first[1]?.toLowerCase() ?? "astitva") as BillingAccount;
  const [customer, ...firstItem] = splitOnCommas(first[2]);
  if (!customer) return { ok: false, error: "Who is the bill for? e.g. Bill for Shah Traders, website design, 10000" };

  const itemTexts = [...(firstItem.length ? [firstItem.join(", ")] : []), ...rows.slice(1)];
  if (itemTexts.length === 0) {
    return { ok: false, error: `What is the bill for? e.g. Bill for ${customer}, website design, 10000 + 18% GST` };
  }
  if (itemTexts.length > 100) return { ok: false, error: "A bill can have at most 100 items" };

  const lines: ParsedLine[] = [];
  for (const [i, text] of itemTexts.entries()) {
    const line = parseLine(text);
    if (typeof line === "string") return { ok: false, error: itemTexts.length > 1 ? `Item ${i + 1}: ${line}` : line };
    lines.push(line);
  }
  return { ok: true, bill: { account, customer, lines } };
}
