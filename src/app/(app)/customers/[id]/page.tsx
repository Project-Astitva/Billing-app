import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2, RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { DangerZone } from "@/components/danger-zone";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { hasPermission, isAdmin } from "@/lib/auth/permissions";
import { formatINR } from "@/lib/billing/money";
import { requirePermission } from "@/server/auth/session";
import { customerBalances } from "@/server/billing";
import { getCustomer } from "@/server/masters/customers";
import { webContext } from "@/server/web-context";
import { setCustomerDeletedAction, updateCustomerAction } from "../actions";
import { CustomerForm } from "../customer-form";

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const user = await requirePermission("masters.manage");
  const ctx = await webContext(user);
  const { id } = await params;
  const { created } = await searchParams;
  const customer = await getCustomer(ctx, id);
  if (!customer) notFound();
  const canSeeBills = hasPermission(user, "bills.view");
  const owed = canSeeBills ? (await customerBalances(ctx, [customer.id])).get(customer.id) : undefined;

  return (
    <div className="grid gap-6">
      <PageHeader
        back={{ href: "/customers", label: "Customers" }}
        title={customer.name}
        actions={
          <>
            {canSeeBills && (
              <Link href={`/bills?q=${encodeURIComponent(customer.name)}`} className="text-sm font-semibold text-primary hover:underline">
                View bills
              </Link>
            )}
            {isAdmin(user) && (
              <Link href={`/admin/activity?entity=customer&id=${customer.id}`} className="text-sm font-semibold text-primary hover:underline">
                History
              </Link>
            )}
          </>
        }
      />
      {canSeeBills && (
        <div className="flex max-w-xl items-center justify-between gap-4 rounded-xl border bg-card px-5 py-4 shadow-card">
          <div className="grid gap-0.5">
            <span className="text-xs font-semibold text-muted-foreground">Outstanding</span>
            <span className="text-xl font-bold tabular-nums text-ink">{formatINR(owed?.outstanding ?? 0)}</span>
          </div>
          <span className="text-sm text-muted-foreground">
            {owed ? `${owed.bills} unpaid or part-paid ${owed.bills === 1 ? "bill" : "bills"}` : "Nothing due"}
          </span>
        </div>
      )}
      {created && (
        <Notice severity="success">Customer added.</Notice>
      )}
      {customer.deletedAt ? (
        <div className="grid max-w-xl gap-4 rounded-xl border bg-card p-5 shadow-card">
          <p className="text-sm text-muted-foreground">
            This customer was deleted on {customer.deletedAt.toLocaleDateString("en-IN")}. Restore them to edit or bill
            them again.
          </p>
          <ActionButton
            label="Restore customer"
            icon={<RotateCcw />}
            run={setCustomerDeletedAction.bind(null, customer.id, false)}
          />
        </div>
      ) : (
        <>
          <CustomerForm action={updateCustomerAction.bind(null, customer.id)} initial={customer} submitLabel="Save" />
          <DangerZone
            title="Delete this customer"
            description="It is hidden from lists and can't be picked on new bills. Bills already issued keep their details. You can restore the customer later."
          >
            <ActionButton
              icon={<Trash2 />}
              label="Delete customer"
              variant="destructive"
              run={setCustomerDeletedAction.bind(null, customer.id, true)}
              confirmText={`Delete ${customer.name}? Bills already issued keep their details. You can restore the customer later.`}
            />
          </DangerZone>
        </>
      )}
    </div>
  );
}
