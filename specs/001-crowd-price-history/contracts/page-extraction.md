# Contrato: extracción de la página de producto de Mercado Libre

**Módulo**: `extension/src/adapters/mercadolibre/` | **Función pública**:
`extractProductPage(doc: Document, url: URL): PageExtraction`

Es la **única** capa que conoce selectores DOM, JSON-LD y el estado embebido de ML (principio III).
El resto de la extensión solo ve `PageExtraction`.

## Salida

```ts
type PageExtraction =
  | {
      ok: true;
      product: { siteId: "MLM"; kind: "catalog" | "item" | "user_product"; mlId: string;
                 linkedItemId: string | null; linkedCatalogId: string | null };
      variant: { key: string; attributes: Record<string, string> | null };
      price: { minor: number; currency: string };      // precio de contado
      context: { title: string; sellerId: string | null;
                 advertisedPrevious: { minor: number; currency: string } | null;
                 discountLabel: string | null; availability: "in_stock" | "unknown" };
      sourcesAgreeing: Array<"json_ld" | "embedded_state" | "dom">;   // ≥ 2
    }
  | { ok: false; reason: ExtractionFailureReason; pageKind: string | null };
```

`ExtractionFailureReason` (enumerado cerrado, también usado por la telemetría):

| Código | Significado |
| --- | --- |
| `not_product_page` | La URL no es de producto (no se reporta como fallo) |
| `product_id_unresolved` | No se pudo determinar tipo/ID de producto |
| `variant_ambiguous` | Fuentes de variante en desacuerdo o estado embebido obsoleto (R7) |
| `price_missing` | Menos de dos fuentes con precio |
| `price_sources_disagree` | Las fuentes con precio no coinciden |
| `currency_mismatch` | Moneda ausente o distinta a la del sitio |
| `out_of_stock` | Sin stock o publicación pausada (no se reporta como fallo) |
| `parse_error` | Excepción inesperada al leer una fuente (se captura, no se propaga a la página) |

## Reglas

1. Lista blanca de campos (R9): no se leen `offers.shippingDetails`, `loyalty_level`, datos de
   usuario ni cookies. La prueba de privacidad recorre la salida de todos los fixtures.
2. Precio cierto solo con ≥ 2 fuentes coincidentes (R8). Precio en texto (`$4,599`) se normaliza a
   unidades mínimas sin pasar por `float`.
3. `advertisedPrevious` solo si es mayor que el precio actual; si no, `null`.
4. La función es **pura y síncrona** respecto al documento recibido: no hace red ni modifica el DOM.

## Fixtures obligatorios

`extension/tests/fixtures/mercadolibre/` — cada fixture es `<fecha>-<caso>.html` (saneado) +
`<fecha>-<caso>.meta.json` con `{ "url", "capturedAt", "expected": <PageExtraction> }`.

| Caso | Mínimo |
| --- | --- |
| Producto de catálogo con variantes | 1 por variante seleccionada (≥ 2) |
| Publicación de vendedor con variantes | ≥ 2 |
| Publicación sin variantes | 1 |
| Página `/up/` (*user product*) | 1 |
| Con descuento (precio tachado) | 1 |
| Sin stock / pausada | 1 |
| Estado embebido ausente (solo JSON-LD + DOM) | 1 (sintético a partir de uno real) |
| Fuentes en desacuerdo | 1 (sintético) |
| País distinto (p. ej. MLA) | 1 → `currency_mismatch`/no soportado en v1 |
