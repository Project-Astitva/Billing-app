import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "@/components/providers";
import { getTheme } from "@/server/theme";
import "./globals.css";

// Plus Jakarta Sans: modern, easy to read, and it has the ₹ sign and same-width digits for amounts.
const sans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

// For bill numbers, GSTIN, HSN codes and usernames.
const mono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Project Astitva Billing",
  description: "GST billing for Project Astitva",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = await getTheme();
  return (
    // The font variables and the dark-mode class go on <html> so every element (including dialogs
    // and dropdowns) gets them.
    <html lang="en" className={`${sans.variable} ${mono.variable}${theme === "dark" ? " dark" : ""}`}>
      <head>
        {/*
          PrimeReact's light and dark themes. Both are loaded; media="not all" switches one off.
          The dark-mode switch flips them, so changing modes is instant.
        */}
        {/* eslint-disable-next-line @next/next/no-css-tags -- swapped at runtime by the theme switch */}
        <link id="theme-light" rel="stylesheet" href="/themes/light.css" media={theme === "dark" ? "not all" : "all"} />
        {/* eslint-disable-next-line @next/next/no-css-tags -- swapped at runtime by the theme switch */}
        <link id="theme-dark" rel="stylesheet" href="/themes/dark.css" media={theme === "dark" ? "all" : "not all"} />
      </head>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
