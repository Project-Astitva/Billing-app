import Link from "next/link";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { AccountBadge } from "@/components/account-badge";
import { BillStatusBadge } from "@/components/bill-status-badge";
import type { BillingAccount } from "@/lib/billing/accounts";
import { formatDisplayDate, fromDbDate } from "@/lib/billing/dates";
import { formatINR } from "@/lib/billing/money";
import { cn } from "@/lib/utils";

/** What the table needs to know about each bill. */
export interface BillsTableRow {
  id: string;
  number: string | null;
  account: BillingAccount;
  customer: { name: string } | null;
  date: Date;
  grandTotal: number;
  /** Received so far, in paise. */
  amountPaid: number;
  status: "draft" | "issued" | "cancelled";
  paymentStatus: "unpaid" | "partly_paid" | "paid";
}

/**
 * The list of bills on Home and on the Bills page (PrimeReact DataTable). Each row's cells are built
 * here on the server; the bill number link stretches over the whole row, so any click opens the bill.
 */
export function BillsTable({ bills }: { bills: BillsTableRow[] }) {
  return (
    <DataTable
      value={bills.map((bill) => ({
        id: bill.id,
        number: (
          <Link
            key="number"
            href={`/bills/${bill.id}`}
            className={cn(
              "text-[0.8125rem] font-semibold text-ink after:absolute after:inset-0 group-hover:text-primary",
              bill.number ? "font-mono" : "text-muted-foreground",
            )}
          >
            {bill.number ?? "Draft"}
          </Link>
        ),
        account: <AccountBadge key="account" account={bill.account} short />,
        customer: (
          <span key="customer" className="block max-w-[320px] truncate font-medium">
            {bill.customer?.name ?? <span className="text-muted-foreground">No customer</span>}
          </span>
        ),
        date: <span key="date" className="text-muted-foreground">{formatDisplayDate(fromDbDate(bill.date))}</span>,
        amount: (
          <span key="amount" className="grid justify-items-end">
            <span className="font-semibold">{formatINR(bill.grandTotal)}</span>
            {bill.status === "issued" && bill.paymentStatus === "partly_paid" && (
              <span className="text-xs text-muted-foreground">{formatINR(bill.grandTotal - bill.amountPaid)} due</span>
            )}
          </span>
        ),
        status: <BillStatusBadge key="status" status={bill.status} paymentStatus={bill.paymentStatus} />,
      }))}
      dataKey="id"
      stripedRows
      rowHover
      pt={{ bodyRow: { className: "group relative" } }}
    >
      <Column field="number" header="Bill" />
      <Column field="account" header="Account" />
      <Column field="customer" header="Customer" />
      <Column field="date" header="Date" />
      <Column field="amount" header="Amount" align="right" />
      <Column field="status" header="Status" align="right" />
    </DataTable>
  );
}
