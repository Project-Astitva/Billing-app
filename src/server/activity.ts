/**
 * Reading the activity log (PLAN.md §10) – admins only. Writing it is in audit.ts.
 *
 * The same filters drive the Activity page and the CSV export, so what you download is exactly
 * what you were looking at (without the page limit).
 */
import "server-only";
import type { Prisma, Source } from "@prisma/client";
import { isValidIsoDate, toDbDate } from "@/lib/billing/dates";
import { db } from "@/lib/db";

export const SOURCES: Source[] = ["web", "telegram", "api", "system"];

export interface ActivityFilter {
  userId?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  source?: string;
  /** "YYYY-MM-DD", inclusive, India time. Invalid dates are ignored. */
  from?: string;
  to?: string;
  page?: number;
}

export const ACTIVITY_PAGE_SIZE = 50;
/** Most rows one CSV export may hold. */
export const EXPORT_LIMIT = 50_000;

/** India is UTC+5:30, so an Indian calendar day starts at 18:30 UTC the day before. */
function startOfIndianDay(iso: string): Date {
  return new Date(toDbDate(iso).getTime() - 330 * 60 * 1000);
}

export function activityWhere(filter: ActivityFilter): Prisma.AuditLogWhereInput {
  const createdAt: Prisma.DateTimeFilter = {};
  if (filter.from && isValidIsoDate(filter.from)) createdAt.gte = startOfIndianDay(filter.from);
  if (filter.to && isValidIsoDate(filter.to)) {
    createdAt.lt = new Date(startOfIndianDay(filter.to).getTime() + 24 * 60 * 60 * 1000);
  }
  const source = SOURCES.find((s) => s === filter.source);
  return {
    ...(filter.userId ? { userId: filter.userId } : {}),
    ...(filter.action ? { action: filter.action } : {}),
    ...(filter.entityType ? { entityType: filter.entityType } : {}),
    ...(filter.entityId ? { entityId: filter.entityId } : {}),
    ...(source ? { source } : {}),
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
  };
}

const withUser = { user: { select: { name: true, username: true } } } satisfies Prisma.AuditLogInclude;

/** Callers must have checked the person is an admin (requireAdmin). */
export async function listActivity(filter: ActivityFilter) {
  const where = activityWhere(filter);
  const page = Math.max(filter.page ?? 1, 1);
  const [entries, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { id: "desc" },
      skip: (page - 1) * ACTIVITY_PAGE_SIZE,
      take: ACTIVITY_PAGE_SIZE,
      include: withUser,
    }),
    db.auditLog.count({ where }),
  ]);
  return { entries, total, page, pages: Math.max(Math.ceil(total / ACTIVITY_PAGE_SIZE), 1) };
}

export async function activityForExport(filter: ActivityFilter) {
  return db.auditLog.findMany({ where: activityWhere(filter), orderBy: { id: "desc" }, take: EXPORT_LIMIT, include: withUser });
}

/** The choices for the filter dropdowns: everyone who appears in the log, and every action used. */
export async function activityFilterOptions() {
  const [users, actions, entityTypes] = await Promise.all([
    db.user.findMany({ select: { id: true, name: true, username: true, deletedAt: true }, orderBy: { name: "asc" } }),
    db.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
    db.auditLog.findMany({
      distinct: ["entityType"],
      where: { entityType: { not: null } },
      select: { entityType: true },
      orderBy: { entityType: "asc" },
    }),
  ]);
  return {
    users,
    actions: actions.map((a) => a.action),
    entityTypes: entityTypes.map((e) => e.entityType!).filter(Boolean),
  };
}

/** A short name for the record a filter is narrowed to, e.g. "Bill PA0004" or "Customer Shah Traders". */
export async function entityTitle(entityType: string, entityId: string): Promise<string | null> {
  switch (entityType) {
    case "bill": {
      const bill = await db.bill.findUnique({ where: { id: entityId }, select: { number: true } });
      return bill ? `Bill ${bill.number ?? "(draft)"}` : null;
    }
    case "customer": {
      const c = await db.customer.findUnique({ where: { id: entityId }, select: { name: true } });
      return c ? `Customer ${c.name}` : null;
    }
    case "item": {
      const i = await db.item.findUnique({ where: { id: entityId }, select: { name: true } });
      return i ? `Item ${i.name}` : null;
    }
    case "user": {
      const u = await db.user.findUnique({ where: { id: entityId }, select: { name: true } });
      return u ? `User ${u.name}` : null;
    }
    default:
      return `${entityType} ${entityId}`;
  }
}
