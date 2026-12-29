import Link from "next/link";
import { ChevronRight, Plus, Users } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Initials } from "@/components/initials";
import { DeletedBadge, ListSearch } from "@/components/list-search";
import { PageHeader } from "@/components/page-header";
import { TableCard } from "@/components/table-card";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { hasPermission } from "@/lib/auth/permissions";
import { formatINR } from "@/lib/billing/money";
import { linkButton } from "@/lib/prime";
import { requirePermission } from "@/server/auth/session";
import { customerBalances } from "@/server/billing";
import { listCustomers } from "@/server/masters/customers";
import { webContext } from "@/server/web-context";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; deleted?: string }>;
}) {
  const user = await requirePermission("masters.manage");
  const ctx = await webContext(user);
  const { q, deleted } = await searchParams;
  const customers = await listCustomers(ctx, {
    search: q,
    includeDeleted: deleted === "1",
  });
  // What each customer still owes (only for people who can see bills).
  const showBalances = hasPermission(user, "bills.view");
  const balances = showBalances && customers.length > 0 ? await customerBalances(ctx, customers.map((c) => c.id)) : null;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Customers"
        description="The people and businesses you bill. Their details are copied onto each bill when it is issued."
        actions={
          <Link className={linkButton()} href="/customers/new">
            <Plus strokeWidth={2.5} />
            New customer
          </Link>
        }
      />

      <TableCard toolbar={<ListSearch q={q} deleted={deleted === "1"} placeholder="Search name, GSTIN or city" />}>
        {customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={q ? "No customers match your search" : "No customers yet"}
            description={
              q ? "Try a shorter name, or search by GSTIN or city." : "Add a customer once and pick them on every bill."
            }
            action={
              !q && (
                <Link className={linkButton()} href="/customers/new">
                  <Plus strokeWidth={2.5} /> Add the first customer
                </Link>
              )
            }
          />
        ) : (
          // Each row's cells are built here on the server; PrimeReact's DataTable lays them out.
          // The name link stretches over the whole row (after:inset-0), so any click opens the customer.
          <DataTable
            value={customers.map((c) => ({
              id: c.id,
              name: (
                <div className={c.deletedAt ? "flex items-center gap-3 opacity-60" : "flex items-center gap-3"}>
                  <Initials name={c.name} />
                  <Link
                    href={`/customers/${c.id}`}
                    className="font-semibold text-ink after:absolute after:inset-0 group-hover:text-primary"
                  >
                    {c.name}
                  </Link>
                  {c.deletedAt && <DeletedBadge />}
                </div>
              ),
              gstin: c.gstin ? (
                <span className="font-mono text-xs">{c.gstin}</span>
              ) : (
                <span className="text-muted-foreground">Unregistered</span>
              ),
              location: (
                <span className="text-muted-foreground">
                  {[c.city, c.state].filter(Boolean).join(", ")} <span className="text-xs">({c.stateCode})</span>
                </span>
              ),
              phone: <span className="text-muted-foreground">{c.phone ?? "-"}</span>,
              outstanding: (() => {
                const owed = balances?.get(c.id);
                return owed ? (
                  <span className="grid justify-items-end">
                    <span className="font-semibold tabular-nums text-ink">{formatINR(owed.outstanding)}</span>
                    <span className="text-xs text-muted-foreground">
                      {owed.bills} {owed.bills === 1 ? "bill" : "bills"}
                    </span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">-</span>
                );
              })(),
              open: (
                <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              ),
            }))}
            dataKey="id"
            stripedRows
            rowHover
            pt={{ bodyRow: { className: "group relative" } }}
          >
            <Column field="name" header="Name" />
            <Column field="gstin" header="GSTIN" />
            <Column field="location" header="Location" />
            <Column field="phone" header="Phone" />
            {showBalances && <Column field="outstanding" header="Outstanding" align="right" />}
            <Column field="open" style={{ width: "2.5rem" }} />
          </DataTable>
        )}
      </TableCard>
    </div>
  );
}
