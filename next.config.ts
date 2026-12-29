import type { NextConfig } from "next";

const pdfFiles = ["./assets/fonts/**/*", "./public/logo.png", "./public/upi-*.png"];

const nextConfig: NextConfig = {
  // Normally ".next". A second copy of the app (e.g. a test run next to your dev server)
  // can use another folder so the two don't overwrite each other's files.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The PDF library runs as normal Node.js code on the server instead of being bundled.
  serverExternalPackages: ["@react-pdf/renderer"],
  // Making a PDF reads the fonts, logo and UPI QR images from disk, so ship those files with every
  // route that makes one when deployed: the download link and the Telegram bot.
  outputFileTracingIncludes: {
    "/api/bills/[id]/pdf": pdfFiles,
    "/api/telegram/webhook": pdfFiles,
  },
};

export default nextConfig;
