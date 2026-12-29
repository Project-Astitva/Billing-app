"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { Building2, FileText, Hash, Landmark } from "lucide-react";
import { Button } from "primereact/button";
import { Card } from "primereact/card";
import { Dropdown } from "primereact/dropdown";
import { InputNumber } from "primereact/inputnumber";
import { InputText } from "primereact/inputtext";
import { InputTextarea } from "primereact/inputtextarea";
import { RuleInput } from "@/components/rule-input";
import { CheckboxField } from "@/components/checkbox-field";
import { Field } from "@/components/field";
import { Notice } from "@/components/notice";
import { HEADER_ACCOUNT, type BillingAccount } from "@/lib/billing/accounts";
import { INDIAN_STATES, stateName } from "@/lib/billing/states";
import { IDLE } from "@/lib/form-state";
import { updateSettingsAction } from "./actions";
import { formatPhone } from "@/lib/input-rules";

export interface SettingsFormValues {
  name: string;
  /** null for the accounts without GST. */
  gstin: string | null;
  address: string;
  city: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankAccountHolder: string | null;
  /** UPI QR image in public/, shown here and printed under the bank details. */
  upiQrPath: string | null;
  defaultTerms: string;
  defaultNotes: string;
  invoicePrefix: string;
  invoiceDigits: number;
  resetEachFinancialYear: boolean;
  roundOffEnabled: boolean;
}

