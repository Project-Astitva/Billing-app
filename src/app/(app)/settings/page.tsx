import { Tag } from "primereact/tag";
import { LinkTabs } from "@/components/link-tabs";
import { PageHeader } from "@/components/page-header";
import { ACCOUNTS, ACCOUNT_INFO, isBillingAccount } from "@/lib/billing/accounts";
import { requireAdmin } from "@/server/auth/session";
import { getSettings, nextBillNumberPreview } from "@/server/settings/service";
import { webContext } from "@/server/web-context";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const ctx = await webContext(await requireAdmin());
  const params = await searchParams;
  const account = isBillingAccount(params.account) ? params.account : "astitva";
  const [settings, nextNumber] = await Promise.all([getSettings(ctx, account), nextBillNumberPreview(ctx, account)]);
  const info = ACCOUNT_INFO[account];

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Settings"
        description="Every bill has the same header. Each account has its own bank account, QR code and bill numbers."
        actions={
          <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5 shadow-card">
            <span className="text-xs font-medium text-muted-foreground">Next {info.short} bill</span>
            <span className="font-mono text-sm font-bold text-primary">{nextNumber}</span>
          </div>
        }
      />

      <LinkTabs
        label="Account"
        tabs={ACCOUNTS.map((a) => ({
          label: ACCOUNT_INFO[a].label,
          href: a === "astitva" ? "/settings" : `/settings?account=${a}`,
          active: a === account,
          extra: (
            <Tag value={ACCOUNT_INFO[a].gst ? "GST" : "No GST"} severity={ACCOUNT_INFO[a].gst ? undefined : "secondary"} />
          ),
        }))}
      />

      {/* key: a fresh form per account, so one account's values never show under another */}
      <SettingsForm key={account} account={account} gst={info.gst} initial={settings} />
    </div>
  );
}
