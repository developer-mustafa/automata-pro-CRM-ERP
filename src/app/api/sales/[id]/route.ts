import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { getSalesRecordDetail } from "@/modules/sales/sales-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("sales.view");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid sales record id");
    }

    const detail = await getSalesRecordDetail(actor, parsedId.data);
    return NextResponse.json(detail);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
