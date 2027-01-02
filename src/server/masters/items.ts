/**
 * Items ("masters"): the things you bill for – name, HSN/SAC, rate, GST %.
 *
 * Picking an item on a bill COPIES its values into the bill line, so changing an item's rate later
 * never changes existing bills. Same permissions as customers.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { auditContextOf, requireBillingPermission, type BillingContext } from "@/server/billing/context";
import { parseInput } from "@/server/billing/schemas";
import { UserError } from "@/server/errors";
import { requireCustomerReader } from "./customers";
import { itemInputSchema } from "./schemas";

export async function listItems(ctx: BillingContext, options: { search?: string; includeDeleted?: boolean } = {}) {
  await requireCustomerReader(ctx); // same readers as customers
  const search = options.search?.trim();
  const where: Prisma.ItemWhereInput = {
    ...(options.includeDeleted ? {} : { deletedAt: null }),
    ...(search
      ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { hsnSac: { startsWith: search } }] }
      : {}),
  };
  return db.item.findMany({ where, orderBy: [{ deletedAt: { sort: "desc", nulls: "first" } }, { name: "asc" }], take: 500 });
}

export async function getItem(ctx: BillingContext, id: string) {
  await requireCustomerReader(ctx);
  return db.item.findUnique({ where: { id } });
}

function fieldsOf(raw: unknown) {
  const { rate, ...rest } = parseInput(itemInputSchema, raw);
  return { ...rest, ratePaise: rate };
}

export async function createItem(ctx: BillingContext, raw: unknown) {
  await requireBillingPermission(ctx, "masters.manage", "add items");
  const data = fieldsOf(raw);
  return db.$transaction(async (tx) => {
    const item = await tx.item.create({ data });
    await writeAudit(tx, auditContextOf(ctx), { action: "item.create", entityType: "item", entityId: item.id, after: item });
    return item;
  });
}

export async function updateItem(ctx: BillingContext, id: string, raw: unknown) {
  await requireBillingPermission(ctx, "masters.manage", "edit items");
  const data = fieldsOf(raw);
  return db.$transaction(async (tx) => {
    const before = await tx.item.findUnique({ where: { id } });
    if (!before) throw new UserError("Item not found");
    if (before.deletedAt) throw new UserError("This item is deleted. Restore it first.");
    const after = await tx.item.update({ where: { id }, data });
    await writeAudit(tx, auditContextOf(ctx), { action: "item.update", entityType: "item", entityId: id, before, after });
    return after;
  });
}

export async function setItemDeleted(ctx: BillingContext, id: string, deleted: boolean) {
  // Server actions can be called with any value, not only what our button sends.
  if (typeof deleted !== "boolean") throw new UserError("Invalid request");
  await requireBillingPermission(ctx, "masters.manage", deleted ? "delete items" : "restore items");
  return db.$transaction(async (tx) => {
    const before = await tx.item.findUnique({ where: { id } });
    if (!before) throw new UserError("Item not found");
    if (!!before.deletedAt === deleted) throw new UserError(deleted ? "Already deleted" : "Not deleted");
    const after = await tx.item.update({
      where: { id },
      data: deleted ? { deletedAt: new Date(), deletedById: ctx.actor.id } : { deletedAt: null, deletedById: null },
    });
    await writeAudit(tx, auditContextOf(ctx), {
      action: deleted ? "item.delete" : "item.restore",
      entityType: "item",
      entityId: id,
      before,
      after,
    });
    return after;
  });
}
