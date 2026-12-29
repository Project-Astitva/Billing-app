"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { Button } from "primereact/button";
import { Card } from "primereact/card";
import { Checkbox } from "primereact/checkbox";
import { Dropdown } from "primereact/dropdown";
import { Notice } from "@/components/notice";
import { RuleInput } from "@/components/rule-input";
import { linkButton } from "@/lib/prime";
import { ALL_PERMISSIONS, PERMISSIONS, PERMISSION_PRESETS, type Permission, type Role } from "@/lib/auth/permissions";
import { USERNAME_HINT } from "@/lib/auth/username";
import { IDLE, type FormState } from "@/lib/form-state";
import { TemporaryPassword } from "./temporary-password";

export interface UserFormValues {
  name: string;
  username: string;
  role: Role;
  permissions: string[];
  telegramUserId: string | null;
}

interface Props {
  mode: "create" | "edit";
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial?: UserFormValues;
}

export function UserForm({ mode, action, initial }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [role, setRole] = useState<Role>(initial?.role ?? "user");
  const [permissions, setPermissions] = useState<Set<string>>(new Set(initial?.permissions ?? []));

  if (mode === "create" && state.status === "success" && state.temporaryPassword) {
    return (
      <div className="grid gap-4">
        <TemporaryPassword password={state.temporaryPassword} />
        <div className="flex gap-2">
          <Link className={linkButton({ severity: "secondary", outlined: true })} href={`/admin/users/${state.entityId}`}>
            Open user
          </Link>
          <Link className={linkButton()} href="/admin/users">
            Back to users
          </Link>
        </div>
      </div>
    );
  }

  const error = (field: string) =>
    state.fieldErrors?.[field] && <p className="text-sm text-destructive">{state.fieldErrors[field]}</p>;

  const toggle = (permission: Permission, on: boolean) =>
    setPermissions((prev) => {
      const next = new Set(prev);
      if (on) next.add(permission);
      else next.delete(permission);
      return next;
    });

  return (
    <form
      className="max-w-2xl"
      onSubmit={(event) => {
        // Submitting by hand (instead of <form action>) keeps what was typed if there's an error.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <Card
        footer={
          <div className="flex justify-end gap-2">
            <Link className={linkButton({ severity: "secondary", outlined: true })} href="/admin/users">
              Cancel
            </Link>
            <Button
              type="submit"
              loading={pending}
              label={pending ? "Saving…" : mode === "create" ? "Create user" : "Save changes"}
            />
          </div>
        }
      >
        <div className="grid gap-5">
          {state.status === "error" && (
            <Notice severity="error">{state.message}</Notice>
          )}
          {state.status === "success" && (
            <Notice severity="success">{state.message}</Notice>
          )}

          <div className="grid gap-2">
            <label htmlFor="name" className="text-[0.8125rem] font-semibold">
              Name
            </label>
            <RuleInput rule="personName" id="name" name="name" defaultValue={initial?.name} required />
            {error("name")}
          </div>

          <div className="grid gap-2">
            <label htmlFor="username" className="text-[0.8125rem] font-semibold">
              Username
            </label>
            <RuleInput
              rule="username"
              id="username"
              name="username"
              defaultValue={initial?.username}
              required
              autoCapitalize="none"
              spellCheck={false}
              className="max-w-xs font-mono"
            />
            <p className="text-xs text-muted-foreground">Used to sign in. {USERNAME_HINT}.</p>
            {error("username")}
          </div>

          <div className="grid gap-2">
            <label htmlFor="role" className="text-[0.8125rem] font-semibold">
              Role
            </label>
            <Dropdown
              inputId="role"
              name="role"
              value={role}
              onChange={(e) => setRole(e.value as Role)}
              options={[
                { label: "User", value: "user" },
                { label: "Admin", value: "admin" },
              ]}
              className="w-48"
            />
            {error("role")}
          </div>

          {role === "admin" ? (
            <p className="rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
              Admins can do everything, including managing users.
            </p>
          ) : (
            <fieldset className="grid gap-3 rounded-xl border bg-muted/30 p-4">
              <legend className="px-1 text-sm font-semibold">Permissions</legend>
              <div className="flex flex-wrap gap-2">
                <span className="self-center text-sm text-muted-foreground">Presets:</span>
                {Object.entries(PERMISSION_PRESETS).map(([key, preset]) => (
                  <Button
                    key={key}
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    onClick={() => setPermissions(new Set(preset.permissions))}
                    label={preset.label}
                  />
                ))}
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  text
                  onClick={() => setPermissions(new Set())}
                  label="Clear"
                />
              </div>
              {ALL_PERMISSIONS.map((permission) => (
                <div key={permission} className="flex items-start gap-3 rounded-lg p-2 text-sm">
                  <Checkbox
                    inputId={`perm-${permission}`}
                    name="permissions"
                    value={permission}
                    checked={permissions.has(permission)}
                    onChange={(e) => toggle(permission, !!e.checked)}
                  />
                  <label htmlFor={`perm-${permission}`} className="cursor-pointer">
                    <span className="font-mono text-xs">{permission}</span>
                    <span className="block text-muted-foreground">{PERMISSIONS[permission]}</span>
                  </label>
                </div>
              ))}
            </fieldset>
          )}

          <div className="grid gap-2">
            <label htmlFor="telegramUserId" className="text-[0.8125rem] font-semibold">
              Telegram user ID (optional)
            </label>
            <RuleInput
              rule="telegramId"
              id="telegramUserId"
              name="telegramUserId"
              defaultValue={initial?.telegramUserId}
              className="w-64"
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Only users with an ID here can use the Telegram bot; it ignores everyone else. To find someone&apos;s
              ID: they send the bot any message, then it shows under Activity as &quot;Telegram: refused&quot;.
            </p>
            {error("telegramUserId")}
          </div>
        </div>
      </Card>
    </form>
  );
}
