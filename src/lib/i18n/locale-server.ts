import { cookies } from "next/headers";
import type { AppLocale } from "./dictionary";

export const LOCALE_COOKIE_NAME = "automata_locale";

export async function resolveServerLocale(
  userPreferredLocale?: AppLocale | null
): Promise<AppLocale> {
  const cookieStore = await cookies();
  const fromCookie = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  if (fromCookie === "bn" || fromCookie === "en") {
    return fromCookie;
  }
  if (userPreferredLocale === "bn" || userPreferredLocale === "en") {
    return userPreferredLocale;
  }
  return "bn";
}
