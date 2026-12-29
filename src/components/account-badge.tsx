import { Chip } from "primereact/chip";
import { ACCOUNT_INFO, type BillingAccount } from "@/lib/billing/accounts";
import { cn } from "@/lib/utils";

/** Which account a bill is from: "Project Astitva", or "Astitva" when `short`. */
export function AccountBadge({
  account,
  short = false,
  className,
}: {
  account: BillingAccount;
  short?: boolean;
  className?: string;
}) {
  const info = ACCOUNT_INFO[account];
  return (
    <Chip
      label={short ? info.short : info.label}
      title={info.gst ? `${info.label} (with GST)` : `${info.label} (no GST)`}
      className={cn("text-xs font-semibold whitespace-nowrap", className)}
    />
  );
}
