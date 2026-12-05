import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { markNotificationRead } from "@/modules/notifications/notification-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid notification id");
    }

    const notification = await markNotificationRead(actor, parsedId.data);
    return NextResponse.json({ notification });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
