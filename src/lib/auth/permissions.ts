/**
 * Permissions (PLAN.md §9).
 *
 * - role "admin" can do everything, including user management. Its permissions list is ignored.
 * - role "user" can only do what is in its permissions list.
 * The server checks these on every page and action; hiding buttons in the UI is only cosmetic.
 */

export const PERMISSIONS = {
  "bills.view": "See bill list and details",
  "bills.view_all": "See bills created by others (without it: only their own)",
  "bills.create": "Create bills (web + Telegram)",
  "bills.edit": "Edit drafts",
  "bills.cancel": "Cancel unpaid issued bills, delete drafts",
  "bills.download": "Download / receive PDF",
  "bills.notes": "Credit / debit notes",
  "masters.manage": "Manage customers and items",
  "payments.record": "Record payments",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export type Role = "admin" | "user";

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** Quick-fill choices in the user form. */
export const PERMISSION_PRESETS: Record<string, { label: string; permissions: Permission[] }> = {
  viewer: { label: "Viewer", permissions: ["bills.view", "bills.download"] },
  billing_staff: {
    label: "Billing staff",
    permissions: ["bills.view", "bills.create", "bills.edit", "bills.download"],
  },
  // "All except user management" – user management is admin-only, so that's every permission.
  manager: { label: "Manager", permissions: [...ALL_PERMISSIONS] },
};

export function isPermission(value: string): value is Permission {
  return Object.hasOwn(PERMISSIONS, value);
}

/** Keep only known keys, without duplicates, in a stable order. */
export function normalizePermissions(values: readonly string[]): Permission[] {
  const wanted = new Set(values);
  return ALL_PERMISSIONS.filter((p) => wanted.has(p));
}

export interface PermissionSubject {
  role: Role;
  permissions: readonly string[];
}

export function hasPermission(user: PermissionSubject, permission: Permission): boolean {
  return user.role === "admin" || user.permissions.includes(permission);
}

export function isAdmin(user: PermissionSubject): boolean {
  return user.role === "admin";
}
