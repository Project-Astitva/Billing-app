/**
 * Turning activity-log entries into something people can read: a plain-English name for each
 * action, and a list of what changed between `before` and `after`. No database here.
 */
import { formatINR } from "@/lib/billing/money";

const ACTION_LABELS: Record<string, string> = {
  "auth.login_success": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "auth.lockout": "Account locked (too many tries)",
  "auth.logout": "Signed out",
  "auth.password_change": "Changed password",
  "auth.password_change_failed": "Failed password change",
  "auth.password_change_lockout": "Signed out (too many wrong passwords)",
  "auth.forbidden": "Refused (no permission)",
  "bill.create_draft": "Created draft",
  "bill.update_draft": "Edited draft",
  "bill.delete_draft": "Deleted draft",
  "bill.issue": "Issued bill",
  "bill.edit_issued": "Edited issued bill",
  "bill.cancel": "Cancelled bill",
  "payment.record": "Recorded payment",
  "payment.reverse": "Reversed payment",
  "customer.create": "Added customer",
  "customer.update": "Edited customer",
  "customer.delete": "Deleted customer",
  "customer.restore": "Restored customer",
  "item.create": "Added item",
  "item.update": "Edited item",
  "item.delete": "Deleted item",
  "item.restore": "Restored item",
  "user.create": "Added user",
  "user.update": "Edited user",
  "user.reset_password": "Reset password",
  "user.unlock": "Unlocked user",
  "user.enable": "Enabled user",
  "user.disable": "Disabled user",
  "user.delete": "Deleted user",
  "user.restore": "Restored user",
  "settings.update": "Changed settings",
  "activity.export": "Exported activity log",
  "telegram.rejected": "Telegram: refused",
};

/** "payment.record" → "Recorded payment". Unknown actions are shown as they are. */
export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export const ENTITY_LABELS: Record<string, string> = {
  bill: "Bill",
  customer: "Customer",
  item: "Item",
  user: "User",
  settings: "Settings",
};

/** Where a logged record can be opened in the app, if anywhere. */
export function entityHref(entityType: string | null, entityId: string | null): string | null {
  if (!entityType || !entityId) return null;
  switch (entityType) {
    case "bill":
      return `/bills/${entityId}`;
    case "customer":
      return `/customers/${entityId}`;
    case "item":
      return `/items/${entityId}`;
    case "user":
      return `/admin/users/${entityId}`;
    case "settings":
      return `/settings?account=${entityId}`;
    default:
      return null;
  }
}

export interface FieldChange {
  /** e.g. "phone", "lines.0.qty", "payment.amount" */
  field: string;
  before: string;
  after: string;
}

/** Fields that change on every save and say nothing useful. */
const NOISE = new Set(["updatedAt", "createdAt"]);

/** { a: { b: 1 }, c: [5] } → { "a.b": 1, "c.0": 5 } */
function flatten(value: unknown, prefix = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  if (value !== null && typeof value === "object") {
    const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value);
    if (entries.length === 0 && prefix) out[prefix] = Array.isArray(value) ? "[]" : "{}";
    for (const [key, v] of entries) {
      if (NOISE.has(key)) continue;
      flatten(v, prefix ? `${prefix}.${key}` : key, out);
    }
  } else if (prefix) {
    out[prefix] = value;
  }
  return out;
}

/** Fields the log keeps in paise; shown as rupees. */
const MONEY_FIELDS = new Set([
  "amount", "amountPaid", "subtotal", "cgst", "sgst", "igst", "roundOff", "grandTotal", "ratePaise", "taxable", "total",
]);

function show(field: string, value: unknown): string {
  if (value === undefined) return "";
  if (value === null) return "(empty)";
  const last = field.split(".").pop()!;
  if (typeof value === "number" && Number.isSafeInteger(value) && MONEY_FIELDS.has(last)) return formatINR(value);
  if (typeof value === "string") {
    if (value === "") return "(empty)";
    // A calendar date stored as midnight UTC: just the day.
    if (/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(value)) return value.slice(0, 10);
    return value;
  }
  return String(value);
}

/**
 * What changed, field by field. For a new record (no `before`) every field of `after` is listed,
 * for a removed one every field of `before`.
 */
export function diffAudit(before: unknown, after: unknown): FieldChange[] {
  const a = flatten(before ?? {});
  const b = flatten(after ?? {});
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return fields
    .filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]))
    .map((f) => ({ field: f, before: show(f, a[f]), after: show(f, b[f]) }));
}

/** One CSV cell: quoted when needed, and safe to open in Excel (no formula injection). */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value);
  // A cell starting with = + - @ (or a tab/CR) would be run as a formula by Excel.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",");
}
