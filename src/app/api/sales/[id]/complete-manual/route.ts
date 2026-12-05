import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { completeSaleManually } from "@/modules/sales/sales-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("sales.complete_manual");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid sales record id");
    }

    const body = await request.json().catch(() => null);
    const deal = await completeSaleManually(actor, parsedId.data, body);
    return NextResponse.json({ deal });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
