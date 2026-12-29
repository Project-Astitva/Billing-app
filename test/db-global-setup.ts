/**
 * Runs once before all tests. If TEST_DATABASE_URL is set, applies the migrations to that
 * database so the *.db.test.ts files can use it.
 *
 * Safety: refuses anything that is not a database on this computer, so the tests can never
 * write into the real Neon database.
 */
import { execSync } from "node:child_process";

export function assertLocalDatabase(url: string): void {
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error(`TEST_DATABASE_URL must point to a local throwaway database, not "${host}"`);
  }
}

export default function setup(): void {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  assertLocalDatabase(url);
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url },
  });
}
