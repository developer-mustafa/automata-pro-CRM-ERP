import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { updateOwnProfile } from "@/modules/users/user-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAuth();
    return NextResponse.json({ user });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json().catch(() => null);
    const updated = await updateOwnProfile(user, body);
    return NextResponse.json({ user: updated });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
