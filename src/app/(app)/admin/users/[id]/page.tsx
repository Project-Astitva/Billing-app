import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { notFound } from "next/navigation";
import { Card } from "primereact/card";
import { requireAdmin } from "@/server/auth/session";
import { getUser } from "@/server/users/service";
import { updateUserAction } from "../actions";
import { UserStatusBadges, isLocked } from "../status-badges";
import { UserActions } from "../user-actions";
import { UserForm } from "../user-form";

export const metadata = { title: "Edit user - Project Astitva Billing" };

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdmin();
  const { id } = await params;
  const user = await getUser(actor, id);
  if (!user) notFound();

  return (
    <div className="grid gap-6">
      <PageHeader
        back={{ href: "/admin/users", label: "Users" }}
        title={user.name}
        badges={<UserStatusBadges user={user} />}
        description={<span className="font-mono">{user.username}</span>}
        actions={
          <>
            <Link href={`/admin/activity?user=${user.id}`} className="text-sm font-semibold text-primary hover:underline">
              What they did
            </Link>
            <Link href={`/admin/activity?entity=user&id=${user.id}`} className="text-sm font-semibold text-primary hover:underline">
              Changes to this user
            </Link>
          </>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {user.deletedAt ? (
          <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground shadow-card">
            This user was deleted on {user.deletedAt.toLocaleDateString("en-IN")}. Restore them to make changes.
          </p>
        ) : (
          <UserForm
            mode="edit"
            action={updateUserAction.bind(null, user.id)}
            initial={{
              name: user.name,
              username: user.username,
              role: user.role,
              permissions: user.permissions,
              telegramUserId: user.telegramUserId,
            }}
          />
        )}

        <Card title="Account actions" className="h-fit">
            <UserActions
              isSelf={user.id === actor.id}
              user={{
                id: user.id,
                name: user.name,
                isActive: user.isActive,
                isDeleted: !!user.deletedAt,
                isLocked: isLocked(user),
              }}
            />
        </Card>
      </div>
    </div>
  );
}
