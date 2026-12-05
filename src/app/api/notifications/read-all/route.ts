import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requireAuth } from "@/lib/auth/guards";
import { markAllNotificationsRead } from "@/modules/notifications/notification-service";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const actor = await requireAuth();
    const res = await markAllNotificationsRead(actor);
    return NextResponse.json(res);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
