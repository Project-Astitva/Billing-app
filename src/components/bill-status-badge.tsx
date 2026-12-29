import { Tag } from "primereact/tag";

type Status = "draft" | "issued" | "cancelled";
type PaymentStatus = "unpaid" | "partly_paid" | "paid";

const STYLES = {
  draft: ["Draft", "secondary"],
  cancelled: ["Cancelled", "danger"],
  paid: ["Paid", "success"],
  partly_paid: ["Partly paid", "info"],
  unpaid: ["Unpaid", "warning"],
} as const;

/** One badge saying where a bill is: Draft / Unpaid / Partly paid / Paid / Cancelled. */
export function BillStatusBadge({
  status,
  paymentStatus,
  className,
}: {
  status: Status;
  paymentStatus: PaymentStatus;
  className?: string;
}) {
  const key = status === "issued" ? paymentStatus : status;
  const [label, severity] = STYLES[key];
  return <Tag value={label} severity={severity} rounded className={className} />;
}
