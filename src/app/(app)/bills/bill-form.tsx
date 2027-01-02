"use client";

import Link from "next/link";
import { Building2, FileText, Info, ListPlus, Plus, Trash2, UserPlus, UserRound } from "lucide-react";
import { startTransition, useActionState, useMemo, useRef, useState } from "react";
import { Button } from "primereact/button";
import { Card } from "primereact/card";
import { Checkbox } from "primereact/checkbox";
import { Dropdown } from "primereact/dropdown";
import { InputText } from "primereact/inputtext";
import { InputTextarea } from "primereact/inputtextarea";
import { RuleInput } from "@/components/rule-input";
import { RadioButton } from "primereact/radiobutton";
import { DateInput } from "@/components/date-input";
import { Field } from "@/components/field";
import { Notice } from "@/components/notice";
import { emptyLine, livePreview, type BillFormValues, type BillLineFormValues } from "@/lib/bill-form";
import { COMMON_GST_RATES, DEFAULT_HSN_SAC } from "@/lib/billing/gst-rates";
import { formatINR, paiseToRupeesInput } from "@/lib/billing/money";
import { INDIAN_STATES, stateName } from "@/lib/billing/states";
import { IDLE, type FormState } from "@/lib/form-state";
import type { BillingAccount } from "@/lib/billing/accounts";
import { cn } from "@/lib/utils";
import type { BillFormAccount, BillFormOptions } from "@/server/billing";

/** Place of supply "Automatic" (from the customer's state). Saved as an empty value. */
const AUTO = "auto";

const GST_TYPES: { label: string; value: BillFormValues["gstType"] }[] = [
  { label: "Automatic", value: "auto" },
  { label: "CGST + SGST (same state)", value: "intra" },
  { label: "IGST (other state)", value: "inter" },
];

// With GST: item, HSN, qty, unit, rate, disc, GST %, total, remove. Without: no HSN and GST % columns.
const LINE_GRID_GST = "grid grid-cols-[minmax(220px,1fr)_88px_76px_70px_112px_68px_72px_112px_36px] items-start gap-2";
const LINE_GRID_NO_GST = "grid grid-cols-[minmax(220px,1fr)_76px_70px_112px_68px_112px_36px] items-start gap-2";

