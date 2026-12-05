import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { institutionLocations, institutions } from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import { assertPermission, type AuthenticatedUser } from "@/lib/auth/guards";

export const locationPayloadSchema = z.object({
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  verifiedMapUrl: z.union([z.string().trim().url().max(600), z.literal("")]).optional().nullable(),
  addressLine: z.string().trim().max(400).optional().nullable(),
  source: z
    .enum(["USER_VERIFIED", "GOOGLE_MAPS_PIN", "FIELD_VISIT_GPS", "IMPORTED_DATASET"])
    .default("USER_VERIFIED"),
});

export function buildInstitutionMapLink(params: {
  name: string;
  thana: string;
  district: string;
  latitude?: number | null;
  longitude?: number | null;
  verifiedMapUrl?: string | null;
}): string {
  if (params.verifiedMapUrl) {
    return params.verifiedMapUrl;
  }
  if (
    typeof params.latitude === "number" &&
    typeof params.longitude === "number" &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${params.latitude},${params.longitude}`;
  }
  const query = [params.name, params.thana, params.district, "Bangladesh"]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export async function upsertPrimaryInstitutionLocation(
  actor: AuthenticatedUser,
  institutionId: string,
  rawInput: unknown
) {
  assertPermission(actor, "locations.manage");
  const parsed = locationPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid location payload"
    );
  }

  const data = parsed.data;
  if (
    (data.latitude !== null && data.latitude !== undefined) !==
    (data.longitude !== null && data.longitude !== undefined)
  ) {
    throw new ValidationError(
      "Both latitude and longitude must be provided together"
    );
  }

  const db = getDb();
  const [inst] = await db
    .select({ id: institutions.id })
    .from(institutions)
    .where(and(eq(institutions.id, institutionId), isNull(institutions.deletedAt)))
    .limit(1);

  if (!inst) {
    throw new NotFoundError("Institution not found");
  }

  const verifiedMapUrl = data.verifiedMapUrl?.trim() || null;
  const now = new Date();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(institutionLocations)
      .where(
        and(
          eq(institutionLocations.institutionId, institutionId),
          eq(institutionLocations.isPrimary, true),
          isNull(institutionLocations.deletedAt)
        )
      )
      .limit(1);

    let saved;
    if (existing) {
      [saved] = await tx
        .update(institutionLocations)
        .set({
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          verifiedMapUrl,
          addressLine: data.addressLine?.trim() || null,
          source: data.source,
          verifiedByUserId: actor.id,
          verifiedAt: now,
        })
        .where(eq(institutionLocations.id, existing.id))
        .returning();
    } else {
      [saved] = await tx
        .insert(institutionLocations)
        .values({
          institutionId,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          verifiedMapUrl,
          addressLine: data.addressLine?.trim() || null,
          source: data.source,
          isPrimary: true,
          verifiedByUserId: actor.id,
          verifiedAt: now,
        })
        .returning();
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "LOCATION_UPDATED",
        entityType: "institution_location",
        entityId: saved?.id ?? institutionId,
        afterData: {
          institutionId,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          verifiedMapUrl,
        },
      },
      tx
    );

    return saved;
  });
}
