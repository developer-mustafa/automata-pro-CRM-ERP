import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import { withRouteMetrics } from "@/lib/observability/metrics";
import {
  isObjectStorageConfigured,
  uploadObject,
} from "@/lib/storage/object-storage";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    return await withRouteMetrics("crm.vouchers.upload", async () => {
      await requirePermission("vouchers.create");
      if (!isObjectStorageConfigured()) {
        throw new ValidationError("Object storage is not configured");
      }

      const formData = await request.formData().catch(() => null);
      const file = formData?.get("file");
      if (!(file instanceof File) || file.size === 0) {
        throw new ValidationError("Voucher attachment file is required");
      }
      if (file.size > 10 * 1024 * 1024) {
        throw new ValidationError("Attachment must not exceed 10 MB");
      }

      const safeName = (file.name || "voucher.pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
      const key = `vouchers/${Date.now()}-${randomBytes(4).toString("hex")}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());
      await uploadObject(key, buffer, {
        contentType: file.type || "application/octet-stream",
      });

      return NextResponse.json({ attachmentKey: key }, { status: 201 });
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
