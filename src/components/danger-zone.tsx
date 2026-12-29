/** A red-edged box at the bottom of an edit page for actions like delete. */
export function DangerZone({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex max-w-3xl flex-wrap items-center justify-between gap-4 rounded-xl border border-destructive/20 bg-card p-5 shadow-card">
      <div className="grid gap-1">
        <h2 className="text-[0.95rem] font-semibold text-ink">{title}</h2>
        <p className="max-w-lg text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}
