"use client";

import { startTransition, useActionState, useState } from "react";
import { Field } from "@/components/field";
import { Notice } from "@/components/notice";
import { Button } from "primereact/button";
import { Card } from "primereact/card";
import { Dropdown } from "primereact/dropdown";
import { InputText } from "primereact/inputtext";
import { InputTextarea } from "primereact/inputtextarea";
import { RuleInput } from "@/components/rule-input";
import { INDIAN_STATES, isValidStateCode } from "@/lib/billing/states";
import { IDLE, type FormState } from "@/lib/form-state";

const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ label: `${s.name} (${s.code})`, value: s.code }));

export interface CustomerFormValues {
  name: string;
  gstin: string | null;
  address: string;
  city: string | null;
  stateCode: string;
  pincode: string | null;
  phone: string | null;
  email: string | null;
}

export function CustomerForm({
  action,
  initial,
  submitLabel,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial?: CustomerFormValues;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [stateCode, setStateCode] = useState(initial?.stateCode ?? "24");
  const err = (field: string) => state.fieldErrors?.[field];

  return (
    <form
      className="max-w-3xl"
      onSubmit={(event) => {
        // Submit by hand so what was typed stays in the form if there's an error.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Card
        title="Customer details"
        subTitle="Typing a GSTIN fills in the state for you."
        footer={
          <div className="flex justify-end">
            <Button type="submit" loading={pending} label={pending ? "Saving…" : submitLabel} />
          </div>
        }
      >
        <div className="grid gap-5">
          {state.status === "error" && (
            <Notice severity="error">{state.message}</Notice>
          )}
          {state.status === "success" && state.message && (
            <Notice severity="success">{state.message}</Notice>
          )}

          <Field label="Name" htmlFor="name" error={err("name")}>
            <InputText id="name" name="name" defaultValue={initial?.name} required maxLength={200} invalid={!!err("name")} />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="GSTIN" htmlFor="gstin" error={err("gstin")} hint="Leave empty for an unregistered customer">
              <RuleInput
                rule="gstin"
                id="gstin"
                name="gstin"
                defaultValue={initial?.gstin}
                className="font-mono"
                invalid={!!err("gstin")}
                onValueChange={(gstin) => {
                  // The first 2 digits of a GSTIN are the state code: pick the state automatically.
                  const code = gstin.slice(0, 2);
                  if (gstin.length >= 2 && isValidStateCode(code)) setStateCode(code);
                }}
              />
            </Field>
            <Field label="Mobile number" htmlFor="phone" error={err("phone")} hint="10 digits">
              <RuleInput rule="phone" id="phone" name="phone" defaultValue={initial?.phone} invalid={!!err("phone")} />
            </Field>
          </div>

          <Field label="Address" htmlFor="address" error={err("address")}>
            <InputTextarea id="address" name="address" defaultValue={initial?.address} required maxLength={500} rows={2} autoResize invalid={!!err("address")} />
          </Field>

          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="City" htmlFor="city" error={err("city")}>
              <RuleInput rule="city" id="city" name="city" defaultValue={initial?.city} invalid={!!err("city")} />
            </Field>
            <Field label="State" htmlFor="stateCode" error={err("stateCode")}>
              <Dropdown
                inputId="stateCode"
                name="stateCode"
                value={stateCode}
                onChange={(e) => setStateCode(e.value)}
                options={STATE_OPTIONS}
                filter
                className="w-full"
                invalid={!!err("stateCode")}
              />
            </Field>
            <Field label="PIN code" htmlFor="pincode" error={err("pincode")}>
              <RuleInput rule="pincode" id="pincode" name="pincode" defaultValue={initial?.pincode} invalid={!!err("pincode")} />
            </Field>
          </div>

          <Field label="Email" htmlFor="email" error={err("email")}>
            <RuleInput rule="email" id="email" name="email" defaultValue={initial?.email} invalid={!!err("email")} />
          </Field>
        </div>
      </Card>
    </form>
  );
}
