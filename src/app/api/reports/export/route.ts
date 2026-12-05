import { NextResponse } from "next/server";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import {
  generateFollowupsExcelBuffer,
  generateInstitutionsExcelBuffer,
  generateSalesPipelineExcelBuffer,
  generateVouchersExcelBuffer,
} from "@/modules/reports/report-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") ?? "sales";

    return await withRouteMetrics(
      "crm.reports.export",
      async () => {
        const actor = await requirePermission("reports.view");

        let buf: Buffer;
        let fileName: string;

        if (type === "sales") {
          buf = await generateSalesPipelineExcelBuffer(actor, {
            search: searchParams.get("search") ?? undefined,
            stage: searchParams.get("stage") ?? undefined,
            saleStatus: searchParams.get("saleStatus") ?? undefined,
            priority: searchParams.get("priority") ?? undefined,
            assignedTo: searchParams.get("assignedTo") ?? undefined,
          });
          fileName = `automata-sales-pipeline-${new Date().toISOString().slice(0, 10)}.xlsx`;
        } else if (type === "followups") {
          buf = await generateFollowupsExcelBuffer(actor, {
            bucket: searchParams.get("bucket") ?? "all",
            search: searchParams.get("search") ?? undefined,
            stage: searchParams.get("stage") ?? undefined,
          });
          fileName = `automata-followups-${new Date().toISOString().slice(0, 10)}.xlsx`;
        } else if (type === "vouchers") {
          buf = await generateVouchersExcelBuffer(actor);
          fileName = `automata-vouchers-${new Date().toISOString().slice(0, 10)}.xlsx`;
        } else if (type === "institutions") {
          buf = await generateInstitutionsExcelBuffer(actor, {
            division: searchParams.get("division") ?? undefined,
            instituteType: searchParams.get("instituteType") ?? undefined,
          });
          fileName = `automata-banbeis-institutions-${new Date().toISOString().slice(0, 10)}.xlsx`;
        } else {
          throw new ValidationError("Unsupported report export type");
        }

        return new NextResponse(new Uint8Array(buf), {
          status: 200,
          headers: {
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="${fileName}"`,
          },
        });
      },
      { type }
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
