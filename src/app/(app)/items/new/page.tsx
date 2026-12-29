import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/server/auth/session";
import { createItemAction } from "../actions";
import { ItemForm } from "../item-form";

export default async function NewItemPage() {
  await requirePermission("masters.manage");
  return (
    <div className="grid gap-6">
      <PageHeader back={{ href: "/items", label: "Items" }} title="New item" />
      <ItemForm action={createItemAction} submitLabel="Add item" />
    </div>
  );
}
