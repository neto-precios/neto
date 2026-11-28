import type { Money } from "@neto/shared";

// Todos los textos del panel (contracts/extension-messages.md). Solo español en v1 (R3).
export const STRINGS = {
  title: "Historial de precios",
  noticeBody:
    "Neto construye un historial de precios común con las visitas de quienes lo usan. Al ver un producto, aporta de forma anónima su precio, título y vendedor, sin tu nombre, tu cuenta ni tu ubicación.",
  contributionToggle: "Aportar precios de forma anónima",
  noticeAccept: "Entendido",
  loading: "Cargando historial…",
  empty: "Aún no hay historial; tu visita empieza a construirlo",
  emptyContributionDisabled:
    "Aún no hay historial. Activa la contribución para ayudar a construirlo",
  unconfirmedOnly:
    "Hay precios sin confirmar todavía; se mostrarán estadísticas cuando más personas los vean",
  unavailable: "Historial no disponible ahora",
  uncertain: "No pudimos leer el precio de esta variante; recarga la página",
  current: "Actual",
  min: "Mínimo",
  max: "Máximo",
  usual: "Habitual",
  firstObserved: "Primera observación",
  verified: "Verificado",
  confirmedBy: (n: number) =>
    n === 1 ? "Confirmado por 1 persona" : `Confirmado por ${n} personas`,
  ranges: { "30d": "30 días", "90d": "90 días", all: "Todo" },
  legend: { unconfirmed: "Sin confirmar", corroborated: "Confirmado", verified: "Verificado" },
  chartLabel: "Gráfica del historial de precios",
  verdict: {
    real: "Descuento real: este precio de referencia se observó en los últimos 90 días",
    reference_not_observed: "El precio de referencia no aparece en el historial.",
    insufficient_data: "Aún no hay datos suficientes para valorar este descuento",
  },
  usualPrice: (price: string) => `Precio habitual: ${price}`,
  lowest90d: "Precio más bajo en 90 días",
} as const;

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
