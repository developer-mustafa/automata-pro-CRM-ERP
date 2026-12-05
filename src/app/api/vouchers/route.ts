import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { createVoucher, listVouchers } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requirePermission("vouchers.view");
    const { searchParams } = new URL(request.url);
    const result = await listVouchers(actor, {
      approvalStatus: searchParams.get("approvalStatus") ?? undefined,
      paymentStatus: searchParams.get("paymentStatus") ?? undefined,
      search: searchParams.get("search") ?? undefined,
    });
    return NextResponse.json(result);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("vouchers.create");
    const body = await request.json().catch(() => null);
    const voucher = await createVoucher(actor, body);
    return NextResponse.json({ voucher }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
