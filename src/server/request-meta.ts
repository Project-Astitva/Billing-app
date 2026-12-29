import "server-only";
import { headers } from "next/headers";

/** IP address and browser of the current request, for the activity log. */
export async function getRequestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  // Behind AWS (CloudFront) the visitor's IP is the first entry of x-forwarded-for.
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ip: forwarded || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
}
