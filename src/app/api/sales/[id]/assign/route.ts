import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { reassignSalesDeal } from "@/modules/sales/sales-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid sales record id");
    }

    const body = await request.json().catch(() => null);
    const deal = await reassignSalesDeal(actor, parsedId.data, body);
    return NextResponse.json({ deal });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
