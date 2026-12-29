import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, ReceiptText, Search, X } from "lucide-react";
import { BillsTable } from "@/components/bills-table";
import { DateInput } from "@/components/date-input";
import { SelectField } from "@/components/select-field";
import { EmptyState } from "@/components/empty-state";
import { LinkTabs } from "@/components/link-tabs";
import { PageHeader } from "@/components/page-header";
import { TableCard } from "@/components/table-card";
import { Notice } from "@/components/notice";
import { Button } from "primereact/button";
import { InputText } from "primereact/inputtext";
import { IconField } from "primereact/iconfield";
import { InputIcon } from "primereact/inputicon";
import { linkButton } from "@/lib/prime";
import { hasPermission } from "@/lib/auth/permissions";
import { ACCOUNTS, ACCOUNT_INFO, isBillingAccount } from "@/lib/billing/accounts";
import { requirePermission } from "@/server/auth/session";
import { isBillView, listBills, type BillView } from "@/server/billing";
import { webContext } from "@/server/web-context";

const TABS: { view: BillView; label: string }[] = [
  { view: "all", label: "All" },
  { view: "draft", label: "Drafts" },
  { view: "unpaid", label: "Unpaid" },
  { view: "partly_paid", label: "Partly paid" },
  { view: "paid", label: "Paid" },
  { view: "cancelled", label: "Cancelled" },
];

type Search = {
  view?: string;
  account?: string;
  q?: string;
  from?: string;
  to?: string;
  page?: string;
  deleted?: string;
};

export default async function BillsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission("bills.view");
  const params = await searchParams;
  const view: BillView = isBillView(params.view) ? params.view : "all";
  const page = Math.max(Number(params.page) || 1, 1);
  const account = isBillingAccount(params.account) ? params.account : undefined;
  const result = await listBills(await webContext(user), {
    view,
    account,
    search: params.q,
    from: params.from,
    to: params.to,
    page,
  });
  const filtered = !!(params.q || params.from || params.to || account);
  const canCreate = hasPermission(user, "bills.create");

  // Build a link that keeps the other filters.
  const href = (changes: Partial<Search>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({
      view,
      account,
      q: params.q,
      from: params.from,
      to: params.to,
      ...changes,
    })) {
      if (v && !(k === "view" && v === "all")) next.set(k, String(v));
    }
    const qs = next.toString();
    return qs ? `/bills?${qs}` : "/bills";
  };

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Bills"
        description={`${result.total} ${result.total === 1 ? "bill" : "bills"}${view === "all" ? "" : ` in ${TABS.find((t) => t.view === view)!.label.toLowerCase()}`}${filtered ? " matching your filters" : ""}`}
        actions={
          canCreate && (
            <Link className={linkButton()} href="/bills/new">
              <Plus strokeWidth={2.5} />
              New bill
            </Link>
          )
        }
      />

      {params.deleted && (
        <Notice severity="success">Draft deleted.</Notice>
      )}

      <LinkTabs
        label="Bill status"
        tabs={TABS.map((tab) => ({
          label: tab.label,
          href: href({ view: tab.view, page: undefined }),
          active: tab.view === view,
        }))}
      />

      <TableCard
        toolbar={
          <form className="flex flex-wrap items-end gap-3">
            {view !== "all" && <input type="hidden" name="view" value={view} />}
            <div className="grid min-w-[220px] flex-1 gap-1.5 sm:max-w-sm">
              <label htmlFor="q" className="text-xs font-semibold text-muted-foreground">
                Bill number or customer
              </label>
              <IconField iconPosition="left">
                <InputIcon>
                  <Search className="size-4" />
                </InputIcon>
                <InputText id="q" name="q" defaultValue={params.q} placeholder="PC0001 or Shah Traders" className="w-full" />
              </IconField>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="account" className="text-xs font-semibold text-muted-foreground">
                Account
              </label>
              <SelectField
                id="account"
                name="account"
                defaultValue={account ?? "all"}
                options={[
                  { label: "All accounts", value: "all" },
                  ...ACCOUNTS.map((a) => ({ label: ACCOUNT_INFO[a].label, value: a })),
                ]}
                className="w-48"
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="from" className="text-xs font-semibold text-muted-foreground">
                From
              </label>
              <DateInput id="from" name="from" defaultValue={params.from} className="w-44" />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="to" className="text-xs font-semibold text-muted-foreground">
                To
              </label>
              <DateInput id="to" name="to" defaultValue={params.to} className="w-44" />
            </div>
            <div className="flex items-center gap-2">
              <Button type="submit" severity="secondary" outlined label="Apply" />
              {filtered && (
                <Link className={linkButton({ severity: "secondary", text: true })}
                  href={href({
                    account: undefined,
                    q: undefined,
                    from: undefined,
                    to: undefined,
                    page: undefined,
                  })}
                >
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
                  <Link className={linkButton({ severity: "secondary", outlined: true, size: "small" })} href={href({ page: String(result.page - 1) })}>
                    <ChevronLeft /> Previous
                  </Link>
                )}
                {result.page < result.pages && (
                  <Link className={linkButton({ severity: "secondary", outlined: true, size: "small" })} href={href({ page: String(result.page + 1) })}>
                    Next <ChevronRight />
                  </Link>
                )}
              </div>
            </div>
          )
        }
      >
        {result.bills.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title={filtered ? "No bills match these filters" : "No bills here yet"}
            description={
              filtered
                ? "Try a different account, bill number, customer name or date range."
                : "Bills you save will be listed here."
            }
            action={
              filtered ? (
                <Link className={linkButton({ severity: "secondary", outlined: true })}
                  href={href({
                    account: undefined,
                    q: undefined,
                    from: undefined,
                    to: undefined,
                    page: undefined,
                  })}
                >
                  Clear filters
                </Link>
              ) : (
                canCreate && (
                  <Link className={linkButton()} href="/bills/new">
                    <Plus strokeWidth={2.5} /> New bill
                  </Link>
                )
              )
            }
          />
        ) : (
          <BillsTable bills={result.bills} />
        )}
      </TableCard>
    </div>
  );
}
