import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import { applyImportBatch } from "@/modules/imports/import-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    return await withRouteMetrics("crm.imports.apply", async () => {
      const actor = await requirePermission("imports.manage");
      const { id } = await context.params;
      const parsedId = uuidSchema.safeParse(id);
      if (!parsedId.success) {
        throw new ValidationError("Invalid import batch id");
      }

      const batch = await applyImportBatch(actor.id, parsedId.data);
      return NextResponse.json({ batch });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
