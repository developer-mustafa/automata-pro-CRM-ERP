import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { changeOwnPassword } from "@/modules/auth/password-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = (await request.json().catch(() => null)) as {
      currentPassword?: string;
      newPassword?: string;
    } | null;

    const result = await changeOwnPassword({
      userId: user.id,
      currentPassword: body?.currentPassword ?? "",
      newPassword: body?.newPassword ?? "",
    });

    return NextResponse.json({
      ok: true,
      sessionInvalidated: true,
      newSessionVersion: result.newSessionVersion,
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
