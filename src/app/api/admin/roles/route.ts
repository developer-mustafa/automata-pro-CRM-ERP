import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { listRolesWithPermissions } from "@/modules/rbac/rbac-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const data = await listRolesWithPermissions(actor);
    return NextResponse.json(data);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
