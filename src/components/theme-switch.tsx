"use client";

import { useState } from "react";
import { Moon, MoonStar, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from "@/lib/theme";

/**
 * "Dark mode" on/off row for the menu. The switch's round knob shows a sun in day mode and slides
 * across showing a moon in night mode. Switching changes the page straight away (the class on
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
      <button
        id="dark-mode"
        type="button"
        role="switch"
        aria-checked={dark}
        title={dark ? "Switch to day mode" : "Switch to night mode"}
        onClick={toggle}
        className={cn(
          "relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-300",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          "motion-reduce:transition-none",
          dark ? "border-transparent bg-primary" : "border-border bg-accent",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full transition-[left,background-color,color] duration-300 ease-out",
            "motion-reduce:transition-none",
            dark
              ? "left-[calc(100%-23px)] bg-background text-foreground"
              : "left-[3px] bg-card text-foreground shadow-[0_0_0_1px_var(--pa-border)]",
          )}
        >
          {dark ? (
            <MoonStar className="size-3" strokeWidth={2.25} />
          ) : (
            <Sun className="size-3" strokeWidth={2.25} />
          )}
        </span>
      </button>
    </div>
  );
}