export function BillForm({
  action,
  options,
  initial,
  submitLabel,
  canAddCustomers,
  issuedNumber,
}: {
  action: (prev: FormState, values: BillFormValues) => Promise<FormState>;
  options: BillFormOptions;
  initial: BillFormValues;
  submitLabel: string;
  canAddCustomers: boolean;
  /** Set when editing an already issued bill (e.g. "PA0003"): its account can't change. */
  issuedNumber?: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [values, setValues] = useState(initial);
  const keyCounter = useRef(0);
  const nextKey = () => `new-${Date.now()}-${keyCounter.current++}`;
  const err = (field: string) => state.fieldErrors?.[field];

  const customer = options.customers.find((c) => c.id === values.customerId) ?? null;
  // The chosen account's settings. Until one is chosen only the account picker is shown,
  // so the first account just keeps the preview below working.
  const account = options.accounts.find((a) => a.account === values.account) ?? null;
  const settings = account ?? options.accounts[0];
  const gst = settings.gst;
  const preview = useMemo(
    () =>
      livePreview(values, {
        customerStateCode: customer?.stateCode ?? null,
        supplierStateCode: settings.supplierStateCode,
        roundOff: settings.roundOffEnabled,
        gst,
      }),
    [values, customer?.stateCode, settings.supplierStateCode, settings.roundOffEnabled, gst],
  );
  const lineGrid = gst ? LINE_GRID_GST : LINE_GRID_NO_GST;

  const set = <K extends keyof BillFormValues>(key: K, value: BillFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const setLine = (index: number, patch: Partial<BillLineFormValues>) =>
    setValues((v) => ({
      ...v,
      lines: v.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    }));
  const removeLine = (index: number) => setValues((v) => ({ ...v, lines: v.lines.filter((_, i) => i !== index) }));
  const addLine = (line?: Partial<BillLineFormValues>) =>
    setValues((v) => ({
      ...v,
      lines: [...v.lines, { ...emptyLine(nextKey()), ...line }],
    }));

  const addItem = (itemId: string) => {
    const item = options.items.find((i) => i.id === itemId);
    if (!item) return;
    const line = {
      itemId: item.id,
      name: item.name,
      description: item.description ?? "",
      hsnSac: item.hsnSac ?? DEFAULT_HSN_SAC,
      unit: item.unit,
      rate: paiseToRupeesInput(item.ratePaise),
      gstRate: item.gstRate,
    };
    // Replace the first line if it's still completely empty, otherwise add a new line.
    const first = values.lines[0];
    if (values.lines.length === 1 && !first.name && !first.rate) setLine(0, line);
    else addLine(line);
  };

  const lineErrors = (i: number) =>
    Object.entries(state.fieldErrors ?? {})
      .filter(([k]) => k.startsWith(`lines.${i}.`))
      .map(([, m]) => m);

  const posName = stateName(preview.placeOfSupplyCode) ?? preview.placeOfSupplyCode;

  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(() => formAction(values));
      }}
    >
      {state.status === "error" && (
        <Notice severity="error">{state.message}</Notice>
      )}

      {/* ── Account: chosen first; can be changed while the bill is a draft ── */}
      <Card
        title={
          <SectionTitle
            icon={Building2}
            title="Account"
            description={
              issuedNumber
                ? `${issuedNumber} belongs to this account, so it can't change.`
                : "Which business this bill is from. You can change it until the bill is issued."
            }
          />
        }
      >
        <div className="grid gap-3">
          <AccountPicker
            accounts={issuedNumber ? options.accounts.filter((a) => a.account === values.account) : options.accounts}
            value={values.account}
            onChange={(a) => set("account", a)}
          />
          {err("account") && <p className="text-sm text-destructive">{err("account")}</p>}
          {account && !account.gst && (
            <p className="flex w-fit items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>
                {account.label} doesn&apos;t charge GST. The bill is a plain invoice with no GST, GSTIN or HSN on it.
              </span>
            </p>
          )}
        </div>
      </Card>

      {!account ? (
        <p className="rounded-xl border border-dashed bg-card/60 px-5 py-8 text-center text-sm text-muted-foreground">
          Choose an account above to start the bill.
        </p>
      ) : (
        <>
          {/* ── Customer and bill details ── */}
          <Card
            title={
              <SectionTitle
                icon={UserRound}
                title="Customer and details"
                description="Who the bill is for and when it is dated"
              />
            }
          >
            <div className="grid gap-5">
              <div className="grid gap-5 md:grid-cols-[2fr_1fr_1fr]">
                <Field label="Customer" htmlFor="customerId" error={err("customerId")}>
                  <Dropdown
                    inputId="customerId"
                    value={values.customerId || null}
                    onChange={(e) => set("customerId", e.value ?? "")}
                    options={options.customers.map((c) => ({
                      label: c.city ? `${c.name}, ${c.city}` : c.name,
                      value: c.id,
                    }))}
                    placeholder="Choose a customer"
                    filter
                    showClear
                    className="w-full"
                    invalid={!!err("customerId")}
                  />
                  {customer && (
                    <p className="text-xs text-muted-foreground">
                      {gst && (
                        <>
                          <span className="font-mono">
                            {customer.gstin ? `GSTIN ${customer.gstin}` : "Unregistered"}
                          </span>{" "}
                          ·{" "}
                        </>
                      )}
                      {customer.state}
                      {gst && ` (${customer.stateCode})`}
                    </p>
                  )}
                  {canAddCustomers && (
                    <Link
                      href="/customers/new"
                      target="_blank"
                      className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                    >
                      <UserPlus className="size-3.5" />
                      New customer
                      <span className="font-normal text-muted-foreground">
                        (opens a new tab, then reload this page)
                      </span>
                    </Link>
                  )}
                </Field>
                <Field label="Bill date" htmlFor="date" error={err("date")}>
                  <DateInput
                    id="date"
                    value={values.date}
                    onChange={(iso) => set("date", iso)}
                    required
                    invalid={!!err("date")}
                  />
                </Field>
                <Field label="Due date" htmlFor="dueDate" error={err("dueDate")} hint="Optional">
                  <DateInput
                    id="dueDate"
                    value={values.dueDate}
                    onChange={(iso) => set("dueDate", iso)}
                    invalid={!!err("dueDate")}
                  />
                </Field>
              </div>

              {gst && (
                <>
                  <div className="grid gap-5 md:grid-cols-[2fr_1fr_1fr]">
                    <Field label="Place of supply" htmlFor="placeOfSupplyCode" error={err("placeOfSupplyCode")}>
                      <Dropdown
                        inputId="placeOfSupplyCode"
                        value={values.placeOfSupplyCode || AUTO}
                        onChange={(e) => set("placeOfSupplyCode", !e.value || e.value === AUTO ? "" : e.value)}
                        options={[
                          {
                            label: `Automatic: ${
                              customer
                                ? `customer's state (${customer.state})`
                                : `our state (${stateName(settings.supplierStateCode)})`
                            }`,
                            value: AUTO,
                          },
                          ...INDIAN_STATES.map((s) => ({ label: `${s.name} (${s.code})`, value: s.code })),
                        ]}
                        filter
                        className="w-full"
                        invalid={!!err("placeOfSupplyCode")}
                      />
                    </Field>
                    <Field label="GST type" htmlFor="gstType">
                      <Dropdown
                        inputId="gstType"
                        value={values.gstType}
                        onChange={(e) => set("gstType", e.value)}
                        options={GST_TYPES}
                        className="w-full"
                      />
                    </Field>
                    <Field label="Reverse charge" htmlFor="reverseCharge">
                      <div className="flex min-h-[3rem] items-center gap-2.5">
                        <Checkbox
                          inputId="reverseCharge"
                          checked={values.reverseCharge}
                          onChange={(e) => set("reverseCharge", !!e.checked)}
                        />
                        <label htmlFor="reverseCharge" className="cursor-pointer text-sm">
                          Applies to this bill
                        </label>
                      </div>
                    </Field>
                  </div>
                  <p className="flex w-fit items-start gap-2 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
                    <Info className="mt-0.5 size-4 shrink-0" />
                    <span>
                      Place of supply <span className="font-semibold">{posName}</span>, so this bill uses{" "}
                      <span className="font-semibold">{preview.gstType === "intra" ? "CGST + SGST" : "IGST"}</span>
                      {values.gstType !== "auto" && " (chosen by hand)"}
                    </span>
                  </p>
                </>
              )}
            </div>
          </Card>

          {/* ── Lines ── */}
          <Card
            title={
              <div className="flex flex-wrap items-center gap-3">
                <SectionTitle icon={ListPlus} title="Items" description="Pick saved items or type new lines" />
                <div className="ml-auto flex flex-wrap gap-2">
                  {options.items.length > 0 && (
                    // Always shows the placeholder: picking an item adds a line and leaves the box empty.
                    <Dropdown
                      value={null}
                      onChange={(e) => e.value && addItem(e.value)}
                      options={options.items.map((i) => ({ label: i.name, value: i.id, rate: formatINR(i.ratePaise) }))}
                      itemTemplate={(o: { label: string; rate: string }) => (
                        <span className="flex w-full justify-between gap-4">
                          {o.label} <span className="text-muted-foreground">{o.rate}</span>
                        </span>
                      )}
                      placeholder="Add a saved item…"
                      filter
                      className="w-64"
                    />
                  )}
                  <Button
                    type="button"
                    severity="secondary"
                    outlined
                    onClick={() => addLine()}
                    label="Blank line"
                    icon={<Plus />}
                  />
                </div>
              </div>
            }
          >
            <div className="grid gap-3">
              {err("lines") && <p className="text-sm text-destructive">{err("lines")}</p>}
              <div className="overflow-x-auto">
                <div className={cn("grid gap-3", gst ? "min-w-[960px]" : "min-w-[760px]")}>
                  <div
                    className={`${lineGrid} rounded-lg bg-muted/70 px-2 py-2 text-xs font-semibold text-muted-foreground`}
                  >
                    <span>Item / description</span>
                    {gst && <span>HSN/SAC</span>}
                    <span>Qty</span>
                    <span>Unit</span>
                    <span>Rate ₹</span>
                    <span>Disc %</span>
                    {gst && <span>GST %</span>}
                    <span className="text-right">Total</span>
                    <span />
                  </div>
                  {values.lines.map((line, i) => {
                    const errors = lineErrors(i);
                    const bad = (f: string) => !!state.fieldErrors?.[`lines.${i}.${f}`];
                    return (
                      <div key={line.key} className="grid gap-1 border-b px-2 pb-3 last:border-b-0">
                        <div className={lineGrid}>
                          <div className="grid gap-1">
                            <InputText
                              aria-label="Item name"
                              placeholder="Item name"
                              value={line.name}
                              onChange={(e) => setLine(i, { name: e.target.value })}
                              maxLength={200}
                              className="p-inputtext-sm"
                              invalid={bad("name")}
                            />
                            <InputText
                              aria-label="Description"
                              placeholder="Description (optional)"
                              value={line.description}
                              onChange={(e) => setLine(i, { description: e.target.value })}
                              maxLength={500}
                              className="p-inputtext-sm text-xs"
                            />
                          </div>
                          {gst && (
                            <RuleInput
                              rule="hsnSac"
                              compact
                              aria-label="HSN/SAC"
                              placeholder={DEFAULT_HSN_SAC}
                              value={line.hsnSac}
                              onValueChange={(v) => setLine(i, { hsnSac: v })}
                              className="p-inputtext-sm font-mono"
                              invalid={bad("hsnSac")}
                            />
                          )}
                          <RuleInput
                            rule="qty"
                            compact
                            aria-label="Quantity"
                            value={line.qty}
                            onValueChange={(v) => setLine(i, { qty: v })}
                            className="p-inputtext-sm"
                            invalid={bad("qty")}
                          />
                          <RuleInput
                            rule="unit"
                            compact
                            aria-label="Unit"
                            value={line.unit}
                            onValueChange={(v) => setLine(i, { unit: v })}
                            className="p-inputtext-sm"
                            invalid={bad("unit")}
                          />
                          <RuleInput
                            rule="money"
                            compact
                            aria-label="Rate in rupees"
                            value={line.rate}
                            onValueChange={(v) => setLine(i, { rate: v })}
                            placeholder="0.00"
                            className="p-inputtext-sm"
                            invalid={bad("rate")}
                          />
                          <RuleInput
                            rule="discount"
                            compact
                            aria-label="Discount percent"
                            value={line.discountPct}
                            onValueChange={(v) => setLine(i, { discountPct: v })}
                            className="p-inputtext-sm"
                            invalid={bad("discountPct")}
                          />
                          {gst && (
                            <RuleInput
                              rule="gstRate"
                              compact
                              aria-label="GST percent"
                              value={line.gstRate}
                              onValueChange={(v) => setLine(i, { gstRate: v })}
                              list="gst-rates"
                              className="p-inputtext-sm"
                              invalid={bad("gstRate")}
                            />
                          )}
                          <div className="pt-2 text-right text-sm font-semibold text-ink tabular-nums">
                            {preview.lineTotals[i] === null ? "-" : formatINR(preview.lineTotals[i]!)}
                          </div>
                          <Button
                            type="button"
                            severity="danger"
                            text
                            rounded
                            aria-label="Remove line"
                            onClick={() => removeLine(i)}
                            disabled={values.lines.length === 1}
                            icon={<Trash2 />}
                          />
                        </div>
                        {errors.length > 0 && <p className="text-sm text-destructive">{errors.join(" · ")}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
              <datalist id="gst-rates">
                {COMMON_GST_RATES.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>

              {/* ── Totals ── */}
              <div className="ml-auto grid w-full max-w-sm gap-2 rounded-xl bg-muted/50 p-4 text-sm">
                <Row label="Subtotal" value={formatINR(preview.subtotal)} />
                {gst &&
                  (preview.gstType === "intra" ? (
                    <>
                      <Row label="CGST" value={formatINR(preview.cgst)} />
                      <Row label="SGST" value={formatINR(preview.sgst)} />
                    </>
                  ) : (
                    <Row label="IGST" value={formatINR(preview.igst)} />
                  ))}
                {preview.roundOff !== 0 && (
                  <Row label="Round off" value={(preview.roundOff > 0 ? "+" : "") + formatINR(preview.roundOff)} />
                )}
                <div className="mt-1 flex items-center justify-between border-t pt-3">
                  <span className="font-semibold text-ink">Grand total</span>
                  <span className="text-lg font-bold text-ink tabular-nums">{formatINR(preview.grandTotal)}</span>
                </div>
                {!preview.complete && (
                  <p className="text-xs text-muted-foreground">Lines showing a dash aren&apos;t complete yet.</p>
                )}
              </div>
            </div>
          </Card>

          {/* ── Terms and notes ── */}
          <Card
            title={<SectionTitle icon={FileText} title="Terms and notes" description="Printed at the bottom of the bill" />}
          >
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Terms & conditions" htmlFor="terms" hint="Leave empty to use the default from Settings">
                <InputTextarea
                  id="terms"
                  value={values.terms}
                  onChange={(e) => set("terms", e.target.value)}
                  maxLength={2000}
                  placeholder={settings.defaultTerms}
                  rows={3}
                  autoResize
                />
              </Field>
              <Field label="Notes" htmlFor="notes" hint="Leave empty to use the default from Settings">
                <InputTextarea
                  id="notes"
                  value={values.notes}
                  onChange={(e) => set("notes", e.target.value)}
                  maxLength={2000}
                  placeholder={settings.defaultNotes}
                  rows={3}
                  autoResize
                />
              </Field>
            </div>
          </Card>
        </>
      )}

      {/* Stays at the bottom of the screen so the total and the save button are always in reach. */}
      <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-4 rounded-lg border bg-card px-5 py-3.5 shadow-raised">
        <div className="grid">
          <span className="text-xs text-muted-foreground">Grand total</span>
          <span className="text-lg font-bold text-ink tabular-nums">{formatINR(preview.grandTotal)}</span>
        </div>
        <span className="hidden text-sm text-muted-foreground md:block">
          {issuedNumber
            ? `${issuedNumber} keeps its number. The change is saved in the activity log.`
            : account
            ? `Saved as a ${account.label} draft. It gets its number (like ${account.numberExample}) when you issue it.`
            : "Saved as a draft. It gets a number only when you issue it."}
        </span>
        <Button
          type="submit"
          size="large"
          disabled={!account}
          loading={pending}
          className="ml-auto"
          label={pending ? "Saving…" : submitLabel}
        />
      </div>
    </form>
  );
}

/** Three big choices; the chosen one is highlighted. Radio buttons, so arrow keys work too. */
function AccountPicker({
  accounts,
  value,
  onChange,
}: {
  accounts: BillFormAccount[];
  value: BillingAccount | "";
  onChange: (account: BillingAccount) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Account" className="grid gap-3 sm:grid-cols-3">
      {accounts.map((a) => {
        const checked = value === a.account;
        return (
          <label
            key={a.account}
            className={cn(
              "relative grid cursor-pointer gap-1.5 rounded-lg border bg-card p-4 transition-colors hover:border-foreground",
              checked && "border-primary bg-accent ring-1 ring-primary",
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">{a.label}</span>
              <RadioButton
                name="account"
                value={a.account}
                checked={checked}
                onChange={() => onChange(a.account)}
                aria-label={a.label}
              />
            </span>
            <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span
                className={cn(
                  "rounded-sm px-2 py-0.5 font-semibold",
                  a.gst ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {a.gst ? "With GST" : "No GST"}
              </span>
              <span>
                Bills <span className="font-mono font-semibold text-foreground">{a.numberExample}</span>
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** The icon, title and one-line description at the top of each card. */
function SectionTitle({ icon: Icon, title, description }: { icon: typeof Info; title: string; description: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
        <Icon className="size-[18px]" />
      </span>
      <div className="grid gap-0.5">
        <span className="text-base font-semibold text-ink">{title}</span>
        <span className="text-xs font-normal text-muted-foreground">{description}</span>
      </div>
    </div>
  );
}
