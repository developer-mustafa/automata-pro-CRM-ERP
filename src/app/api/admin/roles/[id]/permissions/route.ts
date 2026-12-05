import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { updateRolePermissions } from "@/modules/rbac/rbac-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("roles.manage");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid role id");
    }

    const body = await request.json().catch(() => null);
    const updated = await updateRolePermissions(actor, parsedId.data, body);
    return NextResponse.json(updated);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
