import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { getVoucherDetail } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("vouchers.view");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid voucher id");
    }

    const detail = await getVoucherDetail(actor, parsedId.data);
    return NextResponse.json(detail);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
