import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import { logFollowupActivity } from "@/modules/followups/followup-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    return await withRouteMetrics("crm.followups.activity_logged", async () => {
      const actor = await requirePermission("followups.create");
      const body = await request.json().catch(() => null);
      const result = await logFollowupActivity(actor, body);
      return NextResponse.json(result, { status: 201 });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
