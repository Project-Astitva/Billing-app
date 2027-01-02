import Link from "next/link";
import { ChevronRight, ShieldCheck, UserPlus } from "lucide-react";
import { Initials } from "@/components/initials";
import { PageHeader } from "@/components/page-header";
import { TableCard } from "@/components/table-card";
import { Column } from "primereact/column";
import { DataTable } from "primereact/datatable";
import { Tag } from "primereact/tag";
import { linkButton } from "@/lib/prime";
import { cn } from "@/lib/utils";
import { requireAdmin } from "@/server/auth/session";
import { listUsers } from "@/server/users/service";
import { UserStatusBadges } from "./status-badges";

export const metadata = { title: "Users - Project Astitva Billing" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const actor = await requireAdmin();
  const showDeleted = (await searchParams).deleted === "1";
  const users = await listUsers(actor, { includeDeleted: showDeleted });

  const rows = users.map((user) => ({
    id: user.id,
    name: (
      <div className={cn("flex items-center gap-3", user.deletedAt && "opacity-60")}>
        <Initials name={user.name} className="rounded-full" />
        <div className="grid">
          <Link
            href={`/admin/users/${user.id}`}
            className="font-semibold text-ink after:absolute after:inset-0 group-hover:text-primary"
          >
            {user.name}
          </Link>
          <span className="font-mono text-xs text-muted-foreground">{user.username}</span>
        </div>
      </div>
    ),
    role:
      user.role === "admin" ? (
        <Tag value="Admin" icon={<ShieldCheck className="mr-1 size-3.5" />} rounded />
      ) : (
        <Tag value="User" severity="secondary" rounded />
      ),
    status: <UserStatusBadges user={user} />,
    telegram: <span className="font-mono text-xs text-muted-foreground">{user.telegramUserId ?? "-"}</span>,
    arrow: (
      <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
    ),
  }));

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Users"
        description="Who can sign in, and what each person is allowed to do."
        actions={
          <>
            <Link className={linkButton({ severity: "secondary", text: true })} href={showDeleted ? "/admin/users" : "/admin/users?deleted=1"}>
              {showDeleted ? "Hide deleted" : "Show deleted"}
            </Link>
            <Link className={linkButton()} href="/admin/users/new">
              <UserPlus />
              New user
            </Link>
          </>
        }
      />

      <TableCard>
        <DataTable
          value={rows}
          dataKey="id"
          pt={{ bodyRow: { className: "group relative" } }}
          emptyMessage="No users."
        >
          <Column field="name" header="Name" />
          <Column field="role" header="Role" />
          <Column field="status" header="Status" />
          <Column field="telegram" header="Telegram" />
          <Column field="arrow" header="" headerClassName="w-10" bodyClassName="text-right" />
        </DataTable>
      </TableCard>
    </div>
  );
}
