import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { upsertPrimaryInstitutionLocation } from "@/modules/institutions/location-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("locations.manage");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid institution id");
    }

    const body = await request.json().catch(() => null);
    const location = await upsertPrimaryInstitutionLocation(
      actor,
      parsedId.data,
      body
    );
    return NextResponse.json({ location });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
