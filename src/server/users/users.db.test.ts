import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { hasTestDatabase, lastAudit, makeOnlyActiveAdmin, makeUser, uniqueUsername } from "../../../test/db-helpers";
import type { UserInput } from "./schemas";
import {
  createUser,
  deleteUser,
  resetPassword,
  restoreUser,
  setUserActive,
  unlockUser,
  updateUser,
} from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };

function input(overrides: Partial<UserInput> = {}): UserInput {
  return { name: "Staff", username: uniqueUsername("staff"), role: "user", permissions: ["bills.view"], telegramUserId: null, ...overrides };
}

async function newAdmin() {
  const admin = await makeUser({ role: "admin", name: "Admin" });
  return { admin, actor: { id: admin.id, role: "admin" as const } };
}

describe.skipIf(!hasTestDatabase)("user service", () => {
  it("only admins may manage users", async () => {
    const staff = await makeUser();
    await expect(createUser({ id: staff.id, role: "user" }, input(), meta)).rejects.toThrow(/Only an admin/);
  });

  it("creates a user with a one-time temporary password and logs it without secrets", async () => {
    const { actor } = await newAdmin();
    const { userId, temporaryPassword } = await createUser(actor, input(), meta);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.mustChangePassword).toBe(true);
    expect(await verifyPassword(temporaryPassword, user.passwordHash)).toBe(true);

    const audit = await lastAudit(userId, "user.create");
    expect(audit?.userId).toBe(actor.id);
    expect(JSON.stringify(audit)).not.toContain(user.passwordHash);
    expect(JSON.stringify(audit)).not.toContain(temporaryPassword);
  });

  it("keeps username and Telegram ID unique among non-deleted users only", async () => {
    const { actor } = await newAdmin();
    const telegramUserId = String(Date.now());
    const username = uniqueUsername("dup");
    const first = await createUser(actor, input({ username, telegramUserId }), meta);

    await expect(createUser(actor, input({ username }), meta)).rejects.toThrow(/username/);
    await expect(createUser(actor, input({ telegramUserId }), meta)).rejects.toThrow(/Telegram/);

    // After soft delete, the username can be used again…
    await deleteUser(actor, first.userId, meta);
    await createUser(actor, input({ username }), meta);
    // …but then the old user can't be restored while the new one has that username.
    await expect(restoreUser(actor, first.userId, meta)).rejects.toThrow(/username/);
  });

  it("the database itself refuses badly formed usernames", async () => {
    await expect(makeUser({ username: "Has Space" })).rejects.toThrow();
    await expect(makeUser({ username: "UPPER" })).rejects.toThrow();
    await expect(makeUser({ username: "a@b.in" })).rejects.toThrow();
  });

  // Regression: the text "false" is truthy, so a hand-made call could enable a disabled user.
  it("setUserActive refuses anything but a real true/false", async () => {
    const { actor } = await newAdmin();
    const target = await makeUser({ isActive: false });
    await expect(setUserActive(actor, target.id, "false" as unknown as boolean, meta)).rejects.toThrow(/Invalid request/);
    expect((await db.user.findUniqueOrThrow({ where: { id: target.id } })).isActive).toBe(false);
  });

  // Regression: an admin reset their own password on the Users page and was locked out – the
  // reset signs the account out before the one-time temporary password can be read.
  it("won't reset, disable or delete your own account", async () => {
    const { admin, actor } = await newAdmin();
    await expect(resetPassword(actor, admin.id, meta)).rejects.toThrow(/own account/);
    await expect(setUserActive(actor, admin.id, false, meta)).rejects.toThrow(/own account/);
    await expect(deleteUser(actor, admin.id, meta)).rejects.toThrow(/own account/);
    const row = await db.user.findUniqueOrThrow({ where: { id: admin.id } });
    expect(row).toMatchObject({ isActive: true, deletedAt: null, mustChangePassword: admin.mustChangePassword, sessionVersion: admin.sessionVersion });
  });

  it("never lets the last active admin be demoted, disabled or deleted", async () => {
    const { admin, actor } = await newAdmin();
    await makeOnlyActiveAdmin(admin.id);
    const self = { name: admin.name, username: admin.username, permissions: [], telegramUserId: null };
    // A disabled admin acting on the last active one (nobody may disable or delete themselves).
    const other = { id: (await makeUser({ role: "admin", isActive: false })).id, role: "admin" as const };

    await expect(updateUser(actor, admin.id, { ...self, role: "user" }, meta)).rejects.toThrow(/last active admin/);
    await expect(setUserActive(other, admin.id, false, meta)).rejects.toThrow(/last active admin/);
    await expect(deleteUser(other, admin.id, meta)).rejects.toThrow(/last active admin/);

    // With a second admin, it's allowed.
    await createUser(actor, input({ role: "admin" }), meta);
    await updateUser(actor, admin.id, { ...self, role: "user" }, meta);
    expect((await db.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe("user");
  });

  it("reset password: new temp password, forced change, unlocked, logged out everywhere", async () => {
    const { actor } = await newAdmin();
    const user = await makeUser({ failedAttempts: 3, lockedUntil: new Date(Date.now() + 600_000) });
    const { temporaryPassword } = await resetPassword(actor, user.id, meta);
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row).toMatchObject({
      mustChangePassword: true,
      failedAttempts: 0,
      lockedUntil: null,
      sessionVersion: user.sessionVersion + 1,
    });
    expect(await verifyPassword(temporaryPassword, row.passwordHash)).toBe(true);
  });

  it("unlock, disable (logs out), enable, delete, restore – each logged", async () => {
    const { actor } = await newAdmin();
    const user = await makeUser({ failedAttempts: 2, lockedUntil: new Date(Date.now() + 600_000) });

    await unlockUser(actor, user.id, meta);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).lockedUntil).toBeNull();

    await setUserActive(actor, user.id, false, meta);
    let row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.isActive).toBe(false);
    expect(row.sessionVersion).toBe(user.sessionVersion + 1);

    await setUserActive(actor, user.id, true, meta);
    await deleteUser(actor, user.id, meta);
    row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row.deletedById).toBe(actor.id);
    await expect(updateUser(actor, user.id, input(), meta)).rejects.toThrow(/deleted/);

    await restoreUser(actor, user.id, meta);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt).toBeNull();

    for (const action of ["user.unlock", "user.disable", "user.enable", "user.delete", "user.restore"]) {
      expect(await lastAudit(user.id, action), action).not.toBeNull();
    }
  });

  it("update records before and after", async () => {
    const { actor } = await newAdmin();
    const user = await makeUser({ name: "Old Name" });
    await updateUser(actor, user.id, input({ name: "New Name", username: user.username, permissions: ["bills.view", "bills.create"] }), meta);
    const audit = await lastAudit(user.id, "user.update");
    expect(audit?.before).toMatchObject({ name: "Old Name" });
    expect(audit?.after).toMatchObject({ name: "New Name", permissions: ["bills.view", "bills.create"] });
  });
});
