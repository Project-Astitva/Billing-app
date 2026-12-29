"use client";

import { TriangleAlert } from "lucide-react";
import { confirmDialog } from "primereact/confirmdialog";

/**
 * Opens PrimeReact's "Are you sure?" box and resolves to true when the person clicks Yes.
 *
 *   if (await askToConfirm("Delete this draft?")) ...
 */
export function askToConfirm(message: string, { danger = false }: { danger?: boolean } = {}) {
  return new Promise<boolean>((resolve) => {
    confirmDialog({
      header: "Please confirm",
      message,
      icon: <TriangleAlert className="size-6 shrink-0 text-amber-500" />,
      acceptLabel: "Yes",
      rejectLabel: "No",
      acceptClassName: danger ? "p-button-danger" : undefined,
      defaultFocus: "reject",
      accept: () => resolve(true),
      reject: () => resolve(false),
      onHide: () => resolve(false),
    });
  });
}
