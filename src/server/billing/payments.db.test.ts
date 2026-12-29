import { beforeEach, describe, expect, it } from "vitest";
import type { Permission } from "@/lib/auth/permissions";
import { todayInIndia } from "@/lib/billing/dates";
import { db } from "@/lib/db";
import { ValidationError } from "@/server/errors";
import { hasTestDatabase, lastAudit, makeCustomer, makeUser, resetSettings } from "../../../test/db-helpers";
import { cancelBill, createDraft, customerBalances, issueBill, recordPayment, reversePayment } from "./index";
import type { BillingContext } from "./index";

async function actorWith(permissions: Permission[], role: "user" | "admin" = "user"): Promise<BillingContext> {
  const user = await makeUser({ permissions, role });
  return { actor: { id: user.id, role: user.role, permissions: user.permissions }, source: "web", ip: "127.0.0.1" };
}

const today = () => todayInIndia();

describe.skipIf(!hasTestDatabase)("payments", () => {
  let staff: BillingContext;
  let admin: BillingContext;
  let customerId: string;

  /** An issued ₹11,800 bill (₹10,000 + 18% GST). */
  async function issuedBill() {
    const draft = await createDraft(staff, {
      account: "astitva",
      customerId,
      lines: [{ name: "Website design", hsnSac: "998314", qty: "1", ratePaise: 1_000_000, gstRate: "18" }],
    });
    const bill = await issueBill(staff, draft.id);
    expect(bill.grandTotal).toBe(1_180_000);
    return bill;
  }

  beforeEach(async () => {
    await resetSettings();
    staff = await actorWith(["bills.view", "bills.view_all", "bills.create", "bills.cancel", "payments.record"]);
    admin = await actorWith([], "admin");
    customerId = (await makeCustomer()).id;
  });

  it("split payments: unpaid → partly paid → paid, and the bill is locked", async () => {
    const bill = await issuedBill();

    const first = await recordPayment(staff, bill.id, { amountPaise: 500_000, date: today(), mode: "upi", reference: "UPI123" });
    expect(first).toMatchObject({ amountPaid: 500_000, paymentStatus: "partly_paid" });
    expect(await lastAudit(bill.id, "payment.record")).toMatchObject({ entityType: "bill", userId: staff.actor.id });

    const second = await recordPayment(staff, bill.id, { amountPaise: 680_000, date: today(), mode: "cash" });
    expect(second).toMatchObject({ amountPaid: 1_180_000, paymentStatus: "paid" });

    await expect(recordPayment(staff, bill.id, { amountPaise: 1, date: today(), mode: "cash" })).rejects.toThrow(/already fully paid/);
    await expect(cancelBill(staff, bill.id, "Changed mind")).rejects.toThrow(/has payments/);
  });

  it("never more than the balance due, never in the future, never on drafts", async () => {
    const bill = await issuedBill();
    await expect(recordPayment(staff, bill.id, { amountPaise: 1_180_001, date: today(), mode: "upi" })).rejects.toThrow(
      /more than the balance due/,
    );
    await expect(recordPayment(staff, bill.id, { amountPaise: 0, date: today(), mode: "upi" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(recordPayment(staff, bill.id, { amountPaise: 100, date: "2999-01-01", mode: "upi" })).rejects.toThrow(/future/);
    await expect(recordPayment(staff, bill.id, { amountPaise: 100, date: today(), mode: "gold" as never })).rejects.toBeInstanceOf(
      ValidationError,
    );

    const draft = await createDraft(staff, { account: "astitva", customerId, lines: [{ name: "x", qty: "1", ratePaise: 100, gstRate: "0" }] });
    await expect(recordPayment(staff, draft.id, { amountPaise: 100, date: today(), mode: "upi" })).rejects.toThrow(/Issue the bill first/);
  });

  it("needs payments.record", async () => {
    const bill = await issuedBill();
    const viewer = await actorWith(["bills.view", "bills.view_all"]);
    await expect(recordPayment(viewer, bill.id, { amountPaise: 100, date: today(), mode: "upi" })).rejects.toThrow(/permission/);
  });

  it("reversal: admin only, reason required, row kept; with no payment left the bill can be cancelled again", async () => {
    const bill = await issuedBill();
    const { payment } = await recordPayment(staff, bill.id, { amountPaise: 1_180_000, date: today(), mode: "cheque", reference: "000123" });

    await expect(reversePayment(staff, payment.id, "Cheque bounced")).rejects.toThrow(/Only an admin/);
    await expect(reversePayment(admin, payment.id, " ")).rejects.toBeInstanceOf(ValidationError);

    const after = await reversePayment(admin, payment.id, "Cheque bounced");
    expect(after).toMatchObject({ amountPaid: 0, paymentStatus: "unpaid" });
    const row = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(row).toMatchObject({ reversalReason: "Cheque bounced", reversedById: admin.actor.id });
    expect(await lastAudit(bill.id, "payment.reverse")).not.toBeNull();

    await expect(reversePayment(admin, payment.id, "again")).rejects.toThrow(/already reversed/);
    await expect(cancelBill(staff, bill.id, "Customer never paid")).resolves.toMatchObject({ status: "cancelled" });
  });

  it("outstanding per customer counts only what is still due", async () => {
    const a = await issuedBill();
    await issuedBill();
    await recordPayment(staff, a.id, { amountPaise: 180_000, date: today(), mode: "upi" });
    const balance = (await customerBalances(staff, [customerId])).get(customerId);
    expect(balance).toEqual({ outstanding: 1_000_000 + 1_180_000, bills: 2 });
  });

  it("the database refuses edits, deletes and amounts that don't add up", async () => {
    const bill = await issuedBill();
    const { payment } = await recordPayment(staff, bill.id, { amountPaise: 100_000, date: today(), mode: "upi" });

    await expect(db.payment.delete({ where: { id: payment.id } })).rejects.toThrow(/never deleted/);
    await expect(db.payment.update({ where: { id: payment.id }, data: { amount: 1 } })).rejects.toThrow(/cannot be edited/);
    await expect(db.bill.update({ where: { id: bill.id }, data: { amountPaid: 0, paymentStatus: "unpaid" } })).rejects.toThrow(
      /payments add up to/,
    );
    // A payment written straight to the table without updating the bill is refused at commit.
    await expect(
      db.payment.create({ data: { billId: bill.id, amount: 100, date: new Date(), mode: "cash", recordedById: staff.actor.id } }),
    ).rejects.toThrow(/payments add up to/);
    await expect(
      db.payment.create({ data: { billId: bill.id, amount: 5_000_000, date: new Date(), mode: "cash", recordedById: staff.actor.id } }),
    ).rejects.toThrow(/more than the balance/);
  });
});