export function SettingsForm({
  account,
  gst,
  initial,
}: {
  account: BillingAccount;
  /** false = no GST for this account: no GSTIN field. */
  gst: boolean;
  initial: SettingsFormValues;
}) {
  const [state, formAction, pending] = useActionState(updateSettingsAction, IDLE);
  const [stateCode, setStateCode] = useState(initial.stateCode);
  const err = (field: string) => state.fieldErrors?.[field];
  /** Only Astitva edits the bill header; Cosmox and Akshar show it read-only. */
  const ownsHeader = account === HEADER_ACCOUNT;

  return (
    <form
      className="grid max-w-5xl gap-10"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <input type="hidden" name="account" value={account} />
      {state.status === "error" && (
        <Notice severity="error">{state.message}</Notice>
      )}
      {state.status === "success" && (
        <Notice severity="success">{state.message}</Notice>
      )}

      {ownsHeader ? (
        <section className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8">
          <div className="grid content-start gap-2">
            <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <Building2 className="size-[18px]" />
            </span>
            <h2 className="text-[0.95rem] font-semibold text-ink">Business</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Printed at the top of every bill, from all three accounts. Project Cosmox and Project Akshar bills use these
              details too, without the GSTIN.
            </p>
          </div>
          <Card>
            <div className="grid gap-5">
              <div className={gst ? "grid gap-5 sm:grid-cols-2" : "grid gap-5"}>
                <Field label="Business name" htmlFor="name" error={err("name")}>
                  <InputText id="name" name="name" defaultValue={initial.name} required maxLength={200} invalid={!!err("name")} />
                </Field>
                {gst && (
                  <Field label="GSTIN" htmlFor="gstin" error={err("gstin")}>
                    <RuleInput
                      rule="gstin"
                      id="gstin"
                      name="gstin"
                      defaultValue={initial.gstin}
                      required
                      className="font-mono"
                      invalid={!!err("gstin")}
                    />
                  </Field>
                )}
              </div>
              <Field label="Address" htmlFor="address" error={err("address")}>
                <InputTextarea id="address" name="address" defaultValue={initial.address} required maxLength={500} rows={2} autoResize invalid={!!err("address")} />
              </Field>
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="City" htmlFor="city" error={err("city")}>
                  <RuleInput rule="city" id="city" name="city" defaultValue={initial.city} required invalid={!!err("city")} />
                </Field>
                <Field label="State" htmlFor="stateCode" error={err("stateCode")}>
                  <Dropdown
                    inputId="stateCode"
                    name="stateCode"
                    value={stateCode}
                    onChange={(e) => setStateCode(e.value)}
                    options={INDIAN_STATES.map((st) => ({ label: `${st.name} (${st.code})`, value: st.code }))}
                    filter
                    className="w-full"
                    invalid={!!err("stateCode")}
                  />
                </Field>
                <Field label="PIN code" htmlFor="pincode" error={err("pincode")}>
                  <RuleInput
                    rule="pincode"
                    id="pincode"
                    name="pincode"
                    defaultValue={initial.pincode}
                    required
                    invalid={!!err("pincode")}
                  />
                </Field>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Mobile number" htmlFor="phone" error={err("phone")}>
                  <RuleInput rule="phone" id="phone" name="phone" defaultValue={initial.phone} required invalid={!!err("phone")} />
                </Field>
                <Field label="Email" htmlFor="email" error={err("email")}>
                  <RuleInput rule="email" id="email" name="email" defaultValue={initial.email} required invalid={!!err("email")} />
                </Field>
              </div>
            </div>
          </Card>
        </section>
      ) : (
        <section className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8">
          <div className="grid content-start gap-2">
            <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <Building2 className="size-[18px]" />
            </span>
            <h2 className="text-[0.95rem] font-semibold text-ink">Business</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Every bill has the same header. This account doesn&apos;t charge GST, so its bills leave out the GSTIN.
            </p>
          </div>
          <Card>
            <div className="grid gap-4">
              <div className="grid gap-1 text-sm">
                <span className="font-semibold text-ink">{initial.name}</span>
                <span className="text-muted-foreground">
                  {initial.address}, {initial.city}, {stateName(initial.stateCode)}, {initial.pincode}
                </span>
                <span className="text-muted-foreground">
                  Ph: {formatPhone(initial.phone)} | {initial.email}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                The same logo, name and address as Project Astitva.{" "}
                <Link href="/settings" className="font-medium text-primary underline-offset-4 hover:underline">
                  Change them on the Project Astitva tab
                </Link>
                .
              </p>
            </div>
          </Card>
        </section>
      )}

      <section className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8">
        <div className="grid content-start gap-2">
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Landmark className="size-[18px]" />
          </span>
          <h2 className="text-[0.95rem] font-semibold text-ink">Payment details</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Printed on every bill from this account, with the UPI QR code underneath, so customers can pay directly.
          </p>
        </div>
        <Card>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Bank name" htmlFor="bankName" error={err("bankName")}>
              <RuleInput rule="bankName" id="bankName" name="bankName" defaultValue={initial.bankName} invalid={!!err("bankName")} />
            </Field>
            <Field label="Account holder" htmlFor="bankAccountHolder" error={err("bankAccountHolder")}>
              <InputText
                id="bankAccountHolder"
                name="bankAccountHolder"
                defaultValue={initial.bankAccountHolder ?? ""}
                maxLength={200}
                invalid={!!err("bankAccountHolder")}
              />
            </Field>
            <Field label="Account number" htmlFor="bankAccountNumber" error={err("bankAccountNumber")}>
              <RuleInput
                rule="bankAccount"
                id="bankAccountNumber"
                name="bankAccountNumber"
                defaultValue={initial.bankAccountNumber}
                className="font-mono"
                invalid={!!err("bankAccountNumber")}
              />
            </Field>
            <Field label="IFSC" htmlFor="bankIfsc" error={err("bankIfsc")}>
              <RuleInput
                rule="ifsc"
                id="bankIfsc"
                name="bankIfsc"
                defaultValue={initial.bankIfsc}
                className="font-mono"
                invalid={!!err("bankIfsc")}
              />
            </Field>
            <div className="grid gap-2 sm:col-span-2">
              <span className="text-sm font-semibold text-ink">UPI QR code</span>
              {initial.upiQrPath ? (
                <div className="flex items-center gap-4 rounded-lg border bg-muted/30 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a small static file from public/ */}
                  <img
                    src={initial.upiQrPath}
                    alt="UPI QR code printed on this account's bills"
                    width={112}
                    height={112}
                    className="size-28 rounded-md border bg-white p-1"
                  />
                  <p className="text-sm text-muted-foreground">
                    Printed under the payment details on every bill. Customers scan it with any UPI app to pay this
                    account.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No QR code for this account yet.</p>
              )}
            </div>
          </div>
        </Card>
      </section>

      <section className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8">
        <div className="grid content-start gap-2">
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <FileText className="size-[18px]" />
          </span>
          <h2 className="text-[0.95rem] font-semibold text-ink">Default text on bills</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Used when a bill doesn&apos;t have its own terms or notes.
          </p>
        </div>
        <Card>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Terms & conditions" htmlFor="defaultTerms" error={err("defaultTerms")}>
              <InputTextarea id="defaultTerms" name="defaultTerms" defaultValue={initial.defaultTerms} rows={3} maxLength={2000} autoResize />
            </Field>
            <Field label="Notes" htmlFor="defaultNotes" error={err("defaultNotes")}>
              <InputTextarea id="defaultNotes" name="defaultNotes" defaultValue={initial.defaultNotes} rows={3} maxLength={2000} autoResize />
            </Field>
          </div>
        </Card>
      </section>

      <section className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8">
        <div className="grid content-start gap-2">
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Hash className="size-[18px]" />
          </span>
          <h2 className="text-[0.95rem] font-semibold text-ink">Bill numbers and totals</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Numbers are given out one after another when a bill is issued and are never reused. Check with your CA
            before changing these once bills exist.
          </p>
        </div>
        <Card>
          <div className="grid gap-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Prefix"
                htmlFor="invoicePrefix"
                error={err("invoicePrefix")}
                hint={`e.g. ${initial.invoicePrefix} gives ${initial.invoicePrefix}0001. Each account needs its own.`}
              >
                <RuleInput
                  rule="invoicePrefix"
                  id="invoicePrefix"
                  name="invoicePrefix"
                  defaultValue={initial.invoicePrefix}
                  required
                  className="font-mono"
                  invalid={!!err("invoicePrefix")}
                />
              </Field>
              <Field
                label="Digits"
                htmlFor="invoiceDigits"
                error={err("invoiceDigits")}
                hint={`4 gives ${initial.invoicePrefix}0001, 5 gives ${initial.invoicePrefix}00001`}
              >
                <InputNumber
                  inputId="invoiceDigits"
                  name="invoiceDigits"
                  min={1}
                  max={10}
                  value={initial.invoiceDigits}
                  showButtons
                  required
                />
              </Field>
            </div>
            <CheckboxField
              name="resetEachFinancialYear"
              defaultChecked={initial.resetEachFinancialYear}
              label={<span className="font-medium">Start numbering again every financial year (April)</span>}
              description={<>The year then becomes part of the number, e.g. {initial.invoicePrefix}/26-27/0001.</>}
              className="rounded-lg border p-4"
            />
            <CheckboxField
              name="roundOffEnabled"
              defaultChecked={initial.roundOffEnabled}
              label={<span className="font-medium">Round the grand total to the nearest rupee</span>}
              description={<>Adds a &quot;Round Off&quot; line, e.g. ₹12,980.40 becomes ₹12,980.00.</>}
              className="rounded-lg border p-4"
            />
          </div>
        </Card>
      </section>

      <div className="sticky bottom-4 z-20 flex items-center justify-between gap-4 rounded-xl border bg-card/95 px-5 py-3.5 shadow-raised backdrop-blur-md">
        <span className="text-sm text-muted-foreground">Changes apply to bills saved from now on.</span>
        <Button type="submit" loading={pending} label={pending ? "Saving…" : "Save settings"} />
      </div>
    </form>
  );
}
