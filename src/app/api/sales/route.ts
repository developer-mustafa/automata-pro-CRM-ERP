import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import {
  createSalesRecord,
  listSalesPipeline,
} from "@/modules/sales/sales-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return await withRouteMetrics("crm.sales.list", async () => {
      const actor = await requirePermission("sales.view");
      const { searchParams } = new URL(request.url);
      const result = await listSalesPipeline(actor, {
        search: searchParams.get("search") ?? undefined,
        instituteType: searchParams.get("instituteType") ?? undefined,
        division: searchParams.get("division") ?? undefined,
        district: searchParams.get("district") ?? undefined,
        thana: searchParams.get("thana") ?? undefined,
        priority: searchParams.get("priority") ?? undefined,
        stage: searchParams.get("stage") ?? undefined,
        saleStatus: searchParams.get("saleStatus") ?? undefined,
        assignedTo: searchParams.get("assignedTo") ?? undefined,
        contactMethod: searchParams.get("contactMethod") ?? undefined,
        followUpBucket: searchParams.get("followUpBucket") ?? undefined,
        followUpDate: searchParams.get("followUpDate") ?? undefined,
        page: searchParams.get("page") ?? 1,
        pageSize: searchParams.get("pageSize") ?? 25,
      });
      return NextResponse.json(result);
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    return await withRouteMetrics("crm.sales.deal_created", async () => {
      const actor = await requirePermission("sales.manage");
      const body = await request.json().catch(() => null);
      const deal = await createSalesRecord(actor, body);
      return NextResponse.json({ deal }, { status: 201 });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
