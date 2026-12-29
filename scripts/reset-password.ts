/**
 * Set a new password when nobody can sign in (e.g. the only admin forgot theirs):
 *   npm run reset-password
 *
 * Normally an admin resets passwords on the Users page. This script is the way back in when that
 * isn't possible. Like create-admin it needs no login: anyone who can run it already has the
 * database credentials in .env.local. It uses the database in .env.local (the TEST branch while
 * we build; on the live database only when you run it with the live credentials).
 *
 * It also unlocks the user (after too many wrong tries) and signs them out on every device.
 * The password is not shown while typing and is stored only as a bcrypt hash.
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword, passwordProblem } from "../src/lib/auth/password";
import { normalizeUsername } from "../src/lib/auth/username";
import { ask, closeInput } from "./lib/ask";

const prisma = new PrismaClient();

async function main() {
  console.log("Set a new password for Project Astitva Billing\n");

  const admins = await prisma.user.findMany({
    where: { role: "admin", deletedAt: null },
    select: { username: true, isActive: true },
    orderBy: { username: "asc" },
  });
  console.log(`Admin usernames: ${admins.map((a) => a.username + (a.isActive ? "" : " (disabled)")).join(", ") || "none"}\n`);

  const username = normalizeUsername(await ask("Username: "));
  const user = await prisma.user.findFirst({ where: { username, deletedAt: null } });
  if (!user) throw new Error(`There is no user "${username}"`);

  const password = await ask("New password (hidden, at least 10 characters): ", { hidden: true });
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if ((await ask("Repeat new password: ", { hidden: true })) !== password) throw new Error("Passwords do not match");

  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        failedAttempts: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        userId: null,
        source: "system",
        action: "user.reset_password",
        entityType: "user",
        entityId: user.id,
        after: { username: user.username, via: "reset-password script" },
      },
    });
  });

  console.log(`\nPassword changed for ${user.name} (${user.username}). You can sign in with it now.`);
  if (!user.isActive) console.log("Note: this user is disabled, so they still can't sign in until an admin enables them.");
}

main()
  .catch((error: unknown) => {
    console.error(`\nNot changed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeInput();
    await prisma.$disconnect();
  });
