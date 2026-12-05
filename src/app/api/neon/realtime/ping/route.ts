import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

const pingBodySchema = z
  .object({
    note: z.string().trim().min(1).max(120).optional(),
  })
  .optional();

export async function POST(request: Request) {
  let actorId: string | null = null;
  try {
    const actor = await requirePermission("settings.manage");
    actorId = actor.id;
  } catch (error) {
    return toApiErrorResponse(error);
  }

  const rawBody = await request.text().catch(() => "");
  let parsedJson: unknown = undefined;
  if (rawBody.trim()) {
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body" },
        { status: 400 }
      );
    }
  }

  const parsed = pingBodySchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 }
    );
  }

  const txid = sql<string>`pg_current_xact_id()::text`;
  const entityId = `ping-${randomUUID()}`;

  const [created] = await getDb()
    .insert(auditLogs)
    .values({
      actorUserId: actorId,
      action: "NEON_REALTIME_PING",
      entityType: "realtime_probe",
      entityId,
      afterData: {
        note: parsed.data?.note ?? "Live query ping",
      },
    })
    .returning({
      id: auditLogs.id,
      createdAt: auditLogs.createdAt,
      txid,
    });

  if (!created) {
    return NextResponse.json(
      { error: "Insert produced no row" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    kind: "committed" as const,
    id: created.id,
    entityId,
    txid: created.txid,
    createdAt: created.createdAt.toISOString(),
  });
}
