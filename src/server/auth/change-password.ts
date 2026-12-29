/**
 * A signed-in user changing their own password (also the forced change after an admin
 * creates the account or resets the password).
 *
 * Changing the password bumps session_version, which logs the user out on every OTHER device.
 * The caller then gives this browser a fresh session cookie.
 */
import { db } from "@/lib/db";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { writeAudit, type AuditContext } from "@/server/audit";
import { UserError } from "@/server/errors";

export async function changeOwnPassword(
  userId: string,
  input: { currentPassword: string; newPassword: string; confirmPassword: string },
  meta: { ip?: string | null; userAgent?: string | null },
): Promise<{ id: string; sessionVersion: number; mustChangePassword: boolean }> {
  const ctx: AuditContext = { userId, source: "web", ...meta };
  const user = await db.user.findFirst({ where: { id: userId, deletedAt: null, isActive: true } });
  if (!user) throw new UserError("Your account is not available");

  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    await writeAudit(db, ctx, {
      action: "auth.password_change_failed",
      entityType: "user",
      entityId: userId,
      after: { reason: "wrong_current_password" },
    });
    throw new UserError("Current password is incorrect");
  }

  const problem = passwordProblem(input.newPassword);
  if (problem) throw new UserError(problem);
  if (input.newPassword !== input.confirmPassword) throw new UserError("New passwords do not match");
  if (input.newPassword === input.currentPassword) {
    throw new UserError("New password must be different from the current one");
  }

  const passwordHash = await hashPassword(input.newPassword);

  return db.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } },
      select: { id: true, sessionVersion: true, mustChangePassword: true },
    });
    await writeAudit(tx, ctx, { action: "auth.password_change", entityType: "user", entityId: userId });
    return updated;
  });
}
