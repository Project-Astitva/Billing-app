"use server";
/** Server actions for /items. The rules live in src/server/masters/items.ts. */
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { requirePermission } from "@/server/auth/session";
import { createItem, setItemDeleted, updateItem } from "@/server/masters/items";
import { runAction } from "@/server/web-action";
import { webContext } from "@/server/web-context";

export async function createItemAction(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requirePermission("masters.manage"));
  let id = "";
  const result = await runAction(async () => {
    id = (await createItem(ctx, Object.fromEntries(form))).id;
    return { status: "success" };
  });
  if (result.status === "success") redirect(`/items/${id}?created=1`);
  return result;
}

export async function updateItemAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requirePermission("masters.manage"));
  return runAction(async () => {
    await updateItem(ctx, id, Object.fromEntries(form));
    return { status: "success", message: "Saved. Existing bills keep their old values." };
  });
}

export async function setItemDeletedAction(id: string, deleted: boolean): Promise<FormState> {
  const ctx = await webContext(await requirePermission("masters.manage"));
  return runAction(async () => {
    await setItemDeleted(ctx, id, deleted);
    return { status: "success", message: deleted ? "Deleted. Existing bills are not affected." : "Restored" };
  });
}
