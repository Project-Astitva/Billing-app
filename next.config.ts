import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const isDev = process.env.NODE_ENV !== "production";

const pdfFiles = [
  "./assets/fonts/**/*",
  "./public/logo.png",
  "./public/upi-*.png",
  // pdfkit (inside the PDF library) always loads its built-in Helvetica font when it starts, with a
  // require() the build can't follow, so these files were missing on Vercel and every PDF failed.
  "./node_modules/pdfkit/js/standard-fonts/**/*",
  "./node_modules/pdfkit/js/data/**/*",
];

const nextConfig: NextConfig = {
  // Normally ".next". A second copy of the app (e.g. a test run next to your dev server)
  // can use another folder so the two don't overwrite each other's files.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The PDF library runs as normal Node.js code on the server instead of being bundled.
  serverExternalPackages: ["@react-pdf/renderer", "pdfkit"],
  // Making a PDF reads the fonts, logo and UPI QR images from disk, so ship those files with every
  // route that makes one when deployed: the download link and the Telegram bot.
  outputFileTracingIncludes: {
    "/api/bills/[id]/pdf": pdfFiles,
    "/api/telegram/webhook": pdfFiles,
  },
  // Don't announce "X-Powered-By: Next.js" to every visitor.
  poweredByHeader: false,
  // Security headers on every response (see src/lib/security-headers.ts).
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(isDev) }];
  },
};

export default nextConfig;
