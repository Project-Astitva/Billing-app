"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { Button } from "primereact/button";
import { askToConfirm } from "@/components/confirm";
import { Notice } from "@/components/notice";
import { IDLE, type FormState } from "@/lib/form-state";
import { linkButton } from "@/lib/prime";
import {
  deleteUserAction,
  resetPasswordAction,
  restoreUserAction,
  setUserActiveAction,
  unlockUserAction,
} from "./actions";
import { TemporaryPassword } from "./temporary-password";

/** One button that runs a server action, asks for confirmation, and shows the result. */
function ActionButton({
  label,
  run,
  confirmText,
  variant = "outline",
}: {
  label: string;
  run: () => Promise<FormState>;
  confirmText?: string;
  variant?: "outline" | "destructive";
}) {
  const [state, formAction, pending] = useActionState(run, IDLE);
  const danger = variant === "destructive";
  return (
    <div className="grid gap-2">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (confirmText && !(await askToConfirm(confirmText, { danger }))) return;
          startTransition(() => formAction());
        }}
      >
        <Button
          type="submit"
          label={pending ? "Working…" : label}
          loading={pending}
          severity={danger ? "danger" : "secondary"}
          outlined
          className="w-full"
        />
      </form>
      {state.status === "error" && <Notice severity="error">{state.message}</Notice>}
      {state.status === "success" && !state.temporaryPassword && <Notice severity="info">{state.message}</Notice>}
      {state.temporaryPassword && <TemporaryPassword password={state.temporaryPassword} />}
    </div>
  );
}

export function UserActions({
  user,
  isSelf = false,
}: {
  user: {
    id: string;
    name: string;
    isActive: boolean;
    isDeleted: boolean;
    isLocked: boolean;
  };
  /** The signed-in admin is looking at their own account. */
  isSelf?: boolean;
}) {
  if (isSelf) {
    return (
      <div className="grid gap-2.5 text-sm text-muted-foreground">
        <p>This is your own account. Resetting, disabling or deleting it here would sign you out.</p>
        <Link href="/change-password" className={linkButton({ outlined: true })}>
          Change my password
        </Link>
      </div>
    );
  }
  if (user.isDeleted) {
    return <ActionButton label="Restore user" run={restoreUserAction.bind(null, user.id)} />;
  }
  return (
    <div className="grid gap-2.5">
      <ActionButton
        label="Reset password"
        run={resetPasswordAction.bind(null, user.id)}
        confirmText={`Reset ${user.name}'s password? They will be signed out everywhere.`}
      />
      {user.isLocked && <ActionButton label="Unlock account" run={unlockUserAction.bind(null, user.id)} />}
      {user.isActive ? (
        <ActionButton
          label="Disable user"
          run={setUserActiveAction.bind(null, user.id, false)}
          confirmText={`Disable ${user.name}? They will be signed out and cannot sign in.`}
        />
      ) : (
        <ActionButton label="Enable user" run={setUserActiveAction.bind(null, user.id, true)} />
      )}
      <ActionButton
        label="Delete user"
        variant="destructive"
        run={deleteUserAction.bind(null, user.id)}
        confirmText={`Delete ${user.name}? You can restore them later from "Show deleted users".`}
      />
    </div>
  );
}
