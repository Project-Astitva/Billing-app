"use server";

import { redirect } from "next/navigation";
import { safeRedirectPath } from "@/lib/auth/session-token";
import type { FormState } from "@/lib/form-state";
import { attemptLogin } from "@/server/auth/login";
import { startSession } from "@/server/auth/session";
import { getRequestMeta } from "@/server/request-meta";

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "");
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "");

  const result = await attemptLogin({ username, password }, await getRequestMeta());
  if (!result.ok) {
    // Same message for every reason, so nobody can find out which usernames exist.
    return { status: "error", message: "Invalid username or password", values: { username } };
  }

  await startSession({
    userId: result.user.id,
    sessionVersion: result.user.sessionVersion,
    mustChangePassword: result.user.mustChangePassword,
  });
  redirect(result.user.mustChangePassword ? "/change-password" : safeRedirectPath(next));
}
