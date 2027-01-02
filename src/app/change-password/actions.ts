"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { changeOwnPassword } from "@/server/auth/change-password";
import { endSession, requireUser, startSession } from "@/server/auth/session";
import { SessionEndedError, UserError } from "@/server/errors";
import { getRequestMeta } from "@/server/request-meta";

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser({ allowMustChangePassword: true });
  try {
    const updated = await changeOwnPassword(
      user.id,
      {
        currentPassword: String(form.get("currentPassword") ?? ""),
        newPassword: String(form.get("newPassword") ?? ""),
        confirmPassword: String(form.get("confirmPassword") ?? ""),
      },
      await getRequestMeta(),
    );
    // Other devices are now logged out; give THIS browser a fresh session.
    await startSession({
      userId: updated.id,
      sessionVersion: updated.sessionVersion,
      mustChangePassword: updated.mustChangePassword,
    });
  } catch (error) {
    if (error instanceof SessionEndedError) {
      await endSession();
      redirect("/login");
    }
    if (error instanceof UserError) return { status: "error", message: error.message };
    throw error;
  }
  redirect("/?passwordChanged=1");
}
