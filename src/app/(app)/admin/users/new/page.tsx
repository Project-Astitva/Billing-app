import { PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/server/auth/session";
import { createUserAction } from "../actions";
import { UserForm } from "../user-form";

export const metadata = { title: "New user - Project Astitva Billing" };

export default async function NewUserPage() {
  await requireAdmin();
  return (
    <div className="grid gap-6">
      <PageHeader
        back={{ href: "/admin/users", label: "Users" }}
        title="New user"
        description="A temporary password is made for the new user. They must change it when they first sign in."
      />
      <UserForm mode="create" action={createUserAction} />
    </div>
  );
}
