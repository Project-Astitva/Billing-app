"use client";

import { TriangleAlert } from "lucide-react";
import { confirmDialog } from "primereact/confirmdialog";

/**
 * Opens PrimeReact's "Are you sure?" box and resolves to true when the person clicks Yes.
 *
 *   if (await askToConfirm("Delete this draft?")) ...
 *
 * The title and button words can be changed; they default to "Please confirm", "Yes" and "No".
 */
export function askToConfirm(
  message: string,
  {
    danger = false,
    header = "Please confirm",
    acceptLabel = "Yes",
    rejectLabel = "No",
  }: { danger?: boolean; header?: string; acceptLabel?: string; rejectLabel?: string } = {},
) {
  return new Promise<boolean>((resolve) => {
    confirmDialog({
      header,
      message,
      icon: <TriangleAlert className="size-6 shrink-0 text-amber-500" />,
      acceptLabel,
      rejectLabel,
      acceptClassName: danger ? "p-button-danger" : undefined,
      defaultFocus: "reject",
      accept: () => resolve(true),
      reject: () => resolve(false),
      onHide: () => resolve(false),
    });
  });
}
