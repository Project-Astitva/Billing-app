"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { endSession, getCurrentUser } from "@/server/auth/session";
import { getRequestMeta } from "@/server/request-meta";

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) {
    await writeAudit(db, { userId: user.id, source: "web", ...(await getRequestMeta()) }, {
      action: "auth.logout",
      entityType: "user",
      entityId: user.id,
    });
  }
  await endSession();
  redirect("/login");
}
