import { NextResponse } from "next/server";
import { z } from "zod";
import { NotFoundError, toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import {
  getPresignedObjectUrl,
  isObjectStorageConfigured,
} from "@/lib/storage/object-storage";
import { getVoucherDetail } from "@/modules/vouchers/voucher-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    return await withRouteMetrics("crm.vouchers.attachment_presign", async () => {
      const actor = await requirePermission("vouchers.view");
      const { id } = await context.params;
      const parsedId = uuidSchema.safeParse(id);
      if (!parsedId.success) {
        throw new ValidationError("Invalid voucher id");
      }

      const detail = await getVoucherDetail(actor, parsedId.data);
      if (!detail.voucher.attachmentKey) {
        throw new NotFoundError("No attachment uploaded for this voucher");
      }
      if (!isObjectStorageConfigured()) {
        throw new ValidationError("Object storage is not configured");
      }

      const url = await getPresignedObjectUrl(detail.voucher.attachmentKey, 900);
      const { searchParams } = new URL(request.url);
      if (searchParams.get("format") === "json") {
        return NextResponse.json({ url });
      }
      return NextResponse.redirect(url, 302);
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
