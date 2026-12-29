"use client";

import { useActionState, useEffect, useState } from "react";
import { IndianRupee, Undo2 } from "lucide-react";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import { InputText } from "primereact/inputtext";
import { InputTextarea } from "primereact/inputtextarea";
import { Tag } from "primereact/tag";
import { DateInput } from "@/components/date-input";
import { Field } from "@/components/field";
import { Notice } from "@/components/notice";
import { RuleInput } from "@/components/rule-input";
import { SelectField } from "@/components/select-field";
import { formatDisplayDate } from "@/lib/billing/dates";
import { formatINR, paiseToRupeesInput } from "@/lib/billing/money";
import { PAYMENT_MODES, type PaymentMode } from "@/lib/billing/payments";
import { IDLE, type FormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";
import { recordPaymentAction, reversePaymentAction } from "../actions";

export interface PaymentRow {
  id: string;
  amount: number;
  /** "YYYY-MM-DD" */
  date: string;
  mode: PaymentMode;
  reference: string | null;
  recordedBy: string;
  reversed: { at: string; by: string | null; reason: string | null } | null;
}

interface Props {
  billId: string;
  number: string;
  grandTotal: number;
  amountPaid: number;
  payments: PaymentRow[];
  /** "YYYY-MM-DD" in India, the default payment date. */
  today: string;
  /** Has "payments.record" and the bill is issued. */
  canRecord: boolean;
  /** Admins only. */
  canReverse: boolean;
}

const MODE_OPTIONS = Object.entries(PAYMENT_MODES).map(([value, label]) => ({ value, label }));

/** The money side of an issued bill: what's received, what's due, and the payments themselves. */
export function PaymentsPanel({ billId, number, grandTotal, amountPaid, payments, today, canRecord, canReverse }: Props) {
  const due = Math.max(grandTotal - amountPaid, 0);
  const [done, setDone] = useState<string | null>(null);
  // The dialogs live here, not inside the list or behind "due > 0": a successful action brings new
  // data from the server, and a dialog that disappeared with it could no longer report its result.
  const [recording, setRecording] = useState(0); // 0 = closed; a new number = a fresh form
  const [reversing, setReversing] = useState<PaymentRow | null>(null);

  return (
    <div className="grid gap-5">
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <Amount label="Bill total" value={grandTotal} />
        <Amount label="Received" value={amountPaid} tone={amountPaid > 0 ? "good" : undefined} />
        <Amount label="Balance due" value={due} tone={due > 0 ? "due" : "good"} />
      </dl>

      {done && <Notice severity="success">{done}</Notice>}

      {payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
      ) : (
        <ul className="grid divide-y rounded-xl border">
          {payments.map((p) => (
            <li key={p.id} className={cn("flex flex-wrap items-start justify-between gap-3 px-4 py-3", p.reversed && "bg-muted/40")}>
              <div className="grid gap-0.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("font-semibold tabular-nums text-ink", p.reversed && "text-muted-foreground line-through")}>
                    {formatINR(p.amount)}
                  </span>
                  <Tag value={PAYMENT_MODES[p.mode]} severity="secondary" rounded />
                  {p.reversed && <Tag value="Reversed" severity="danger" rounded />}
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatDisplayDate(p.date)}
                  {p.reference && ` · Ref ${p.reference}`} · recorded by {p.recordedBy}
                </span>
                {p.reversed && (
                  <span className="text-xs text-muted-foreground">
                    Reversed {p.reversed.at}
                    {p.reversed.by && ` by ${p.reversed.by}`}. Reason: {p.reversed.reason}
                  </span>
                )}
              </div>
              {canReverse && !p.reversed && (
                <Button
                  size="small"
                  severity="danger"
                  text
                  label="Reverse"
                  icon={<Undo2 />}
                  onClick={() => setReversing(p)}
                  aria-label={`Reverse the payment of ${formatINR(p.amount)}`}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {canRecord && due > 0 && (
        <Button
          label="Record payment"
          icon={<IndianRupee />}
          className="w-full sm:w-fit"
          onClick={() => setRecording((r) => r + 1)}
        />
      )}
      {due === 0 && grandTotal > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Fully paid. The bill is locked{canReverse ? "; reverse a payment if one was recorded by mistake" : ""}.
        </p>
      )}

      <Dialog
        visible={recording > 0}
        onHide={() => setRecording(0)}
        header={`Record a payment for ${number}`}
        className="w-[min(32rem,92vw)]"
        dismissableMask
      >
        {recording > 0 && (
          <RecordForm key={recording} billId={billId} due={due} today={today} close={() => setRecording(0)} onDone={setDone} />
        )}
      </Dialog>
      <Dialog
        visible={!!reversing}
        onHide={() => setReversing(null)}
        header={reversing ? `Reverse ${formatINR(reversing.amount)}?` : ""}
        className="w-[min(32rem,92vw)]"
        dismissableMask
      >
        {reversing && (
          <ReverseForm key={reversing.id} paymentId={reversing.id} close={() => setReversing(null)} onDone={setDone} />
        )}
      </Dialog>
    </div>
  );
}

function Amount({ label, value, tone }: { label: string; value: number; tone?: "good" | "due" }) {
  return (
    <div className="grid gap-0.5 rounded-xl bg-muted/50 px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-bold tabular-nums text-ink",
          tone === "good" && "text-emerald-600 dark:text-emerald-400",
          tone === "due" && "text-accent-foreground",
        )}
      >
        {formatINR(value)}
      </dd>
    </div>
  );
}

/** Close the dialog and report the result once the action succeeds. */
function useCloseOnSuccess(state: FormState, close: () => void, onDone: (message: string) => void) {
  useEffect(() => {
    if (state.status === "success") {
      close();
      onDone(state.message ?? "Saved");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new result arrives
  }, [state]);
}

function RecordForm({
  billId,
  due,
  today,
  close,
  onDone,
}: {
  billId: string;
  due: number;
  today: string;
  close: () => void;
  onDone: (message: string) => void;
}) {
  const [state, formAction, pending] = useActionState(recordPaymentAction.bind(null, billId), IDLE);
  useCloseOnSuccess(state, close, onDone);
  const errors = state.fieldErrors ?? {};
  const typed = state.values as Record<string, string> | undefined;

  return (
    <form action={formAction} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Balance due: <span className="font-semibold text-ink tabular-nums">{formatINR(due)}</span>. For a part payment,
        enter just the amount received.
      </p>
      {state.status === "error" && <Notice severity="error">{state.message}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount received (₹)" htmlFor="pay-amount" error={errors.amount}>
          <RuleInput
            id="pay-amount"
            name="amount"
            rule="money"
            required
            defaultValue={typed?.amount ?? paiseToRupeesInput(due)}
            invalid={!!errors.amount}
          />
        </Field>
        <Field label="Date received" htmlFor="pay-date" error={errors.date}>
          <DateInput id="pay-date" name="date" defaultValue={typed?.date ?? today} required invalid={!!errors.date} />
        </Field>
        <Field label="Payment mode" htmlFor="pay-mode" error={errors.mode}>
          <SelectField id="pay-mode" name="mode" options={MODE_OPTIONS} defaultValue={typed?.mode ?? "upi"} />
        </Field>
        <Field label="Reference (optional)" htmlFor="pay-ref" hint="UPI transaction ID, cheque no. or bank reference" error={errors.reference}>
          <InputText id="pay-ref" name="reference" maxLength={100} defaultValue={typed?.reference ?? ""} invalid={!!errors.reference} />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" severity="secondary" outlined onClick={close} label="Close" />
        <Button type="submit" loading={pending} label={pending ? "Saving…" : "Record payment"} />
      </div>
    </form>
  );
}

function ReverseForm({ paymentId, close, onDone }: { paymentId: string; close: () => void; onDone: (message: string) => void }) {
  const [state, formAction, pending] = useActionState(reversePaymentAction.bind(null, paymentId), IDLE);
  useCloseOnSuccess(state, close, onDone);
  const [length, setLength] = useState(0);

  return (
    <form action={formAction} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        The payment stays in the records, marked as reversed, and no longer counts towards the bill. If it was entered
        wrongly, record the correct payment afterwards.
      </p>
      {state.status === "error" && <Notice severity="error">{state.message}</Notice>}
      <div className="grid gap-2">
        <label htmlFor="reverse-reason" className="text-[0.8125rem] font-semibold">
          Reason
        </label>
        <InputTextarea
          id="reverse-reason"
          name="reason"
          required
          minLength={3}
          maxLength={500}
          rows={3}
          autoResize
          placeholder="e.g. Cheque bounced"
          onChange={(e) => setLength(e.target.value.length)}
        />
        <p className="text-right text-xs text-muted-foreground tabular-nums">{length}/500</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" severity="secondary" outlined onClick={close} label="Keep it" />
        <Button type="submit" severity="danger" loading={pending} label={pending ? "Reversing…" : "Reverse payment"} />
      </div>
    </form>
  );
}
