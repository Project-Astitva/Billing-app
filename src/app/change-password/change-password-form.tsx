"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/notice";
import { Button } from "primereact/button";
import { InputText } from "primereact/inputtext";
import { RuleInput } from "@/components/rule-input";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password-rules";
import { IDLE } from "@/lib/form-state";
import { changePasswordAction } from "./actions";

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState(changePasswordAction, IDLE);
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [confirmTouched, setConfirmTouched] = useState(false);
  const mismatch = confirm !== "" && confirm !== newPassword ? "The two new passwords don't match" : null;
  const confirmRef = useRef<HTMLInputElement>(null);
  // The browser won't send the form while the two don't match.
  useEffect(() => confirmRef.current?.setCustomValidity(mismatch ?? ""), [mismatch]);

  return (
    <form action={formAction} className="grid gap-5">
      {state.status === "error" && (
        <Notice severity="error">{state.message}</Notice>
      )}
      <div className="grid gap-2">
        <label htmlFor="currentPassword" className="text-[0.8125rem] font-semibold">
          Current password
        </label>
        <InputText id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
      </div>
      <div className="grid gap-2">
        <label htmlFor="newPassword" className="text-[0.8125rem] font-semibold">
          New password
        </label>
        <RuleInput
          rule="newPassword"
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          onValueChange={setNewPassword}
        />
        <p className="text-xs text-muted-foreground">At least {PASSWORD_MIN_LENGTH} characters.</p>
      </div>
      <div className="grid gap-2">
        <label htmlFor="confirmPassword" className="text-[0.8125rem] font-semibold">
          Repeat new password
        </label>
        <InputText
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          ref={confirmRef}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          onBlur={() => setConfirmTouched(true)}
          invalid={confirmTouched && !!mismatch}
          aria-describedby={confirmTouched && mismatch ? "confirm-error" : undefined}
        />
        {confirmTouched && mismatch && (
          <p id="confirm-error" className="text-xs font-medium text-destructive">
            {mismatch}
          </p>
        )}
      </div>
      <Button type="submit" size="large" disabled={pending} className="mt-1 w-full" label={pending ? "Saving…" : "Change password"} />
    </form>
  );
}
