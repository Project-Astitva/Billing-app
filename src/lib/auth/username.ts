/**
 * Username rules — what people type on the login page. Safe to use in the browser too.
 *
 * - 3 to 32 characters: letters, digits, dot, underscore, hyphen; must start with a letter or digit.
 * - Not case-sensitive: always stored lower-case, so "Riya" and "riya" are the same login.
 * The database has the same rule as a CHECK constraint (migration 20261224000000_username).
 */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const USERNAME_HINT = "3–32 characters: letters, digits, . _ - (start with a letter or digit)";

/** Trim and lower-case, the way usernames are stored and looked up. */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Returns what's wrong with an (already normalized) username, or null if it's fine. */
export function usernameProblem(username: string): string | null {
  if (username.length < USERNAME_MIN_LENGTH) return `Username must be at least ${USERNAME_MIN_LENGTH} characters`;
  if (username.length > USERNAME_MAX_LENGTH) return `Username must be at most ${USERNAME_MAX_LENGTH} characters`;
  if (!USERNAME_PATTERN.test(username)) return `Username can only use ${USERNAME_HINT}`;
  return null;
}
