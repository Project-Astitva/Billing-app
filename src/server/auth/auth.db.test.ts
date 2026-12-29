import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { hasTestDatabase, lastAudit, makeUser, uniqueUsername } from "../../../test/db-helpers";
import { changeOwnPassword } from "./change-password";
import { LOCKOUT_MINUTES, MAX_FAILED_ATTEMPTS, attemptLogin } from "./login";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };

describe.skipIf(!hasTestDatabase)("attemptLogin", () => {
  it("logs in with the right password (username is case-insensitive) and logs it", async () => {
    const user = await makeUser();
    const result = await attemptLogin({ username: `  ${user.username.toUpperCase()} `, password: "correct-password-1" }, meta);
    expect(result).toEqual({
      ok: true,
      user: { id: user.id, sessionVersion: user.sessionVersion, mustChangePassword: false },
    });
    const audit = await lastAudit(user.id, "auth.login_success");
    expect(audit).toMatchObject({ userId: user.id, source: "web", ip: "127.0.0.1", userAgent: "vitest" });
  });

  it("fails for an unknown username without revealing it, but logs the reason", async () => {
    const username = uniqueUsername("nobody");
    expect(await attemptLogin({ username, password: "whatever-123" }, meta)).toEqual({ ok: false });
    const audit = await db.auditLog.findFirst({ where: { action: "auth.login_failed" }, orderBy: { id: "desc" } });
    expect(audit?.after).toEqual({ username, reason: "unknown_username" });
  });

  it(`locks the account for ${LOCKOUT_MINUTES} minutes after ${MAX_FAILED_ATTEMPTS} wrong passwords`, async () => {
    const user = await makeUser();
    const t0 = new Date();
    for (let i = 1; i < MAX_FAILED_ATTEMPTS; i++) {
      expect((await attemptLogin({ username: user.username, password: "wrong" }, meta, t0)).ok).toBe(false);
    }
    let row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.failedAttempts).toBe(MAX_FAILED_ATTEMPTS - 1);
    expect(row.lockedUntil).toBeNull();

    await attemptLogin({ username: user.username, password: "wrong" }, meta, t0); // 5th
    row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.lockedUntil?.getTime()).toBe(t0.getTime() + LOCKOUT_MINUTES * 60_000);
    expect(await lastAudit(user.id, "auth.lockout")).not.toBeNull();

    // Even the right password is refused while locked…
    const during = new Date(t0.getTime() + 5 * 60_000);
    expect((await attemptLogin({ username: user.username, password: "correct-password-1" }, meta, during)).ok).toBe(false);

    // …and works again once the 15 minutes are over.
    const after = new Date(t0.getTime() + (LOCKOUT_MINUTES + 1) * 60_000);
    expect((await attemptLogin({ username: user.username, password: "correct-password-1" }, meta, after)).ok).toBe(true);
    row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.failedAttempts).toBe(0);
    expect(row.lockedUntil).toBeNull();
  });

  it("refuses disabled and deleted users", async () => {
    const disabled = await makeUser({ isActive: false });
    expect((await attemptLogin({ username: disabled.username, password: "correct-password-1" }, meta)).ok).toBe(false);
    expect((await lastAudit(disabled.id, "auth.login_failed"))?.after).toMatchObject({ reason: "disabled" });

    const deleted = await makeUser({ deletedAt: new Date() });
    expect((await attemptLogin({ username: deleted.username, password: "correct-password-1" }, meta)).ok).toBe(false);
  });
});

describe.skipIf(!hasTestDatabase)("changeOwnPassword", () => {
  const input = { currentPassword: "correct-password-1", newPassword: "brand-new-password", confirmPassword: "brand-new-password" };

  it("changes the password, clears the forced change and logs out other devices", async () => {
    const user = await makeUser({ mustChangePassword: true });
    const updated = await changeOwnPassword(user.id, input, meta);
    expect(updated).toEqual({ id: user.id, sessionVersion: user.sessionVersion + 1, mustChangePassword: false });

    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("brand-new-password", row.passwordHash)).toBe(true);

    const audit = await lastAudit(user.id, "auth.password_change");
    expect(JSON.stringify(audit)).not.toContain("brand-new-password");
  });

  it("explains what is wrong", async () => {
    const user = await makeUser();
    await expect(changeOwnPassword(user.id, { ...input, currentPassword: "nope" }, meta)).rejects.toThrow(/incorrect/);
    await expect(changeOwnPassword(user.id, { ...input, confirmPassword: "different-one" }, meta)).rejects.toThrow(/match/);
    await expect(changeOwnPassword(user.id, { ...input, newPassword: "short", confirmPassword: "short" }, meta)).rejects.toThrow(
      /at least/,
    );
    await expect(
      changeOwnPassword(user.id, { ...input, newPassword: "correct-password-1", confirmPassword: "correct-password-1" }, meta),
    ).rejects.toThrow(/different/);
  });
});

describe.skipIf(!hasTestDatabase)("audit_log", () => {
  it("cannot be changed or deleted", async () => {
    const entry = await db.auditLog.create({ data: { source: "system", action: "test.entry" } });
    await expect(db.auditLog.update({ where: { id: entry.id }, data: { action: "edited" } })).rejects.toThrow(/append-only/);
    await expect(db.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow(/append-only/);
  });
});
