import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import {
  softDeleteInstitutionContact,
  updateInstitutionContact,
} from "@/modules/institutions/contact-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; contactId: string }> }
) {
  try {
    const actor = await requirePermission("contacts.manage");
    const { id, contactId } = await context.params;
    const pInst = uuidSchema.safeParse(id);
    const pContact = uuidSchema.safeParse(contactId);
    if (!pInst.success || !pContact.success) {
      throw new ValidationError("Invalid institution or contact id");
    }

    const body = await request.json().catch(() => null);
    const contact = await updateInstitutionContact(
      actor,
      pInst.data,
      pContact.data,
      body
    );
    return NextResponse.json({ contact });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; contactId: string }> }
) {
  try {
    const actor = await requirePermission("contacts.manage");
    const { id, contactId } = await context.params;
    const pInst = uuidSchema.safeParse(id);
    const pContact = uuidSchema.safeParse(contactId);
    if (!pInst.success || !pContact.success) {
      throw new ValidationError("Invalid institution or contact id");
    }

    const res = await softDeleteInstitutionContact(actor, pInst.data, pContact.data);
    return NextResponse.json(res);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
