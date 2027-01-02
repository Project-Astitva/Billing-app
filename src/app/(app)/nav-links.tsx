"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  ReceiptText,
  Settings,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { askToConfirm } from "@/components/confirm";
import { Initials } from "@/components/initials";
import { ThemeSwitch } from "@/components/theme-switch";
import { Button } from "primereact/button";
import { Sidebar } from "primereact/sidebar";
import { linkButton } from "@/lib/prime";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const ICONS = {
  home: LayoutDashboard,
  bills: ReceiptText,
  customers: Users,
  items: Package,
  settings: Settings,
  users: UserCog,
  activity: History,
} satisfies Record<string, LucideIcon>;

export interface NavLink {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  group?: string;
}

interface ShellProps {
  links: NavLink[];
  user: { name: string; username: string; role: string };
  canCreateBill: boolean;
  theme: Theme;
  logout: () => Promise<void>;
}

function isActive(pathname: string, href: string) {
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(href + "/");
}

function Brand() {
  return (
    <Link
      href="/"
      className="flex items-center gap-3 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* The logo file has a white background; in dark mode it sits on a small white card. */}
      <Image
        src="/logo.png"
        alt="Project Astitva"
        width={96}
        height={37}
        priority
        className="box-content h-auto w-24 rounded-sm bg-white px-1.5 py-1"
      />
      <span className="rounded-sm border px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">
        Billing
      </span>
    </Link>
  );
}

/** Everything inside the sidebar; shared by the desktop sidebar and the phone menu. */
function SidebarContent({
  links,
  user,
  canCreateBill,
  theme,
  logout,
  onNavigate,
}: ShellProps & { onNavigate?: () => void }) {
  const pathname = usePathname();
  const main = links.filter((l) => !l.group);
  const admin = links.filter((l) => l.group === "Admin");

  // Sign out asks first. After Yes the form is sent again, and this time it goes through.
  const signOutConfirmed = useRef(false);
  async function confirmSignOut(event: FormEvent<HTMLFormElement>) {
    if (signOutConfirmed.current) return;
    event.preventDefault();
    const form = event.currentTarget;
    const ok = await askToConfirm("You will need your username and password to sign in again.", {
      header: "Sign out?",
      acceptLabel: "Sign out",
      rejectLabel: "Cancel",
      danger: true,
    });
    if (!ok) return;
    signOutConfirmed.current = true;
    form.requestSubmit();
  }

  const renderLink = (link: NavLink) => {
    const Icon = ICONS[link.icon];
    const active = isActive(pathname, link.href);
    return (
      <Link
        key={link.href}
        href={link.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          active
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <Icon
          className={cn(
            "size-[18px]",
            active
              ? "text-sidebar-accent-foreground"
              : "text-muted-foreground group-hover:text-foreground",
          )}
          strokeWidth={active ? 2.25 : 1.9}
        />
        {link.label}
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col gap-6 px-4 py-6">
      <div className="px-2">
        <Brand />
      </div>

      {canCreateBill && (
        <Link href="/bills/new" onClick={onNavigate} className={linkButton({ className: "w-full" })}>
          <Plus strokeWidth={2.5} />
          New bill
        </Link>
      )}

      <nav className="grid gap-6" aria-label="Main">
        <div className="grid gap-0.5">{main.map(renderLink)}</div>
        {admin.length > 0 && (
          <div className="grid gap-0.5">
            <p className="px-3 pb-1.5 text-[0.6875rem] font-semibold text-muted-foreground">
              Admin
            </p>
            {admin.map(renderLink)}
          </div>
        )}
      </nav>

      <div className="mt-auto grid grid-cols-1 gap-1 border-t pt-4">
        <div className="flex items-center gap-3 px-2 pb-2">
          <Initials
            name={user.name}
            className="size-9 rounded-full bg-primary text-primary-foreground"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">
              {user.name}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {user.username} · {user.role === "admin" ? "Admin" : "User"}
            </p>
          </div>
        </div>
        <ThemeSwitch initial={theme} />
        <Link
          href="/change-password"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <KeyRound
            className="size-[18px] text-muted-foreground"
            strokeWidth={1.9}
          />
          Change password
        </Link>
        <form action={logout} onSubmit={confirmSignOut}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-red-500/10 hover:text-destructive"
          >
            <LogOut
              className="size-[18px] text-muted-foreground"
              strokeWidth={1.9}
            />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

/** Fixed sidebar on large screens. */
export function AppSidebar(props: ShellProps) {
  return (
    <aside className="sticky top-0 hidden h-dvh border-r bg-sidebar lg:block">
      <SidebarContent {...props} />
    </aside>
  );
}

/** Top bar with a menu button on phones and tablets; the menu slides in (PrimeReact Sidebar). */
export function MobileTopBar(props: ShellProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close the menu after moving to another page.
  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <div className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-sidebar px-4 lg:hidden">
        <Brand />
        <Button
          icon={<Menu />}
          severity="secondary"
          outlined
          className="text-ink"
          aria-label="Open menu"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        />
      </div>
      <Sidebar
        visible={open}
        onHide={() => setOpen(false)}
        position="left"
        showCloseIcon
        ariaCloseLabel="Close menu"
        aria-label="Menu"
        className="w-[280px] max-w-[85vw] bg-sidebar lg:hidden"
        pt={{ header: { className: "absolute top-3 right-2 z-10 p-0" }, content: { className: "p-0" } }}
      >
        <SidebarContent {...props} onNavigate={() => setOpen(false)} />
      </Sidebar>
    </>
  );
}
