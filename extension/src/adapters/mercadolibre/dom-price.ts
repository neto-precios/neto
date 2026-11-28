// Lectura del DOM visible de la página de producto. Solo el precio de contado principal: se
// ignoran cuotas, cupones, cashback y envío, que también usan `andes-money-amount` (R8).

export interface DomProduct {
  price: string | null;
  originalPrice: string | null;
  discountLabel: string | null;
  title: string | null;
  selectedPickerValues: string[];
}

const clean = (value: string | null | undefined): string | null =>
  value?.replace(/\s+/g, " ").trim() || null;

/** Importe de un `andes-money-amount` como texto "4,599.50" (fracción + centavos). */
function moneyText(amount: Element | null): string | null {
  if (!amount) return null;
  const fraction = clean(amount.querySelector(".andes-money-amount__fraction")?.textContent);
  if (!fraction) return null;
  const cents = clean(amount.querySelector(".andes-money-amount__cents")?.textContent);
  return cents ? `${fraction}.${cents}` : fraction;
}

function readPrice(container: Element | null): string | null {
  const secondLine = container?.querySelector(".ui-pdp-price__second-line") ?? null;
  const microdata = secondLine?.querySelector('[itemprop="price"]')?.getAttribute("content");
  return clean(microdata) ?? moneyText(secondLine?.querySelector(".andes-money-amount") ?? null);
}

export function readDomProduct(doc: Document): DomProduct {
  const container = doc.querySelector(".ui-pdp-price__main-container");
  return {
    price: readPrice(container),
    originalPrice: moneyText(container?.querySelector(".ui-pdp-price__original-value") ?? null),
    discountLabel: clean(
      container?.querySelector(".ui-pdp-price__second-line .andes-money-amount__discount")
        ?.textContent,
    ),
    title: clean(doc.querySelector("h1.ui-pdp-title")?.textContent),
    selectedPickerValues: [
      ...doc.querySelectorAll(
        ".ui-pdp-outside_variations__title__value, .ui-pdp-variations__selected-label",
      ),
    ]
      .map((node) => clean(node.textContent))
      .filter((value): value is string => value !== null),
  };
}
