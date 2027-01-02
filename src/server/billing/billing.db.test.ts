import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Permission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { todayInIndia } from "@/lib/billing/dates";
import { ValidationError } from "@/server/errors";
import { hasTestDatabase, lastAudit, makeCustomer, makeUser, resetSettings } from "../../../test/db-helpers";
import {
  cancelBill,
  createDraft,
  deleteDraft,
  editIssuedBill,
  getBill,
  issueBill,
  listBills,
  recordPayment,
  updateDraft,
} from "./index";
import type { BillingContext, BillLineInput, DraftInputRaw } from "./index";

const ALL: Permission[] = [
  "bills.view", "bills.view_all", "bills.create", "bills.edit", "bills.cancel",
  "bills.download", "bills.notes", "masters.manage", "payments.record",
];

async function actorWith(permissions: Permission[]): Promise<BillingContext> {
  const user = await makeUser({ permissions });
  return { actor: { id: user.id, role: user.role, permissions: user.permissions }, source: "web", ip: "127.0.0.1" };
}

/** ₹10,000 website design at 18% GST */
function line(overrides: Partial<BillLineInput> = {}) {
  return { name: "Website design", hsnSac: "998314", qty: "1", ratePaise: 1_000_000, gstRate: "18", ...overrides };
}

function draft(customerId: string | null, overrides: Partial<DraftInputRaw> = {}): DraftInputRaw {
  return { account: "astitva", customerId, lines: [line()], ...overrides };
}

/** "PA0042" → 42, "PAX0007" → 7 */
const sequenceOf = (number: string | null) => Number(number?.replace(/^[A-Z]+/, ""));

