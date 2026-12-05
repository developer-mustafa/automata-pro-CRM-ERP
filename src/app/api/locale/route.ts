import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/guards";
import { LOCALE_COOKIE_NAME } from "@/lib/i18n/locale-server";

const localeSchema = z.object({
  locale: z.enum(["en", "bn"]),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = localeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid locale" }, { status: 400 });
  }

  const user = await getCurrentUser().catch(() => null);
  if (user) {
    await getDb()
      .update(users)
      .set({ preferredLocale: parsed.data.locale })
      .where(eq(users.id, user.id));
  }

  const response = NextResponse.json({ ok: true, locale: parsed.data.locale });
  response.cookies.set(LOCALE_COOKIE_NAME, parsed.data.locale, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });

  return response;
}
