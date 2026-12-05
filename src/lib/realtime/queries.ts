import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";

export interface LiveAuditEventRow {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  created_at: Date;
}

/**
 * Deterministic read-only Drizzle query for Neon Realtime.
 * Every selected key strictly matches its PostgreSQL column name to satisfy
 * `@neon/realtime-drizzle`'s `assertResultNamesMatchSelection` invariant.
 */
export function recentAuditEventsQuery(limit = 15) {
  return getDb()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entity_type: auditLogs.entityType,
      entity_id: auditLogs.entityId,
      created_at: auditLogs.createdAt,
    })
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}
