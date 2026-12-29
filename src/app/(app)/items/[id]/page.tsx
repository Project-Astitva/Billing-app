import { notFound } from "next/navigation";
import { Trash2, RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { DangerZone } from "@/components/danger-zone";
import { Notice } from "@/components/notice";
import { paiseToRupeesInput } from "@/lib/billing/money";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { isAdmin } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { getItem } from "@/server/masters/items";
import { webContext } from "@/server/web-context";
import { setItemDeletedAction, updateItemAction } from "../actions";
import { ItemForm } from "../item-form";

export default async function ItemPage({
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
  const item = await getItem(ctx, id);
  if (!item) notFound();

  return (
    <div className="grid gap-6">
      <PageHeader
        back={{ href: "/items", label: "Items" }}
        title={item.name}
        actions={
          isAdmin(user) && (
            <Link href={`/admin/activity?entity=item&id=${item.id}`} className="text-sm font-semibold text-primary hover:underline">
              History
            </Link>
          )
        }
      />
      {created && (
        <Notice severity="success">Item added.</Notice>
      )}
      {item.deletedAt ? (
        <div className="grid max-w-xl gap-4 rounded-xl border bg-card p-5 shadow-card">
          <p className="text-sm text-muted-foreground">
            This item was deleted on {item.deletedAt.toLocaleDateString("en-IN")}. Restore it to edit or use it again.
          </p>
          <ActionButton
            label="Restore item"
            icon={<RotateCcw />}
            run={setItemDeletedAction.bind(null, item.id, false)}
          />
        </div>
      ) : (
        <>
          <ItemForm
            action={updateItemAction.bind(null, item.id)}
            initial={{
              ...item,
              hsnSac: item.hsnSac ?? "",
              rate: paiseToRupeesInput(item.ratePaise),
              gstRate: item.gstRate.toString(),
            }}
            submitLabel="Save"
          />
          <DangerZone
            title="Delete this item"
            description="It is hidden from lists and can't be picked on new bills. Bills that already use it keep their values. You can restore it later."
          >
            <ActionButton
              icon={<Trash2 />}
              label="Delete item"
              variant="destructive"
              run={setItemDeletedAction.bind(null, item.id, true)}
              confirmText={`Delete ${item.name}? Bills that already use it keep their values. You can restore it later.`}
            />
          </DangerZone>
        </>
      )}
    </div>
  );
}
