/**
 * User management (admin only) – PLAN.md §9.
 *
 * Every function:
 *   1. checks the actor is an admin (even though the page already did – never trust only the UI),
 *   2. makes the change and writes the activity log in ONE transaction,
 *   3. throws UserError with a readable message when a rule is broken.
 *
 * Rules enforced here:
 *   - nothing is hard-deleted (deleted_at / deleted_by),
 *   - the last active admin can't be deleted, disabled or turned into a normal user,
 *   - reset / disable / delete bump session_version → that user is logged out everywhere,
 *   - username and Telegram ID must be unique among non-deleted users (database index).
 */
import type { Prisma, User } from "@prisma/client";
import { db } from "@/lib/db";
import { generateTemporaryPassword, hashPassword } from "@/lib/auth/password";
import { writeAudit, type AuditContext } from "@/server/audit";
import { UserError, isUniqueViolation, isWriteConflict, uniqueViolationFields } from "@/server/errors";
import type { UserInput } from "./schemas";

export interface Actor {
  id: string;
  role: "admin" | "user";
}

interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

/** The fields we show in the activity log. Never includes the password hash. */
export function auditView(user: User) {
  return {
    name: user.name,
    username: user.username,
    role: user.role,
    permissions: user.permissions,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    telegramUserId: user.telegramUserId,
    lockedUntil: user.lockedUntil,
    deletedAt: user.deletedAt,
  };
}

function assertAdmin(actor: Actor): void {
  if (actor.role !== "admin") throw new UserError("Only an admin can manage users");
}

/**
 * An admin can't reset, disable or delete their OWN account from the Users page: each of these
 * signs the account out everywhere, so they would lock themselves out (a reset shows the new
 * temporary password only once, after the session is already gone). Own password: Change password.
 */
function assertNotSelf(actor: Actor, userId: string, what: string): void {
  if (actor.id === userId) {
    throw new UserError(`You can't ${what} your own account here. To change your password, use Change password in the menu.`);
  }
}

function auditContext(actor: Actor, meta: RequestMeta): AuditContext {
  return { userId: actor.id, source: "web", ...meta };
}

/** Throw unless at least one OTHER active, non-deleted admin exists. */
async function assertAnotherActiveAdmin(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const others = await tx.user.count({
    where: { role: "admin", isActive: true, deletedAt: null, id: { not: userId } },
  });
  if (others === 0) {
    throw new UserError("This is the last active admin. Make another user an admin first.");
  }
}

function isActiveAdmin(user: User): boolean {
  return user.role === "admin" && user.isActive && !user.deletedAt;
}

/**
 * Run a change in a SERIALIZABLE transaction. That's the strictest level: if two admins
 * e.g. demote each other at the same moment, one of them gets an error instead of both
 * succeeding and leaving no admin at all.
 */
async function inTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(fn, { isolationLevel: "Serializable" });
  } catch (error) {
    if (isWriteConflict(error)) {
      throw new UserError("Someone else changed users at the same moment. Please try again.");
    }
    if (isUniqueViolation(error)) {
      const fields = uniqueViolationFields(error).join(" ");
      if (fields.includes("telegram")) throw new UserError("Another user already has this Telegram user ID");
      throw new UserError("Another user already uses this username");
    }
    throw error;
  }
}

async function loadUser(tx: Prisma.TransactionClient, userId: string): Promise<User> {
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (!user) throw new UserError("User not found");
  return user;
}

async function loadLiveUser(tx: Prisma.TransactionClient, userId: string): Promise<User> {
  const user = await loadUser(tx, userId);
  if (user.deletedAt) throw new UserError("This user is deleted. Restore them first.");
  return user;
}

// ───────────────────────── Reading ─────────────────────────

export async function listUsers(actor: Actor, options: { includeDeleted?: boolean } = {}) {
  assertAdmin(actor);
  return db.user.findMany({
    where: options.includeDeleted ? {} : { deletedAt: null },
    orderBy: [{ deletedAt: { sort: "desc", nulls: "first" } }, { name: "asc" }],
    omit: { passwordHash: true },
  });
}

export async function getUser(actor: Actor, userId: string) {
  assertAdmin(actor);
  return db.user.findUnique({ where: { id: userId }, omit: { passwordHash: true } });
}

// ───────────────────────── Changes ─────────────────────────

