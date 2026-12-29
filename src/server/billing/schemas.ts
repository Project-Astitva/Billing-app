/**
 * What a bill draft looks like when it comes IN to the billing core – from the website form,
 * the Telegram bot or (later) the API. Every caller goes through these same checks.
 *
 * Money is already in paise here (the form converts "₹11,000.50" → 1100050 before calling).
 * Quantities and percentages may be text or numbers; they are checked without float maths and
 * come out as tidy decimal text ("1.500" → "1.5") ready for the Decimal columns.
 */
import { z } from "zod";
import { ACCOUNTS } from "@/lib/billing/accounts";
import { isValidIsoDate } from "@/lib/billing/dates";
import { MAX_PAISE, parseScaled, scaledToDecimalString } from "@/lib/billing/money";
import { isValidStateCode } from "@/lib/billing/states";
import { unitProblem } from "@/lib/billing/units";
import { ValidationError } from "@/server/errors";

/** Decimal text/number with at most `scale` decimals, between min and max (in scaled units). */
export function decimalField(label: string, scale: number, range: { min: number; max: number }) {
  return z.union([z.string(), z.number()]).transform((value, ctx) => {
    let scaled: number;
    try {
      scaled = parseScaled(value, scale, label);
    } catch (error) {
      ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : `${label} is not valid` });
      return z.NEVER;
    }
    if (scaled < range.min || scaled > range.max) {
      const min = scaledToDecimalString(range.min, scale);
      const max = scaledToDecimalString(range.max, scale);
      ctx.addIssue({
        code: "custom",
        message: range.min > 0 ? `${label} must be more than 0 and at most ${max}` : `${label} must be between ${min} and ${max}`,
      });
      return z.NEVER;
    }
    return scaledToDecimalString(scaled, scale);
  });
}

/** Optional text: blank → null. */
export function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .nullish()
    .transform((v) => (v ? v : null));
}

/** NOS, HRS, PCS …: up to 20 characters, with at least one letter. */
export const unitField = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, "Unit is required")
  .max(20, "Unit is too long")
  .refine((v) => unitProblem(v) === null, { message: unitProblem("") ?? "" })
  .default("NOS");

/** HSN/SAC code: optional (empty → null), but if given it must be 4, 6 or 8 digits. */
export const hsnSacField = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null))
  .pipe(z.string().regex(/^(\d{4}|\d{6}|\d{8})$/, "HSN/SAC must be 4, 6 or 8 digits").nullable());

const isoDate = z.string().trim().refine(isValidIsoDate, "Enter a valid date (YYYY-MM-DD)");

export const billLineSchema = z.object({
  /** The item master this line was picked from, if any. Only a link – the values below are what counts. */
  itemId: z.string().trim().min(1).nullish().transform((v) => v ?? null),
  name: z.string().trim().min(1, "Item name is required").max(200, "Item name is too long"),
  description: optionalText(500),
  hsnSac: hsnSacField,
  qty: decimalField("Quantity", 3, { min: 1, max: 999_999_999_999 }),
  unit: unitField,
  ratePaise: z.number().int("Rate must be in whole paise").min(0, "Rate cannot be negative").max(MAX_PAISE, "Rate is too large"),
  discountPct: decimalField("Discount %", 2, { min: 0, max: 10_000 }).default("0"),
  gstRate: decimalField("GST %", 2, { min: 0, max: 10_000 }),
});

export const draftInputSchema = z.object({
  /** Which account the bill is made from (Astitva with GST, Cosmox or Akshar without). */
  account: z.enum(ACCOUNTS, { error: "Choose the account: Project Astitva, Project Cosmox or Project Akshar" }),
  /** Saved customer. May be empty while drafting; required to issue. */
  customerId: z.string().trim().min(1).nullish().transform((v) => v ?? null),
  /** Bill date. Empty → today in India. */
  date: isoDate.nullish().transform((v) => v ?? null),
  dueDate: isoDate.nullish().transform((v) => v ?? null),
  /** 2-digit state code. Empty → the customer's state (or our own state when there's no customer). */
  placeOfSupplyCode: z
    .string()
    .trim()
    .refine(isValidStateCode, "Choose a valid state")
    .nullish()
    .transform((v) => v ?? null),
  /** Empty → worked out from place of supply. Set only to override (e.g. SEZ supplies). Ignored without GST. */
  gstType: z.enum(["intra", "inter"]).nullish().transform((v) => v ?? null),
  reverseCharge: z.boolean().default(false),
  /** Empty → the defaults from Settings are used when the bill is issued. */
  terms: optionalText(2000),
  notes: optionalText(2000),
  lines: z.array(billLineSchema).min(1, "Add at least one line").max(100, "A bill can have at most 100 lines"),
});

export type BillLineInput = z.output<typeof billLineSchema>;
export type DraftInput = z.output<typeof draftInputSchema>;
/** What callers may pass in (before cleaning up). */
export type DraftInputRaw = z.input<typeof draftInputSchema>;

export const cancelReasonSchema = z
  .string()
  .trim()
  .min(3, "Please give a reason for cancelling")
  .max(500, "Reason is too long");

/** Validate, or throw a ValidationError with one message per field ("lines.0.hsnSac" etc.). */
export function parseInput<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;

  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? issue.path.join(".") : "form";
    fieldErrors[key] ??= issue.message;
  }
  const first = result.error.issues[0];
  // "Line 2: HSN/SAC must be 4, 6 or 8 digits" reads better in a chat message than the bare text.
  const prefix = first?.path[0] === "lines" && typeof first.path[1] === "number" ? `Line ${first.path[1] + 1}: ` : "";
  throw new ValidationError(fieldErrors, prefix + (first?.message ?? "Please check the details"));
}
