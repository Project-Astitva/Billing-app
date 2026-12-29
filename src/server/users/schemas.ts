import { z } from "zod";
import { normalizePermissions } from "@/lib/auth/permissions";
import { normalizeUsername, usernameProblem } from "@/lib/auth/username";

/** Fields an admin fills in when creating or editing a user. */
export const userInputSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100, "Name is too long"),
    username: z
      .string()
      .transform(normalizeUsername)
      .superRefine((value, ctx) => {
        const problem = usernameProblem(value);
        if (problem) ctx.addIssue({ code: "custom", message: problem });
      }),
    role: z.enum(["admin", "user"], { error: "Choose a role" }),
    permissions: z.array(z.string()).default([]).transform(normalizePermissions),
    telegramUserId: z
      .string()
      .trim()
      .default("")
      .transform((v) => (v === "" ? null : v))
      .pipe(z.string().regex(/^\d{1,20}$/, "Telegram user ID must be digits only").nullable()),
  })
  // Admins can do everything, so a stored permission list would only be confusing.
  .transform((v) => (v.role === "admin" ? { ...v, permissions: [] } : v));

export type UserInput = z.output<typeof userInputSchema>;

/** Read the user form's FormData into the shape userInputSchema expects. */
export function userInputFromForm(form: FormData) {
  return {
    name: form.get("name") ?? "",
    username: form.get("username") ?? "",
    role: form.get("role") ?? "",
    permissions: form.getAll("permissions").map(String),
    telegramUserId: form.get("telegramUserId") ?? "",
  };
}
