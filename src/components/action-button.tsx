"use client";

import { startTransition, useActionState } from "react";
import { Button } from "primereact/button";
import { askToConfirm } from "@/components/confirm";
import { Notice } from "@/components/notice";
import { IDLE, type FormState } from "@/lib/form-state";

/** A button that runs a server action, optionally asks "are you sure?" first, and shows the result. */
export function ActionButton({
  label,
  run,
  confirmText,
  variant = "outline",
  className,
  icon,
}: {
  label: string;
  run: () => Promise<FormState>;
  confirmText?: string;
  variant?: "default" | "outline" | "destructive";
  className?: string;
  icon?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(run, IDLE);
  return (
    <div className="grid gap-2">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (confirmText && !(await askToConfirm(confirmText, { danger: variant === "destructive" }))) return;
          startTransition(() => formAction());
        }}
      >
        <Button
          type="submit"
          label={pending ? "Working…" : label}
          icon={icon}
          loading={pending}
          severity={variant === "destructive" ? "danger" : variant === "outline" ? "secondary" : undefined}
          outlined={variant !== "default"}
          className={className}
        />
      </form>
      {state.status === "error" && <Notice severity="error">{state.message}</Notice>}
      {state.status === "success" && state.message && <Notice severity="success">{state.message}</Notice>}
    </div>
  );
}
