import { z } from "zod";
import { isValidStateCode } from "./states";

/**
 * GSTIN = 15 characters:
 *   2 digits state code | 10-char PAN | 1 entity number | "Z" | 1 check character
 *   e.g. 24 DBXPB9325J 1 Z 7
 */
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The official check character (15th) computed from the first 14 characters. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export type GstinProblem = "length" | "format" | "state_code" | "checksum";

/** Returns what is wrong with a GSTIN, or null if it is valid. Expects upper-case input. */
export function gstinProblem(gstin: string): GstinProblem | null {
  if (gstin.length !== 15) return "length";
  if (!GSTIN_PATTERN.test(gstin)) return "format";
  if (!isValidStateCode(gstin.slice(0, 2))) return "state_code";
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) return "checksum";
  return null;
}

const MESSAGES: Record<GstinProblem, string> = {
  length: "GSTIN must be exactly 15 characters",
  format: "GSTIN format is not valid",
  state_code: "GSTIN starts with an unknown state code",
  checksum: "GSTIN check digit does not match – please re-check for typos",
};

/** What is wrong with a GSTIN in words, or null if it is valid. Expects upper-case input. */
export function gstinMessage(gstin: string): string | null {
  const problem = gstinProblem(gstin);
  return problem ? MESSAGES[problem] : null;
}

/** zod schema: trims, upper-cases, then validates a GSTIN. */
export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .superRefine((value, ctx) => {
    const problem = gstinProblem(value);
    if (problem) ctx.addIssue({ code: "custom", message: MESSAGES[problem] });
  });

/**
 * zod schema for "GSTIN (optional) + state code" together, e.g. inside a customer form.
 * Checks that the GSTIN's first 2 digits equal the chosen state's code.
 * Empty GSTIN is allowed (unregistered customer) and becomes null.
 */
export const gstinWithStateSchema = z
  .object({
    gstin: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() !== "" ? v : null))
      .pipe(gstinSchema.nullable()),
    stateCode: z.string().refine(isValidStateCode, "Unknown state code"),
  })
  .refine((v) => v.gstin === null || v.gstin.startsWith(v.stateCode), {
    message: "GSTIN's first 2 digits must match the state code",
    path: ["gstin"],
  });
