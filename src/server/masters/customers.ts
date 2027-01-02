/**
 * Customers ("masters"). Saved once, then picked when writing a bill.
 *
 * - Changing customers needs "masters.manage".
 * - Reading the list is also allowed for people who write bills (they need to pick one).
 * - Soft delete only. Bills already issued keep their own copy (snapshot) of the customer,
 *   so editing or deleting a customer never changes an issued bill.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hasPermission } from "@/lib/auth/permissions";
import { stateName } from "@/lib/billing/states";
import { writeAudit } from "@/server/audit";
import { auditContextOf, requireBillingPermission, type BillingContext } from "@/server/billing/context";
import { parseInput } from "@/server/billing/schemas";
import { UserError } from "@/server/errors";
import { customerInputSchema } from "./schemas";

/** Managers, plus anyone who creates or edits bills (to pick a customer). */
export async function requireCustomerReader(ctx: BillingContext): Promise<void> {
  const { actor } = ctx;
  if ((["masters.manage", "bills.create", "bills.edit"] as const).some((p) => hasPermission(actor, p))) return;
  await requireBillingPermission(ctx, "masters.manage", "see customers");
}

export async function listCustomers(ctx: BillingContext, options: { search?: string; includeDeleted?: boolean } = {}) {
  await requireCustomerReader(ctx);
  const search = options.search?.trim();
  const where: Prisma.CustomerWhereInput = {
    ...(options.includeDeleted ? {} : { deletedAt: null }),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { gstin: { contains: search.toUpperCase() } },
            { city: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  return db.customer.findMany({ where, orderBy: [{ deletedAt: { sort: "desc", nulls: "first" } }, { name: "asc" }], take: 500 });
}

export async function getCustomer(ctx: BillingContext, id: string) {
  await requireCustomerReader(ctx);
  return db.customer.findUnique({ where: { id } });
}

function fieldsOf(raw: unknown) {
  const input = parseInput(customerInputSchema, raw);
  return { ...input, state: stateName(input.stateCode)! };
}

export async function createCustomer(ctx: BillingContext, raw: unknown) {
  await requireBillingPermission(ctx, "masters.manage", "add customers");
  const data = fieldsOf(raw);
  return db.$transaction(async (tx) => {
    const customer = await tx.customer.create({ data });
    await writeAudit(tx, auditContextOf(ctx), { action: "customer.create", entityType: "customer", entityId: customer.id, after: customer });
    return customer;
  });
}

export async function updateCustomer(ctx: BillingContext, id: string, raw: unknown) {
  await requireBillingPermission(ctx, "masters.manage", "edit customers");
  const data = fieldsOf(raw);
  return db.$transaction(async (tx) => {
    const before = await tx.customer.findUnique({ where: { id } });
    if (!before) throw new UserError("Customer not found");
    if (before.deletedAt) throw new UserError("This customer is deleted. Restore them first.");
    const after = await tx.customer.update({ where: { id }, data });
    await writeAudit(tx, auditContextOf(ctx), { action: "customer.update", entityType: "customer", entityId: id, before, after });
    return after;
  });
}

export async function setCustomerDeleted(ctx: BillingContext, id: string, deleted: boolean) {
  // Server actions can be called with any value, not only what our button sends.
  if (typeof deleted !== "boolean") throw new UserError("Invalid request");
  await requireBillingPermission(ctx, "masters.manage", deleted ? "delete customers" : "restore customers");
  return db.$transaction(async (tx) => {
    const before = await tx.customer.findUnique({ where: { id } });
    if (!before) throw new UserError("Customer not found");
    if (!!before.deletedAt === deleted) throw new UserError(deleted ? "Already deleted" : "Not deleted");
    const after = await tx.customer.update({
      where: { id },
      data: deleted ? { deletedAt: new Date(), deletedById: ctx.actor.id } : { deletedAt: null, deletedById: null },
    });
    await writeAudit(tx, auditContextOf(ctx), {
      action: deleted ? "customer.delete" : "customer.restore",
      entityType: "customer",
      entityId: id,
      before,
      after,
    });
    return after;
  });
}
