import type { ZodError } from "zod";

/** What a server action sends back to its form. */
export interface FormState {
  status: "idle" | "success" | "error";
  message?: string;
  /** field name → first error message */
  fieldErrors?: Record<string, string>;
  /** Id of the record that was created, e.g. to link to it. */
  entityId?: string;
  /** Shown once after creating a user or resetting a password. */
  temporaryPassword?: string;
  /** What was typed, to refill the form after an error (React clears forms after submit). Never passwords. */
  values?: Record<string, string | string[]>;
}

export const IDLE: FormState = { status: "idle" };

export function fieldErrorsFrom(error: ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    result[key] ??= issue.message;
  }
  return result;
}
