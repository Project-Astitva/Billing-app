import type { LucideIcon } from "lucide-react";

/** Shown where a list has nothing in it yet, with a hint about what to do. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground ring-1 ring-primary/10">
        <Icon className="size-6" strokeWidth={1.75} />
      </div>
      <div className="grid gap-1">
        <p className="font-semibold text-ink">{title}</p>
        {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
