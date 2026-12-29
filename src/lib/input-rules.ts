/**
 * What each kind of form field accepts. Used in the browser while typing (see RuleInput), so a
 * phone field only takes digits, a GSTIN field only capital letters and digits, and so on. The
 * server checks the same things again (src/server/** /schemas.ts), because a browser can be bypassed.
 *
 * Each rule has:
 *   clean – removes what the field can't contain, as the person types or pastes
 *   check – what is still wrong once they leave the field (null = fine). Empty fields are skipped:
 *           whether a field must be filled in is the form's `required`, not the rule's.
 */
import { passwordProblem } from "@/lib/auth/password-rules";
import { usernameProblem } from "@/lib/auth/username";
import { MAX_PAISE } from "@/lib/billing/money";
import { gstinMessage } from "@/lib/billing/gstin";
import { unitProblem } from "@/lib/billing/units";

export interface InputRule {
  clean: (raw: string) => string;
  check?: (value: string) => string | null;
  /** Which keyboard phones show. */
  inputMode?: "numeric" | "decimal" | "email" | "tel" | "text";
  maxLength?: number;
}

const digits = (raw: string, max: number) => raw.replace(/\D/g, "").slice(0, max);

/** Digits and one decimal point, at most `intDigits` before it and `decimals` after it. Commas are dropped. */
export function cleanDecimal(raw: string, intDigits: number, decimals: number): string {
  const text = raw.replace(/[^\d.]/g, "");
  const dot = text.indexOf(".");
  const whole = (dot === -1 ? text : text.slice(0, dot)).slice(0, intDigits);
  if (dot === -1 || decimals === 0) return whole;
  return `${whole}.${text.slice(dot + 1).replace(/\./g, "").slice(0, decimals)}`;
}

const NUMBER = /^\d+(\.\d+)?$/;

/**
 * An Indian phone number as its 10 digits: spaces and dashes go, and so does a +91 / 91 or a
 * leading 0 in front of the 10 digits. "+91 98250 12345" → "9825012345", "022 4970 2210" → "2249702210".
 */
export function normalizePhone(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  return d;
}

/** "9825012345" → "98250 12345" for showing; anything else is shown as it is. */
export function formatPhone(phone: string): string {
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

/** Letters (any language), spaces and the punctuation names use. No digits. */
const words = (max: number): InputRule => ({
  clean: (raw) => raw.replace(/[^\p{L}\p{M}\s.'&()/-]/gu, "").slice(0, max),
  maxLength: max,
});

const percent = (label: string): InputRule => ({
  clean: (raw) => cleanDecimal(raw, 3, 2),
  check: (v) => (!NUMBER.test(v) || Number(v) > 100 ? `${label} must be a number from 0 to 100` : null),
  inputMode: "decimal",
  maxLength: 6,
});

export const INPUT_RULES = {
  /** 10-digit mobile (or landline with its STD code). */
  phone: {
    clean: (raw) => normalizePhone(raw).slice(0, 10),
    check: (v) => (/^\d{10}$/.test(v) ? null : "Mobile number must be 10 digits"),
    inputMode: "tel",
    maxLength: 15, // room for a pasted "+91 98250 12345" before it is cleaned
  },
  pincode: {
    clean: (raw) => digits(raw, 6),
    check: (v) => (/^[1-9]\d{5}$/.test(v) ? null : "PIN code must be 6 digits"),
    inputMode: "numeric",
    maxLength: 6,
  },
  gstin: {
    clean: (raw) => raw.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 15),
    check: gstinMessage,
    maxLength: 15,
  },
  ifsc: {
    clean: (raw) => raw.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 11),
    check: (v) => (/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v) ? null : "IFSC looks wrong (e.g. HDFC0001234)"),
    maxLength: 11,
  },
  bankAccount: {
    clean: (raw) => digits(raw, 20),
    check: (v) => (/^\d{6,20}$/.test(v) ? null : "Account number must be 6–20 digits"),
    inputMode: "numeric",
    maxLength: 20,
  },
  hsnSac: {
    clean: (raw) => digits(raw, 8),
    check: (v) => (/^(\d{4}|\d{6}|\d{8})$/.test(v) ? null : "HSN/SAC must be 4, 6 or 8 digits"),
    inputMode: "numeric",
    maxLength: 8,
  },
  /** Rupees with up to 2 decimals, e.g. 11000.50. The biggest amount the app can store is ₹2,14,74,836.47. */
  money: {
    clean: (raw) => cleanDecimal(raw, 8, 2),
    check: (v) => {
      if (!NUMBER.test(v)) return "Enter an amount like 11000 or 11000.50";
      return Math.round(Number(v) * 100) > MAX_PAISE ? "Amount is too large" : null;
    },
    inputMode: "decimal",
    maxLength: 11,
  },
  /** Quantity with up to 3 decimals, more than 0. */
  qty: {
    clean: (raw) => cleanDecimal(raw, 9, 3),
    check: (v) => (NUMBER.test(v) && Number(v) > 0 ? null : "Quantity must be more than 0"),
    inputMode: "decimal",
    maxLength: 13,
  },
  gstRate: percent("GST %"),
  discount: percent("Discount %"),
  /** NOS, HRS, KG, SQ.FT … */
  unit: {
    clean: (raw) => raw.toUpperCase().replace(/[^A-Z0-9./ -]/g, "").slice(0, 20),
    check: unitProblem,
    maxLength: 20,
  },
  email: {
    clean: (raw) => raw.replace(/\s/g, "").slice(0, 200),
    check: (v) => (/^[^@]+@[^@]+\.[^@.]{2,}$/.test(v) ? null : "Email looks wrong (e.g. name@example.com)"),
    inputMode: "email",
    maxLength: 200,
  },
  username: {
    clean: (raw) => raw.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 32),
    check: usernameProblem,
    maxLength: 32,
  },
  /** Telegram's numeric user id. */
  telegramId: {
    clean: (raw) => digits(raw, 20),
    inputMode: "numeric",
    maxLength: 20,
  },
  /** Bill number prefix: letters, digits, - and /. */
  invoicePrefix: {
    clean: (raw) => raw.toUpperCase().replace(/[^A-Z0-9/-]/g, "").slice(0, 10),
    maxLength: 10,
  },
  newPassword: {
    clean: (raw) => raw,
    check: passwordProblem,
  },
  personName: words(100),
  city: words(100),
  bankName: words(100),
} satisfies Record<string, InputRule>;

export type InputRuleName = keyof typeof INPUT_RULES;
