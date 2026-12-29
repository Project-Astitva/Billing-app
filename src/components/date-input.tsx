"use client";

import { useState } from "react";
import { Calendar } from "primereact/calendar";

/** "2026-12-28" → a Date at local midnight (null for empty or bad text). */
function fromIso(iso: string | undefined | null): Date | null {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** A Date → "2026-12-28", using the local calendar day (no timezone shift). */
function toIso(date: Date | null | undefined): string {
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * A date picker (PrimeReact Calendar) shown as dd/mm/yyyy. The app still works with "yyyy-mm-dd"
 * text: `value`/`onChange` use it, and with `name` a hidden input sends it with the form.
 * Works either controlled (value + onChange) or on its own (defaultValue).
 */
export function DateInput({
  id,
  name,
  value,
  defaultValue,
  onChange,
  placeholder = "dd/mm/yyyy",
  className,
  invalid,
  required,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (iso: string) => void;
  placeholder?: string;
  className?: string;
  invalid?: boolean;
  required?: boolean;
}) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const iso = value ?? own;
  return (
    <>
      <Calendar
        inputId={id}
        value={fromIso(iso)}
        onChange={(e) => {
          const next = toIso(e.value as Date | null);
          setOwn(next);
          onChange?.(next);
        }}
        dateFormat="dd/mm/yy"
        placeholder={placeholder}
        showIcon
        showButtonBar
        className={className}
        invalid={invalid}
        required={required}
      />
      {name && <input type="hidden" name={name} value={iso} />}
    </>
  );
}
