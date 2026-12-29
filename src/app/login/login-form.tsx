"use client";

import { useActionState } from "react";
import { Notice } from "@/components/notice";
import { Button } from "primereact/button";
import { InputText } from "primereact/inputtext";
import { RuleInput } from "@/components/rule-input";
import { IDLE } from "@/lib/form-state";
import { loginAction } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, IDLE);

  return (
    <form action={formAction} className="grid gap-5">
      <input type="hidden" name="next" value={next ?? ""} />
      {state.status === "error" && (
        <Notice severity="error">{state.message}</Notice>
      )}
      <div className="grid gap-2">
        <label htmlFor="username" className="text-[0.8125rem] font-semibold">
          Username
        </label>
        <RuleInput
          rule="username"
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus
          defaultValue={(state.values?.username as string) ?? ""}
          key={String(state.values?.username ?? "")}
        />
      </div>
      <div className="grid gap-2">
        <label htmlFor="password" className="text-[0.8125rem] font-semibold">
          Password
        </label>
        <InputText id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <Button type="submit" size="large" disabled={pending} className="mt-1 w-full" label={pending ? "Signing in…" : "Sign in"} />
    </form>
  );
}
