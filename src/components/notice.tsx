import { Message } from "primereact/message";
import { cn } from "@/lib/utils";

/**
 * A full-width message box (PrimeReact Message): green for success, amber for a warning, red for an
 * error, grey for information. An optional bold title goes above the text.
 */
export function Notice({
  severity,
  title,
  className,
  children,
}: {
  severity: "success" | "warn" | "error" | "info";
  title?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Message
      severity={severity}
      className={cn("w-full justify-start text-left", className)}
      text={
        <div className="grid gap-0.5 text-sm">
          {title && <div className="font-semibold">{title}</div>}
          {children && <div>{children}</div>}
        </div>
      }
    />
  );
}