/** Creates the user with a random temporary password, which is returned ONCE to show the admin. */
export async function createUser(actor: Actor, input: UserInput, meta: RequestMeta) {
  assertAdmin(actor);
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const user = await inTransaction(async (tx) => {
    const created = await tx.user.create({
      data: { ...input, passwordHash, mustChangePassword: true },
    });
    await writeAudit(tx, auditContext(actor, meta), {
      action: "user.create",
      entityType: "user",
      entityId: created.id,
      after: auditView(created),
    });
    return created;
  });
  return { userId: user.id, temporaryPassword };
}

export async function updateUser(actor: Actor, userId: string, input: UserInput, meta: RequestMeta) {
  assertAdmin(actor);
  await inTransaction(async (tx) => {
    const before = await loadLiveUser(tx, userId);
    if (isActiveAdmin(before) && input.role !== "admin") await assertAnotherActiveAdmin(tx, userId);

    const after = await tx.user.update({ where: { id: userId }, data: input });
    await writeAudit(tx, auditContext(actor, meta), {
      action: "user.update",
      entityType: "user",
      entityId: userId,
      before: auditView(before),
      after: auditView(after),
    });
  });
}

/** New random temporary password (returned once), forced change at next login, unlocks, logs out everywhere. */
export async function resetPassword(actor: Actor, userId: string, meta: RequestMeta) {
  assertAdmin(actor);
  assertNotSelf(actor, userId, "reset the password of");
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  await inTransaction(async (tx) => {
    const before = await loadLiveUser(tx, userId);
    const after = await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedAttempts: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 },
      },
    });
    await writeAudit(tx, auditContext(actor, meta), {
      action: "user.reset_password",
      entityType: "user",
      entityId: userId,
      before: auditView(before),
      after: auditView(after),
    });
  });
  return { temporaryPassword };
}

export async function unlockUser(actor: Actor, userId: string, meta: RequestMeta) {
  assertAdmin(actor);
  await inTransaction(async (tx) => {
    const before = await loadLiveUser(tx, userId);
    const after = await tx.user.update({ where: { id: userId }, data: { failedAttempts: 0, lockedUntil: null } });
    await writeAudit(tx, auditContext(actor, meta), {
      action: "user.unlock",
      entityType: "user",
      entityId: userId,
      before: auditView(before),
      after: auditView(after),
    });
  });
}

export async function setUserActive(actor: Actor, userId: string, active: boolean, meta: RequestMeta) {
  assertAdmin(actor);
  // Server actions can be called with any value (e.g. the text "false"), not only a true/false.
  if (typeof active !== "boolean") throw new UserError("Invalid request");
  if (!active) assertNotSelf(actor, userId, "disable");
  await inTransaction(async (tx) => {
    const before = await loadLiveUser(tx, userId);
    if (before.isActive === active) return;
    if (!active && isActiveAdmin(before)) await assertAnotherActiveAdmin(tx, userId);

    const after = await tx.user.update({
      where: { id: userId },
      // disabling logs them out everywhere
      data: active ? { isActive: true } : { isActive: false, sessionVersion: { increment: 1 } },
    });
    await writeAudit(tx, auditContext(actor, meta), {
      action: active ? "user.enable" : "user.disable",
      entityType: "user",
      entityId: userId,
      before: auditView(before),
      after: auditView(after),
    });
  });
}

/** Soft delete: the row stays (bills and the log still point to it), the user can no longer log in. */
export async function deleteUser(actor: Actor, userId: string, meta: RequestMeta) {
  assertAdmin(actor);
  assertNotSelf(actor, userId, "delete");
  await inTransaction(async (tx) => {
    const before = await loadLiveUser(tx, userId);
    if (isActiveAdmin(before)) await assertAnotherActiveAdmin(tx, userId);

    const after = await tx.user.update({
      where: { id: userId },
      data: { deletedAt: new Date(), deletedById: actor.id, sessionVersion: { increment: 1 } },
    });
    await writeAudit(tx, auditContext(actor, meta), {
      action: "user.delete",
      entityType: "user",
      entityId: userId,
      before: auditView(before),
      after: auditView(after),
    });
  });
}

export async function restoreUser(actor: Actor, userId: string, meta: RequestMeta) {
  assertAdmin(actor);
  await inTransaction(async (tx) => {
    const before = await loadUser(tx, userId);
    if (!before.deletedAt) throw new UserError("This user is not deleted");

    // Fails with "Another user already uses this username" if the username was reused meanwhile.
    const after = await tx.user.update({ where: { id: userId }, data: { deletedAt: null, deletedById: null } });
    await writeAudit(tx, auditContext(actor, meta), {
      action: "user.restore",
      entityType: "user",
      entityId: userId,
      before: auditView(before),
      after: auditView(after),
    });
  });
}
