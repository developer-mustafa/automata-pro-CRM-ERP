import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import { decideVoucher } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    return await withRouteMetrics("crm.vouchers.reviewed", async () => {
      const actor = await requireAuth();
      const { id } = await context.params;
      const parsedId = uuidSchema.safeParse(id);
      if (!parsedId.success) {
        throw new ValidationError("Invalid voucher id");
      }

      const body = await request.json().catch(() => null);
      const voucher = await decideVoucher(actor, parsedId.data, body);
      return NextResponse.json({ voucher });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
