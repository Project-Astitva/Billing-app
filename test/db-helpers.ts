import type { BusinessSettings, User } from "@prisma/client";
import { ACCOUNTS, type BillingAccount } from "@/lib/billing/accounts";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

export const hasTestDatabase = !!process.env.TEST_DATABASE_URL;

let counter = 0;
/** Unique username per call, so test runs never clash with rows from earlier runs. */
export function uniqueUsername(label: string): string {
  counter += 1;
  return `${label}-${Date.now().toString(36)}-${counter}`;
}

export async function makeUser(overrides: Partial<User> & { password?: string } = {}): Promise<User> {
  const { password = "correct-password-1", ...rest } = overrides;
  return db.user.create({
    data: {
      name: "Test User",
      username: uniqueUsername("user"),
      passwordHash: await hashPassword(password),
      role: "user",
      mustChangePassword: false,
      ...rest,
    },
  });
}

/** Make `keepId` the only active admin in the test database (other admins get disabled). */
export async function makeOnlyActiveAdmin(keepId: string): Promise<void> {
  await db.user.updateMany({
    where: { role: "admin", isActive: true, deletedAt: null, id: { not: keepId } },
    data: { isActive: false },
  });
}

export async function lastAudit(entityId: string, action: string) {
  return db.auditLog.findFirst({ where: { entityId, action }, orderBy: { id: "desc" } });
}

const SEED_SETTINGS = {
  name: "PROJECT ASTITVA",
  gstin: "24DBXPB9325J1Z7" as string | null,
  address: "11, Riddhi Banglows, Zadeshwar Road",
  city: "Bharuch",
  state: "Gujarat",
  stateCode: "24",
  pincode: "392001",
  phone: "90814 45214",
  email: "Info.projectastitva@gmail.com",
  bankName: "HDFC Bank" as string | null,
  logoPath: "/logo.png" as string | null,
  logoVersion: 1,
  defaultTerms: "Standard terms apply.",
  defaultNotes: "Thank you for your business!",
  invoicePrefix: "PA",
  invoiceDigits: 4,
  resetEachFinancialYear: false,
  roundOffEnabled: false,
};

// Cosmox and Akshar keep stale header values here on purpose: bills must ignore them and print
// Astitva's header, and the tests would notice if they didn't.
const ACCOUNT_SEED = {
  astitva: { id: 1, upiQrPath: "/upi-astitva.png" },
  cosmox: { id: 2, upiQrPath: "/upi-cosmox.png", name: "PROJECT COSMOX", gstin: null, bankName: null, logoPath: null, invoicePrefix: "PC" },
  akshar: { id: 3, upiQrPath: "/upi-akshar.png", name: "PROJECT AKSHAR", gstin: null, bankName: null, logoPath: null, invoicePrefix: "PAX" },
} satisfies Record<BillingAccount, Partial<BusinessSettings>>;

/**
 * Business settings of all three accounts, reset to the seed values. `overrides` change some
 * values of one account (Astitva unless another is given). Returns that account's row.
 */
export async function resetSettings(
  overrides: Partial<Omit<BusinessSettings, "id" | "account">> = {},
  account: BillingAccount = "astitva",
): Promise<BusinessSettings> {
  let target: BusinessSettings | null = null;
  for (const a of ACCOUNTS) {
    const { id, ...seed } = { ...SEED_SETTINGS, ...ACCOUNT_SEED[a] };
    const values = { ...seed, ...(a === account ? overrides : {}) };
    const row = await db.businessSettings.upsert({
      where: { account: a },
      update: values,
      create: { id, account: a, ...values },
    });
    if (a === account) target = row;
  }
  return target!;
}

export async function makeCustomer(overrides: Partial<import("@prisma/client").Customer> = {}) {
  return db.customer.create({
    data: { name: "Shah Traders", address: "Station Road", city: "Bharuch", state: "Gujarat", stateCode: "24", ...overrides },
  });
}
