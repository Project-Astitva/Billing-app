import { Prisma } from "@prisma/client";

/**
 * An error whose message is safe and useful to show to the person using the app,
 * e.g. "This is the last active admin". Anything else is shown as a generic error.
 */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

/** The user's session was ended on purpose (e.g. too many wrong passwords); send them to sign in. */
export class SessionEndedError extends UserError {
  constructor(message: string) {
    super(message);
    this.name = "SessionEndedError";
  }
}

/**
 * Bad input, with one message per field, e.g. { "lines.1.hsnSac": "HSN/SAC must be 4, 6 or 8 digits" }.
 * The message itself is the first problem, so a Telegram reply can show just that.
 */
export class ValidationError extends UserError {
  constructor(
    readonly fieldErrors: Record<string, string>,
    message = Object.values(fieldErrors)[0] ?? "Please check the details",
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

/** Unique-index clash (P2002), e.g. two active users with the same username. */
export function isUniqueViolation(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Which columns caused a unique clash, e.g. ["username"]. */
export function uniqueViolationFields(error: Prisma.PrismaClientKnownRequestError): string[] {
  const target = error.meta?.target;
  if (Array.isArray(target)) return target.map(String);
  if (typeof target === "string") return [target];
  return [];
}

/** Two people changed the same rows at the same moment (serializable transaction conflict). */
export function isWriteConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}
