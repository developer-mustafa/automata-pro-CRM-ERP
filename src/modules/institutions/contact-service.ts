import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { institutionContacts, institutions } from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import { assertPermission, type AuthenticatedUser } from "@/lib/auth/guards";
import { normalizeBangladeshPhone } from "@/lib/phone";

export const contactPayloadSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  designation: z.string().trim().max(120).optional().nullable(),
  rawPhone: z.string().trim().max(40).optional().nullable(),
  rawWhatsapp: z.string().trim().max(40).optional().nullable(),
  email: z.union([z.string().trim().email().max(255), z.literal("")]).optional().nullable(),
  isPrimary: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export function buildWhatsAppUrl(phoneOrWhatsapp: string | null | undefined): string | null {
  if (!phoneOrWhatsapp) return null;
  const normalized = normalizeBangladeshPhone(phoneOrWhatsapp) ?? phoneOrWhatsapp;
  const digits = normalized.replace(/[^0-9]/g, "");
  if (digits.length < 10) return null;
  return `https://wa.me/${digits}`;
}

export function buildTelUrl(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const normalized = normalizeBangladeshPhone(phone) ?? phone.trim();
  const clean = normalized.replace(/[^+0-9]/g, "");
  if (clean.length < 6) return null;
  return `tel:${clean}`;
}

export async function listInstitutionContacts(
  actor: AuthenticatedUser,
  institutionId: string
) {
  assertPermission(actor, "institutions.view");
  const db = getDb();
  return db
    .select()
    .from(institutionContacts)
    .where(
      and(
        eq(institutionContacts.institutionId, institutionId),
        isNull(institutionContacts.deletedAt)
      )
    )
    .orderBy(desc(institutionContacts.isPrimary), desc(institutionContacts.createdAt));
}

export async function createInstitutionContact(
  actor: AuthenticatedUser,
  institutionId: string,
  rawInput: unknown
) {
  assertPermission(actor, "contacts.manage");
  const parsed = contactPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid contact details"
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

  const data = parsed.data;
  const normalizedPhone = normalizeBangladeshPhone(data.rawPhone ?? null);
  const normalizedWhatsapp = normalizeBangladeshPhone(data.rawWhatsapp ?? null);
  const emailVal = data.email?.trim() || null;

  return db.transaction(async (tx) => {
    if (data.isPrimary) {
      await tx
        .update(institutionContacts)
        .set({ isPrimary: false })
        .where(
          and(
            eq(institutionContacts.institutionId, institutionId),
            eq(institutionContacts.isPrimary, true),
            isNull(institutionContacts.deletedAt)
          )
        );
    }

    const [created] = await tx
      .insert(institutionContacts)
      .values({
        institutionId,
        fullName: data.fullName,
        designation: data.designation?.trim() || null,
        rawPhone: data.rawPhone?.trim() || null,
        normalizedPhone,
        rawWhatsapp: data.rawWhatsapp?.trim() || null,
        normalizedWhatsapp,
        email: emailVal,
        isPrimary: data.isPrimary,
        notes: data.notes?.trim() || null,
        createdByUserId: actor.id,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create contact");
    }

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "CONTACT_CREATED",
        entityType: "institution_contact",
        entityId: created.id,
        afterData: {
          institutionId,
          fullName: created.fullName,
          normalizedPhone: created.normalizedPhone,
          isPrimary: created.isPrimary,
        },
      },
      tx
    );

    return created;
  });
}

export async function updateInstitutionContact(
  actor: AuthenticatedUser,
  institutionId: string,
  contactId: string,
  rawInput: unknown
) {
  assertPermission(actor, "contacts.manage");
  const parsed = contactPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid contact details"
    );
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(institutionContacts)
    .where(
      and(
        eq(institutionContacts.id, contactId),
        eq(institutionContacts.institutionId, institutionId),
        isNull(institutionContacts.deletedAt)
      )
    )
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Contact not found");
  }

  const data = parsed.data;
  const normalizedPhone = normalizeBangladeshPhone(data.rawPhone ?? null);
  const normalizedWhatsapp = normalizeBangladeshPhone(data.rawWhatsapp ?? null);
  const emailVal = data.email?.trim() || null;

  return db.transaction(async (tx) => {
    if (data.isPrimary && !existing.isPrimary) {
      await tx
        .update(institutionContacts)
        .set({ isPrimary: false })
        .where(
          and(
            eq(institutionContacts.institutionId, institutionId),
            eq(institutionContacts.isPrimary, true),
            isNull(institutionContacts.deletedAt)
          )
        );
    }

    const [updated] = await tx
      .update(institutionContacts)
      .set({
        fullName: data.fullName,
        designation: data.designation?.trim() || null,
        rawPhone: data.rawPhone?.trim() || null,
        normalizedPhone,
        rawWhatsapp: data.rawWhatsapp?.trim() || null,
        normalizedWhatsapp,
        email: emailVal,
        isPrimary: data.isPrimary,
        notes: data.notes?.trim() || null,
      })
      .where(eq(institutionContacts.id, contactId))
      .returning();

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "CONTACT_UPDATED",
        entityType: "institution_contact",
        entityId: contactId,
        beforeData: {
          fullName: existing.fullName,
          normalizedPhone: existing.normalizedPhone,
          isPrimary: existing.isPrimary,
        },
        afterData: updated
          ? {
              fullName: updated.fullName,
              normalizedPhone: updated.normalizedPhone,
              isPrimary: updated.isPrimary,
            }
          : null,
      },
      tx
    );

    return updated;
  });
}

export async function softDeleteInstitutionContact(
  actor: AuthenticatedUser,
  institutionId: string,
  contactId: string
) {
  assertPermission(actor, "contacts.manage");
  const db = getDb();
  const [existing] = await db
    .select()
    .from(institutionContacts)
    .where(
      and(
        eq(institutionContacts.id, contactId),
        eq(institutionContacts.institutionId, institutionId),
        isNull(institutionContacts.deletedAt)
      )
    )
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Contact not found");
  }

  await db.transaction(async (tx) => {
    await tx
      .update(institutionContacts)
      .set({ deletedAt: new Date(), isPrimary: false, isActive: false })
      .where(eq(institutionContacts.id, contactId));

    await recordAuditLog(
      {
        actorUserId: actor.id,
        action: "CONTACT_DELETED",
        entityType: "institution_contact",
        entityId: contactId,
        beforeData: {
          institutionId,
          fullName: existing.fullName,
        },
      },
      tx
    );
  });

  return { ok: true };
}
