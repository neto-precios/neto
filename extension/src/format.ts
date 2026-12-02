import type { Money } from "@neto/shared";

const CURRENCY_SYMBOL: Record<string, string> = { MXN: "$" };
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const groupThousands = (units: number) => String(units).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "$7,099" o "$2,759.72": centavos solo si los hay. Aritmética entera, sin Intl (estable entre navegadores). */
export function formatMoney(money: Money): string {
  const units = Math.floor(money.minor / 100);
  const cents = money.minor % 100;
  const symbol = CURRENCY_SYMBOL[money.currency] ?? `${money.currency} `;
  return `${symbol}${groupThousands(units)}${cents ? `.${String(cents).padStart(2, "0")}` : ""}`;
}

/** "9 sep 2026" en UTC (los días del historial son días UTC). */
export function formatDate(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
