/**
 * Normalizes Bangladeshi phone numbers while preserving the raw user/import string.
 * Never fabricates missing phone numbers.
 */
export function normalizeBangladeshPhone(
  rawPhone: string | null | undefined
): string | null {
  if (!rawPhone) {
    return null;
  }

  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return null;
  }

  // Convert Bengali digits (০-৯) to ASCII digits (0-9) if supplied
  const asciiDigitsOnly = trimmed
    .replace(/[০-৯]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6))
    .replace(/[\s\-().+]/g, "");

  if (/^01[3-9]\d{8}$/.test(asciiDigitsOnly)) {
    return `+88${asciiDigitsOnly}`;
  }

  if (/^8801[3-9]\d{8}$/.test(asciiDigitsOnly)) {
    return `+${asciiDigitsOnly}`;
  }

  if (/^008801[3-9]\d{8}$/.test(asciiDigitsOnly)) {
    return `+${asciiDigitsOnly.slice(2)}`;
  }

  // Valid non-mobile Bangladesh landline or international E.164 digits (8..15 digits)
  if (/^\d{8,15}$/.test(asciiDigitsOnly) && trimmed.startsWith("+")) {
    return `+${asciiDigitsOnly}`;
  }

  return null;
}
