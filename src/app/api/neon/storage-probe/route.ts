import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import {
  deleteObject,
  downloadObject,
  getPresignedObjectUrl,
  getStorageBucketName,
  objectExists,
  uploadObject,
} from "@/lib/storage/object-storage";

export const dynamic = "force-dynamic";

const probeRequestSchema = z
  .object({
    label: z.string().trim().min(1).max(60).optional(),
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
        { ok: false, error: "Invalid JSON body" },
        { status: 400 }
      );
    }
  }

  const parsed = probeRequestSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const key = `probes/neon-probe-${randomUUID()}.json`;
  const payload = JSON.stringify({
    service: "neon-object-storage",
    label: parsed.data?.label ?? "e2e-verification",
    timestamp: new Date().toISOString(),
  });

  try {
    const bucket = getStorageBucketName();
    const uploadResult = await uploadObject(key, payload, {
      contentType: "application/json",
    });

    const existsAfterUpload = await objectExists(key);
    if (!existsAfterUpload) {
      throw new Error("Uploaded object missing on existence check");
    }

    const downloaded = await downloadObject(key);
    const downloadedText = await downloaded.text();
    if (downloadedText !== payload) {
      throw new Error("Downloaded object payload mismatch");
    }

    const signedUrl = await getPresignedObjectUrl(key, 60);
    const signedResponse = await fetch(signedUrl);
    if (!signedResponse.ok) {
      throw new Error(
        `Presigned GET request returned HTTP ${signedResponse.status}`
      );
    }
    const signedBody = await signedResponse.text();
    if (signedBody !== payload) {
      throw new Error("Presigned URL body mismatch");
    }

    await deleteObject(key);
    const existsAfterDelete = await objectExists(key);

    const txidSql = sql<string>`pg_current_xact_id()::text`;
    const [auditRow] = await getDb()
      .insert(auditLogs)
      .values({
        actorUserId: actorId,
        action: "NEON_STORAGE_PROBE",
        entityType: "object_storage",
        entityId: key,
        afterData: {
          bucket,
          bytes: uploadResult.size,
          signedFetchStatus: signedResponse.status,
          cleanedUp: !existsAfterDelete,
        },
      })
      .returning({ id: auditLogs.id, txid: txidSql });

    return NextResponse.json({
      ok: true,
      bucket,
      key,
      bytes: uploadResult.size,
      existsAfterUpload,
      signedFetchStatus: signedResponse.status,
      cleanedUp: !existsAfterDelete,
      auditId: auditRow?.id ?? null,
      txid: auditRow?.txid ?? null,
    });
  } catch (error) {
    await deleteObject(key).catch(() => undefined);
    console.error("[Neon Storage Probe Error]", error);
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Object storage round-trip failed",
      },
      { status: 500 }
    );
  }
}
