import "server-only";
import type { SessionUser } from "@/server/auth/session";
import type { BillingContext } from "@/server/billing/context";
import { getRequestMeta } from "@/server/request-meta";

/** Who is acting, from where – for the billing core, masters and settings, when called from a web page. */
export async function webContext(user: SessionUser): Promise<BillingContext> {
  return {
    actor: { id: user.id, role: user.role, permissions: user.permissions },
    source: "web",
    ...(await getRequestMeta()),
  };
}
