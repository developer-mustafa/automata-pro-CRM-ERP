import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { getInstitutionGeoOptions } from "@/modules/institutions/institution-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("institutions.view");
    const { searchParams } = new URL(request.url);
    const options = await getInstitutionGeoOptions(actor, {
      division: searchParams.get("division") ?? undefined,
      district: searchParams.get("district") ?? undefined,
    });
    return NextResponse.json(options);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
