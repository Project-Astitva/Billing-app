"use client";

import { PrimeReactProvider } from "primereact/api";
import { ConfirmDialog } from "primereact/confirmdialog";

/**
 * Wraps every page once. PrimeReactProvider holds PrimeReact's settings; ConfirmDialog is the one
 * "Are you sure?" box that confirmDialog() calls open (see src/components/confirm.ts).
 */
export function Providers({ children }: { children: React.ReactNode }) {
  // No ripple: the Swiss minimal theme has no decorative effects.
  return (
    <PrimeReactProvider value={{ ripple: false }}>
      {children}
      <ConfirmDialog />
    </PrimeReactProvider>
  );
}
