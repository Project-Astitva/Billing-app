/**
 * Makes the PDF file (as bytes) from InvoiceData. PDFs are never stored (PLAN.md §1):
 * every download renders a fresh one from the saved bill.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { Font, renderToBuffer } from "@react-pdf/renderer";
import { InvoiceDocument } from "./invoice-document";
import type { InvoiceData } from "./invoice-data";

// The built-in PDF fonts have no ₹ sign, so we embed Inter (free, SIL Open Font License,
// see assets/fonts/OFL.txt). The files sit in assets/fonts, not public/, because only the
// server needs them.
const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
let fontsRegistered = false;

function registerFonts(): void {
  if (fontsRegistered) return;
  Font.register({
    family: "Inter",
    fonts: [
      { src: path.join(FONT_DIR, "Inter-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "Inter-Italic.ttf"), fontWeight: 400, fontStyle: "italic" },
      { src: path.join(FONT_DIR, "Inter-Medium.ttf"), fontWeight: 500 },
      { src: path.join(FONT_DIR, "Inter-SemiBold.ttf"), fontWeight: 600 },
      { src: path.join(FONT_DIR, "Inter-Bold.ttf"), fontWeight: 700 },
    ],
  });
  // Never split a word across lines. This is what stops "₹11,000.00" from breaking into
  // "₹11,000.0" + "0" like on the sample bill: an amount is one word, so it stays whole.
  Font.registerHyphenationCallback((word) => [word]);
  fontsRegistered = true;
}

const imageCache = new Map<string, Buffer | null>();

/** A PNG from public/ (the logo "/logo.png", a UPI QR "/upi-astitva.png"). Nothing outside public/ is read. */
function loadPublicPng(logoPath: string): Buffer | null {
  if (imageCache.has(logoPath)) return imageCache.get(logoPath)!;
  const publicDir = path.join(process.cwd(), "public");
  const file = path.resolve(publicDir, "." + path.posix.normalize("/" + logoPath));
  let logo: Buffer | null = null;
  if (file.startsWith(publicDir + path.sep) && file.toLowerCase().endsWith(".png")) {
    try {
      logo = readFileSync(file);
    } catch {
      logo = null; // a missing logo shouldn't stop the bill from being printed
    }
  }
  imageCache.set(logoPath, logo);
  return logo;
}

export async function renderInvoicePdf(data: InvoiceData): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(
    <InvoiceDocument
      data={data}
      logo={data.business.logoPath ? loadPublicPng(data.business.logoPath) : null}
      upiQr={data.upiQrPath ? loadPublicPng(data.upiQrPath) : null}
    />,
  );
}
