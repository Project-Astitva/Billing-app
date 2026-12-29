/** Password rules. Safe to use in the browser too (no hashing code here). */

export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt only looks at the first 72 bytes, so longer passwords would be silently cut. */
export const PASSWORD_MAX_BYTES = 72;

/** Returns a message if the password breaks a rule, otherwise null. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return "Password is too long";
  }
  if (password.trim() !== password) {
    return "Password cannot start or end with a space";
  }
  return null;
}
