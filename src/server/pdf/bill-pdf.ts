/**
 * "Give me the PDF of bill X" – the one function the website (and later the Telegram bot) calls.
 *
 * Needs "bills.download". Without "bills.view_all" only your own bills (same rule as everywhere).
 * Drafts can be previewed: they print with a big "DRAFT" mark and no number.
 */
import "server-only";
import { db } from "@/lib/db";
import { requireBillingPermission, visibleBillsWhere, type BillingContext } from "@/server/billing/context";
import { loadSettings } from "@/server/billing/drafts";
import { buildInvoiceData } from "./invoice-data";
import { renderInvoicePdf } from "./render";

export async function billPdf(ctx: BillingContext, billId: string): Promise<{ fileName: string; pdf: Buffer } | null> {
  await requireBillingPermission(ctx, "bills.download", "download bills");

  const bill = await db.bill.findFirst({
    where: { id: billId, deletedAt: null, ...visibleBillsWhere(ctx.actor) },
    include: { items: { orderBy: { position: "asc" } }, customer: true },
  });
  if (!bill) return null;

  const fallback = bill.status === "draft" ? { settings: await loadSettings(db, bill.account), customer: bill.customer } : undefined;
  const data = buildInvoiceData(bill, fallback);
  return { fileName: data.fileName, pdf: await renderInvoicePdf(data) };
}
