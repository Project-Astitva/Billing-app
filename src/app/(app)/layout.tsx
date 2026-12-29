import { hasPermission, isAdmin } from "@/lib/auth/permissions";
import { requireUser } from "@/server/auth/session";
import { getTheme } from "@/server/theme";
import { logoutAction } from "./actions";
import { AppSidebar, MobileTopBar, type NavLink } from "./nav-links";

/** Frame for every signed-in page: sidebar navigation on the left, the page on the right. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Only show links the user can actually use (the pages check again on the server).
  const links: NavLink[] = [
    { href: "/", label: "Home", icon: "home" },
    ...(hasPermission(user, "bills.view") ? [{ href: "/bills", label: "Bills", icon: "bills" } as const] : []),
    ...(hasPermission(user, "masters.manage")
      ? ([
          { href: "/customers", label: "Customers", icon: "customers" },
          { href: "/items", label: "Items", icon: "items" },
        ] as const)
      : []),
    ...(isAdmin(user)
      ? ([
          {
            href: "/settings",
            label: "Settings",
            icon: "settings",
            group: "Admin",
          },
          {
            href: "/admin/users",
            label: "Users",
            icon: "users",
            group: "Admin",
          },
          {
            href: "/admin/activity",
            label: "Activity",
            icon: "activity",
            group: "Admin",
          },
        ] as const)
      : []),
  ];
  const shell = {
    links,
    user: { name: user.name, username: user.username, role: user.role },
    canCreateBill: hasPermission(user, "bills.create"),
    theme: await getTheme(),
    logout: logoutAction,
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <AppSidebar {...shell} />
      <div className="flex min-w-0 flex-col">
        <MobileTopBar {...shell} />
        <main className="mx-auto w-full max-w-6xl animate-enter px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
