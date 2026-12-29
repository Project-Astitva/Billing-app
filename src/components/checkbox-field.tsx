"use client";

import { useId, useState } from "react";
import { Checkbox } from "primereact/checkbox";
import { cn } from "@/lib/utils";

/**
 * A PrimeReact checkbox with its label, for forms that are sent as they are (no React state of their
 * own). When ticked, the form sends name=value.
 */
export function CheckboxField({
  name,
  value = "on",
  defaultChecked = false,
  label,
  description,
  className,
}: {
  name: string;
  value?: string;
  defaultChecked?: boolean;
  label: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
}) {
  const [checked, setChecked] = useState(defaultChecked);
  const id = useId();
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <Checkbox inputId={id} name={name} value={value} checked={checked} onChange={(e) => setChecked(!!e.checked)} />
      <label htmlFor={id} className="grid cursor-pointer gap-0.5 text-sm select-none">
        <span>{label}</span>
        {description && <span className="text-xs text-muted-foreground">{description}</span>}
      </label>
    </div>
  );
}
