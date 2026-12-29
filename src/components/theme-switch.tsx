"use client";

import { useState } from "react";
import { Moon } from "lucide-react";
import { InputSwitch } from "primereact/inputswitch";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from "@/lib/theme";

/**
 * "Dark mode" on/off row for the menu. Switching changes the page straight away (the class on
 * <html>) and saves the choice in a cookie so every page and every later visit opens the same way.
 */
export function ThemeSwitch({ initial }: { initial: Theme }) {
  const [dark, setDark] = useState(initial === "dark");

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    // Turn on the matching PrimeReact theme (both are loaded in src/app/layout.tsx).
    document.getElementById("theme-light")?.setAttribute("media", next ? "not all" : "all");
    document.getElementById("theme-dark")?.setAttribute("media", next ? "all" : "not all");
    document.cookie = `${THEME_COOKIE}=${next ? "dark" : "light"}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`;
  }

  return (
    <div className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground">
      <Moon className="size-[18px] text-muted-foreground" strokeWidth={1.9} />
      <label htmlFor="dark-mode" className="flex-1 cursor-pointer">
        Dark mode
      </label>
      <InputSwitch inputId="dark-mode" checked={dark} onChange={toggle} />
    </div>
  );
}
