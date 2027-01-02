// Copies PrimeReact's Lara blue themes (light and dark) into public/themes so the dark-mode switch
// can flip between them without reloading the page.
//
// Run again after upgrading primereact, or after changing the palette below:  npm run themes
//
// These changes are made to each file:
// 1. A line at the top puts the "primereact" CSS layer between Tailwind's base styles and its
//    utility classes. Tailwind's reset can't undo PrimeReact's look, and classes like w-full still
//    work on PrimeReact components. Both theme files and globals.css repeat the same order, so it
//    holds whichever file the browser reads first.
// 2. The theme's own Inter font files are removed: the app loads Inter itself (next/font).
// 3. Lara's own colours are swapped for the Project Astitva palette. Lara writes its colours as fixed
//    values (#3b82f6 and so on), so each one is replaced with one of our --pa-* variables. The actual
//    colours live in one place only: the --pa-* lines at the top of src/app/globals.css.
// 4. Swiss minimal look: every rounded corner becomes var(--pa-radius) (4px; circles such as radio
//    buttons stay round), the floating shadows of menus and dialogs become var(--pa-shadow-overlay),
//    and any blue, cyan or purple left over (Lara's "info" and "help" colours, its blue-grey
//    slates) becomes a neutral grey of the same lightness. Green, orange and red stay: they mean
//    success, warning and danger.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const LAYER_ORDER = "@layer theme, base, primereact, components, utilities;";

/** Lara colour (lower case, exactly as written in the theme) -> our variable. */
const PALETTE = {
  light: {
    folder: "lara-light-blue",
    colours: {
      "#3b82f6": "var(--pa-accent)",
      "#2563eb": "var(--pa-accent-hover)",
      "#1d4ed8": "var(--pa-accent-active)",
      "#bfdbfe": "var(--pa-accent-ring)",
      "#eff6ff": "var(--pa-accent-soft)",
      "#4b5563": "var(--pa-text)",
      "#374151": "var(--pa-text)",
      "#111827": "var(--pa-text)",
      "#6b7280": "var(--pa-text-muted)",
      "#f9fafb": "var(--pa-bg)",
      "#f3f4f6": "var(--pa-hover)",
      "#e5e7eb": "var(--pa-border)",
      "#dfe7ef": "var(--pa-border)",
      "#d1d5db": "var(--pa-input-border)",
      "#64748b": "var(--pa-text-muted)", // grey ("secondary") buttons
    },
    // rgba(59, 130, 246, x) is the old accent see-through: keep the strength, change the colour.
    accentRgb: "59, 130, 246",
  },
  dark: {
    folder: "lara-dark-blue",
    colours: {
      "#60a5fa": "var(--pa-accent)",
      "#93c5fd": "var(--pa-accent-hover)",
      "#bfdbfe": "var(--pa-accent-active)",
      "#030712": "var(--pa-on-accent)",
      "rgba(255, 255, 255, 0.87)": "var(--pa-text)",
      "rgba(255, 255, 255, 0.6)": "var(--pa-text-muted)",
      "#111827": "var(--pa-bg)",
      "#1f2937": "var(--pa-surface)",
      "#374151": "var(--pa-hover)",
      "#424b57": "var(--pa-border)",
      "#94a3b8": "var(--pa-text-muted)", // grey ("secondary") buttons
      "--surface-border: rgba(255, 255, 255, 0.1)": "--surface-border: var(--pa-border)",
    },
    accentRgb: "96, 165, 250",
  },
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function recolour(css, { colours, accentRgb }) {
  // One pass, so a replaced value is never replaced a second time. Hex values must end there
  // (#1f2937 must not match the start of a longer value).
  const keys = Object.keys(colours).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(keys.map((k) => escape(k) + (k.startsWith("#") ? "(?![0-9a-f])" : "")).join("|"), "gi");
  let out = css.replace(pattern, (m) => colours[m.toLowerCase()]);
  out = out.replace(
    new RegExp(`rgba\\(${escape(accentRgb)}, ([0-9.]+)\\)`, "g"),
    (_, a) => `color-mix(in srgb, var(--pa-accent) ${Math.round(Number(a) * 100)}%, transparent)`,
  );
  for (const key of keys) {
    if (new RegExp(escape(key), "i").test(out)) throw new Error(`${key} is still in the theme`);
  }
  return out;
}

/** "#0ea5e9" or (r, g, b) → a grey of the same HSL lightness, when the colour is blue-ish or purple-ish. */
function neutral(r, g, b) {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return null;
  const sat = d / (1 - Math.abs(2 * l - 1));
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  let hue = max === rr ? ((gg - bb) / d) % 6 : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  hue = (hue * 60 + 360) % 360;
  if (sat < 0.05 || hue < 170 || hue > 320) return null;
  return Math.round(l * 255);
}

function swissMinimal(css) {
  let out = css.replace(/#([0-9a-f]{6})(?![0-9a-f])/gi, (m, hex) => {
    const grey = neutral(...[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    return grey === null ? m : "#" + grey.toString(16).padStart(2, "0").repeat(3);
  });
  out = out.replace(/rgba?\((\d+),\s*(\d+),\s*(\d+)(,\s*[0-9.]+)?\)/g, (m, r, g, b, alpha) => {
    const grey = neutral(Number(r), Number(g), Number(b));
    if (grey === null) return m;
    return alpha ? `rgba(${grey}, ${grey}, ${grey}${alpha})` : `rgb(${grey}, ${grey}, ${grey})`;
  });
  out = out.replace(/(radius:\s*)(?:6px|16px|30px|2rem|0\.5rem)(?=\s*[;}])/g, "$1var(--pa-radius)");
  out = out.replace(/box-shadow: (?:0 2px 12px 0 rgba\(0, 0, 0, 0\.1\)|0 1px 3px rgba\(0, 0, 0, 0\.3\))/g, "box-shadow: var(--pa-shadow-overlay)");
  return out;
}

mkdirSync(join(root, "public/themes"), { recursive: true });
for (const [name, palette] of Object.entries(PALETTE)) {
  const css = readFileSync(join(root, "node_modules/primereact/resources/themes", palette.folder, "theme.css"), "utf8");
  const withoutFonts = css.replace(/@font-face\s*{[^}]*}\s*/g, "");
  if (withoutFonts.includes("@font-face")) throw new Error(`could not remove the fonts from ${palette.folder}`);
  const header = `/* PrimeReact ${palette.folder} theme in the Project Astitva Swiss minimal tokens, made by scripts/copy-prime-themes.mjs. Do not edit by hand. */\n`;
  writeFileSync(join(root, "public/themes", `${name}.css`), header + LAYER_ORDER + "\n" + swissMinimal(recolour(withoutFonts, palette)));
  console.log(`public/themes/${name}.css  (from ${palette.folder})`);
}
