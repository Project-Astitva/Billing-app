"use client";

import Link from "next/link";
import { TabMenu } from "primereact/tabmenu";
import type { MenuItem, MenuItemOptions } from "primereact/menuitem";

export interface LinkTab {
  label: string;
  href: string;
  active: boolean;
  /** Shown after the label, e.g. a small "GST" tag. */
  extra?: React.ReactNode;
}

/** A row of tabs (PrimeReact TabMenu) where each tab opens another page. */
export function LinkTabs({ tabs, label }: { tabs: LinkTab[]; label: string }) {
  const model: MenuItem[] = tabs.map((tab) => ({
    label: tab.label,
    template: (item: MenuItem, options: MenuItemOptions) => (
      <Link
        href={tab.href}
        className={options.className}
        aria-current={tab.active ? "page" : undefined}
        onClick={options.onClick}
      >
        <span className={options.labelClassName}>{item.label}</span>
        {tab.extra && <span className="ml-2">{tab.extra}</span>}
      </Link>
    ),
  }));
  return (
    <nav aria-label={label} className="min-w-0 overflow-x-auto">
      <TabMenu model={model} activeIndex={Math.max(0, tabs.findIndex((t) => t.active))} />
    </nav>
  );
}
