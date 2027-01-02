/**
 * Drafts (PLAN.md §7): a bill that is still being written. It has no number yet, can be edited
 * as often as needed, and can be soft-deleted. Totals are worked out on every save, so the
 * bill list can show them.
 *
 * A draft belongs to one account (Astitva with GST, Cosmox or Akshar without) and may move to
 * another account until it is issued. Without GST every line is saved with 0% GST and no HSN/SAC,
 * whatever the caller sent, so a non-GST bill can never carry tax.
 */
import type { BusinessSettings, Prisma } from "@prisma/client";
import { accountUsesGst, HEADER_ACCOUNT, type BillingAccount } from "@/lib/billing/accounts";
import { toDbDate, todayInIndia } from "@/lib/billing/dates";
import { gstTypeFor } from "@/lib/billing/gst";
import { DEFAULT_HSN_SAC } from "@/lib/billing/gst-rates";
import { stateName } from "@/lib/billing/states";
import { writeAudit } from "@/server/audit";
import { UserError, ValidationError } from "@/server/errors";
import { billAuditView } from "./audit-view";
import {
  auditContextOf,
  billingTransaction,
  billWithItems,
  lockBill,
  requireBillingPermission,
  type BillingContext,
  type BillWithItems,
} from "./context";
import { priceLines } from "./pricing";
import { draftInputSchema, parseInput, type DraftInput, type DraftInputRaw } from "./schemas";

/**
 * The bill header: the same on every bill, whatever the account. Cosmox and Akshar take these
 * from Astitva's row (their own copies of these columns are not used).
 */
export const HEADER_FIELDS = [
  "name",
  "address",
  "city",
  "state",
  "stateCode",
  "pincode",
  "phone",
  "email",
  "logoPath",
  "logoVersion",
] as const satisfies readonly (keyof BusinessSettings)[];

function withSharedHeader(row: BusinessSettings, header: BusinessSettings): BusinessSettings {
  if (row.account === header.account) return row;
  const merged = { ...row };
  for (const field of HEADER_FIELDS) (merged as Record<string, unknown>)[field] = header[field];
  return merged;
}

/** One account's settings row exactly as stored (for the settings page). */
export async function loadOwnSettings(tx: Prisma.TransactionClient, account: BillingAccount): Promise<BusinessSettings> {
  const settings = await tx.businessSettings.findUnique({ where: { account } });
  if (!settings) throw new Error(`Business settings for "${account}" are missing – run \`npm run db:seed\``);
  return settings;
}

/**
 * What a bill from this account uses: the account's own bank details, terms and numbering,
 * with the shared header (Astitva's logo, name and address).
 */
export async function loadSettings(tx: Prisma.TransactionClient, account: BillingAccount): Promise<BusinessSettings> {
  const own = await loadOwnSettings(tx, account);
  if (account === HEADER_ACCOUNT) return own;
  return withSharedHeader(own, await loadOwnSettings(tx, HEADER_ACCOUNT));
}

/** All three accounts' bill settings (shared header included), in the order Astitva, Cosmox, Akshar. */
export async function loadAllSettings(tx: Prisma.TransactionClient): Promise<BusinessSettings[]> {
  const rows = await tx.businessSettings.findMany({ orderBy: { id: "asc" } });
  const header = rows.find((r) => r.account === HEADER_ACCOUNT);
  if (rows.length < 3 || !header) throw new Error("Business settings are missing – run `npm run db:seed`");
  return rows.map((r) => withSharedHeader(r, header));
}

/**
 * Check the customer and items exist, fill in defaults, and work out GST type and totals.
 * Shared by drafts and by editing an issued bill (edit-issued.ts).
 */
