import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requestPasswordReset } from "@/modules/auth/password-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: string;
    } | null;

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      null;
    const origin = new URL(request.url).origin;

    const result = await requestPasswordReset({
      email: body?.email ?? "",
      ipAddress,
      origin,
    });

    return NextResponse.json(result);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
