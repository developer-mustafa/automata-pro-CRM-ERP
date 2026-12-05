/**
 * Monetary utilities using integer paisa (1 BDT = 100 paisa)
 * to eliminate IEEE-754 floating-point precision errors in financial operations.
 */

export function bdtToPaisa(amountBdt: number | string): number {
  const numeric =
    typeof amountBdt === "string" ? Number(amountBdt.trim()) : amountBdt;
  if (!Number.isFinite(numeric)) {
    throw new Error("Invalid BDT amount");
  }
  return Math.round(numeric * 100);
}

export function paisaToBdt(amountPaisa: number): number {
  if (!Number.isInteger(amountPaisa)) {
    throw new Error("Paisa amount must be an integer");
  }
  return amountPaisa / 100;
}

export function formatBdtFromPaisa(
  amountPaisa: number,
  locale: "en" | "bn" = "en"
): string {
  const bdt = paisaToBdt(amountPaisa);
  return new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: amountPaisa % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(bdt);
}
