import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requireAuth, requirePermission } from "@/lib/auth/guards";
import {
  listUserNotifications,
  scanAndEmitFollowupNotifications,
} from "@/modules/notifications/notification-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requireAuth();
    const { searchParams } = new URL(request.url);
    const unreadOnly = searchParams.get("unreadOnly") === "true";
    const result = await listUserNotifications(actor, { unreadOnly });
    return NextResponse.json(result);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST() {
  try {
    await requirePermission("action_plans.manage");
    const summary = await scanAndEmitFollowupNotifications(new Date());
    return NextResponse.json({ summary });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
