import { cn } from "@/lib/utils";

/**
 * A labelled form field with its error message underneath. When a RuleInput inside shows its own
 * message (data-rule-error), the hint and any older message from the server step aside.
 */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("group/field grid content-start gap-2", className)}>
      <label htmlFor={htmlFor} className="text-[0.8125rem] font-semibold text-foreground">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p className="text-xs leading-relaxed text-muted-foreground group-has-[[data-rule-error]]/field:hidden">{hint}</p>
      )}
      {error && (
        <p className="text-xs font-medium text-destructive group-has-[[data-rule-error]]/field:hidden">{error}</p>
      )}
    </div>
  );
}
