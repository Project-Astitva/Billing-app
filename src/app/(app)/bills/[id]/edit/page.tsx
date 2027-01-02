import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { fromDbDate } from "@/lib/billing/dates";
import { gstTypeFor } from "@/lib/billing/gst";
import { DEFAULT_HSN_SAC } from "@/lib/billing/gst-rates";
import { paiseToRupeesInput } from "@/lib/billing/money";
import { requirePermission } from "@/server/auth/session";
import { billFormOptions, getBill } from "@/server/billing";
import { webContext } from "@/server/web-context";
import { saveDraftAction, saveIssuedBillAction } from "../../actions";
import { BillForm } from "../../bill-form";

export default async function EditBillPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("bills.edit");
  const ctx = await webContext(user);
  const { id } = await params;
  const bill = await getBill(ctx, id);
  if (!bill) notFound();
  if (bill.status === "cancelled") redirect(`/bills/${id}`); // cancelled bills never change
  const issued = bill.status === "issued";

  const options = await billFormOptions(ctx);
  // A draft may point at a customer that was deleted since; keep it selectable so the form still shows it.
  if (bill.customer && !options.customers.some((c) => c.id === bill.customer!.id)) {
    const c = bill.customer;
    options.customers.unshift({
      id: c.id,
      name: `${c.name} (deleted)`,
      gstin: c.gstin,
      city: c.city,
      state: c.state,
      stateCode: c.stateCode,
    });
  }

  // "Automatic" is judged against the state of the bill's own account.
  const supplierStateCode = options.accounts.find((a) => a.account === bill.account)!.supplierStateCode;

  return (
    <div className="grid gap-6">
      <PageHeader
        back={{ href: `/bills/${id}`, label: issued ? `Back to ${bill.number}` : "Back to the draft" }}
        title={issued ? `Edit ${bill.number}` : "Edit draft"}
        description={
          issued
            ? "This bill is already issued. It keeps its number and account; everything else can change. The customer's details are taken fresh from the customer list."
            : "Change anything you like, even the account. The bill gets its number only when it is issued."
        }
      />
      <BillForm
        action={issued ? saveIssuedBillAction.bind(null, id) : saveDraftAction.bind(null, id)}
        options={options}
        canAddCustomers={hasPermission(user, "masters.manage")}
        submitLabel={issued ? "Save changes" : "Save draft"}
        issuedNumber={issued ? bill.number! : undefined}
        initial={{
          account: bill.account,
          customerId: bill.customerId ?? "",
          date: fromDbDate(bill.date),
          dueDate: bill.dueDate ? fromDbDate(bill.dueDate) : "",
          // Automatic unless it differs from what automatic would choose
          placeOfSupplyCode:
            bill.placeOfSupplyCode === (bill.customer?.stateCode ?? supplierStateCode) ? "" : bill.placeOfSupplyCode,
          gstType: bill.gstType === gstTypeFor(bill.placeOfSupplyCode, supplierStateCode) ? "auto" : bill.gstType,
          reverseCharge: bill.reverseCharge,
          terms: bill.terms ?? "",
          notes: bill.notes ?? "",
          lines: bill.items.map((l) => ({
            key: l.id,
            itemId: l.itemId,
            name: l.name,
            description: l.description ?? "",
            hsnSac: l.hsnSac ?? DEFAULT_HSN_SAC,
            qty: l.qty.toString(),
            unit: l.unit,
            rate: paiseToRupeesInput(l.ratePaise),
            discountPct: l.discountPct.toString(),
            gstRate: l.gstRate.toString(),
          })),
        }}
      />
    </div>
  );
}
