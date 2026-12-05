import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import { transitionSalesStage } from "@/modules/sales/sales-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    return await withRouteMetrics("crm.sales.stage_transition", async () => {
      const actor = await requirePermission("sales.manage");
      const { id } = await context.params;
      const parsedId = uuidSchema.safeParse(id);
      if (!parsedId.success) {
        throw new ValidationError("Invalid sales record id");
      }

      const body = await request.json().catch(() => null);
      const deal = await transitionSalesStage(actor, parsedId.data, body);
      return NextResponse.json({ deal });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
