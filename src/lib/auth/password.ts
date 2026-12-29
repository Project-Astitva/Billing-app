/**
 * Password hashing and rules.
 *
 * We never store a password – only a bcrypt "hash" of it. A hash can be checked against a typed
 * password, but cannot be turned back into the password. bcryptjs is pure JavaScript, so it
 * needs no native build on AWS Amplify.
 */
import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";

export { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordProblem } from "./password-rules";

/** How slow hashing is (2^12 rounds ≈ 0.2–0.3 s). Slow on purpose, so guessing is slow too. */
const BCRYPT_COST = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

let dummyHash: Promise<string> | undefined;
/**
 * When the username doesn't exist we still run a bcrypt compare against this dummy hash,
 * so "unknown username" takes as long as "wrong password" and can't be told apart by timing.
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= bcrypt.hash("dummy-password-never-matches", BCRYPT_COST);
  await bcrypt.compare(password, await dummyHash);
  return false;
}

// No 0/O, 1/l/I – easy to read out or type from a message.
const TEMP_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Random temporary password like "k7Qm-xP4a-Nw8e", shown once to the admin. */
export function generateTemporaryPassword(): string {
  const groups = Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]).join(""),
  );
  return groups.join("-");
}
