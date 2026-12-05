import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { setUserActiveStatus } from "@/modules/users/user-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("users.manage");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid user id");
    }

    const body = await request.json().catch(() => null);
    const updated = await setUserActiveStatus(actor, parsedId.data, body);
    return NextResponse.json({ user: updated });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
