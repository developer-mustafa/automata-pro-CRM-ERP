import { NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/auth/errors";
import { requirePermission } from "@/lib/auth/guards";
import {
  createInstitutionContact,
  listInstitutionContacts,
} from "@/modules/institutions/contact-service";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("institutions.view");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid institution id");
    }

    const contacts = await listInstitutionContacts(actor, parsedId.data);
    return NextResponse.json({ contacts });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("contacts.manage");
    const { id } = await context.params;
    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ValidationError("Invalid institution id");
    }

    const body = await request.json().catch(() => null);
    const contact = await createInstitutionContact(actor, parsedId.data, body);
    return NextResponse.json({ contact }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
