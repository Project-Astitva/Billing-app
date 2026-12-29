"use server";
import { isBillingAccount } from "@/lib/billing/accounts";
import type { FormState } from "@/lib/form-state";
import { requireAdmin } from "@/server/auth/session";
import { updateSettings } from "@/server/settings/service";
import { runAction } from "@/server/web-action";
import { webContext } from "@/server/web-context";

export async function updateSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requireAdmin());
  const account = form.get("account");
  if (!isBillingAccount(account)) return { status: "error", message: "Unknown account" };
  const values = {
    ...Object.fromEntries(form),
    // Unticked checkboxes are simply missing from the form data.
    resetEachFinancialYear: form.get("resetEachFinancialYear") === "on",
    roundOffEnabled: form.get("roundOffEnabled") === "on",
  };
  return runAction(async () => {
    await updateSettings(ctx, account, values);
    return { status: "success", message: "Settings saved. They apply to bills issued from now on." };
  });
}
