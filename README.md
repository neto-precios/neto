# Neto

Historial de precios colaborativo y anónimo para Mercado Libre México. Es una extensión de navegador
(Chrome y Firefox, MV3) que muestra, en cada página de producto, cómo ha cambiado su precio. El
historial se construye con las visitas de quienes usan la extensión, se corrobora entre instalaciones
independientes y sirve para saber si un descuento es real o para seguir un producto y recibir un
aviso cuando baja de precio.

- Especificación, plan y decisiones: [`specs/001-crowd-price-history/`](specs/001-crowd-price-history/)
- Arquitectura y decisiones registradas: [`docs/arquitectura.md`](docs/arquitectura.md)
- Hallazgos de investigación: [`docs/investigacion.md`](docs/investigacion.md)
- Principios del proyecto: [`.specify/memory/constitution.md`](.specify/memory/constitution.md)

## Estructura

```text
packages/shared/   Dominio puro (corroboración, confianza, estadísticos, veredictos, avisos)
                   y contratos Valibot compartidos por la extensión y el servicio
extension/         Extensión MV3: adaptador de Mercado Libre (único que lee la página), panel en
                   Shadow DOM, background (API, ajustes, seguimientos), onboarding y opciones
  tests/fixtures/  Páginas reales de ML capturadas y saneadas (+ .meta.json con lo esperado)
worker/            Servicio en Cloudflare Workers + Hono + D1: ingesta, recálculo programado,
                   historial, administración
```

## Requisitos

- Node.js 22 y npm 10 o posterior. Para **añadir** dependencias usa `npx npm@11 install …`: npm 10.9
  falla al resolver dependencias peer. `npm ci` funciona con npm 10.
- Para e2e: `npx playwright install chromium`.

## Comandos

```bash
npm ci
npm run check                                   # formato + lint + tipos + pruebas + cobertura + web-ext lint

npm run -w worker db:migrate:local              # D1 local
npm run -w worker db:seed:local                 # datos de ejemplo (IDs de los fixtures reales)
npm run -w worker dev                           # API en http://localhost:8787

API_ORIGIN=http://localhost:8787 npm run -w extension build   # extension/dist/{chrome,firefox}
npm run -w extension test:e2e                   # Playwright: compila, levanta el servicio y prueba

npm run -w worker test -- integrity             # pruebas de integridad (campañas, exclusión, límites)
```

Guía de validación completa (escenarios 4.1–4.11, prueba de humo en Firefox y despliegue):
[`specs/001-crowd-price-history/quickstart.md`](specs/001-crowd-price-history/quickstart.md).

## Fixtures de Mercado Libre

El adaptador se prueba contra páginas reales (principio III). Para añadir o actualizar una:

1. Captura la página con sesión iniciada, guardando `document.documentElement.outerHTML` seguido de
   `<!-- neto-capture {"url":"…","capturedAt":"…"} -->`.
2. `npx tsx extension/scripts/sanitize-fixture.ts <captura.html> <caso>`. Conserva solo lo que lee el
   adaptador (lista blanca) y escribe `<fecha>-<caso>.html` y `.meta.json`.
3. Rellena `expected` en el `.meta.json` comprobándolo a ojo contra la página. Borra la captura
   original: contiene datos personales.
4. `npm test`: `fixtures-sanitized.test.ts` falla si queda algún dato personal.

## Administración del servicio

Los endpoints `/admin/*` (excluir o restaurar instalaciones, registrar verificaciones manuales, cola
de verificación, fallos de extracción) requieren `Authorization: Bearer <ADMIN_TOKEN>`. Ver
[`contracts/api.md`](specs/001-crowd-price-history/contracts/api.md).

## Licencia

Neto es software libre bajo la [GNU Affero General Public License v3.0 o posterior](LICENSE) (AGPL-3.0-or-later). Si despliegas una versión modificada del servicio, tienes que ofrecer su código fuente a quienes lo usen.
