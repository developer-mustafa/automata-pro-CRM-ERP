import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { recentAuditEventsQuery } from "@/lib/realtime/queries";
import { getRealtimeServer, isRealtimeConfigured } from "@/lib/realtime/server";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await requirePermission("audit_logs.view");
  } catch (error) {
    return toApiErrorResponse(error);
  }

  if (!isRealtimeConfigured()) {
    return NextResponse.json(
      { error: "Neon Realtime is not configured" },
      { status: 503 }
    );
  }

  try {
    const sealed = await getRealtimeServer().seal({
      query: recentAuditEventsQuery(15),
    });

    return NextResponse.json(sealed, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[Neon Realtime Seal Error]", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to seal Realtime query",
      },
      { status: 500 }
    );
  }
}
