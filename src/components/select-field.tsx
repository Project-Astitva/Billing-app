"use client";

import { useState } from "react";
import { Dropdown } from "primereact/dropdown";

/**
 * A PrimeReact dropdown for forms that are sent as they are (no React state of their own). It keeps
 * the choice itself and sends it with the form under `name`.
 */
export function SelectField({
  id,
  name,
  defaultValue,
  options,
  className,
  filter = false,
  invalid,
}: {
  id?: string;
  name: string;
  defaultValue?: string;
  options: { label: string; value: string }[];
  className?: string;
  filter?: boolean;
  invalid?: boolean;
}) {
  const [value, setValue] = useState(defaultValue ?? options[0]?.value ?? "");
  return (
    <>
      <Dropdown
        inputId={id}
        value={value}
        onChange={(e) => setValue(e.value)}
        options={options}
        filter={filter}
        className={className}
        invalid={invalid}
      />
      <input type="hidden" name={name} value={value} />
    </>
  );
}
