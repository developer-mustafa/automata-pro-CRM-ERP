import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { assignInstitution } from "@/modules/institutions/institution-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("institutions.assign");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid institution id");
    }

    const body = await request.json().catch(() => null);
    const updated = await assignInstitution(actor, parsedId.data, body);
    return NextResponse.json({ institution: updated });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
