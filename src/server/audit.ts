/**
 * Activity log (PLAN.md §10).
 *
 * Call writeAudit with the SAME transaction client (`tx`) as the change it describes, so the
 * change and its log entry are saved together or not at all. The table is append-only:
 * the database itself refuses UPDATE/DELETE on it.
 */
import type { Prisma, PrismaClient, Source } from "@prisma/client";

type Db = Prisma.TransactionClient | PrismaClient;

/** Who did it, and from where. Same for every entry written during one request. */
export interface AuditContext {
  userId: string | null;
  source: Source;
  ip?: string | null;
  userAgent?: string | null;
}

export interface AuditEntry {
  /** e.g. "auth.login_success", "user.update" */
  action: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
}

/** Field names that must never reach the log, wherever they appear. */
const SECRET_KEYS = new Set(
  [
    "password", "passwordHash", "password_hash", "currentPassword", "newPassword", "confirmPassword",
    "temporaryPassword", "token", "sessionToken", "secret", "apiKey", "keyHash", "key_hash",
  ].map((k) => k.toLowerCase()),
);

/** Deep copy that drops secret fields and turns Dates etc. into plain JSON. */
export function sanitizeForAudit(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined;
  const json = JSON.stringify(value, (key, v) => (SECRET_KEYS.has(key.toLowerCase()) ? undefined : v));
  return json === undefined ? undefined : (JSON.parse(json) as Prisma.InputJsonValue);
}

export async function writeAudit(db: Db, context: AuditContext, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: context.userId,
      source: context.source,
      ip: context.ip ?? null,
      userAgent: context.userAgent?.slice(0, 500) ?? null,
      action: entry.action,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      before: sanitizeForAudit(entry.before),
      after: sanitizeForAudit(entry.after),
    },
  });
}
