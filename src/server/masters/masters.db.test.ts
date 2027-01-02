import { afterEach, describe, expect, it } from "vitest";
import type { Permission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { ValidationError } from "@/server/errors";
import { hasTestDatabase, lastAudit, makeUser, resetSettings } from "../../../test/db-helpers";
import type { BillingContext } from "@/server/billing/context";
import { createCustomer, listCustomers, setCustomerDeleted, updateCustomer } from "./customers";
import { createItem, listItems, setItemDeleted, updateItem } from "./items";
import { getSettings, nextBillNumberPreview, updateSettings } from "@/server/settings/service";
import { gstinCheckChar } from "@/lib/billing/gstin";
import type { BillingAccount } from "@/lib/billing/accounts";

async function actorWith(permissions: Permission[], role: "admin" | "user" = "user"): Promise<BillingContext> {
  const user = await makeUser({ permissions, role });
  return { actor: { id: user.id, role: user.role, permissions: user.permissions }, source: "web" };
}

const validGstin = (state: string, pan: string) => `${state}${pan}1Z` + gstinCheckChar(`${state}${pan}1Z`);

const customer = { name: " Shah Traders ", address: "Station Road", city: "Surat", stateCode: "24", gstin: "", pincode: "395005", phone: "", email: "" };

describe.skipIf(!hasTestDatabase)("customers", () => {
  it("creates, cleans up and logs a customer", async () => {
    const manager = await actorWith(["masters.manage"]);
    const c = await createCustomer(manager, { ...customer, gstin: validGstin("24", "AAAAA1111A").toLowerCase(), email: "Info@Shah.IN" });
    expect(c).toMatchObject({ name: "Shah Traders", state: "Gujarat", stateCode: "24", phone: null, email: "info@shah.in" });
    expect(c.gstin).toBe(validGstin("24", "AAAAA1111A"));
    expect(await lastAudit(c.id, "customer.create")).not.toBeNull();
  });

  it("checks GSTIN against the state, PIN code and email", async () => {
    const manager = await actorWith(["masters.manage"]);
    const bad = (patch: object) => createCustomer(manager, { ...customer, ...patch });
    await expect(bad({ gstin: validGstin("27", "AAAAA1111A") })).rejects.toMatchObject({ fieldErrors: { gstin: expect.stringMatching(/state/) } });
    await expect(bad({ gstin: "24AAAAA1111A1Z0" })).rejects.toBeInstanceOf(ValidationError); // wrong check digit
    await expect(bad({ pincode: "39500" })).rejects.toMatchObject({ fieldErrors: { pincode: expect.any(String) } });
    await expect(bad({ email: "nope" })).rejects.toMatchObject({ fieldErrors: { email: expect.any(String) } });
    await expect(bad({ stateCode: "99" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("needs masters.manage to change; bill writers may read the list", async () => {
    const writer = await actorWith(["bills.create"]);
    const viewer = await actorWith(["bills.view"]);
    await expect(createCustomer(writer, customer)).rejects.toThrow(/permission to add customers/);
    expect(Array.isArray(await listCustomers(writer))).toBe(true);
    await expect(listCustomers(viewer)).rejects.toThrow(/permission/);
  });

  it("soft-deletes and restores, and hides deleted ones from the list", async () => {
    const manager = await actorWith(["masters.manage"]);
    const c = await createCustomer(manager, { ...customer, name: `Delete Me ${Date.now()}` });
    await setCustomerDeleted(manager, c.id, true);
    expect((await listCustomers(manager, { search: c.name })).map((x) => x.id)).not.toContain(c.id);
    expect((await listCustomers(manager, { search: c.name, includeDeleted: true })).map((x) => x.id)).toContain(c.id);
    await expect(updateCustomer(manager, c.id, customer)).rejects.toThrow(/deleted/);
    await setCustomerDeleted(manager, c.id, false);
    expect(await lastAudit(c.id, "customer.restore")).not.toBeNull();
  });

  // Regression: a hand-made server action call could send "false" (text), which counts as true.
  it("refuses anything but a real true/false for delete/restore", async () => {
    const manager = await actorWith(["masters.manage"]);
    const c = await createCustomer(manager, { ...customer, name: `Keep Me ${Date.now()}` });
    await expect(setCustomerDeleted(manager, c.id, "false" as unknown as boolean)).rejects.toThrow(/Invalid request/);
    await expect(setItemDeleted(manager, c.id, 1 as unknown as boolean)).rejects.toThrow(/Invalid request/);
    expect((await db.customer.findUniqueOrThrow({ where: { id: c.id } })).deletedAt).toBeNull();
  });
});

describe.skipIf(!hasTestDatabase)("items", () => {
  it("allows an item without HSN/SAC", async () => {
    const manager = await actorWith(["masters.manage"]);
    const item = await createItem(manager, { name: "Consulting", hsnSac: "", rate: "500", gstRate: "18" });
    expect(item.hsnSac).toBeNull();
  });

  it("stores the rate in paise and checks HSN/SAC", async () => {
    const manager = await actorWith(["masters.manage"]);
    const item = await createItem(manager, { name: "Website design", hsnSac: "998314", unit: "nos", rate: "11,000.50", gstRate: "18" });
    expect(item).toMatchObject({ ratePaise: 1_100_050, unit: "NOS" });
    expect(item.gstRate.toString()).toBe("18");

    await expect(createItem(manager, { name: "x", hsnSac: "-", rate: "1", gstRate: "18" })).rejects.toMatchObject({ fieldErrors: { hsnSac: expect.any(String) } });
    await expect(createItem(manager, { name: "x", hsnSac: "9983", rate: "10.005", gstRate: "18" })).rejects.toMatchObject({ fieldErrors: { rate: expect.any(String) } });

    const updated = await updateItem(manager, item.id, { name: "Website design", hsnSac: "998314", rate: "12000", gstRate: "5" });
    expect(updated.ratePaise).toBe(1_200_000);
    expect((await listItems(manager, { search: "998314" })).some((i) => i.id === item.id)).toBe(true);
  });
});

describe.skipIf(!hasTestDatabase)("settings", () => {
  afterEach(() => resetSettings());

  const base = async (ctx: BillingContext, account: BillingAccount = "astitva") => {
    const s = await getSettings(ctx, account);
    return { ...s, bankName: "HDFC Bank", bankAccountNumber: "", bankIfsc: "", bankAccountHolder: "" };
  };

  it("only an admin can see or change settings", async () => {
    const staff = await actorWith(["masters.manage", "bills.create"]);
    await expect(getSettings(staff, "astitva")).rejects.toThrow(/admin/);
    await expect(updateSettings(staff, "astitva", {})).rejects.toThrow(/admin/);
  });

  it("saves bank details and numbering, logs before/after", async () => {
    await resetSettings();
    const admin = await actorWith([], "admin");
    const saved = await updateSettings(admin, "astitva", {
      ...(await base(admin)),
      bankAccountNumber: "50100012345678",
      bankIfsc: "hdfc0001234",
      invoicePrefix: "PB",
      invoiceDigits: "5",
    });
    expect(saved).toMatchObject({ bankIfsc: "HDFC0001234", invoicePrefix: "PB", invoiceDigits: 5, updatedById: admin.actor.id });
    expect(await nextBillNumberPreview(admin, "astitva")).toMatch(/^PB\d{5}$/);
    const audit = await db.auditLog.findFirst({ where: { action: "settings.update" }, orderBy: { id: "desc" } });
    expect(audit?.before).toMatchObject({ invoicePrefix: "PA" });
  });

  it("refuses formats that would break the 16-character rule, and bad IFSC/GSTIN", async () => {
    const admin = await actorWith([], "admin");
    const b = await base(admin);
    await expect(updateSettings(admin, "astitva", { ...b, invoicePrefix: "PROJECTAST", invoiceDigits: 10 })).rejects.toMatchObject({
      fieldErrors: { invoicePrefix: expect.stringMatching(/16/) },
    });
    await expect(updateSettings(admin, "astitva", { ...b, bankIfsc: "HDFC1234" })).rejects.toMatchObject({ fieldErrors: { bankIfsc: expect.any(String) } });
    await expect(updateSettings(admin, "astitva", { ...b, stateCode: "27" })).rejects.toMatchObject({ fieldErrors: { gstin: expect.any(String) } });
    await expect(updateSettings(admin, "astitva", { ...b, gstin: "" })).rejects.toMatchObject({ fieldErrors: { gstin: expect.any(String) } });
  });

  it("each account has its own payment details; the header is Astitva's; Cosmox and Akshar never get a GSTIN", async () => {
    const admin = await actorWith([], "admin");
    const before = await db.businessSettings.findUniqueOrThrow({ where: { account: "cosmox" } });
    const cosmox = await updateSettings(admin, "cosmox", {
      ...(await base(admin, "cosmox")),
      bankName: "Axis Bank",
      name: "SOMETHING ELSE", // the header is edited on Astitva only: ignored here
      stateCode: "27",
      gstin: "24DBXPB9325J1Z7", // sent by mistake: ignored
    });
    expect(cosmox).toMatchObject({ account: "cosmox", bankName: "Axis Bank", gstin: null, invoicePrefix: "PC" });
    expect(cosmox).toMatchObject({ name: before.name, stateCode: before.stateCode });
    // The settings page shows Cosmox with Astitva's header
    expect(await getSettings(admin, "cosmox")).toMatchObject({ name: "PROJECT ASTITVA", logoPath: "/logo.png", bankName: "Axis Bank" });
    expect(await nextBillNumberPreview(admin, "cosmox")).toMatch(/^PC\d{4}$/);
    expect(await nextBillNumberPreview(admin, "akshar")).toMatch(/^PAX\d{4}$/);
    // Astitva is untouched
    expect(await getSettings(admin, "astitva")).toMatchObject({ name: "PROJECT ASTITVA", gstin: "24DBXPB9325J1Z7" });
    // …and the database itself refuses a GSTIN on a non-GST account, or none on Astitva
    await expect(db.businessSettings.update({ where: { account: "akshar" }, data: { gstin: "24DBXPB9325J1Z7" } })).rejects.toThrow();
    await expect(db.businessSettings.update({ where: { account: "astitva" }, data: { gstin: null } })).rejects.toThrow();
  });

  it("two accounts can't use prefixes that could make the same number", async () => {
    const admin = await actorWith([], "admin");
    const cosmox = await base(admin, "cosmox");
    await expect(updateSettings(admin, "cosmox", { ...cosmox, invoicePrefix: "PA" })).rejects.toMatchObject({
      fieldErrors: { invoicePrefix: expect.stringMatching(/Project Astitva/) },
    });
    await expect(updateSettings(admin, "cosmox", { ...cosmox, invoicePrefix: "pax" })).rejects.toMatchObject({
      fieldErrors: { invoicePrefix: expect.stringMatching(/Project Akshar/) },
    });
    await expect(updateSettings(admin, "cosmox", { ...cosmox, invoicePrefix: "PA0" })).rejects.toMatchObject({
      fieldErrors: { invoicePrefix: expect.any(String) },
    });
    // Saving with its own prefix is fine
    await expect(updateSettings(admin, "cosmox", cosmox)).resolves.toMatchObject({ invoicePrefix: "PC" });
  });
});
