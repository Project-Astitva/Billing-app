/**
 * Session tokens: a small signed note saying "this browser is user X".
 *
 * Stored in an httpOnly cookie. Signed with SESSION_SECRET (HMAC-SHA256 via `jose`), so nobody
 * can change it without the secret. It holds no personal data – just the user id, the user's
 * session_version, and whether they must change their password.
 *
 * This file must stay free of Node-only and database code: middleware.ts imports it, and
 * middleware runs in the Edge runtime.
 */
import { SignJWT } from "jose/jwt/sign";
import { jwtVerify } from "jose/jwt/verify";

export const SESSION_COOKIE = "pa_session";
/** How long a sign-in lasts, counted from the moment of signing in (not from last use). */
export const SESSION_MAX_AGE_SECONDS = 48 * 60 * 60; // 48 hours

export interface SessionClaims {
  /** user id */
  userId: string;
  /** must equal users.session_version, otherwise the session was revoked */
  sessionVersion: number;
  /** user must change password before doing anything else */
  mustChangePassword: boolean;
}

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters");
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(claims: SessionClaims, now = new Date()): Promise<string> {
  return new SignJWT({ sv: claims.sessionVersion, mcp: claims.mustChangePassword })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(now.getTime() / 1000) + SESSION_MAX_AGE_SECONDS)
    .sign(secretKey());
}

/** Returns the claims, or null if the token is missing, tampered with or expired. */
export async function verifySessionToken(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  const key = secretKey(); // outside try: a missing secret is a setup error and must be loud
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || typeof payload.sv !== "number") return null;
    return {
      userId: payload.sub,
      sessionVersion: payload.sv,
      mustChangePassword: payload.mcp === true,
    };
  } catch {
    return null;
  }
}

/**
 * Only allow redirects to our own pages after login ("/bills?x=1"), never to another site
 * ("https://evil.com", "//evil.com", "/\\evil.com").
 */
export function safeRedirectPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (next.startsWith("/login") || next.startsWith("/change-password")) return fallback;
  return next;
}
