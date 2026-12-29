"use client";

import { useState } from "react";
import { Button } from "primereact/button";
import { Notice } from "@/components/notice";

/** Shows a temporary password once, with a copy button. */
export function TemporaryPassword({ password }: { password: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Notice severity="success" title="Temporary password (shown only once)">
      <span className="mt-2 grid gap-2">
        <span className="flex items-center gap-2">
          <code className="rounded-md bg-card px-3 py-1.5 font-mono text-base font-semibold text-ink">{password}</code>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            onClick={async () => {
              await navigator.clipboard.writeText(password);
              setCopied(true);
            }}
            label={copied ? "Copied" : "Copy"}
          />
        </span>
        <span>Give it to the user privately. They must choose their own password when they first sign in.</span>
      </span>
    </Notice>
  );
}
