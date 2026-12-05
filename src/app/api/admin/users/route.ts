import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import {
  createTeamMember,
  listTeamMembers,
} from "@/modules/users/user-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("users.manage");
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const roleSlug = searchParams.get("role") ?? undefined;
    const activeParam = searchParams.get("isActive");
    const isActive =
      activeParam === "true"
        ? true
        : activeParam === "false"
          ? false
          : undefined;

    const usersList = await listTeamMembers(actor, {
      search,
      roleSlug,
      isActive,
    });
    return NextResponse.json({ users: usersList });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("users.manage");
    const body = await request.json().catch(() => null);
    const created = await createTeamMember(actor, body);
    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
