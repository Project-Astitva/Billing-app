/**
 * What a customer or item looks like when it's typed into a form. Shared by the website and
 * (later) the Telegram bot, so the rules are the same everywhere.
 */
import { z } from "zod";
import { gstinSchema } from "@/lib/billing/gstin";
import { rupeesToPaise, MAX_PAISE } from "@/lib/billing/money";
import { isValidStateCode } from "@/lib/billing/states";
import { normalizePhone } from "@/lib/input-rules";
import { decimalField, hsnSacField, optionalText, unitField } from "@/server/billing/schemas";

const stateCode = z.string().trim().refine(isValidStateCode, "Choose a state");

/** Blank → null, otherwise a valid GSTIN (upper-cased). */
const optionalGstin = z
  .string()
  .nullish()
  .transform((v) => (v && v.trim() !== "" ? v : null))
  .pipe(gstinSchema.nullable());

export const customerInputSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(200, "Name is too long"),
    gstin: optionalGstin,
    address: z.string().trim().min(1, "Address is required").max(500, "Address is too long"),
    city: optionalText(100),
    stateCode,
    pincode: optionalText(6).pipe(z.string().regex(/^[1-9]\d{5}$/, "PIN code must be 6 digits").nullable()),
    /** Stored as its 10 digits: "+91 98250 12345" → "9825012345". */
    phone: optionalText(30)
      .transform((v) => (v ? normalizePhone(v) : null))
      .pipe(z.string().regex(/^\d{10}$/, "Mobile number must be 10 digits").nullable()),
    email: optionalText(200)
      .transform((v) => v?.toLowerCase() ?? null)
      .pipe(z.email("Email looks wrong").nullable()),
  })
  .refine((c) => c.gstin === null || c.gstin.startsWith(c.stateCode), {
    message: "The GSTIN's first 2 digits must match the chosen state",
    path: ["gstin"],
  });

export type CustomerInput = z.output<typeof customerInputSchema>;

export const itemInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200, "Name is too long"),
  description: optionalText(500),
  hsnSac: hsnSacField,
  unit: unitField,
  /** Typed in rupees, e.g. "11,000.50" → stored as 1100050 paise. */
  rate: z.union([z.string(), z.number()]).transform((value, ctx) => {
    try {
      const paise = rupeesToPaise(value);
      if (paise > MAX_PAISE) throw new RangeError("Rate is too large");
      return paise;
    } catch (error) {
      ctx.addIssue({ code: "custom", message: error instanceof RangeError ? error.message.replace(/^Amount/, "Rate") : "Rate looks wrong" });
      return z.NEVER;
    }
  }),
  gstRate: decimalField("GST %", 2, { min: 0, max: 10_000 }),
});

export type ItemInput = z.output<typeof itemInputSchema>;
