import { getDb, type Database } from "@/db";
import { auditLogs } from "@/db/schema";

type DbOrTx = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface AuditLogInput {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Writes an immutable audit event. Accepts an optional Drizzle transaction handle
 * so security and financial state changes commit atomically with their audit entry.
 */
export async function recordAuditLog(
  input: AuditLogInput,
  dbHandle?: DbOrTx
): Promise<void> {
  const executor = dbHandle ?? getDb();
  await executor.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    beforeData: input.beforeData ?? null,
    afterData: input.afterData ?? null,
    metadata: input.metadata ?? null,
  });
}
