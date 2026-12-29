"use server";
/**
 * Server actions for /customers. The rules live in src/server/masters/customers.ts;
 * these only connect the form to them.
 */
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { requirePermission } from "@/server/auth/session";
import { createCustomer, setCustomerDeleted, updateCustomer } from "@/server/masters/customers";
import { runAction } from "@/server/web-action";
import { webContext } from "@/server/web-context";

export async function createCustomerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requirePermission("masters.manage"));
  let id = "";
  const result = await runAction(async () => {
    id = (await createCustomer(ctx, Object.fromEntries(form))).id;
    return { status: "success" };
  });
  if (result.status === "success") redirect(`/customers/${id}?created=1`);
  return result;
}

export async function updateCustomerAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requirePermission("masters.manage"));
  return runAction(async () => {
    await updateCustomer(ctx, id, Object.fromEntries(form));
    return { status: "success", message: "Saved" };
  });
}

export async function setCustomerDeletedAction(id: string, deleted: boolean): Promise<FormState> {
  const ctx = await webContext(await requirePermission("masters.manage"));
  return runAction(async () => {
    await setCustomerDeleted(ctx, id, deleted);
    return { status: "success", message: deleted ? "Deleted. Existing bills are not affected." : "Restored" };
  });
}
