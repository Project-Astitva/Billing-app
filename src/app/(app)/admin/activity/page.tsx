import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, History, X } from "lucide-react";
import { Button } from "primereact/button";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { Tag } from "primereact/tag";
import { DateInput } from "@/components/date-input";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SelectField } from "@/components/select-field";
import { TableCard } from "@/components/table-card";
import { actionLabel, diffAudit, ENTITY_LABELS, entityHref } from "@/lib/audit-format";
import { linkButton } from "@/lib/prime";
import { activityFilterOptions, entityTitle, listActivity, SOURCES, type ActivityFilter } from "@/server/activity";
import { requireAdmin } from "@/server/auth/session";

type Search = {
  user?: string;
  action?: string;
  entity?: string;
  id?: string;
  source?: string;
  from?: string;
  to?: string;
  page?: string;
};

/** "all" (the dropdowns' first choice) and empty mean "no filter". */
const pick = (v?: string) => (v && v !== "all" ? v : undefined);

const when = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" });

/** A few words about the record, taken from the logged data: a bill number, a name, a username. */
function recordName(entityType: string | null, before: unknown, after: unknown): string | null {
  const keys = entityType === "settings" ? ["account"] : ["number", "name", "username"];
  for (const side of [after, before]) {
    if (side && typeof side === "object") {
      const o = side as Record<string, unknown>;
      for (const key of keys) {
        if (typeof o[key] === "string" && o[key]) return o[key] as string;
      }
    }
  }
  return entityType === "bill" ? "Draft" : null;
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const params = await searchParams;
  const filter: ActivityFilter = {
    userId: pick(params.user),
    action: pick(params.action),
    entityType: pick(params.entity),
    entityId: pick(params.id),
    source: pick(params.source),
    from: params.from,
    to: params.to,
    page: Math.max(Number(params.page) || 1, 1),
  };
  const [result, options, narrowedTo] = await Promise.all([
    listActivity(filter),
    activityFilterOptions(),
    filter.entityType && filter.entityId ? entityTitle(filter.entityType, filter.entityId) : null,
  ]);
  const filtered = Object.entries(filter).some(([k, v]) => k !== "page" && v);

  // Links keep the current filters.
  const query = (changes: Partial<Search>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...changes })) {
      if (pick(v)) next.set(k, String(v));
    }
    return next.toString();
  };
  const href = (changes: Partial<Search>) => {
    const qs = query(changes);
    return qs ? `/admin/activity?${qs}` : "/admin/activity";
  };
  const exportHref = `/api/admin/activity/export?${query({ page: undefined })}`;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Activity"
        description={`Every change in the app, who made it and when. ${result.total} ${result.total === 1 ? "entry" : "entries"}${filtered ? " match your filters" : ""}. Entries can't be edited or deleted.`}
        actions={
          <a className={linkButton({ severity: "secondary", outlined: true })} href={exportHref} download>
            <Download /> Export CSV
          </a>
        }
      />

      {filter.entityId && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-accent px-4 py-3 text-sm text-accent-foreground">
          <History className="size-4" />
          <span>
            History of <span className="font-semibold">{narrowedTo ?? "this record"}</span>
          </span>
          {entityHref(filter.entityType ?? null, filter.entityId) && (
            <Link href={entityHref(filter.entityType ?? null, filter.entityId)!} className="font-semibold underline">
              Open it
            </Link>
          )}
          <Link href={href({ entity: undefined, id: undefined, page: undefined })} className="ml-auto font-semibold underline">
            Show all activity
          </Link>
        </div>
      )}

      <TableCard
        toolbar={
          <form className="flex flex-wrap items-end gap-3">
            {filter.entityId && <input type="hidden" name="id" value={filter.entityId} />}
            <Filter label="Who" htmlFor="user">
              <SelectField
                id="user"
                name="user"
                defaultValue={filter.userId ?? "all"}
                filter
                className="w-48"
                options={[
                  { label: "Everyone", value: "all" },
                  ...options.users.map((u) => ({
                    label: `${u.name} (${u.username})${u.deletedAt ? " – deleted" : ""}`,
                    value: u.id,
                  })),
                ]}
              />
            </Filter>
            <Filter label="Action" htmlFor="action">
              <SelectField
                id="action"
                name="action"
                defaultValue={filter.action ?? "all"}
                filter
                className="w-56"
                options={[
                  { label: "All actions", value: "all" },
                  ...options.actions.map((a) => ({ label: actionLabel(a), value: a })),
                ]}
              />
            </Filter>
            <Filter label="Record" htmlFor="entity">
              <SelectField
                id="entity"
                name="entity"
                defaultValue={filter.entityType ?? "all"}
                className="w-40"
                options={[
                  { label: "Any record", value: "all" },
                  ...options.entityTypes.map((t) => ({ label: ENTITY_LABELS[t] ?? t, value: t })),
                ]}
              />
            </Filter>
            <Filter label="From where" htmlFor="source">
              <SelectField
                id="source"
                name="source"
                defaultValue={filter.source ?? "all"}
                className="w-36"
                options={[
                  { label: "Anywhere", value: "all" },
                  ...SOURCES.map((s) => ({ label: s === "web" ? "Website" : s[0].toUpperCase() + s.slice(1), value: s })),
                ]}
              />
            </Filter>
            <Filter label="From" htmlFor="from">
              <DateInput id="from" name="from" defaultValue={params.from} className="w-44" />
            </Filter>
            <Filter label="To" htmlFor="to">
              <DateInput id="to" name="to" defaultValue={params.to} className="w-44" />
            </Filter>
            <div className="flex items-center gap-2">
              <Button type="submit" severity="secondary" outlined label="Apply" />
              {filtered && (
                <Link className={linkButton({ severity: "secondary", text: true })} href="/admin/activity">
                  <X /> Clear
                </Link>
              )}
            </div>
          </form>
        }
        footer={
          result.pages > 1 && (
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">
                Page <span className="font-semibold text-foreground">{result.page}</span> of {result.pages}
              </span>
              <div className="flex gap-2">
                {result.page > 1 && (
                  <Link
                    className={linkButton({ severity: "secondary", outlined: true, size: "small" })}
                    href={href({ page: String(result.page - 1) })}
                  >
                    <ChevronLeft /> Previous
                  </Link>
                )}
                {result.page < result.pages && (
                  <Link
                    className={linkButton({ severity: "secondary", outlined: true, size: "small" })}
                    href={href({ page: String(result.page + 1) })}
                  >
                    Next <ChevronRight />
                  </Link>
                )}
              </div>
            </div>
          )
        }
      >
        {result.entries.length === 0 ? (
          <EmptyState
            icon={History}
            title={filtered ? "Nothing matches these filters" : "No activity yet"}
            description={filtered ? "Try a wider date range or fewer filters." : "Sign-ins and changes will show up here."}
          />
        ) : (
          <DataTable
            value={result.entries.map((e) => {
              const changes = diffAudit(e.before, e.after);
              const link = entityHref(e.entityType, e.entityId);
              const name = recordName(e.entityType, e.before, e.after);
              return {
                id: e.id,
                when: (
                  <span key="when" className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                    {when(e.createdAt)}
                  </span>
                ),
                who: (
                  <span key="who" className="grid">
                    <span className="font-medium text-ink">{e.user?.name ?? "Unknown"}</span>
                    {e.user && <span className="text-xs text-muted-foreground">{e.user.username}</span>}
                  </span>
                ),
                action: (
                  <span key="action" className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={
                        e.action.startsWith("auth.forbidden") || e.action.endsWith("_failed") || e.action === "auth.lockout"
                          ? "font-semibold text-destructive"
                          : "font-semibold text-ink"
                      }
                    >
                      {actionLabel(e.action)}
                    </span>
                    {e.source !== "web" && <Tag value={e.source} severity="secondary" rounded />}
                  </span>
                ),
                record: e.entityType ? (
                  <span key="record" className="grid">
                    <span className="text-xs text-muted-foreground">{ENTITY_LABELS[e.entityType] ?? e.entityType}</span>
                    {link ? (
                      <Link href={link} className="font-medium text-primary hover:underline">
                        {name ?? "Open"}
                      </Link>
                    ) : (
                      <span className="font-medium">{name ?? "-"}</span>
                    )}
                    {e.entityId && !filter.entityId && (
                      <Link
                        href={href({ entity: e.entityType, id: e.entityId, page: undefined })}
                        className="text-xs text-muted-foreground hover:text-primary hover:underline"
                      >
                        History
                      </Link>
                    )}
                  </span>
                ) : (
                  <span key="record" className="text-muted-foreground">
                    -
                  </span>
                ),
                changes: (
                  <details key="changes" className="group/details max-w-xl text-xs">
                    <summary className="cursor-pointer font-semibold text-primary select-none">
                      {changes.length === 0 ? "Details" : `${changes.length} ${changes.length === 1 ? "field" : "fields"}`}
                    </summary>
                    <div className="mt-2 grid gap-2">
                      {changes.length > 0 && (
                        <table className="w-full border-collapse overflow-hidden rounded-md border">
                          <thead className="bg-muted text-left">
                            <tr>
                              <th className="px-2 py-1 font-semibold">Field</th>
                              <th className="px-2 py-1 font-semibold">Before</th>
                              <th className="px-2 py-1 font-semibold">After</th>
                            </tr>
                          </thead>
                          <tbody>
                            {changes.map((c) => (
                              <tr key={c.field} className="border-t align-top">
                                <td className="px-2 py-1 font-mono text-muted-foreground">{c.field}</td>
                                <td className="px-2 py-1 break-all text-red-700 dark:text-red-300">{c.before}</td>
                                <td className="px-2 py-1 break-all text-emerald-700 dark:text-emerald-300">{c.after}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      <p className="text-muted-foreground">
                        {e.ip ? `IP ${e.ip}` : "No IP"}
                        {e.userAgent && <span className="block break-all">{e.userAgent}</span>}
                      </p>
                    </div>
                  </details>
                ),
              };
            })}
            dataKey="id"
            stripedRows
          >
            <Column field="when" header="When" />
            <Column field="who" header="Who" />
            <Column field="action" header="Action" />
            <Column field="record" header="Record" />
            <Column field="changes" header="Changes" />
          </DataTable>
        )}
      </TableCard>
    </div>
  );
}

function Filter({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}
