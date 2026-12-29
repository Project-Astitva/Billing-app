import { cn } from "@/lib/utils";

/**
 * PrimeReact's button classes for a Next.js <Link>, so a link looks exactly like a PrimeReact
 * <Button> but still moves between pages without a full reload.
 *
 *   <Link href="/bills/new" className={linkButton()}>New bill</Link>
 *   <Link href="/bills" className={linkButton({ severity: "secondary", outlined: true })}>All bills</Link>
 */
export function linkButton({
  severity,
  outlined = false,
  text = false,
  size,
  className,
}: {
  severity?: "secondary" | "success" | "info" | "warning" | "danger" | "help" | "contrast";
  outlined?: boolean;
  text?: boolean;
  size?: "small" | "large";
  className?: string;
} = {}) {
  return cn(
    "p-button p-component",
    severity && `p-button-${severity}`,
    outlined && "p-button-outlined",
    text && "p-button-text",
    size === "small" && "p-button-sm",
    size === "large" && "p-button-lg",
    className,
  );
}