function daysFromToday(days: number): string {
  return todayInIndia(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

describe.skipIf(!hasTestDatabase)("billing core", () => {
  let staff: BillingContext;
  let gujaratCustomer: string;

  beforeEach(async () => {
    await resetSettings();
    staff = await actorWith(ALL);
    gujaratCustomer = (await makeCustomer()).id;
  });
  afterEach(async () => {
    await resetSettings();
  });

  // ─── Drafts ───

  it("creates a draft with GST worked out: same state → CGST + SGST", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer));
    expect(bill).toMatchObject({
      status: "draft",
      number: null,
      gstType: "intra",
      placeOfSupplyCode: "24",
      placeOfSupply: "Gujarat",
      subtotal: 1_000_000,
      cgst: 90_000,
      sgst: 90_000,
      igst: 0,
      grandTotal: 1_180_000,
      source: "web",
      createdById: staff.actor.id,
    });
    expect(bill.items).toHaveLength(1);
    expect(bill.items[0]).toMatchObject({ position: 1, taxable: 1_000_000, total: 1_180_000 });
    expect(await lastAudit(bill.id, "bill.create_draft")).not.toBeNull();
  });

  it("other state → IGST; GST type can be overridden", async () => {
    const mumbai = await makeCustomer({ state: "Maharashtra", stateCode: "27" });
    const bill = await createDraft(staff, draft(mumbai.id));
    expect(bill).toMatchObject({ gstType: "inter", placeOfSupplyCode: "27", igst: 180_000, cgst: 0, sgst: 0 });

    const overridden = await createDraft(staff, draft(gujaratCustomer, { gstType: "inter" }));
    expect(overridden).toMatchObject({ gstType: "inter", placeOfSupplyCode: "24", igst: 180_000 });
  });

  it("gives a GST line without HSN/SAC our usual code, kept on issue", async () => {
    const saved = await createDraft(staff, draft(gujaratCustomer, { lines: [line({ hsnSac: "" }), line({ hsnSac: null })] }));
    expect(saved.items.map((l) => l.hsnSac)).toEqual(["998361", "998361"]);
    const issued = await issueBill(staff, saved.id);
    expect(issued.items.map((l) => l.hsnSac)).toEqual(["998361", "998361"]);
  });

  it("refuses bad input with a message per field", async () => {
    const attempt = createDraft(staff, draft(gujaratCustomer, { lines: [line({ hsnSac: "123" })] }));
    await expect(attempt).rejects.toBeInstanceOf(ValidationError);
    await expect(attempt).rejects.toMatchObject({ fieldErrors: { "lines.0.hsnSac": expect.any(String) } });

    await expect(createDraft(staff, draft("no-such-customer"))).rejects.toThrow(/Customer not found/);
    await expect(
      createDraft(staff, draft(gujaratCustomer, { date: "2026-12-10", dueDate: "2026-12-01" })),
    ).rejects.toThrow(/Due date/);
  });

  it("editing a draft replaces its lines and totals", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer));
    const updated = await updateDraft(staff, bill.id, draft(gujaratCustomer, {
      lines: [line({ name: "Logo", ratePaise: 500_000 }), line({ name: "Hosting", qty: "2", ratePaise: 250_000, gstRate: "5", discountPct: "10" })],
    }));
    expect(updated.items.map((l) => [l.position, l.name])).toEqual([[1, "Logo"], [2, "Hosting"]]);
    // Logo 5,000 + 18% = 5,900; Hosting 2 × 2,500 = 5,000 − 10% = 4,500 + 5% = 4,725
    expect(updated.subtotal).toBe(500_000 + 450_000);
    expect(updated.grandTotal).toBe(590_000 + 472_500);
    expect(await db.billItem.count({ where: { billId: bill.id } })).toBe(2);
    expect(await lastAudit(bill.id, "bill.update_draft")).not.toBeNull();
  });

  it("deletes drafts softly, and a deleted draft can't be issued or edited", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer));
    await deleteDraft(staff, bill.id);
    expect((await db.bill.findUniqueOrThrow({ where: { id: bill.id } })).deletedAt).not.toBeNull();
    await expect(issueBill(staff, bill.id)).rejects.toThrow(/deleted/);
    await expect(updateDraft(staff, bill.id, draft(gujaratCustomer))).rejects.toThrow(/deleted/);
    expect(await getBill(staff, bill.id)).toBeNull();
  });

  // ─── Issuing ───

  it("issues with the next PA number, copies the snapshot and fills default terms", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer));
    const issued = await issueBill(staff, bill.id);

    expect(issued.number).toMatch(/^PA\d{4,}$/);
    expect(issued).toMatchObject({
      status: "issued",
      paymentStatus: "unpaid",
      financialYear: expect.stringMatching(/^\d{4}-\d{2}$/),
      issuedById: staff.actor.id,
      terms: "Standard terms apply.",
      notes: "Thank you for your business!",
      templateVersion: 1,
      logoVersion: 1,
      businessSnapshot: { name: "PROJECT ASTITVA", gstin: "24DBXPB9325J1Z7", city: "Bharuch" },
      customerSnapshot: { name: "Shah Traders", stateCode: "24" },
    });
    const audit = await lastAudit(bill.id, "bill.issue");
    expect(audit?.after).toMatchObject({ number: issued.number, status: "issued" });

    // The next bill gets the very next number.
    const next = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    expect(sequenceOf(next.number)).toBe(sequenceOf(issued.number) + 1);
  });

  it("the snapshot doesn't change when the customer or settings change later", async () => {
    const issued = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    await db.customer.update({ where: { id: gujaratCustomer }, data: { name: "Renamed Traders", address: "New address" } });
    await resetSettings({ phone: "11111 11111", defaultTerms: "New terms" });

    const reloaded = await getBill(staff, issued.id);
    expect(reloaded?.customerSnapshot).toMatchObject({ name: "Shah Traders", address: "Station Road" });
    expect(reloaded?.businessSnapshot).toMatchObject({ phone: "90814 45214" });
    expect(reloaded?.terms).toBe("Standard terms apply.");
  });

  it("never gives two bills the same number, even when issued at the same moment", async () => {
    const drafts = await Promise.all(Array.from({ length: 8 }, () => createDraft(staff, draft(gujaratCustomer))));
    const issued = await Promise.all(drafts.map((d) => issueBill(staff, d.id)));
    const numbers = issued.map((b) => sequenceOf(b.number)).sort((a, b) => a - b);
    expect(new Set(numbers).size).toBe(8);
    // …and with no gaps
    expect(numbers[7] - numbers[0]).toBe(7);
  });

  it("a double-click on Issue issues once and uses one number", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer));
    const results = await Promise.allSettled([issueBill(staff, bill.id), issueBill(staff, bill.id)]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(String((failed[0] as PromiseRejectedResult).reason)).toMatch(/already issued/);

    const first = (ok[0] as PromiseFulfilledResult<{ number: string | null }>).value.number;
    const next = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    expect(sequenceOf(next.number)).toBe(sequenceOf(first) + 1);
  });

  it("a failed issue doesn't use up a number", async () => {
    const before = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);

    const doomedCustomer = await makeCustomer();
    const doomed = await createDraft(staff, draft(doomedCustomer.id));
    await db.customer.update({ where: { id: doomedCustomer.id }, data: { deletedAt: new Date() } });
    await expect(issueBill(staff, doomed.id)).rejects.toThrow(/customer/);

    const after = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    expect(sequenceOf(after.number)).toBe(sequenceOf(before.number) + 1);
  });

  it("refuses to issue without a customer, with a future date, or dated before the last bill", async () => {
    await expect(issueBill(staff, (await createDraft(staff, draft(null))).id)).rejects.toThrow(/Choose a customer/);
    await expect(
      issueBill(staff, (await createDraft(staff, draft(gujaratCustomer, { date: daysFromToday(1) }))).id),
    ).rejects.toThrow(/future date/);

    await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id); // one dated today
    await expect(
      issueBill(staff, (await createDraft(staff, draft(gujaratCustomer, { date: daysFromToday(-1) }))).id),
    ).rejects.toThrow(/date order/);
  });

  it("recalculates round-off at issue if the setting changed after the draft was saved", async () => {
    // ₹10.50 + 9% CGST (₹0.945 → ₹0.95) + 9% SGST (₹0.95) = ₹12.40
    const bill = await createDraft(staff, draft(gujaratCustomer, { lines: [line({ ratePaise: 1050 })] }));
    expect(bill).toMatchObject({ grandTotal: 1240, roundOff: 0 });

    await resetSettings({ roundOffEnabled: true });
    const issued = await issueBill(staff, bill.id);
    expect(issued).toMatchObject({ grandTotal: 1200, roundOff: -40, subtotal: 1050 });
  });

  it("numbers restart each financial year when that setting is on", async () => {
    await resetSettings({ resetEachFinancialYear: true });
    const a = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    const b = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    const fy = a.financialYear!.slice(2); // "2026-27" → "26-27"
    expect(a.number).toMatch(new RegExp(`^PA/${fy}/\\d{4}$`));
    expect(Number(b.number!.split("/")[2])).toBe(Number(a.number!.split("/")[2]) + 1);
  });

  // ─── Accounts: Astitva (GST, PA…), Cosmox (no GST, PC…), Akshar (no GST, PAX…) ───

  it("needs an account on every draft", async () => {
    const noAccount = { ...draft(gujaratCustomer), account: undefined } as unknown as DraftInputRaw;
    await expect(createDraft(staff, noAccount)).rejects.toMatchObject({
      fieldErrors: { account: expect.any(String) },
    });
    await expect(createDraft(staff, draft(gujaratCustomer, { account: "other" as never }))).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("a Cosmox or Akshar bill has no GST at all, whatever is sent", async () => {
    const mumbai = await makeCustomer({ state: "Maharashtra", stateCode: "27" });
    for (const account of ["cosmox", "akshar"] as const) {
      const bill = await createDraft(
        staff,
        draft(mumbai.id, { account, reverseCharge: true, gstType: "inter", lines: [line(), line({ gstRate: "5", discountPct: "10" })] }),
      );
      // ₹10,000 + (₹10,000 − 10%) = ₹19,000, and no tax
      expect(bill).toMatchObject({ account, subtotal: 1_900_000, cgst: 0, sgst: 0, igst: 0, grandTotal: 1_900_000, reverseCharge: false });
      expect(bill.items.map((l) => [l.gstRate.toString(), l.hsnSac, l.total])).toEqual([
        ["0", null, 1_000_000],
        ["0", null, 900_000],
      ]);
    }
  });

  it("each account has its own number series and its own payment details", async () => {
    const astitva = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    const cosmox = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer, { account: "cosmox" }))).id);
    const akshar = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer, { account: "akshar" }))).id);
    const cosmox2 = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer, { account: "cosmox" }))).id);
    const astitva2 = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);

    expect(astitva.number).toMatch(/^PA\d{4,}$/);
    expect(cosmox.number).toMatch(/^PC\d{4,}$/);
    expect(akshar.number).toMatch(/^PAX\d{4,}$/);
    // Issuing in one series doesn't use up numbers in another
    expect(sequenceOf(cosmox2.number)).toBe(sequenceOf(cosmox.number) + 1);
    expect(sequenceOf(astitva2.number)).toBe(sequenceOf(astitva.number) + 1);

    expect(cosmox).toMatchObject({
      account: "cosmox",
      grandTotal: 1_000_000,
      businessSnapshot: { gstin: null, bankName: null, upiQrPath: "/upi-cosmox.png" },
    });
    expect(akshar.businessSnapshot).toMatchObject({ gstin: null, upiQrPath: "/upi-akshar.png" });
    expect(astitva.businessSnapshot).toMatchObject({ bankName: "HDFC Bank", upiQrPath: "/upi-astitva.png" });
  });

  it("every bill prints Astitva's header (logo, name, address), whatever the account", async () => {
    // The Cosmox and Akshar rows hold their own stale header ("PROJECT COSMOX", no logo): ignored.
    await resetSettings({ address: "22, New Office Road", phone: "99999 00000", logoPath: "/logo.png", logoVersion: 3 });
    const header = {
      name: "PROJECT ASTITVA",
      address: "22, New Office Road",
      city: "Bharuch",
      stateCode: "24",
      phone: "99999 00000",
      logoPath: "/logo.png",
    };
    const cosmox = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer, { account: "cosmox" }))).id);
    const akshar = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer, { account: "akshar" }))).id);
    expect(cosmox.businessSnapshot).toMatchObject({ ...header, gstin: null, upiQrPath: "/upi-cosmox.png" });
    expect(akshar.businessSnapshot).toMatchObject({ ...header, gstin: null, upiQrPath: "/upi-akshar.png" });
  });

  it("uses the account's own default terms, round-off and numbering settings", async () => {
    await resetSettings({ defaultTerms: "Cosmox terms", roundOffEnabled: true, resetEachFinancialYear: true }, "cosmox");
    const issued = await issueBill(
      staff,
      (await createDraft(staff, draft(gujaratCustomer, { account: "cosmox", lines: [line({ ratePaise: 1040 })] }))).id,
    );
    const fy = issued.financialYear!.slice(2);
    expect(issued.number).toMatch(new RegExp(`^PC/${fy}/\\d{4}$`));
    // ₹10.40 with no GST, rounded to ₹10
    expect(issued).toMatchObject({ terms: "Cosmox terms", subtotal: 1040, roundOff: -40, grandTotal: 1000 });
  });

  it("a draft can move to another account until it is issued; then the account is fixed", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer));
    expect(bill).toMatchObject({ account: "astitva", cgst: 90_000, grandTotal: 1_180_000 });

    const moved = await updateDraft(staff, bill.id, draft(gujaratCustomer, { account: "akshar" }));
    expect(moved).toMatchObject({ account: "akshar", cgst: 0, sgst: 0, grandTotal: 1_000_000 });
    expect(await lastAudit(bill.id, "bill.update_draft")).toMatchObject({
      before: expect.objectContaining({ account: "astitva" }),
      after: expect.objectContaining({ account: "akshar" }),
    });

    const back = await updateDraft(staff, bill.id, draft(gujaratCustomer, { account: "astitva" }));
    expect(back).toMatchObject({ account: "astitva", grandTotal: 1_180_000 });

    const issued = await issueBill(staff, (await updateDraft(staff, bill.id, draft(gujaratCustomer, { account: "cosmox" }))).id);
    expect(issued.number).toMatch(/^PC/);
    await expect(updateDraft(staff, issued.id, draft(gujaratCustomer, { account: "astitva" }))).rejects.toThrow(/can't be edited/);
    await expect(db.bill.update({ where: { id: issued.id }, data: { account: "astitva" } })).rejects.toThrow(/locked/);
  });

  it("the database refuses GST on a bill from an account without GST", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer, { account: "cosmox" }));
    await expect(db.bill.update({ where: { id: bill.id }, data: { cgst: 100 } })).rejects.toThrow(/bills_no_gst_account_chk/);
    await expect(db.bill.update({ where: { id: bill.id }, data: { reverseCharge: true } })).rejects.toThrow();
  });

  it("refuses to issue a non-GST bill whose lines were given GST by hand", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer, { account: "akshar" }));
    await db.billItem.updateMany({ where: { billId: bill.id }, data: { gstRate: "18" } });
    await expect(issueBill(staff, bill.id)).rejects.toThrow(/doesn't charge GST/);
  });

  it("lists bills by account", async () => {
    const own = await actorWith(["bills.view", "bills.create"]);
    await createDraft(own, draft(gujaratCustomer));
    const cosmox = await createDraft(own, draft(gujaratCustomer, { account: "cosmox" }));
    const result = await listBills(own, { account: "cosmox" });
    expect(result.bills.map((b) => b.id)).toEqual([cosmox.id]);
    expect((await listBills(own)).total).toBe(2);
  });

  // ─── Lock rules ───

  it("an issued bill can't be changed as a draft or deleted – not even directly in the database", async () => {
    const issued = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);

    await expect(updateDraft(staff, issued.id, draft(gujaratCustomer))).rejects.toThrow(/can't be edited/);
    await expect(deleteDraft(staff, issued.id)).rejects.toThrow(/Only drafts/);

    // The database triggers refuse even direct changes:
    await expect(db.bill.update({ where: { id: issued.id }, data: { grandTotal: 1 } })).rejects.toThrow(/locked/);
    await expect(db.bill.update({ where: { id: issued.id }, data: { status: "draft" } })).rejects.toThrow(/back to draft/);
    await expect(db.bill.delete({ where: { id: issued.id } })).rejects.toThrow(/never deleted/);
    await expect(db.billItem.updateMany({ where: { billId: issued.id }, data: { ratePaise: 1 } })).rejects.toThrow(/cannot be changed/);
    await expect(
      db.billItem.create({ data: { billId: issued.id, position: 99, name: "x", hsnSac: "9983", qty: "1", ratePaise: 1, taxable: 1, gstRate: "0", total: 1 } }),
    ).rejects.toThrow(/cannot be added/);

    // Payment status may still change, but only to match the bill's payments (see payments.db.test.ts).
    await expect(db.bill.update({ where: { id: issued.id }, data: { paymentStatus: "partly_paid" } })).rejects.toThrow(
      /payments add up to/,
    );
  });

  // ─── Editing an issued bill ───

  it("edits an issued bill: new lines and totals, same number, fresh customer details, logged", async () => {
    const issued = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    await db.customer.update({ where: { id: gujaratCustomer }, data: { address: "New Address, Ring Road" } });

    const edited = await editIssuedBill(
      staff,
      issued.id,
      draft(gujaratCustomer, { lines: [line(), line({ name: "Hosting", ratePaise: 500_000 })], notes: "Revised" }),
    );
    expect(edited).toMatchObject({
      status: "issued",
      number: issued.number,
      account: "astitva",
      financialYear: issued.financialYear,
      issuedAt: issued.issuedAt,
      subtotal: 1_500_000,
      grandTotal: 1_770_000,
      notes: "Revised",
      editedById: staff.actor.id,
    });
    expect(edited.items.map((l) => l.name)).toEqual(["Website design", "Hosting"]);
    expect(edited.customerSnapshot).toMatchObject({ address: "New Address, Ring Road" });
    expect(edited.businessSnapshot).toEqual(issued.businessSnapshot);
    expect(await lastAudit(issued.id, "bill.edit_issued")).not.toBeNull();

    // The next bill still gets the next number.
    const next = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    expect(sequenceOf(next.number)).toBe(sequenceOf(issued.number) + 1);
  });

  it("an issued bill keeps its account and financial year, and a date in number order", async () => {
    const earlier = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id); // dated today
    const bill = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);

    await expect(editIssuedBill(staff, bill.id, draft(gujaratCustomer, { account: "cosmox" }))).rejects.toThrow(/account can't change/);
    await expect(editIssuedBill(staff, bill.id, draft(gujaratCustomer, { date: daysFromToday(1) }))).rejects.toThrow(/future/);
    // A bill issued before it is dated today, so this one can't move to yesterday.
    await expect(editIssuedBill(staff, bill.id, draft(gujaratCustomer, { date: daysFromToday(-1) }))).rejects.toThrow(
      /issued just before/,
    );
    await expect(editIssuedBill(staff, bill.id, draft(null))).rejects.toThrow(/Choose a customer/);
    expect(earlier.date).toEqual(bill.date);
  });

  it("an edited total can't drop below what's paid; the payment status follows the new total", async () => {
    const issued = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id); // ₹11,800
    await recordPayment(staff, issued.id, { amountPaise: 1_180_000, date: todayInIndia(), mode: "upi" });

    await expect(editIssuedBill(staff, issued.id, draft(gujaratCustomer, { lines: [line({ ratePaise: 500_000 })] }))).rejects.toThrow(
      /already paid/,
    );
    const bigger = await editIssuedBill(staff, issued.id, draft(gujaratCustomer, { lines: [line({ ratePaise: 2_000_000 })] }));
    expect(bigger).toMatchObject({ grandTotal: 2_360_000, amountPaid: 1_180_000, paymentStatus: "partly_paid" });
  });

  it("cancelled bills and drafts aren't edited this way; it needs bills.edit", async () => {
    const issued = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    const viewer = await actorWith(["bills.view", "bills.view_all"]);
    await expect(editIssuedBill(viewer, issued.id, draft(gujaratCustomer))).rejects.toThrow(/permission/);

    const aDraft = await createDraft(staff, draft(gujaratCustomer));
    await expect(editIssuedBill(staff, aDraft.id, draft(gujaratCustomer))).rejects.toThrow(/still a draft/);

    await cancelBill(staff, issued.id, "Wrong customer");
    await expect(editIssuedBill(staff, issued.id, draft(gujaratCustomer))).rejects.toThrow(/cancelled/);
  });

  it("the database opens an issued bill only for an approved edit of that same bill", async () => {
    const a = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    const b = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);

    // Lock opened for bill A: bill B is still locked, and A's number can't change.
    await expect(
      db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.edit_issued_bill', ${a.id}, true)`;
        await tx.bill.update({ where: { id: b.id }, data: { notes: "sneaky" } });
      }),
    ).rejects.toThrow(/locked/);
    await expect(
      db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.edit_issued_bill', ${a.id}, true)`;
        await tx.bill.update({ where: { id: a.id }, data: { number: "PA9999" } });
      }),
    ).rejects.toThrow(/keeps its number/);
    // The opening ends with the transaction.
    await expect(db.bill.update({ where: { id: a.id }, data: { notes: "later" } })).rejects.toThrow(/locked/);
  });

  it("cancels an unpaid bill with a reason; the number stays used", async () => {
    const issued = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);

    await expect(cancelBill(staff, issued.id, " ")).rejects.toBeInstanceOf(ValidationError);
    const cancelled = await cancelBill(staff, issued.id, "Wrong customer");
    expect(cancelled).toMatchObject({ status: "cancelled", number: issued.number, cancelReason: "Wrong customer", cancelledById: staff.actor.id });
    expect(await lastAudit(issued.id, "bill.cancel")).not.toBeNull();

    await expect(cancelBill(staff, issued.id, "again")).rejects.toThrow(/already cancelled/);
    // A cancelled bill is frozen for good:
    await expect(db.bill.update({ where: { id: issued.id }, data: { paymentStatus: "paid" } })).rejects.toThrow(/cancelled/);

    // The next bill does not reuse the cancelled number.
    const next = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    expect(sequenceOf(next.number)).toBe(sequenceOf(issued.number) + 1);
  });

  it("a bill with a payment can't be cancelled", async () => {
    const issued = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    await recordPayment(staff, issued.id, { amountPaise: 100_000, date: todayInIndia(), mode: "upi" });

    await expect(cancelBill(staff, issued.id, "Customer changed mind")).rejects.toThrow(/has payments/);
    // …and the database refuses it too
    await expect(
      db.bill.update({ where: { id: issued.id }, data: { status: "cancelled", paymentStatus: "unpaid", cancelReason: "x", cancelledAt: new Date() } }),
    ).rejects.toThrow(/has payments/);
  });

  it("a draft is deleted, not cancelled", async () => {
    const bill = await createDraft(staff, draft(gujaratCustomer));
    await expect(cancelBill(staff, bill.id, "Not needed")).rejects.toThrow(/delete it instead/);
  });

  // ─── Permissions ───

  it("checks permissions and logs refusals", async () => {
    const viewer = await actorWith(["bills.view", "bills.download"]);
    await expect(createDraft(viewer, draft(gujaratCustomer))).rejects.toThrow(/permission to create bills/);
    const refusal = await db.auditLog.findFirst({ where: { userId: viewer.actor.id, action: "auth.forbidden" } });
    expect(refusal?.after).toMatchObject({ needed: "bills.create" });

    const bill = await createDraft(staff, draft(gujaratCustomer));
    await expect(issueBill(viewer, bill.id)).rejects.toThrow(/permission to issue/);
    await expect(updateDraft(viewer, bill.id, draft(gujaratCustomer))).rejects.toThrow(/permission to edit/);
    await expect(deleteDraft(viewer, bill.id)).rejects.toThrow(/permission to delete/);
    await expect(cancelBill(viewer, bill.id, "nope")).rejects.toThrow(/permission to cancel/);
  });

  it("without bills.view_all you only see and touch your own bills", async () => {
    const clerk = await actorWith(["bills.view", "bills.create", "bills.edit"]);
    const mine = await createDraft(clerk, draft(gujaratCustomer));
    const theirs = await createDraft(staff, draft(gujaratCustomer));

    expect(await getBill(clerk, mine.id)).not.toBeNull();
    expect(await getBill(clerk, theirs.id)).toBeNull();
    await expect(updateDraft(clerk, theirs.id, draft(gujaratCustomer))).rejects.toThrow(/not found/);
    await expect(issueBill(clerk, theirs.id)).rejects.toThrow(/not found/);

    const list = (await listBills(clerk, { pageSize: 100 })).bills;
    expect(list.every((b) => b.createdById === clerk.actor.id)).toBe(true);
    expect(list.map((b) => b.id)).toContain(mine.id);

    // With view_all (staff has it) you see both.
    const all = (await listBills(staff, { view: "draft", pageSize: 100 })).bills.map((b) => b.id);
    expect(all).toEqual(expect.arrayContaining([theirs.id]));
    expect(await getBill(staff, mine.id)).not.toBeNull();
  });

  it("Telegram bills share the same number series", async () => {
    const viaTelegram: BillingContext = { ...staff, source: "telegram" };
    const web = await issueBill(staff, (await createDraft(staff, draft(gujaratCustomer))).id);
    const tg = await issueBill(viaTelegram, (await createDraft(viaTelegram, draft(gujaratCustomer))).id);
    expect(tg.source).toBe("telegram");
    expect(sequenceOf(tg.number)).toBe(sequenceOf(web.number) + 1);
  });
});
