import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import {
  listFollowups,
  scheduleActionPlan,
} from "@/modules/followups/followup-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return await withRouteMetrics("crm.followups.list", async () => {
      const actor = await requirePermission("followups.view");
      const { searchParams } = new URL(request.url);
      const result = await listFollowups(actor, {
        bucket: searchParams.get("bucket") ?? "all",
        search: searchParams.get("search") ?? undefined,
        stage: searchParams.get("stage") ?? undefined,
        priority: searchParams.get("priority") ?? undefined,
        assignedTo: searchParams.get("assignedTo") ?? undefined,
        page: searchParams.get("page") ?? 1,
        pageSize: searchParams.get("pageSize") ?? 25,
      });
      return NextResponse.json(result);
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    return await withRouteMetrics("crm.followups.plan_created", async () => {
      const actor = await requirePermission("action_plans.manage");
      const body = await request.json().catch(() => null);
      const plan = await scheduleActionPlan(actor, body);
      return NextResponse.json({ plan }, { status: 201 });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
