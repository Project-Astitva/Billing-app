/**
 * Who is calling the billing core, and the rules about what they may see and do.
 *
 * The website, the Telegram bot and (later) the API all pass a BillingContext, so the same
 * permission checks apply everywhere (PLAN.md §9 – "checked on the server everywhere").
 */
import type { Prisma, Role, Source } from "@prisma/client";
import { db } from "@/lib/db";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import { writeAudit, type AuditContext } from "@/server/audit";
import { UserError } from "@/server/errors";

export interface BillingActor {
  id: string;
  role: Role;
  permissions: readonly string[];
}

export interface BillingContext {
  actor: BillingActor;
  /** Where the request came from: "web", "telegram", later "api". */
  source: Source;
  ip?: string | null;
  userAgent?: string | null;
}

export function auditContextOf(ctx: BillingContext): AuditContext {
  return { userId: ctx.actor.id, source: ctx.source, ip: ctx.ip, userAgent: ctx.userAgent };
}

/**
 * Throw (and log the refusal) unless the actor has `permission`.
 * `what` completes the sentence "You don't have permission to …".
 */
export async function requireBillingPermission(ctx: BillingContext, permission: Permission, what: string): Promise<void> {
  if (hasPermission(ctx.actor, permission)) return;
  await writeAudit(db, auditContextOf(ctx), { action: "auth.forbidden", after: { needed: permission, attempted: what } });
  throw new UserError(`You don't have permission to ${what}`);
}

/**
 * Without "bills.view_all" a user only sees the bills they created (PLAN.md §9).
 * Use this in every bill query. A bill someone may not see is reported as "not found",
 * so its existence isn't revealed.
 */
export function visibleBillsWhere(actor: BillingActor): Prisma.BillWhereInput {
  return hasPermission(actor, "bills.view_all") ? {} : { createdById: actor.id };
}

/**
 * Run billing work in one database transaction: either every change (and its activity-log entry)
 * is saved, or none is. The time limits are generous because Neon can take a moment to wake up.
 */
export function billingTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(fn, { maxWait: 10_000, timeout: 20_000 });
}

const billWithItems = { items: { orderBy: { position: "asc" } } } satisfies Prisma.BillInclude;
export type BillWithItems = Prisma.BillGetPayload<{ include: typeof billWithItems }>;

/**
 * Lock the bill row until the transaction ends (SELECT … FOR UPDATE), then load it.
 * While one request holds the lock, a second one touching the same bill (e.g. a double-click on
 * "Issue") waits, and then sees the first one's result instead of doing the work twice.
 */
export async function lockBill(tx: Prisma.TransactionClient, ctx: BillingContext, billId: string): Promise<BillWithItems> {
  await tx.$queryRaw`SELECT id FROM "bills" WHERE id = ${billId} FOR UPDATE`;
  const bill = await tx.bill.findFirst({
    where: { id: billId, ...visibleBillsWhere(ctx.actor) },
    include: billWithItems,
  });
  if (!bill) throw new UserError("Bill not found");
  return bill;
}

export { billWithItems };
