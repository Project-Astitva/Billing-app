import "server-only";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { UserError, ValidationError } from "@/server/errors";

/**
 * Run the work of a server action and turn known problems into a message for the form:
 *   - ValidationError → "please fix" + one message per field
 *   - UserError       → its message (e.g. "Bill PA0003 has payments recorded…")
 * Anything else is a real bug and is thrown (Next.js shows its error page and logs it).
 */
export async function runAction(work: () => Promise<FormState>): Promise<FormState> {
  try {
    const result = await work();
    revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (error instanceof ValidationError) {
      return { status: "error", message: error.message, fieldErrors: error.fieldErrors };
    }
    if (error instanceof UserError) return { status: "error", message: error.message };
    throw error;
  }
}
