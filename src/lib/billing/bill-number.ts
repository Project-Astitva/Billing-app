/**
 * Bill numbers (PLAN.md §5). Each account has its own series and prefix
 * (Astitva PA0001…, Cosmox PC0001…, Akshar PAX0001…; see accounts.ts).
 *
 *   No yearly reset (default):   prefix + zero-padded number           → "PA0001"
 *   Reset each financial year:   prefix / short year / padded number   → "PA/26-27/0001"
 *
 * The year is part of the number when numbering resets, otherwise "PA0001" would exist once per year
 * and two bills would share a number. GST rules: at most 16 characters, only letters, digits,
 * "-" and "/".
 *
 * This file only FORMATS numbers. Handing out the next number safely happens in the database
 * (src/server/billing/issue.ts).
 */

import type { BillingAccount } from "./accounts";

export const MAX_BILL_NUMBER_LENGTH = 16;
const ALLOWED_CHARACTERS = /^[A-Za-z0-9/-]+$/;

/**
 * Which bill_counters row a bill takes its number from: one series per account,
 * e.g. "astitva", or "astitva:2026-27" when numbering restarts every financial year.
 */
export function counterKeyFor(account: BillingAccount, resetEachFinancialYear: boolean, financialYear: string): string {
  return resetEachFinancialYear ? `${account}:${financialYear}` : account;
}

/**
 * True when two prefixes could make the same bill number, e.g. "PA" and "PA" (same series),
 * or "PA" and "PA0" ("PA" + "00012" = "PA0" + "0012"). Letters after the shorter prefix,
 * as in "PA" and "PAX", keep them apart: "PAX0001" can never come from "PA".
 */
export function prefixesClash(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a.toUpperCase(), b.toUpperCase()] : [b.toUpperCase(), a.toUpperCase()];
  return long.startsWith(short) && /^[0-9]*$/.test(long.slice(short.length));
}

export function formatBillNumber(options: {
  prefix: string;
  digits: number;
  sequence: number;
  /** e.g. "2026-27" when numbering resets each financial year; null/undefined otherwise. */
  financialYear?: string | null;
}): string {
  const { prefix, digits, sequence, financialYear } = options;
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new RangeError(`Bad bill sequence ${sequence}`);

  const padded = String(sequence).padStart(digits, "0");
  const number = financialYear ? `${prefix}/${financialYear.slice(2)}/${padded}` : `${prefix}${padded}`;

  if (number.length > MAX_BILL_NUMBER_LENGTH) {
    throw new RangeError(
      `Bill number "${number}" is longer than ${MAX_BILL_NUMBER_LENGTH} characters. Use a shorter prefix or fewer digits in Settings.`,
    );
  }
  if (!ALLOWED_CHARACTERS.test(number)) {
    throw new RangeError(`Bill number "${number}" may only contain letters, digits, "-" and "/". Check the prefix in Settings.`);
  }
  return number;
}
