import Link from "next/link";
import { ChevronRight, Package, Plus } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { DeletedBadge, ListSearch } from "@/components/list-search";
import { PageHeader } from "@/components/page-header";
import { TableCard } from "@/components/table-card";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { formatINR } from "@/lib/billing/money";
import { linkButton } from "@/lib/prime";
import { requirePermission } from "@/server/auth/session";
import { listItems } from "@/server/masters/items";
import { webContext } from "@/server/web-context";

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ q?: string; deleted?: string }> }) {
  const ctx = await webContext(await requirePermission("masters.manage"));
  const { q, deleted } = await searchParams;
  const items = await listItems(ctx, {
    search: q,
    includeDeleted: deleted === "1",
  });

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Items"
        description="Services and products you sell, with their usual rate and GST. Pick them on a bill to fill a line in one click."
        actions={
          <Link href="/items/new" className={linkButton()}>
            <Plus strokeWidth={2.5} />
            New item
          </Link>
        }
      />

      <TableCard toolbar={<ListSearch q={q} deleted={deleted === "1"} placeholder="Search name or HSN/SAC" />}>
        {items.length === 0 ? (
          <EmptyState
            icon={Package}
            title={q ? "No items match your search" : "No items yet"}
            description={
              q
                ? "Try a shorter name or an HSN/SAC code."
                : "Save the services you bill often, like reels or website design."
            }
            action={
              !q && (
                <Link href="/items/new" className={linkButton()}>
                  <Plus strokeWidth={2.5} /> Add the first item
                </Link>
              )
            }
          />
        ) : (
          // Each row's cells are built here on the server; PrimeReact's DataTable lays them out.
          // The name link stretches over the whole row (after:inset-0), so any click opens the item.
          <DataTable
            value={items.map((item) => ({
              id: item.id,
              name: (
                <div className={item.deletedAt ? "max-w-[360px] opacity-60" : "max-w-[360px]"}>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/items/${item.id}`}
                      className="font-semibold text-ink after:absolute after:inset-0 group-hover:text-primary"
                    >
                      {item.name}
                    </Link>
                    {item.deletedAt && <DeletedBadge />}
                  </div>
                  {item.description && <div className="truncate text-xs text-muted-foreground">{item.description}</div>}
                </div>
              ),
              hsn: item.hsnSac ? (
                <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs">{item.hsnSac}</span>
              ) : (
                <span className="text-muted-foreground">-</span>
              ),
              unit: <span className="text-muted-foreground">{item.unit}</span>,
              rate: <span className="font-semibold">{formatINR(item.ratePaise)}</span>,
              gst: `${item.gstRate.toString()}%`,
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
            <Column field="hsn" header="HSN/SAC" />
            <Column field="unit" header="Unit" />
            <Column field="rate" header="Rate" align="right" />
            <Column field="gst" header="GST" align="right" />
            <Column field="open" style={{ width: "2.5rem" }} />
          </DataTable>
        )}
      </TableCard>
    </div>
  );
}
