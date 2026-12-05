import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { completePasswordReset } from "@/modules/auth/password-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      token?: string;
      newPassword?: string;
    } | null;

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      null;

    await completePasswordReset({
      token: body?.token ?? "",
      newPassword: body?.newPassword ?? "",
      ipAddress,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
