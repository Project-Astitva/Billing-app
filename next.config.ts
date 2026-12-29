import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Normally ".next". A second copy of the app (e.g. a test run next to your dev server)
  // can use another folder so the two don't overwrite each other's files.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The PDF library runs as normal Node.js code on the server instead of being bundled.
  serverExternalPackages: ["@react-pdf/renderer"],
  // The PDF route reads the fonts and logo from disk, so ship those files with it when deployed.
  outputFileTracingIncludes: {
    "/api/bills/[id]/pdf": ["./assets/fonts/**/*", "./public/logo.png", "./public/upi-*.png"],
  },
};

export default nextConfig;
