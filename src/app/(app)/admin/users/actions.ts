"use server";
/**
 * Server actions for /admin/users. Each one:
 *   1. checks the caller is an admin (requireAdmin),
 *   2. validates the form with zod,
 *   3. calls the user service (which checks admin again and enforces the rules),
 *   4. returns a FormState for the form to show.
 */
import { revalidatePath } from "next/cache";
import { fieldErrorsFrom, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/server/auth/session";
import { UserError } from "@/server/errors";
import { getRequestMeta } from "@/server/request-meta";
import { userInputFromForm, userInputSchema } from "@/server/users/schemas";
import {
  createUser,
  deleteUser,
  resetPassword,
  restoreUser,
  setUserActive,
  unlockUser,
  updateUser,
} from "@/server/users/service";

async function handle(work: () => Promise<FormState>): Promise<FormState> {
  try {
    const result = await work();
    revalidatePath("/admin/users", "layout");
    return result;
  } catch (error) {
    if (error instanceof UserError) return { status: "error", message: error.message };
    throw error;
  }
}

export async function createUserAction(_prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  const raw = userInputFromForm(form);
  const parsed = userInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: "Please fix the highlighted fields", fieldErrors: fieldErrorsFrom(parsed.error) };
  }
  return handle(async () => {
    const { userId, temporaryPassword } = await createUser(actor, parsed.data, await getRequestMeta());
    return { status: "success", message: "User created", entityId: userId, temporaryPassword };
  });
}

export async function updateUserAction(userId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAdmin();
  const parsed = userInputSchema.safeParse(userInputFromForm(form));
  if (!parsed.success) {
    return { status: "error", message: "Please fix the highlighted fields", fieldErrors: fieldErrorsFrom(parsed.error) };
  }
  return handle(async () => {
    await updateUser(actor, userId, parsed.data, await getRequestMeta());
    return { status: "success", message: "Saved" };
  });
}

export async function resetPasswordAction(userId: string): Promise<FormState> {
  const actor = await requireAdmin();
  return handle(async () => {
    const { temporaryPassword } = await resetPassword(actor, userId, await getRequestMeta());
    return {
      status: "success",
      message: "Password reset. The user is signed out everywhere and must choose a new password.",
      temporaryPassword,
    };
  });
}

export async function unlockUserAction(userId: string): Promise<FormState> {
  const actor = await requireAdmin();
  return handle(async () => {
    await unlockUser(actor, userId, await getRequestMeta());
    return { status: "success", message: "Unlocked" };
  });
}

export async function setUserActiveAction(userId: string, active: boolean): Promise<FormState> {
  const actor = await requireAdmin();
  return handle(async () => {
    await setUserActive(actor, userId, active, await getRequestMeta());
    return { status: "success", message: active ? "Enabled" : "Disabled and signed out everywhere" };
  });
}

export async function deleteUserAction(userId: string): Promise<FormState> {
  const actor = await requireAdmin();
  return handle(async () => {
    await deleteUser(actor, userId, await getRequestMeta());
    return { status: "success", message: "Deleted" };
  });
}

export async function restoreUserAction(userId: string): Promise<FormState> {
  const actor = await requireAdmin();
  return handle(async () => {
    await restoreUser(actor, userId, await getRequestMeta());
    return { status: "success", message: "Restored" };
  });
}
