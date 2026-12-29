import Link from "next/link";
import { ArrowRight, ArrowUpRight, FilePen, IndianRupee, Plus, ReceiptText, ShieldCheck, Wallet } from "lucide-react";
import { Card } from "primereact/card";
import { BillsTable } from "@/components/bills-table";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { TableCard } from "@/components/table-card";
import { Notice } from "@/components/notice";
import { linkButton } from "@/lib/prime";
import { PERMISSIONS, hasPermission, isPermission } from "@/lib/auth/permissions";
import { formatINR } from "@/lib/billing/money";
import { cn } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { billSummary } from "@/server/billing";
import { webContext } from "@/server/web-context";

/** "Good morning" etc., by the time in India. */
function greeting(now = new Date()) {
  const hour = Number(
    now.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hour12: false,
    }),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; passwordChanged?: string }>;
}) {
  const user = await requireUser();
  const { denied, passwordChanged } = await searchParams;
  const canView = hasPermission(user, "bills.view");
  const canCreate = hasPermission(user, "bills.create");
  const summary = canView ? await billSummary(await webContext(user)) : null;
  const today = new Date().toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const firstName = user.name.split(/\s+/)[0];

  return (
    <div className="grid gap-8">
      {denied && (
        <Notice severity="error">You don&apos;t have permission to open that page.</Notice>
      )}
      {passwordChanged && (
        <Notice severity="success">Your password was changed. Other devices have been signed out.</Notice>
      )}

      <PageHeader
        title={`${greeting()}, ${firstName}`}
        description={today}
        actions={
          <>
            {canView && (
              <Link className={linkButton({ severity: "secondary", outlined: true })} href="/bills">All bills</Link>
            )}
            {canCreate && (
              <Link className={linkButton()} href="/bills/new">
                <Plus strokeWidth={2.5} />
                New bill
              </Link>
            )}
          </>
        }
      />

      {summary ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1fr]">
            {/* The month's billing is the number people look for first, so it gets the brand colour. */}
            <div className="relative overflow-hidden rounded-xl bg-panel p-6 text-white shadow-raised dark:ring-1 dark:ring-white/10 md:col-span-2 xl:col-span-1">
              <div
                aria-hidden
                className="absolute -top-24 -right-16 size-64 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--pa-accent)_55%,transparent),transparent_70%)]"
              />
              <div className="relative grid gap-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-white/70">Issued this month</span>
                  <span className="flex size-9 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                    <IndianRupee className="size-[18px]" />
                  </span>
                </div>
                <div className="grid gap-1">
                  <span className="text-3xl font-bold tracking-tight tabular-nums sm:text-[2.125rem]">
                    {formatINR(summary.monthTotal)}
                  </span>
                  <span className="text-sm text-white/60">
                    {summary.monthCount === 1 ? "1 bill issued" : `${summary.monthCount} bills issued`}
                  </span>
                </div>
              </div>
            </div>
            <StatTile
              href="/bills?view=unpaid"
              icon={Wallet}
              tone="amber"
              label="Waiting for payment"
              value={String(summary.unpaidCount)}
              note={`${formatINR(summary.unpaidTotal)} outstanding`}
            />
            <StatTile
              href="/bills?view=draft"
              icon={FilePen}
              tone="slate"
              label="Drafts"
              value={String(summary.drafts)}
              note={summary.drafts === 0 ? "Nothing waiting" : "Not issued yet"}
            />
          </div>

          <TableCard
            toolbar={
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[0.95rem] font-semibold text-ink">Recent activity</h2>
                  <p className="text-xs text-muted-foreground">The last bills that were created or changed</p>
                </div>
                <Link className={linkButton({ text: true, size: "small" })} href="/bills">
                  View all <ArrowRight />
                </Link>
              </div>
            }
          >
            {summary.recent.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No bills yet"
                description="Your first bill will show up here as soon as it is saved."
                action={
                  canCreate && (
                    <Link className={linkButton()} href="/bills/new">
                      <Plus strokeWidth={2.5} /> Create the first bill
                    </Link>
                  )
                }
              />
            ) : (
              <BillsTable bills={summary.recent} />
            )}
          </TableCard>
        </>
      ) : (
        <Card className="max-w-2xl">
          <div className="flex items-start gap-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <ShieldCheck className="size-5" />
            </span>
            <div className="grid gap-1">
              <h2 className="text-base font-semibold text-ink">Your access</h2>
              <p className="text-sm text-muted-foreground">
                {user.permissions.length === 0
                  ? "You have no permissions yet. Ask the admin to give you access."
                  : "You can " +
                    user.permissions
                      .filter(isPermission)
                      .map((p) => PERMISSIONS[p].toLowerCase())
                      .join("; ") +
                    "."}
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

const TONES = {
  amber: "bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20",
  slate: "bg-muted text-muted-foreground ring-border",
};

function StatTile({
  label,
  value,
  note,
  href,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  href: string;
  icon: typeof Wallet;
  tone: keyof typeof TONES;
}) {
  return (
    <Link
      href={href}
      className="group grid gap-5 rounded-xl border bg-card p-6 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-raised"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        <span className={cn("flex size-9 items-center justify-center rounded-lg ring-1", TONES[tone])}>
          <Icon className="size-[18px]" />
        </span>
      </div>
      <div className="grid gap-1">
        <span className="text-3xl font-bold tracking-tight text-ink tabular-nums">{value}</span>
        <span className="flex items-center gap-1 text-sm text-muted-foreground">
          {note}
          <ArrowUpRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
        </span>
      </div>
    </Link>
  );
}