export async function resolveDraft(tx: Prisma.TransactionClient, input: DraftInput, settings: BusinessSettings, now: Date) {
  let customerStateCode: string | null = null;
  if (input.customerId) {
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, deletedAt: null } });
    if (!customer) throw new ValidationError({ customerId: "Customer not found" });
    customerStateCode = customer.stateCode;
  }

  // Items are only links (the line values are copies), so an item deleted later is fine,
  // but the id must be real.
  const itemIds = [...new Set(input.lines.flatMap((l) => (l.itemId ? [l.itemId] : [])))];
  if (itemIds.length > 0) {
    const found = await tx.item.count({ where: { id: { in: itemIds } } });
    if (found !== itemIds.length) throw new UserError("One of the items on this bill doesn't exist");
  }

  const date = input.date ?? todayInIndia(now);
  if (input.dueDate && input.dueDate < date) {
    throw new ValidationError({ dueDate: "Due date can't be before the bill date" });
  }

  // Without GST: no tax on any line, no HSN/SAC, no reverse charge, no hand-picked GST type.
  // (Place of supply is still stored – the columns need a value – but never shown.)
  // With GST every line has an HSN/SAC: a line left blank gets our usual code.
  const gst = accountUsesGst(input.account);
  const lines = gst
    ? input.lines.map((l) => ({ ...l, hsnSac: l.hsnSac ?? DEFAULT_HSN_SAC }))
    : input.lines.map((l) => ({ ...l, gstRate: "0", hsnSac: null }));

  const placeOfSupplyCode = input.placeOfSupplyCode ?? customerStateCode ?? settings.stateCode;
  const gstType = (gst ? input.gstType : null) ?? gstTypeFor(placeOfSupplyCode, settings.stateCode);
  const priced = priceLines(lines, gstType, settings.roundOffEnabled);

  return {
    fields: {
      account: input.account,
      customerId: input.customerId,
      date: toDbDate(date),
      dueDate: input.dueDate ? toDbDate(input.dueDate) : null,
      placeOfSupply: stateName(placeOfSupplyCode) ?? placeOfSupplyCode,
      placeOfSupplyCode,
      gstType,
      reverseCharge: gst && input.reverseCharge,
      terms: input.terms,
      notes: input.notes,
      ...priced.totals,
    },
    rows: priced.rows,
  };
}

function assertEditableDraft(bill: BillWithItems): void {
  if (bill.deletedAt) throw new UserError("This draft was deleted");
  if (bill.status !== "draft") {
    throw new UserError(`Bill ${bill.number} is ${bill.status}, so it can't be edited as a draft.`);
  }
}

/** New draft. Needs "bills.create". */
export async function createDraft(ctx: BillingContext, raw: DraftInputRaw, now: Date = new Date()): Promise<BillWithItems> {
  await requireBillingPermission(ctx, "bills.create", "create bills");
  const input = parseInput(draftInputSchema, raw);

  return billingTransaction(async (tx) => {
    const settings = await loadSettings(tx, input.account);
    const { fields, rows } = await resolveDraft(tx, input, settings, now);
    const bill = await tx.bill.create({
      data: { ...fields, status: "draft", source: ctx.source, createdById: ctx.actor.id, items: { create: rows } },
      include: billWithItems,
    });
    await writeAudit(tx, auditContextOf(ctx), {
      action: "bill.create_draft",
      entityType: "bill",
      entityId: bill.id,
      after: billAuditView(bill),
    });
    return bill;
  });
}

/** Replace a draft's details, account and lines. Needs "bills.edit". Only drafts can be edited. */
export async function updateDraft(
  ctx: BillingContext,
  billId: string,
  raw: DraftInputRaw,
  now: Date = new Date(),
): Promise<BillWithItems> {
  await requireBillingPermission(ctx, "bills.edit", "edit draft bills");
  const input = parseInput(draftInputSchema, raw);

  return billingTransaction(async (tx) => {
    const before = await lockBill(tx, ctx, billId);
    assertEditableDraft(before);

    // The account may change here (e.g. Astitva → Cosmox); the new account's settings apply.
    const settings = await loadSettings(tx, input.account);
    const { fields, rows } = await resolveDraft(tx, input, settings, now);
    await tx.billItem.deleteMany({ where: { billId } });
    const after = await tx.bill.update({
      where: { id: billId },
      data: { ...fields, items: { create: rows } },
      include: billWithItems,
    });
    await writeAudit(tx, auditContextOf(ctx), {
      action: "bill.update_draft",
      entityType: "bill",
      entityId: billId,
      before: billAuditView(before),
      after: billAuditView(after),
    });
    return after;
  });
}

/** Soft-delete a draft. Needs "bills.cancel" (PLAN.md: "cancel unpaid issued bills, delete drafts"). */
export async function deleteDraft(ctx: BillingContext, billId: string, now: Date = new Date()): Promise<void> {
  await requireBillingPermission(ctx, "bills.cancel", "delete draft bills");

  await billingTransaction(async (tx) => {
    const before = await lockBill(tx, ctx, billId);
    if (before.status !== "draft") {
      throw new UserError(`Bill ${before.number} is ${before.status}. Only drafts can be deleted; cancel it instead.`);
    }
    if (before.deletedAt) throw new UserError("This draft is already deleted");

    const after = await tx.bill.update({
      where: { id: billId },
      data: { deletedAt: now, deletedById: ctx.actor.id },
      include: billWithItems,
    });
    await writeAudit(tx, auditContextOf(ctx), {
      action: "bill.delete_draft",
      entityType: "bill",
      entityId: billId,
      before: billAuditView(before),
      after: billAuditView(after),
    });
  });
}
