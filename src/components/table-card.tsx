import { cn } from "@/lib/utils";

/** A white rounded box for a table, with an optional toolbar above and footer below. */
export function TableCard({
  toolbar,
  footer,
  className,
  children,
}: {
  toolbar?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0 overflow-hidden rounded-xl border bg-card shadow-card", className)}>
      {toolbar && <div className="border-b px-4 py-3">{toolbar}</div>}
      {children}
      {footer && <div className="border-t bg-muted/30 px-4 py-3">{footer}</div>}
    </div>
  );
}
