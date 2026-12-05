import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { getSalesDashboardMetrics } from "@/modules/sales/sales-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("sales.view");
    const { searchParams } = new URL(request.url);
    const rawAssignee = searchParams.get("assignedTo");
    const scopeAssigneeId =
      rawAssignee && z.string().uuid().safeParse(rawAssignee).success
        ? rawAssignee
        : undefined;

    const data = await getSalesDashboardMetrics(actor, scopeAssigneeId);
    return NextResponse.json(data);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
