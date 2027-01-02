/**
 * Checking a username + password (PLAN.md §9).
 *
 * - Every outcome gets the same answer for the person logging in: "Invalid username or password".
 *   Only the activity log records the real reason (unknown username, wrong password, locked, disabled).
 * - 5 wrong passwords in a row → account locked for 15 minutes.
 * - 20 failed sign-ins from one IP address within 15 minutes (any usernames) → that address is
 *   refused for a while without even checking the password. This stops someone trying one common
 *   password against many usernames, which the per-account lock above doesn't catch.
 * - This file doesn't touch cookies; the login page's server action does that on success.
 */
import { db } from "@/lib/db";
import { verifyAgainstDummy, verifyPassword } from "@/lib/auth/password";
import { normalizeUsername } from "@/lib/auth/username";
import { writeAudit, type AuditContext } from "@/server/audit";

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;
export const MAX_FAILED_PER_IP = 20;
export const IP_WINDOW_MINUTES = 15;

/** Failed sign-ins from this IP address in the last IP_WINDOW_MINUTES (from the activity log). */
async function recentFailuresFromIp(ip: string, now: Date): Promise<number> {
  return db.auditLog.count({
    where: {
      action: "auth.login_failed",
      ip,
      createdAt: { gte: new Date(now.getTime() - IP_WINDOW_MINUTES * 60_000) },
    },
  });
}

export type LoginResult =
  | { ok: true; user: { id: string; sessionVersion: number; mustChangePassword: boolean } }
  | { ok: false };

interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export async function attemptLogin(
  input: { username: string; password: string },
  meta: RequestMeta,
  now: Date = new Date(),
): Promise<LoginResult> {
  const username = normalizeUsername(input.username);
  const ctx = (userId: string | null): AuditContext => ({ userId, source: "web", ...meta });

  if (meta.ip && (await recentFailuresFromIp(meta.ip, now)) >= MAX_FAILED_PER_IP) {
    await verifyAgainstDummy(input.password); // same delay as a real check
    await writeAudit(db, ctx(null), { action: "auth.login_failed", after: { username, reason: "too_many_from_ip" } });
    return { ok: false };
  }

  const user = username ? await db.user.findFirst({ where: { username, deletedAt: null } }) : null;

  if (!user) {
    await verifyAgainstDummy(input.password); // same delay as a real check
    await writeAudit(db, ctx(null), { action: "auth.login_failed", after: { username, reason: "unknown_username" } });
    return { ok: false };
  }

  const base = { entityType: "user", entityId: user.id };

  if (user.lockedUntil && user.lockedUntil > now) {
    await verifyAgainstDummy(input.password);
    await writeAudit(db, ctx(user.id), {
      ...base,
      action: "auth.login_failed",
      after: { username, reason: "locked", lockedUntil: user.lockedUntil },
    });
    return { ok: false };
  }

  const passwordOk = await verifyPassword(input.password, user.passwordHash);

  if (!passwordOk) {
    await db.$transaction(async (tx) => {
      // increment in the database, so two quick attempts can't both read the old number
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { failedAttempts: { increment: 1 } },
        select: { failedAttempts: true },
      });
      await writeAudit(tx, ctx(user.id), {
        ...base,
        action: "auth.login_failed",
        after: { username, reason: "wrong_password", failedAttempts: updated.failedAttempts },
      });
      if (updated.failedAttempts >= MAX_FAILED_ATTEMPTS) {
        const lockedUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60_000);
        await tx.user.update({ where: { id: user.id }, data: { lockedUntil, failedAttempts: 0 } });
        await writeAudit(tx, ctx(user.id), { ...base, action: "auth.lockout", after: { username, lockedUntil } });
      }
    });
    return { ok: false };
  }

  if (!user.isActive) {
    await writeAudit(db, ctx(user.id), { ...base, action: "auth.login_failed", after: { username, reason: "disabled" } });
    return { ok: false };
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { failedAttempts: 0, lockedUntil: null } });
    await writeAudit(tx, ctx(user.id), { ...base, action: "auth.login_success", after: { username } });
  });

  return {
    ok: true,
    user: { id: user.id, sessionVersion: user.sessionVersion, mustChangePassword: user.mustChangePassword },
  };
}
