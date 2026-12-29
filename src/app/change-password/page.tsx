import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { requireUser } from "@/server/auth/session";
import { ChangePasswordForm } from "./change-password-form";

export const metadata = { title: "Change password - Project Astitva Billing" };

export default async function ChangePasswordPage() {
  const user = await requireUser({ allowMustChangePassword: true });

  return (
    <AuthShell
      title={user.mustChangePassword ? "Choose your password" : "Change password"}
      description={
        user.mustChangePassword
          ? "Please choose your own password before continuing."
          : `Signed in as ${user.username}. Other devices will be signed out.`
      }
    >
      <div className="grid gap-6">
        <ChangePasswordForm />
        {!user.mustChangePassword && (
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> Back to the app
          </Link>
        )}
      </div>
    </AuthShell>
  );
}
