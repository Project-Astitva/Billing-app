import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/server/auth/session";
import { NewCustomerForm } from "./new-customer-form";

export default async function NewCustomerPage() {
  await requirePermission("masters.manage");
  return (
    <div className="grid gap-6">
      <PageHeader back={{ href: "/customers", label: "Customers" }} title="New customer" />
      <NewCustomerForm />
    </div>
  );
}
