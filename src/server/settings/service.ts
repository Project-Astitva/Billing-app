/**
 * Business settings (admin only): our own details, bank, default terms/notes, bill numbering,
 * round-off. One row per account (Project Astitva, Project Cosmox, Project Akshar); only
 * Astitva is GST registered and has a GSTIN.
 *
 * The bill header (logo, name, address, phone, email) is shared: it is edited on Astitva only,
 * and Cosmox and Akshar bills print Astitva's. Their settings hold bank details, terms and numbering.
 *
 * Changes affect only bills issued AFTER the change – issued bills keep their snapshot.
 */
import { z } from "zod";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth/permissions";
import { ACCOUNT_INFO, HEADER_ACCOUNT, type BillingAccount } from "@/lib/billing/accounts";
import { counterKeyFor, formatBillNumber, prefixesClash } from "@/lib/billing/bill-number";
import { financialYearOf, todayInIndia } from "@/lib/billing/dates";
import { gstinSchema } from "@/lib/billing/gstin";
import { isValidStateCode, stateName } from "@/lib/billing/states";
import { writeAudit } from "@/server/audit";
import { auditContextOf, type BillingContext } from "@/server/billing/context";
import { loadAllSettings, loadOwnSettings, loadSettings } from "@/server/billing/drafts";
import { optionalText, parseInput } from "@/server/billing/schemas";
import { UserError, ValidationError } from "@/server/errors";
import { normalizePhone } from "@/lib/input-rules";

/** The shared bill header: only on Astitva's settings. */
const headerFields = {
  name: z.string().trim().min(1, "Business name is required").max(200),
  address: z.string().trim().min(1, "Address is required").max(500),
  city: z.string().trim().min(1, "City is required").max(100),
  stateCode: z.string().trim().refine(isValidStateCode, "Choose a state"),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "PIN code must be 6 digits"),
  /** Stored as its 10 digits: "90814 45214" → "9081445214". */
  phone: z.string().transform(normalizePhone).pipe(z.string().regex(/^\d{10}$/, "Mobile number must be 10 digits")),
  email: z.string().trim().toLowerCase().pipe(z.email("Email looks wrong")),
};

/** What every account has for itself. */
const accountFields = {
  bankName: optionalText(100),
  bankAccountNumber: optionalText(20).pipe(z.string().regex(/^\d{6,20}$/, "Account number must be 6–20 digits").nullable()),
  bankIfsc: optionalText(11)
    .transform((v) => v?.toUpperCase() ?? null)
    .pipe(z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks wrong (e.g. HDFC0001234)").nullable()),
  bankAccountHolder: optionalText(200),

  defaultTerms: z.string().trim().max(2000),
  defaultNotes: z.string().trim().max(2000),

  invoicePrefix: z.string().trim().regex(/^[A-Za-z0-9/-]{1,10}$/, "Prefix: 1–10 letters, digits, - or /"),
  invoiceDigits: z.coerce.number().int().min(1, "At least 1 digit").max(10, "At most 10 digits"),
  resetEachFinancialYear: z.boolean(),
  roundOffEnabled: z.boolean(),
};

/** The numbers this format makes must fit the GST limit of 16 characters. */
function checkNumberFormat(
  s: { invoicePrefix: string; invoiceDigits: number; resetEachFinancialYear: boolean },
  ctx: z.RefinementCtx,
) {
  try {
    formatBillNumber({
      prefix: s.invoicePrefix,
      digits: s.invoiceDigits,
      sequence: 1,
      financialYear: s.resetEachFinancialYear ? financialYearOf(todayInIndia()) : null,
    });
  } catch (error) {
    ctx.addIssue({ code: "custom", path: ["invoicePrefix"], message: error instanceof Error ? error.message : "Bad format" });
  }
}

/** Astitva: the shared header, its own details, and a valid GSTIN from its own state. */
const headerAccountSchema = z
  .object({ ...headerFields, ...accountFields, gstin: z.string().pipe(gstinSchema) })
  .refine((s) => s.gstin.startsWith(s.stateCode), {
    message: "The GSTIN's first 2 digits must match the state",
    path: ["gstin"],
  })
  .superRefine(checkNumberFormat);

/**
 * Cosmox and Akshar: only their own details. A header (name, address…) sent for them is
 * ignored, and they never store a GSTIN, whatever is sent.
 */
const otherAccountSchema = z
  .object(accountFields)
  .superRefine(checkNumberFormat)
  .transform((s) => ({ ...s, gstin: null }));

export function settingsInputSchema(account: BillingAccount) {
  return account === HEADER_ACCOUNT ? headerAccountSchema : otherAccountSchema;
}

function requireAdminCtx(ctx: BillingContext) {
  if (!isAdmin(ctx.actor)) throw new UserError("Only an admin can change settings");
}

export async function getSettings(ctx: BillingContext, account: BillingAccount) {
  requireAdminCtx(ctx);
  return loadSettings(db, account);
}

/** What the account's next bill number will be, for the settings page. */
export async function nextBillNumberPreview(ctx: BillingContext, account: BillingAccount): Promise<string> {
  requireAdminCtx(ctx);
  const settings = await loadSettings(db, account);
  const fy = financialYearOf(todayInIndia());
  const key = counterKeyFor(account, settings.resetEachFinancialYear, fy);
  const counter = await db.billCounter.findUnique({ where: { key } });
  return formatBillNumber({
    prefix: settings.invoicePrefix,
    digits: settings.invoiceDigits,
    sequence: counter?.nextNumber ?? 1,
    financialYear: settings.resetEachFinancialYear ? fy : null,
  });
}

export async function updateSettings(ctx: BillingContext, account: BillingAccount, raw: unknown) {
  requireAdminCtx(ctx);
  const input = parseInput(settingsInputSchema(account), raw);
  const data = "stateCode" in input ? { ...input, state: stateName(input.stateCode)! } : input;

  return db.$transaction(async (tx) => {
    // Two accounts must never be able to make the same bill number.
    const clash = (await loadAllSettings(tx)).find(
      (other) => other.account !== account && prefixesClash(other.invoicePrefix, input.invoicePrefix),
    );
    if (clash) {
      throw new ValidationError(
        { invoicePrefix: `${clash.invoicePrefix} is used by ${ACCOUNT_INFO[clash.account].label}. Pick a different prefix.` },
        `The prefix clashes with ${ACCOUNT_INFO[clash.account].label}`,
      );
    }

    const before = await loadOwnSettings(tx, account);
    const after = await tx.businessSettings.update({
      where: { account },
      data: { ...data, updatedById: ctx.actor.id },
    });
    await writeAudit(tx, auditContextOf(ctx), {
      action: "settings.update",
      entityType: "settings",
      entityId: account,
      before,
      after,
    });
    return after;
  });
}
