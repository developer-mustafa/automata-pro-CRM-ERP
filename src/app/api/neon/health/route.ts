import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, getPooledDatabaseUrl } from "@/db";
import { institutions } from "@/db/schema";
import { getCurrentUser, hasPermission } from "@/lib/auth/guards";
import {
  getNeonDatabaseName,
  isRealtimeConfigured,
} from "@/lib/realtime/server";
import {
  getStorageBucketName,
  isObjectStorageConfigured,
} from "@/lib/storage/object-storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);

    const user = await getCurrentUser();
    if (!hasPermission(user, "settings.manage")) {
      return NextResponse.json({
        ok: true,
        status: "healthy",
      });
    }

    const [dbMeta] = await db
      .execute<{
        database_name: string;
        txid: string;
        table_count: number;
      }>(sql`
        SELECT
          current_database() AS database_name,
          pg_current_xact_id()::text AS txid,
          (
            SELECT count(*)::int
            FROM information_schema.tables
            WHERE table_schema = 'public'
          ) AS table_count
      `)
      .then((res) => res.rows);

    const [instCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(institutions);

    const pooledUrl = getPooledDatabaseUrl();
    const isPooled = pooledUrl.includes("-pooler");

    return NextResponse.json({
      ok: true,
      postgres: {
        connected: true,
        pooled: isPooled,
        database: dbMeta?.database_name ?? getNeonDatabaseName(),
        tableCount: dbMeta?.table_count ?? 0,
        institutionCount: instCount?.count ?? 0,
        txid: dbMeta?.txid ?? null,
      },
      objectStorage: {
        configured: isObjectStorageConfigured(),
        bucket: isObjectStorageConfigured() ? getStorageBucketName() : null,
        region: process.env.AWS_REGION ?? null,
      },
      realtime: {
        configured: isRealtimeConfigured(),
      },
    });
  } catch (error) {
    console.error("[Neon Health Error]", error);
    return NextResponse.json(
      { ok: false, error: "Health check failed" },
      { status: 500 }
    );
  }
}
