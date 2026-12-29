/**
 * Seed: puts the starting rows into a fresh database.
 * Run with: npm run db:seed   (also runs automatically after `npm run db:migrate` on an empty DB)
 *
 * Safe to run many times: it only CREATES rows that are missing and never overwrites
 * values the admin has since changed in Settings.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Starting details per account. Every bill prints Astitva's header (the app reads it from Astitva's
 * row), so Cosmox and Akshar just keep a copy of it. They have no GSTIN.
 */
const ASTITVA = {
  name: "PROJECT ASTITVA",
  gstin: "24DBXPB9325J1Z7",
  address: "11, Riddhi Banglows, Zadeshwar Road",
  city: "Bharuch",
  state: "Gujarat",
  stateCode: "24",
  pincode: "392001",
  phone: "90814 45214",
  email: "Info.projectastitva@gmail.com",
  bankName: "HDFC Bank",
  bankAccountHolder: "PROJECT ASTITVA",
  bankAccountNumber: "50200119129881",
  bankIfsc: "HDFC0006442",
  upiQrPath: "/upi-astitva.png",
  logoPath: "/logo.png",
  defaultTerms: "Standard terms apply.",
  defaultNotes: "Thank you for your business!",
  invoicePrefix: "PA",
  invoiceDigits: 4,
  resetEachFinancialYear: false,
  roundOffEnabled: false,
};

const ACCOUNTS = [
  { id: 1, account: "astitva", ...ASTITVA },
  {
    id: 2,
    account: "cosmox",
    ...ASTITVA,
    gstin: null,
    invoicePrefix: "PC",
    bankName: "Axis Bank",
    bankAccountHolder: "Project Cosmox",
    bankAccountNumber: "926020018269151",
    bankIfsc: "UTIB0000450",
    upiQrPath: "/upi-cosmox.png",
  },
  {
    id: 3,
    account: "akshar",
    ...ASTITVA,
    gstin: null,
    invoicePrefix: "PAX",
    bankName: "ICICI Bank",
    bankAccountHolder: "Project Akshar",
    bankAccountNumber: "180005501322",
    bankIfsc: "ICIC0001800",
    upiQrPath: "/upi-akshar.png",
  },
] as const;

async function main() {
  for (const values of ACCOUNTS) {
    const settings = await prisma.businessSettings.upsert({
      where: { account: values.account },
      update: {}, // already there → leave the admin's edits alone
      create: values,
    });

    // Each account has its own bill-number series (no yearly reset by default).
    const counter = await prisma.billCounter.upsert({
      where: { key: values.account },
      update: {},
      create: { key: values.account, prefix: settings.invoicePrefix, nextNumber: 1 },
    });

    console.log(
      `${settings.name}${settings.gstin ? ` (${settings.gstin})` : " (no GST)"}: next number ` +
        `${counter.prefix}${String(counter.nextNumber).padStart(settings.invoiceDigits, "0")}`,
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
