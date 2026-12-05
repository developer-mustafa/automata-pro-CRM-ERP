import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { reassignActionPlan } from "@/modules/followups/followup-service";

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
      throw new ValidationError("Invalid follow-up id");
    }

    const body = await request.json().catch(() => null);
    const plan = await reassignActionPlan(actor, parsedId.data, body);
    return NextResponse.json({ plan });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
