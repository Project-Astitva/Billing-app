/**
 * Seed: puts the starting rows into a fresh database.
 * Run with: npm run db:seed   (also runs automatically after `npm run db:migrate` on an empty DB)
 *
 * Safe to run many times: it only CREATES rows that are missing and never overwrites
 * values the admin has since changed in Settings.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const settings = await prisma.businessSettings.upsert({
    where: { id: 1 },
    update: {}, // already there → leave the admin's edits alone
    create: {
      id: 1,
      name: "PROJECT ASTITVA",
      gstin: "24DBXPB9325J1Z7",
      address: "11, Riddhi Banglows, Zadeshwar Road",
      city: "Bharuch",
      state: "Gujarat",
      stateCode: "24",
      pincode: "392001",
      phone: "90814 45214",
      email: "Info.projectastitva@gmail.com",
      // Bank: only the bank name is known; the admin enters account number, IFSC and holder.
      bankName: "HDFC Bank",
      bankAccountNumber: null,
      bankIfsc: null,
      bankAccountHolder: null,
      logoPath: "/logo.png",
      logoVersion: 1,
      templateVersion: 1,
      defaultTerms: "Standard terms apply.",
      defaultNotes: "Thank you for your business!",
      invoicePrefix: "PA",
      invoiceDigits: 4,
      resetEachFinancialYear: false,
      roundOffEnabled: false,
    },
  });

  // The single shared bill-number series (no yearly reset by default).
  const counter = await prisma.billCounter.upsert({
    where: { key: "default" },
    update: {},
    create: { key: "default", prefix: settings.invoicePrefix, nextNumber: 1 },
  });

  console.log(`Business settings: ${settings.name} (${settings.gstin})`);
  console.log(`Bill counter "${counter.key}": next number ${counter.prefix}${String(counter.nextNumber).padStart(settings.invoiceDigits, "0")}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
