/**
 * Create an admin from the command line:   npm run create-admin
 *
 * This is how the FIRST admin is made (there is no public sign-up). It asks for name, username and
 * password; the password is not shown while typing and is stored only as a bcrypt hash.
 * Anyone who can run this already has the database credentials, so it needs no login itself.
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword, passwordProblem } from "../src/lib/auth/password";
import { normalizeUsername, usernameProblem } from "../src/lib/auth/username";
import { ask, closeInput } from "./lib/ask";

const prisma = new PrismaClient();

// ── Creating the admin ───────────────────────────────────────────

async function main() {
  console.log("Create an admin for Project Astitva Billing\n");

  const name = (await ask("Name: ")).trim();
  if (!name) throw new Error("Name is required");

  const username = normalizeUsername(await ask("Username (used to sign in): "));
  const usernameError = usernameProblem(username);
  if (usernameError) throw new Error(usernameError);

  const existing = await prisma.user.findFirst({ where: { username, deletedAt: null } });
  if (existing) throw new Error(`The username "${username}" is already taken. Use the Users page to change that user.`);

  const password = await ask("Password (hidden, at least 10 characters): ", { hidden: true });
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if ((await ask("Repeat password: ", { hidden: true })) !== password) throw new Error("Passwords do not match");

  const passwordHash = await hashPassword(password);

  const admin = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { name, username, passwordHash, role: "admin", permissions: [], mustChangePassword: false },
    });
    await tx.auditLog.create({
      data: {
        userId: null,
        source: "system",
        action: "user.create",
        entityType: "user",
        entityId: created.id,
        after: { name, username, role: "admin", via: "create-admin script" },
      },
    });
    return created;
  });

  console.log(`\nAdmin created: ${admin.name} (username: ${admin.username}). You can now sign in.`);
}

main()
  .catch((error: unknown) => {
    console.error(`\nNot created: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeInput();
    await prisma.$disconnect();
  });
