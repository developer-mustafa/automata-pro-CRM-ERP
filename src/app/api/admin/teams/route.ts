import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { createTeam, listTeamsSummary } from "@/modules/users/user-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuth();
    const teams = await listTeamsSummary(actor);
    return NextResponse.json({ teams });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAuth();
    const body = await request.json().catch(() => null);
    const team = await createTeam(actor, body);
    return NextResponse.json({ team }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
