/**
 * GET /api/admin/activity/export?<same filters as the Activity page>  →  activity-log.csv
 *
 * Admins only. Opens in Excel or Google Sheets. The export itself goes into the activity log.
 */
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth/permissions";
import { actionLabel, csvRow } from "@/lib/audit-format";
import { db } from "@/lib/db";
import { activityForExport, EXPORT_LIMIT, type ActivityFilter } from "@/server/activity";
import { writeAudit } from "@/server/audit";
import { getCurrentUser } from "@/server/auth/session";
import { getRequestMeta } from "@/server/request-meta";
import { todayInIndia } from "@/lib/billing/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const pick = (v: string | null) => (v && v !== "all" ? v : undefined);

const indianTime = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "medium", hour12: false });

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const meta = await getRequestMeta();
  if (user.mustChangePassword || !isAdmin(user)) {
    await writeAudit(db, { userId: user.id, source: "web", ...meta }, {
      action: "auth.forbidden",
      after: { needed: "admin", attempted: "export the activity log" },
    });
    return NextResponse.json({ error: "Only an admin can export the activity log" }, { status: 403 });
  }

  const q = new URL(request.url).searchParams;
  const filter: ActivityFilter = {
    userId: pick(q.get("user")),
    action: pick(q.get("action")),
    entityType: pick(q.get("entity")),
    entityId: pick(q.get("id")),
    source: pick(q.get("source")),
    from: q.get("from") ?? undefined,
    to: q.get("to") ?? undefined,
  };
  const entries = await activityForExport(filter);
  await writeAudit(db, { userId: user.id, source: "web", ...meta }, {
    action: "activity.export",
    after: { filter, rows: entries.length, truncated: entries.length >= EXPORT_LIMIT },
  });

  const lines = [
    csvRow([
      "id", "time_utc", "time_india", "user", "username", "source", "action", "action_label",
      "record_type", "record_id", "ip", "user_agent", "before", "after",
    ]),
    ...entries.map((e) =>
      csvRow([
        e.id,
        e.createdAt.toISOString(),
        indianTime(e.createdAt),
        e.user?.name ?? "",
        e.user?.username ?? "",
        e.source,
        e.action,
        actionLabel(e.action),
        e.entityType ?? "",
        e.entityId ?? "",
        e.ip ?? "",
        e.userAgent ?? "",
        e.before === null ? "" : JSON.stringify(e.before),
        e.after === null ? "" : JSON.stringify(e.after),
      ]),
    ),
  ];
  // The BOM (\uFEFF) makes Excel read the file as UTF-8, so ₹ and Gujarati names show correctly.
  const body = "\uFEFF" + lines.join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="activity-log-${todayInIndia()}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
