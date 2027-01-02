"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Ban, Download, Eye, Pencil, Send, Trash2 } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { Notice } from "@/components/notice";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import { InputTextarea } from "primereact/inputtextarea";
import { linkButton } from "@/lib/prime";
import { IDLE } from "@/lib/form-state";
import { cancelBillAction, deleteDraftAction, issueBillAction } from "../actions";

interface Props {
  bill: {
    id: string;
    number: string | null;
    status: "draft" | "issued" | "cancelled";
    paymentStatus: string;
    hasCustomer: boolean;
  };
  can: { edit: boolean; issue: boolean; cancel: boolean; download: boolean };
}

/** The buttons on a bill's page. Each one is checked again on the server. */
export function BillActions({ bill, can }: Props) {
  const isDraft = bill.status === "draft";
  const canCancelNow = bill.status === "issued" && bill.paymentStatus === "unpaid";

  return (
    <div className="grid gap-2.5">
      {isDraft && can.issue && (
        <ActionButton
          label="Issue bill"
          variant="default"
          className="w-full"
          icon={<Send />}
          run={issueBillAction.bind(null, bill.id)}
          confirmText={
            bill.hasCustomer
              ? "Issue this bill? It gets the next bill number. You can still edit it afterwards."
              : "This draft has no customer yet. Choose one first (Edit draft)."
          }
        />
      )}
      {can.download && (
        // A draft opens in a new tab to look at; an issued bill is saved as "<customer> <number>.pdf".
        <a
          href={isDraft ? `/api/bills/${bill.id}/pdf` : `/api/bills/${bill.id}/pdf?download=1`}
          {...(isDraft ? { target: "_blank", rel: "noopener" } : { download: true })}
          className={linkButton(isDraft ? { severity: "secondary", outlined: true, className: "w-full" } : { className: "w-full" })}
        >
          {isDraft ? <Eye /> : <Download />}
          {isDraft ? "Preview PDF" : "Download PDF"}
        </a>
      )}
      {bill.status !== "cancelled" && can.edit && (
        <Link className={linkButton({ severity: "secondary", outlined: true, className: "w-full" })} href={`/bills/${bill.id}/edit`}>
          <Pencil />
          {isDraft ? "Edit draft" : "Edit bill"}
        </Link>
      )}
      {isDraft && can.cancel && (
        <ActionButton
          label="Delete draft"
          variant="destructive"
          className="w-full"
          icon={<Trash2 />}
          run={deleteDraftAction.bind(null, bill.id)}
          confirmText="Delete this draft? It has no number yet, so nothing is lost from the number series."
        />
      )}
      {canCancelNow && can.cancel && <CancelDialog billId={bill.id} number={bill.number!} />}
      {bill.status === "issued" && !canCancelNow && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          A bill with payments can&apos;t be cancelled. Use a credit note instead.
        </p>
      )}
    </div>
  );
}

function CancelDialog({ billId, number }: { billId: string; number: string }) {
  const [open, setOpen] = useState(false);
  const [reasonLength, setReasonLength] = useState(0);
  const [state, formAction, pending] = useActionState(cancelBillAction.bind(null, billId), IDLE);

  return (
    <>
      <Button severity="danger" outlined className="w-full" label="Cancel bill" icon={<Ban />} onClick={() => setOpen(true)} />
      <Dialog
        visible={open}
        onHide={() => setOpen(false)}
        header={`Cancel ${number}?`}
        className="w-[min(32rem,92vw)]"
        dismissableMask
      >
        <form action={formAction} className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            The bill stays in your records with its number, marked as cancelled. This can&apos;t be undone.
          </p>
          {state.status === "error" && <Notice severity="error">{state.message}</Notice>}
          {state.status === "success" && <Notice severity="success">{state.message}</Notice>}
          <div className="grid gap-2">
            <label htmlFor="reason" className="text-[0.8125rem] font-semibold">
              Reason
            </label>
            <InputTextarea
              id="reason"
              name="reason"
              required
              minLength={3}
              maxLength={500}
              rows={3}
              autoResize
              placeholder="e.g. Issued to the wrong customer"
              onChange={(e) => setReasonLength(e.target.value.length)}
            />
            <p className="text-right text-xs text-muted-foreground tabular-nums">{reasonLength}/500</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" severity="secondary" outlined onClick={() => setOpen(false)} label="Keep the bill" />
            {state.status !== "success" && (
              <Button
                type="submit"
                severity="danger"
                loading={pending}
                label={pending ? "Cancelling…" : "Cancel bill"}
              />
            )}
          </div>
        </form>
      </Dialog>
    </>
  );
}
