import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/notice";
import { emptyLine } from "@/lib/bill-form";
import { hasPermission } from "@/lib/auth/permissions";
import { isBillingAccount } from "@/lib/billing/accounts";
import { todayInIndia } from "@/lib/billing/dates";
import { requirePermission } from "@/server/auth/session";
import { billFormOptions } from "@/server/billing";
import { webContext } from "@/server/web-context";
import { saveDraftAction } from "../actions";
import { BillForm } from "../bill-form";

export default async function NewBillPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string; account?: string }>;
}) {
  const user = await requirePermission("bills.create");
  const options = await billFormOptions(await webContext(user));
  const { customer, account } = await searchParams;

  return (
    <div className="grid gap-6">
      <PageHeader
        back={{ href: "/bills", label: "Bills" }}
        title="New bill"
        description="Choose the account, then the customer and items. It is saved as a draft and gets a number when you issue it."
      />
      {options.customers.length === 0 && (
        <Notice severity="info">
          There are no customers yet. A draft can be saved without one, but it needs a customer before it can be
          issued.
          {hasPermission(user, "masters.manage") && (
            <>
              {" "}
              <Link href="/customers/new" className="font-semibold text-primary hover:underline">
                Add a customer
              </Link>
            </>
          )}
        </Notice>
      )}
      <BillForm
        action={saveDraftAction.bind(null, null)}
        options={options}
        canAddCustomers={hasPermission(user, "masters.manage")}
        submitLabel="Save draft"
        initial={{
          // No account until the user picks one (or one is given in the link, e.g. ?account=cosmox).
          account: isBillingAccount(account) ? account : "",
          customerId: options.customers.some((c) => c.id === customer) ? customer! : "",
          date: todayInIndia(),
          dueDate: "",
          placeOfSupplyCode: "",
          gstType: "auto",
          reverseCharge: false,
          terms: "",
          notes: "",
          lines: [emptyLine("l0")],
        }}
      />
    </div>
  );
}
