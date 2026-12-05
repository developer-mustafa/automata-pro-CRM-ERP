import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import {
  createManualInstitution,
  listInstitutions,
} from "@/modules/institutions/institution-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return await withRouteMetrics("crm.institutions.list", async () => {
      const actor = await requirePermission("institutions.view");
      const { searchParams } = new URL(request.url);
      const result = await listInstitutions(actor, {
        search: searchParams.get("search") ?? undefined,
        instituteType: searchParams.get("instituteType") ?? undefined,
        division: searchParams.get("division") ?? undefined,
        district: searchParams.get("district") ?? undefined,
        thana: searchParams.get("thana") ?? undefined,
        isMpo: searchParams.get("isMpo") ?? undefined,
        managementType: searchParams.get("managementType") ?? undefined,
        priority: searchParams.get("priority") ?? undefined,
        assignedTo: searchParams.get("assignedTo") ?? undefined,
        hasDeal: searchParams.get("hasDeal") ?? undefined,
        page: searchParams.get("page") ?? 1,
        pageSize: searchParams.get("pageSize") ?? 25,
      });
      return NextResponse.json(result);
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    return await withRouteMetrics("crm.institutions.create", async () => {
      const actor = await requirePermission("institutions.create");
      const body = await request.json().catch(() => null);
      const created = await createManualInstitution(actor, body);
      return NextResponse.json({ institution: created }, { status: 201 });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
