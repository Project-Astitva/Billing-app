"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "primereact/button";
import { Card } from "primereact/card";
import { Dropdown } from "primereact/dropdown";
import { InputText } from "primereact/inputtext";
import { InputTextarea } from "primereact/inputtextarea";
import { Field } from "@/components/field";
import { RuleInput } from "@/components/rule-input";
import { Notice } from "@/components/notice";
import { COMMON_GST_RATES } from "@/lib/billing/gst-rates";
import { IDLE, type FormState } from "@/lib/form-state";
import { INPUT_RULES } from "@/lib/input-rules";

export interface ItemFormValues {
  name: string;
  description: string | null;
  hsnSac: string;
  unit: string;
  /** rupees, e.g. "11000.00" */
  rate: string;
  gstRate: string;
}

export function ItemForm({
  action,
  initial,
  submitLabel,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial?: ItemFormValues;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [gstRate, setGstRate] = useState(initial?.gstRate ?? "18");
  const err = (field: string) => state.fieldErrors?.[field];
  const gstProblem = gstRate ? (INPUT_RULES.gstRate.check?.(gstRate) ?? null) : null;

  return (
    <form
      className="max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Card
        title="Item details"
        subTitle="The rate is before GST. You can still change it on each bill."
        footer={
          <div className="flex justify-end">
            <Button type="submit" label={pending ? "Saving…" : submitLabel} loading={pending} />
          </div>
        }
      >
        <div className="grid gap-5">
          {state.status === "error" && <Notice severity="error">{state.message}</Notice>}
          {state.status === "success" && state.message && <Notice severity="success">{state.message}</Notice>}

          <Field label="Name" htmlFor="name" error={err("name")}>
            <InputText
              id="name"
              name="name"
              defaultValue={initial?.name}
              required
              maxLength={200}
              invalid={!!err("name")}
            />
          </Field>
          <Field
            label="Description"
            htmlFor="description"
            error={err("description")}
            hint="Printed in small text under the name"
          >
            <InputTextarea
              id="description"
              name="description"
              defaultValue={initial?.description ?? ""}
              maxLength={500}
              rows={2}
              autoResize
              invalid={!!err("description")}
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="HSN / SAC code (optional)"
              htmlFor="hsnSac"
              error={err("hsnSac")}
              hint="Optional. 4, 6 or 8 digits; services use SAC codes (99…)"
            >
              <RuleInput
                rule="hsnSac"
                id="hsnSac"
                name="hsnSac"
                defaultValue={initial?.hsnSac}
                className="font-mono"
                invalid={!!err("hsnSac")}
              />
            </Field>
            <Field label="Unit" htmlFor="unit" error={err("unit")} hint="e.g. NOS, HRS, PCS, MONTH">
              <RuleInput
                rule="unit"
                id="unit"
                name="unit"
                defaultValue={initial?.unit ?? "NOS"}
                required
                invalid={!!err("unit")}
              />
            </Field>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Rate (₹, before GST)" htmlFor="rate" error={err("rate")}>
              <RuleInput
                rule="money"
                id="rate"
                name="rate"
                defaultValue={initial?.rate}
                required
                placeholder="11000.00"
                invalid={!!err("rate")}
              />
            </Field>
            <Field
              label="GST %"
              htmlFor="gstRate"
              error={gstProblem ?? err("gstRate")}
              hint="Pick one or type another rate"
            >
              {/* Editable: pick a common rate or type any other. The hidden input sends it with the form. */}
              <Dropdown
                inputId="gstRate"
                value={gstRate}
                options={COMMON_GST_RATES.map((r) => ({ label: r, value: r }))}
                // Typing is cleaned like any number field: digits and one decimal point, at most 100.
                onChange={(e) => setGstRate(INPUT_RULES.gstRate.clean(String(e.value ?? "")))}
                editable
                inputMode="decimal"
                maxLength={INPUT_RULES.gstRate.maxLength}
                required
                invalid={!!gstProblem || !!err("gstRate")}
              />
              <input type="hidden" name="gstRate" value={gstRate} />
            </Field>
          </div>
        </div>
      </Card>
    </form>
  );
}
