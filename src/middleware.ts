/**
 * Runs before EVERY request (except static files).
 *
 * - No valid session cookie → pages redirect to /login, API routes get 401.
 * - Must change password → every page redirects to /change-password.
 * - Public: /login and the Telegram webhook (which checks its own secret header instead).
 *
 * This is the first gate only. Pages and server actions check again with requireUser() /
 * requirePermission(), which also look at the database (disabled, deleted, logged out everywhere).
 * Middleware runs in the Edge runtime: no database here, only the signed cookie.
 */
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session-token";

const PUBLIC_PATHS = new Set(["/login"]);
const PUBLIC_PREFIXES = ["/api/telegram/webhook"];

function isPublic(pathname: string): boolean {
  return (
    PUBLIC_PATHS.has(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  );
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  const session = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  const isApi = pathname.startsWith("/api/");

  if (!session) {
    if (isApi) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  if (session.mustChangePassword && pathname !== "/change-password") {
    if (isApi) return NextResponse.json({ error: "Password change required" }, { status: 403 });
    return NextResponse.redirect(new URL("/change-password", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Everything except Next.js internals and files in /public (images, icons, theme CSS).
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|themes/|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp)$).*)"],
};
