/**
 * Reading bills. Needs "bills.view"; without "bills.view_all" only your own bills are returned.
 * Deleted drafts are left out.
 */
import type { Prisma } from "@prisma/client";
import type { BillingAccount } from "@/lib/billing/accounts";
import { db } from "@/lib/db";
import { isValidIsoDate, toDbDate, todayInIndia } from "@/lib/billing/dates";
import { billWithItems, requireBillingPermission, visibleBillsWhere, type BillingContext } from "./context";

export async function getBill(ctx: BillingContext, billId: string) {
  await requireBillingPermission(ctx, "bills.view", "view bills");
  return db.bill.findFirst({
    where: { id: billId, deletedAt: null, ...visibleBillsWhere(ctx.actor) },
    include: {
      ...billWithItems,
      customer: true,
      createdBy: { select: { name: true } },
      issuedBy: { select: { name: true } },
      cancelledBy: { select: { name: true } },
      editedBy: { select: { name: true } },
      payments: {
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: { recordedBy: { select: { name: true } }, reversedBy: { select: { name: true } } },
      },
    },
  });
}

/** The tabs on the bill list (PLAN.md §8: Unpaid / Partly paid / Paid / Cancelled). */
export const BILL_VIEWS = {
  all: {},
  draft: { status: "draft" },
  unpaid: { status: "issued", paymentStatus: "unpaid" },
  partly_paid: { status: "issued", paymentStatus: "partly_paid" },
  paid: { status: "issued", paymentStatus: "paid" },
  cancelled: { status: "cancelled" },
} satisfies Record<string, Prisma.BillWhereInput>;

export type BillView = keyof typeof BILL_VIEWS;

export function isBillView(value: unknown): value is BillView {
  return typeof value === "string" && Object.hasOwn(BILL_VIEWS, value);
}

export interface BillFilter {
  view?: BillView;
  /** Only bills of this account. */
  account?: BillingAccount;
  /** Matches the bill number or the customer's name. */
  search?: string;
  /** "YYYY-MM-DD", inclusive. Invalid dates are ignored. */
  from?: string;
  to?: string;
  customerId?: string;
  page?: number;
  pageSize?: number;
}

export async function listBills(ctx: BillingContext, filter: BillFilter = {}) {
  await requireBillingPermission(ctx, "bills.view", "view bills");

  const search = filter.search?.trim();
  const dates: Prisma.DateTimeFilter = {};
  if (filter.from && isValidIsoDate(filter.from)) dates.gte = toDbDate(filter.from);
  if (filter.to && isValidIsoDate(filter.to)) dates.lte = toDbDate(filter.to);

  const where: Prisma.BillWhereInput = {
    AND: [
      { deletedAt: null },
      visibleBillsWhere(ctx.actor),
      BILL_VIEWS[filter.view ?? "all"],
      filter.account ? { account: filter.account } : {},
      filter.customerId ? { customerId: filter.customerId } : {},
      Object.keys(dates).length ? { date: dates } : {},
      search
        ? {
            OR: [
              { number: { contains: search, mode: "insensitive" } },
              { customer: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {},
    ],
  };

  const pageSize = Math.min(Math.max(filter.pageSize ?? 25, 1), 100);
  const page = Math.max(filter.page ?? 1, 1);
  const [bills, total] = await Promise.all([
    db.bill.findMany({
      where,
      // Drafts first (they have no number yet), then newest issued first.
      orderBy: [{ issuedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      take: pageSize,
      skip: (page - 1) * pageSize,
      include: { customer: { select: { id: true, name: true } } },
    }),
    db.bill.count({ where }),
  ]);
  return { bills, total, page, pageSize, pages: Math.max(Math.ceil(total / pageSize), 1) };
}

/** Numbers for the home page: drafts waiting, unpaid bills, and this month's billing. */
export async function billSummary(ctx: BillingContext, now: Date = new Date()) {
  await requireBillingPermission(ctx, "bills.view", "view bills");
  const visible = { deletedAt: null, ...visibleBillsWhere(ctx.actor) };
  const monthStart = toDbDate(`${todayInIndia(now).slice(0, 7)}-01`);

  const [drafts, unpaid, month, recent] = await Promise.all([
    db.bill.count({ where: { ...visible, ...BILL_VIEWS.draft } }),
    db.bill.aggregate({
      where: { ...visible, status: "issued", paymentStatus: { in: ["unpaid", "partly_paid"] } },
      _count: true,
      _sum: { grandTotal: true, amountPaid: true },
    }),
    db.bill.aggregate({
      where: { ...visible, status: "issued", date: { gte: monthStart } },
      _count: true,
      _sum: { grandTotal: true },
    }),
    db.bill.findMany({
      where: visible,
      orderBy: { updatedAt: "desc" },
      take: 5,
      include: { customer: { select: { name: true } } },
    }),
  ]);
  return {
    drafts,
    unpaidCount: unpaid._count,
    /** What is still to be received: totals minus what part-paid bills have already received. */
    unpaidTotal: (unpaid._sum.grandTotal ?? 0) - (unpaid._sum.amountPaid ?? 0),
    monthCount: month._count,
    monthTotal: month._sum.grandTotal ?? 0,
    recent,
  };
}

/**
 * Outstanding amount per customer (PLAN.md §8): for each customer, what their issued bills still
 * owe. Only bills this user may see are counted. Customers who owe nothing are left out.
 */
export async function customerBalances(ctx: BillingContext, customerIds?: string[]) {
  await requireBillingPermission(ctx, "bills.view", "view bills");
  const rows = await db.bill.groupBy({
    by: ["customerId"],
    where: {
      deletedAt: null,
      status: "issued",
      paymentStatus: { in: ["unpaid", "partly_paid"] },
      ...visibleBillsWhere(ctx.actor),
      ...(customerIds ? { customerId: { in: customerIds } } : { customerId: { not: null } }),
    },
    _count: true,
    _sum: { grandTotal: true, amountPaid: true },
  });
  const balances = new Map<string, { outstanding: number; bills: number }>();
  for (const row of rows) {
    if (!row.customerId) continue;
    balances.set(row.customerId, {
      outstanding: (row._sum.grandTotal ?? 0) - (row._sum.amountPaid ?? 0),
      bills: row._count,
    });
  }
  return balances;
}
