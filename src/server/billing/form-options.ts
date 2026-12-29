/**
 * What the bill form needs to show: customers and items to pick from, and per account the
 * defaults from Settings (our state, terms, notes, round-off, prefix). Not secret, but only
 * for bill writers.
 */
import { db } from "@/lib/db";
import { ACCOUNT_INFO } from "@/lib/billing/accounts";
import { formatBillNumber } from "@/lib/billing/bill-number";
import { financialYearOf, todayInIndia } from "@/lib/billing/dates";
import { listCustomers } from "@/server/masters/customers";
import { listItems } from "@/server/masters/items";
import type { BillingContext } from "./context";
import { loadAllSettings } from "./drafts";

export async function billFormOptions(ctx: BillingContext) {
  const [customers, items, settings] = await Promise.all([listCustomers(ctx), listItems(ctx), loadAllSettings(db)]);
  return {
    customers: customers.map((c) => ({ id: c.id, name: c.name, gstin: c.gstin, city: c.city, state: c.state, stateCode: c.stateCode })),
    items: items.map((i) => ({
      id: i.id,
      name: i.name,
      description: i.description,
      hsnSac: i.hsnSac,
      unit: i.unit,
      ratePaise: i.ratePaise,
      gstRate: i.gstRate.toString(),
    })),
    accounts: settings.map((s) => ({
      account: s.account,
      ...ACCOUNT_INFO[s.account],
      /** The name printed on the bill: the shared header, "PROJECT ASTITVA". */
      businessName: s.name,
      prefix: s.invoicePrefix,
      /** What this account's numbers look like, e.g. "PC0001". */
      numberExample: numberExample(s),
      supplierStateCode: s.stateCode,
      defaultTerms: s.defaultTerms,
      defaultNotes: s.defaultNotes,
      roundOffEnabled: s.roundOffEnabled,
    })),
  };
}

function numberExample(s: { invoicePrefix: string; invoiceDigits: number; resetEachFinancialYear: boolean }): string {
  try {
    return formatBillNumber({
      prefix: s.invoicePrefix,
      digits: s.invoiceDigits,
      sequence: 1,
      financialYear: s.resetEachFinancialYear ? financialYearOf(todayInIndia()) : null,
    });
  } catch {
    return s.invoicePrefix;
  }
}

export type BillFormOptions = Awaited<ReturnType<typeof billFormOptions>>;
export type BillFormAccount = BillFormOptions["accounts"][number];
