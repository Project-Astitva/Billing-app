import { notFound } from "next/navigation";
import Link from "next/link";
import { Ban, FilePlus2, History, IndianRupee, Pencil, Send, Undo2 } from "lucide-react";
import { AccountBadge } from "@/components/account-badge";
import { BillStatusBadge } from "@/components/bill-status-badge";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/notice";
import { Card } from "primereact/card";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { Tag } from "primereact/tag";
import { hasPermission, isAdmin } from "@/lib/auth/permissions";
import { accountUsesGst } from "@/lib/billing/accounts";
import { amountInWords } from "@/lib/billing/amount-in-words";
import { formatDisplayDate, fromDbDate, todayInIndia } from "@/lib/billing/dates";
import { formatINR } from "@/lib/billing/money";
import { requirePermission } from "@/server/auth/session";
import { getBill, type CustomerSnapshot } from "@/server/billing";
import { webContext } from "@/server/web-context";
import { BillActions } from "./bill-actions";
import { PaymentsPanel } from "./payments-panel";

export default async function BillPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const user = await requirePermission("bills.view");
  const { id } = await params;
  const { saved } = await searchParams;
  const bill = await getBill(await webContext(user), id);
  if (!bill) notFound();

  const isDraft = bill.status === "draft";
  const gst = accountUsesGst(bill.account);
  const intra = bill.gstType === "intra";
  // Issued bills show the details as they were on the day of issue.
  const customer: CustomerSnapshot | null = isDraft
    ? bill.customer
    : (bill.customerSnapshot as CustomerSnapshot | null);
  const when = (d: Date) =>
    d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });

  const history = [
    {
      icon: FilePlus2,
      label: "Created",
      at: bill.createdAt,
      by: bill.createdBy.name,
    },
    ...(bill.issuedAt
      ? [
          {
            icon: Send,
            label: "Issued",
            at: bill.issuedAt,
            by: bill.issuedBy?.name,
          },
        ]
      : []),
    ...(bill.editedAt
      ? [{ icon: Pencil, label: "Last edited", at: bill.editedAt, by: bill.editedBy?.name }]
      : []),
    ...bill.payments.flatMap((p) => [
      {
        icon: IndianRupee,
        label: `Payment ${formatINR(p.amount)}`,
        at: p.createdAt,
        by: p.recordedBy.name,
      },
      ...(p.reversedAt
        ? [{ icon: Undo2, label: `Payment ${formatINR(p.amount)} reversed`, at: p.reversedAt, by: p.reversedBy?.name }]
        : []),
    ]),
    ...(bill.cancelledAt
      ? [
          {
            icon: Ban,
            label: "Cancelled",
            at: bill.cancelledAt,
            by: bill.cancelledBy?.name,
          },
        ]
      : []),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  return (
    <div className="grid gap-6">
      <PageHeader
        back={{ href: "/bills", label: "Bills" }}
        title={bill.number ?? "Draft bill"}
        titleClassName={bill.number ? "font-mono text-2xl font-bold text-ink sm:text-[1.75rem]" : undefined}
        badges={
          <>
            <AccountBadge account={bill.account} />
            <BillStatusBadge status={bill.status} paymentStatus={bill.paymentStatus} />
            {bill.source !== "web" && (
              <Tag value={`via ${bill.source}`} severity="secondary" rounded />
            )}
          </>
        }
        description={
          <>
            {customer?.name ?? "No customer yet"} · {formatDisplayDate(fromDbDate(bill.date))}
          </>
        }
      />

      {saved && isDraft && (
        <Notice severity="success">Draft saved. Check it, then issue it to give it a bill number.</Notice>
      )}
      {saved && !isDraft && (
        <Notice severity="success">Changes saved. Download the PDF again to get the updated bill.</Notice>
      )}
      {bill.status === "cancelled" && (
        <Notice severity="error">
          Cancelled{bill.cancelledAt && ` on ${when(bill.cancelledAt)}`}
          {bill.cancelledBy && ` by ${bill.cancelledBy.name}`}. Reason: {bill.cancelReason}
        </Notice>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="grid min-w-0 grid-cols-1 gap-6">
          {/* No padding of its own: the sections inside set their own. */}
          <Card pt={{ body: { className: "p-0" }, content: { className: "p-0" } }}>
            {/* Who and when */}
            <div className="grid gap-6 p-6 sm:grid-cols-2">
              <div className="grid content-start gap-1.5 text-sm">
                <p className="text-xs font-semibold text-muted-foreground">Bill to</p>
                {customer ? (
                  <>
                    <p className="text-base font-bold text-ink">{customer.name}</p>
                    {gst && (
                      <p className="w-fit rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs">
                        {customer.gstin ?? "Unregistered"}
                      </p>
                    )}
                    <p className="text-muted-foreground">{customer.address}</p>
                    <p className="text-muted-foreground">
                      {[customer.city, customer.pincode].filter(Boolean).join(" - ")}
                      {(customer.city || customer.pincode) && ", "}
                      {customer.state}
                      {gst && ` (${customer.stateCode})`}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">No customer chosen yet</p>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/50 p-4 text-sm">
                <Meta label="Bill date" value={formatDisplayDate(fromDbDate(bill.date))} />
                <Meta label="Due date" value={bill.dueDate ? formatDisplayDate(fromDbDate(bill.dueDate)) : "Not set"} />
                {gst ? (
                  <>
                    <Meta label="Place of supply" value={`${bill.placeOfSupply} (${bill.placeOfSupplyCode})`} />
                    <Meta label="GST" value={intra ? "CGST + SGST" : "IGST"} />
                    <Meta label="Reverse charge" value={bill.reverseCharge ? "Yes" : "No"} />
                  </>
                ) : (
                  <Meta label="GST" value="None (no GST on this account)" />
                )}
              </dl>
            </div>

            {/* Lines */}
            <div className="overflow-x-auto border-y">
              <DataTable
                value={bill.items.map((l) => ({
                  id: l.id,
                  item: (
                    <div>
                      <div className="font-semibold text-ink">{l.name}</div>
                      {l.description && <div className="text-xs text-muted-foreground">{l.description}</div>}
                    </div>
                  ),
                  hsn: <span className="font-mono text-xs">{l.hsnSac ?? <span className="text-muted-foreground">-</span>}</span>,
                  qty: (
                    <>
                      {l.qty.toString()} {l.unit !== "NOS" && <span className="text-muted-foreground">{l.unit}</span>}
                    </>
                  ),
                  rate: formatINR(l.ratePaise),
                  disc: (
                    <span className="text-muted-foreground">
                      {l.discountPct.isZero() ? "-" : `${l.discountPct.toString()}%`}
                    </span>
                  ),
                  gstRate: `${l.gstRate.toString()}%`,
                  tax: (
                    <span className="text-xs text-muted-foreground">
                      {intra ? (
                        <>
                          {formatINR(l.cgst)}
                          <br />
                          {formatINR(l.sgst)}
                        </>
                      ) : (
                        formatINR(l.igst)
                      )}
                    </span>
                  ),
                  total: <span className="font-semibold text-ink">{formatINR(l.total)}</span>,
                }))}
                dataKey="id"
              >
                <Column field="item" header="Item" style={{ minWidth: "14rem" }} />
                {gst && <Column field="hsn" header="HSN/SAC" />}
                <Column field="qty" header="Qty" align="right" />
                <Column field="rate" header="Rate" align="right" />
                <Column field="disc" header="Disc" align="right" />
                {gst && <Column field="gstRate" header="GST" align="right" />}
                {gst && <Column field="tax" header={intra ? "CGST / SGST" : "IGST"} align="right" />}
                <Column field="total" header="Total" align="right" />
              </DataTable>
            </div>

            {/* Totals */}
            <div className="flex flex-col-reverse gap-6 p-6 sm:flex-row sm:items-end sm:justify-between">
              <div className="grid max-w-sm gap-1">
                <p className="text-xs font-semibold text-muted-foreground">Amount in words</p>
                <p className="text-sm font-medium text-foreground">{amountInWords(bill.grandTotal)}</p>
              </div>
              <div className="grid w-full gap-2 text-sm sm:max-w-xs">
                <TotalRow label="Subtotal" value={formatINR(bill.subtotal)} />
                {gst &&
                  (intra ? (
                    <>
                      <TotalRow label="CGST" value={formatINR(bill.cgst)} />
                      <TotalRow label="SGST" value={formatINR(bill.sgst)} />
                    </>
                  ) : (
                    <TotalRow label="IGST" value={formatINR(bill.igst)} />
                  ))}
                {bill.roundOff !== 0 && (
                  <TotalRow label="Round off" value={(bill.roundOff > 0 ? "+" : "") + formatINR(bill.roundOff)} />
                )}
                <div className="mt-1 flex items-center justify-between rounded-lg bg-accent px-3 py-2.5 text-accent-foreground">
                  <span className="font-semibold">Grand total</span>
                  <span className="text-lg font-bold tabular-nums">{formatINR(bill.grandTotal)}</span>
                </div>
              </div>
            </div>
          </Card>

          {bill.status === "issued" && (
            <Card title="Payments">
              <PaymentsPanel
                billId={bill.id}
                number={bill.number ?? ""}
                grandTotal={bill.grandTotal}
                amountPaid={bill.amountPaid}
                today={todayInIndia()}
                canRecord={hasPermission(user, "payments.record")}
                canReverse={isAdmin(user)}
                payments={bill.payments.map((p) => ({
                  id: p.id,
                  amount: p.amount,
                  date: fromDbDate(p.date),
                  mode: p.mode,
                  reference: p.reference,
                  recordedBy: p.recordedBy.name,
                  reversed: p.reversedAt
                    ? { at: when(p.reversedAt), by: p.reversedBy?.name ?? null, reason: p.reversalReason }
                    : null,
                }))}
              />
            </Card>
          )}

          {(bill.terms || bill.notes) && (
            <Card>
              <div className="grid gap-6 text-sm sm:grid-cols-2">
                {bill.terms && (
                  <div className="grid content-start gap-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">Terms &amp; conditions</p>
                    <p className="leading-relaxed whitespace-pre-line">{bill.terms}</p>
                  </div>
                )}
                {bill.notes && (
                  <div className="grid content-start gap-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">Notes</p>
                    <p className="leading-relaxed whitespace-pre-line">{bill.notes}</p>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="grid gap-6 lg:sticky lg:top-10">
          <Card title="Actions">
              <BillActions
                bill={{
                  id: bill.id,
                  number: bill.number,
                  status: bill.status,
                  paymentStatus: bill.paymentStatus,
                  hasCustomer: !!bill.customerId,
                }}
                can={{
                  edit: hasPermission(user, "bills.edit"),
                  issue: hasPermission(user, "bills.create"),
                  cancel: hasPermission(user, "bills.cancel"),
                  download: hasPermission(user, "bills.download"),
                }}
              />
          </Card>
          <Card title="History">
              <ol className="grid gap-4">
                {history.map((h, i) => (
                  <li key={`${h.label}-${h.at.getTime()}`} className="relative flex gap-3">
                    {i < history.length - 1 && (
                      <span aria-hidden className="absolute top-8 bottom-[-12px] left-[13px] w-px bg-border" />
                    )}
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-sm border bg-card text-muted-foreground">
                      <h.icon className="size-3.5" />
                    </span>
                    <div className="grid gap-0.5 text-sm">
                      <span className="font-semibold text-ink">{h.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {when(h.at)}
                        {h.by && ` by ${h.by}`}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
              {isAdmin(user) && (
                <Link
                  href={`/admin/activity?entity=bill&id=${bill.id}`}
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  <History className="size-3.5" />
                  Full activity log
                </Link>
              )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-ink">{value}</dd>
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between px-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}
