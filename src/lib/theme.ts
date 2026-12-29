/** Light or dark look for the whole website, chosen with the switch in the menu. */
export type Theme = "light" | "dark";

/**
 * The choice is kept in a cookie (not localStorage) so the server can put class="dark" on <html>
 * before the page reaches the browser. That way a dark page never flashes white while loading.
 */
export const THEME_COOKIE = "pa_theme";

/** One year, in seconds. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function parseTheme(value: string | undefined): Theme {
  return value === "dark" ? "dark" : "light";
}
