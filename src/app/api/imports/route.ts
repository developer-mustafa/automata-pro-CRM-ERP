import { NextResponse } from "next/server";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import {
  isObjectStorageConfigured,
  uploadObject,
} from "@/lib/storage/object-storage";
import {
  listImportBatches,
  previewAndStageExcelBatch,
} from "@/modules/imports/import-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requirePermission("imports.manage");
    const batches = await listImportBatches(30);
    return NextResponse.json({ batches });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    return await withRouteMetrics("crm.imports.stage", async () => {
      const actor = await requirePermission("imports.manage");
      const formData = await request.formData().catch(() => null);
      if (!formData) {
        throw new ValidationError("Multipart form-data upload is required");
      }

      const file = formData.get("file");
      if (!(file instanceof File)) {
        throw new ValidationError("Excel file field 'file' is required");
      }

      if (file.size > 25 * 1024 * 1024) {
        throw new ValidationError("Excel file must not exceed 25 MB");
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await previewAndStageExcelBatch(actor.id, {
        fileName: file.name || "upload.xlsx",
        buffer,
        archiveFile: isObjectStorageConfigured()
          ? async (key, buf) => {
              await uploadObject(key, buf, {
                contentType:
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              });
            }
          : undefined,
      });

      return NextResponse.json(result, { status: 201 });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
