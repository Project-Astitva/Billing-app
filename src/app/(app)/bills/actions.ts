"use server";
/**
 * Server actions for bills. All the rules live in the billing core (src/server/billing);
 * these only pass the form along and report the result.
 */
import { redirect } from "next/navigation";
import { draftInputFromForm, formFieldErrors, type BillFormValues } from "@/lib/bill-form";
import type { FormState } from "@/lib/form-state";
import { requireUser } from "@/server/auth/session";
import { rupeesToPaise } from "@/lib/billing/money";
import {
  cancelBill,
  createDraft,
  deleteDraft,
  editIssuedBill,
  issueBill,
  recordPayment,
  reversePayment,
  updateDraft,
  type PaymentInputRaw,
} from "@/server/billing";
import { runAction } from "@/server/web-action";
import { webContext } from "@/server/web-context";

/** Create (billId = null) or update a draft. On success, go to the bill's page. */
export async function saveDraftAction(billId: string | null, _prev: FormState, values: BillFormValues): Promise<FormState> {
  const ctx = await webContext(await requireUser());
  const { input, fieldErrors } = draftInputFromForm(values);
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", message: Object.values(fieldErrors)[0], fieldErrors };
  }

  let id = billId ?? "";
  const result = await runAction(async () => {
    id = billId ? (await updateDraft(ctx, billId, input)).id : (await createDraft(ctx, input)).id;
    return { status: "success" };
  });
  if (result.status === "success") redirect(`/bills/${id}?saved=1`);
  return { ...result, fieldErrors: result.fieldErrors && formFieldErrors(result.fieldErrors) };
}

/** Save changes to an already issued bill. On success, back to the bill's page. */
export async function saveIssuedBillAction(billId: string, _prev: FormState, values: BillFormValues): Promise<FormState> {
  const ctx = await webContext(await requireUser());
  const { input, fieldErrors } = draftInputFromForm(values);
  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", message: Object.values(fieldErrors)[0], fieldErrors };
  }

  const result = await runAction(async () => {
    await editIssuedBill(ctx, billId, input);
    return { status: "success" };
  });
  if (result.status === "success") redirect(`/bills/${billId}?saved=1`);
  return { ...result, fieldErrors: result.fieldErrors && formFieldErrors(result.fieldErrors) };
}

export async function issueBillAction(billId: string): Promise<FormState> {
  const ctx = await webContext(await requireUser());
  return runAction(async () => {
    const bill = await issueBill(ctx, billId);
    return { status: "success", message: `Issued as ${bill.number}` };
  });
}

export async function deleteDraftAction(billId: string): Promise<FormState> {
  const ctx = await webContext(await requireUser());
  const result = await runAction(async () => {
    await deleteDraft(ctx, billId);
    return { status: "success" };
  });
  if (result.status === "success") redirect("/bills?view=draft&deleted=1");
  return result;
}

export async function cancelBillAction(billId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requireUser());
  return runAction(async () => {
    const bill = await cancelBill(ctx, billId, String(form.get("reason") ?? ""));
    return { status: "success", message: `${bill.number} is cancelled` };
  });
}

export async function recordPaymentAction(billId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requireUser());
  const values = {
    amount: String(form.get("amount") ?? ""),
    date: String(form.get("date") ?? ""),
    mode: String(form.get("mode") ?? ""),
    reference: String(form.get("reference") ?? ""),
  };
  let amountPaise: number;
  try {
    amountPaise = rupeesToPaise(values.amount);
  } catch {
    return { status: "error", message: "Enter the amount received", fieldErrors: { amount: "Enter the amount received" }, values };
  }
  const result = await runAction(async () => {
    const { number, paymentStatus } = await recordPayment(ctx, billId, {
      amountPaise,
      date: values.date,
      mode: values.mode as PaymentInputRaw["mode"],
      reference: values.reference,
    });
    const status = paymentStatus === "paid" ? "fully paid" : "partly paid";
    return { status: "success", message: `Payment recorded. ${number} is now ${status}.` };
  });
  if (result.status === "error") {
    const fieldErrors = result.fieldErrors && { ...result.fieldErrors, ...(result.fieldErrors.amountPaise ? { amount: result.fieldErrors.amountPaise } : {}) };
    return { ...result, fieldErrors, values };
  }
  return result;
}

export async function reversePaymentAction(paymentId: string, _prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await webContext(await requireUser());
  return runAction(async () => {
    const { number } = await reversePayment(ctx, paymentId, String(form.get("reason") ?? ""));
    return { status: "success", message: `Payment reversed on ${number}` };
  });
}
