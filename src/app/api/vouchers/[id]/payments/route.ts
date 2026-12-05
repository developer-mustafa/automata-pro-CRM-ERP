import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import { recordVoucherPayment } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    return await withRouteMetrics("crm.vouchers.payment_recorded", async () => {
      const actor = await requirePermission("payments.record");
      const { id } = await context.params;
      const parsedId = uuidSchema.safeParse(id);
      if (!parsedId.success) {
        throw new ValidationError("Invalid voucher id");
      }

      const body = await request.json().catch(() => null);
      const result = await recordVoucherPayment(actor, parsedId.data, body);
      return NextResponse.json(result, {
        status: result.idempotentReplay ? 200 : 201,
      });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
