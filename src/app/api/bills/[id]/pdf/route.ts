/**
 * GET /api/bills/<id>/pdf  →  the bill as a PDF, opened in the browser.
 * GET /api/bills/<id>/pdf?download=1  →  saved straight to the computer as "<customer> <number>.pdf".
 *
 * middleware.ts already turned away visitors without a session; this checks the session
 * properly (database) and the permission, then renders a fresh PDF.
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { UserError } from "@/server/errors";
import { billPdf } from "@/server/pdf/bill-pdf";
import { getRequestMeta } from "@/server/request-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (user.mustChangePassword) return NextResponse.json({ error: "Change your password first" }, { status: 403 });

  const { id } = await params;
  try {
    const result = await billPdf({ actor: user, source: "web", ...(await getRequestMeta()) }, id);
    if (!result) return NextResponse.json({ error: "Bill not found" }, { status: 404 });

    return new Response(new Uint8Array(result.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(
          new URL(request.url).searchParams.has("download") ? "attachment" : "inline",
          result.fileName,
        ),
        // Bills are private: never keep a copy in shared caches.
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof UserError) return NextResponse.json({ error: error.message }, { status: 403 });
    // The details go to the server log only; the browser gets a plain message, not a blank error page.
    console.error("PDF for bill", id, "failed:", error);
    return NextResponse.json({ error: "Couldn't make the PDF. Please try again, or tell the admin." }, { status: 500 });
  }
}

/**
 * The header that names the file. Plain filename= only takes simple English letters, so a customer
 * name in Gujarati or with ₹ goes in filename*= (which every current browser reads), with a plain
 * copy for older ones.
 */
function contentDisposition(type: "inline" | "attachment", fileName: string): string {
  const plain = fileName.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "").replace(/\s+/g, " ").trim() || "bill.pdf";
  // encodeURIComponent leaves ' ( ) * alone, but filename*= needs them encoded too.
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${type}; filename="${plain}"; filename*=UTF-8''${encoded}`;
}
