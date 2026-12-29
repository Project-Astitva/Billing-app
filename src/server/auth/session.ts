import "server-only";
/**
 * "Who is logged in?" for pages and server actions.
 *
 * middleware.ts already turns away visitors without a validly signed cookie. This file goes
 * further on every request: it loads the user from the database and checks they still exist,
 * are active, and that the cookie's session_version still matches (an admin may have logged
 * them out everywhere, reset their password, disabled or deleted them).
 */
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { hasPermission, isAdmin, type Permission, type Role } from "@/lib/auth/permissions";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type SessionClaims,
} from "@/lib/auth/session-token";
import { writeAudit } from "@/server/audit";
import { getRequestMeta } from "@/server/request-meta";

export interface SessionUser {
  id: string;
  name: string;
  username: string;
  role: Role;
  permissions: string[];
  mustChangePassword: boolean;
}

/** Give this browser a session cookie. Only callable from server actions / route handlers. */
export async function startSession(claims: SessionClaims): Promise<void> {
  const token = await signSessionToken(claims);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, // JavaScript in the page cannot read it
    secure: process.env.NODE_ENV === "production", // HTTPS only (localhost dev is plain HTTP)
    sameSite: "lax", // not sent on cross-site form posts
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The logged-in user, or null. Cached, so calling it many times in one request = one DB query. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const claims = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!claims) return null;

  const user = await db.user.findUnique({
    where: { id: claims.userId },
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
      permissions: true,
      mustChangePassword: true,
      isActive: true,
      deletedAt: true,
      sessionVersion: true,
    },
  });
  if (!user || !user.isActive || user.deletedAt || user.sessionVersion !== claims.sessionVersion) {
    return null;
  }
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    permissions: user.permissions,
    mustChangePassword: user.mustChangePassword,
  };
});

/** Use at the top of every protected page and server action. */
export async function requireUser(options: { allowMustChangePassword?: boolean } = {}): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword && !options.allowMustChangePassword) redirect("/change-password");
  return user;
}

async function deny(user: SessionUser, needed: string): Promise<never> {
  const meta = await getRequestMeta();
  await writeAudit(db, { userId: user.id, source: "web", ...meta }, {
    action: "auth.forbidden",
    after: { needed },
  });
  redirect("/?denied=1");
}

export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) await deny(user, permission);
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (!isAdmin(user)) await deny(user, "admin");
  return user;
}
