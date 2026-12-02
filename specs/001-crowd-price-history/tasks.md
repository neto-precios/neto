---

description: "Lista de tareas para implementar el historial de precios colaborativo"
---

# Tasks: Historial de precios colaborativo para Mercado Libre

**Input**: Documentos de diseño en `specs/001-crowd-price-history/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: OBLIGATORIAS. La constitución (principio II, NO NEGOCIABLE) exige TDD para toda la
lógica de dominio, y el principio III exige pruebas del adaptador de ML contra fixtures reales. En
cada fase, las tareas de prueba van antes de su implementación y deben verse **fallar** antes de
implementar.

**Organization**: Tareas agrupadas por historia de usuario para implementar y probar cada una de
forma independiente.

## Formato: `[ID] [P?] [Story] Descripción`

- **[P]**: se puede ejecutar en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario (US1…US4) de [spec.md](spec.md)
- Las rutas son relativas a la raíz del repositorio (monorepo: `packages/shared`, `extension`,
  `worker`; ver [plan.md](plan.md) § Project Structure)
- Referencias `R<n>` = decisiones de [research.md](research.md); las restricciones de campos se
  citan como `data-model.md` › `Entidad.campo` y no se repiten aquí

---

## Phase 1: Setup (infraestructura compartida)

**Purpose**: monorepo, herramientas de calidad y un `npm run check` en verde sobre el esqueleto vacío.

- [X] T001 Crear `package.json` raíz con npm workspaces (`packages/shared`, `extension`, `worker`), `engines.node >= 22` y scripts `format`, `lint`, `typecheck`, `test`, `test:coverage` y `check` (= format check + lint + typecheck + unitarias + integración + cobertura, R4)
- [X] T002 Crear `tsconfig.base.json` con `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module`/`moduleResolution` para ESM y bundler (R4)
- [X] T003 [P] Crear `biome.json` (formato + lint; ignora `dist/`, `coverage/`, `.wrangler/`, `extension/tests/fixtures/**/*.html`)
- [X] T004 [P] Crear `vitest.workspace.ts` con los tres proyectos y umbrales de cobertura por carpeta: `packages/shared/src/domain/**` y `extension/src/adapters/**` ≥ 90 %, resto ≥ 70 % (R4)
- [X] T005 [P] Crear `packages/shared/package.json` (dependencia `valibot`; exporta `src/index.ts`) y `packages/shared/tsconfig.json`
- [X] T006 [P] Crear `extension/package.json` (dev: `esbuild`, `happy-dom`, `@playwright/test`, `web-ext`; dependencia `@neto/shared`) con scripts `build`, `test`, `test:e2e`, `lint:firefox`, y `extension/tsconfig.json` con tipos de `chrome`
- [X] T007 [P] Crear `worker/package.json` (dependencias `hono`, `@neto/shared`; dev: `wrangler`, `@cloudflare/vitest-pool-workers`) con scripts `dev`, `deploy`, `test`, `db:migrate:local`, `db:seed:local`; `worker/tsconfig.json`; y `worker/wrangler.jsonc` con binding D1 `DB` (base `neto`), `migrations_dir`, variable `ALLOWED_ORIGINS` y Cron Triggers `* * * * *`, `0 * * * *`, `0 3 * * *` ([contracts/api.md](contracts/api.md) § Trabajos programados)
- [X] T008 [P] Completar `.gitignore` con `node_modules/`, `dist/`, `coverage/`, `.wrangler/`, `.dev.vars`, `.env*`, `*.log`, `playwright-report/`, `test-results/`, `web-ext-artifacts/`, `.DS_Store`
- [X] T009 [P] Crear `.github/workflows/ci.yml`: Node 22, `npm ci`, `npm run check`; job aparte con `npx playwright install chromium` y `npm run -w extension test:e2e`
- [X] T010 Ejecutar `npm install` y `npm run check` sobre el esqueleto (una prueba trivial por workspace) y dejarlo en verde; commitear `package-lock.json`

**Checkpoint**: `npm run check` pasa en local.

---

## Phase 2: Foundational (prerrequisitos bloqueantes)

**Purpose**: dominio base, contratos, esquema D1, esqueleto del Worker y de la extensión, y el
adaptador de ML. Ambas historias P1 necesitan identificar producto y variante, por eso el adaptador
está aquí.

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase.

### Tests (escribir primero, deben fallar)

- [X] T011 [P] Pruebas de `Money` en `packages/shared/tests/domain/money.test.ts`: parseo de `"$4,599"` → 459900 y `"$4,599.50"` → 459950 sin pasar por `float`; rechazo de texto vacío, 0 y negativos (devuelve ausencia, nunca 0); `withinTolerance` ±1 % en ambos sentidos y con monedas distintas → `false` (`data-model.md` › Objetos de dominio `Money`)
- [X] T012 [P] Pruebas de esquemas de la API en `packages/shared/tests/contracts/api.test.ts`: petición de ejemplo de [contracts/api.md](contracts/api.md) válida; clave extra → inválida (objetos cerrados); `advertisedPrevious.minor <= price.minor` → inválida; `title` vacío o > 300 → inválido; `variantIds` 0 o 51 → inválido; respuestas de historial vacía y con datos válidas
- [X] T013 [P] Pruebas de esquemas de mensajes en `packages/shared/tests/contracts/messages.test.ts`: cada `type` de [contracts/extension-messages.md](contracts/extension-messages.md) acepta su carga y rechaza cargas con `installationId`
- [X] T014 [P] Prueba de integración del repositorio D1 en `worker/tests/integration/d1-repository.test.ts`: las migraciones se aplican; `upsertProduct`/`upsertVariant` son idempotentes y conservan `linked_item_id`/`linked_catalog_id` ya conocidos
- [X] T015 [P] Pruebas de ajustes en `extension/tests/unit/settings.test.ts` con `storage.local` falso: valores por defecto, lectura de datos de una versión anterior (migración por `schemaVersion`), dato corrupto → valores por defecto + registro estructurado
- [X] T016 [P] Pruebas del cliente de API en `extension/tests/unit/api-client.test.ts` con `fetch` inyectado: base `API_ORIGIN`, respuesta inválida según esquema → error con contexto (operación, estado HTTP), red caída → error `unavailable`
- [X] T017 [P] Pruebas del enrutador de mensajes en `extension/tests/unit/message-router.test.ts`: mensaje válido llega a su manejador; mensaje inválido se descarta y se registra sin lanzar
- [X] T018 [P] Pruebas de `url.ts` en `extension/tests/unit/adapters/url.test.ts`: URLs de catálogo (`/p/MLM…`), publicación (`articulo.mercadolibre.com.mx/MLM-…`), `/up/MLMU…`, no producto → `not_product_page`, sitio no MLM; normalización sin guion según `data-model.md` › `products.ml_id` y `products.kind`

### Fixtures reales (principio III)

- [X] T019 Crear `extension/scripts/sanitize-fixture.ts`: elimina de un HTML capturado CP, región, nombre de usuario, `loyalty_level`, tokens y `offers.shippingDetails`; escribe `<fecha>-<caso>.html` y deja un `.meta.json` plantilla con `url` y `capturedAt` (R9)
- [X] T020 Capturar con sesión iniciada en mercadolibre.com.mx (requiere a una persona del equipo o navegador controlado) y sanear con T019 los fixtures obligatorios de [contracts/page-extraction.md](contracts/page-extraction.md) § Fixtures en `extension/tests/fixtures/mercadolibre/`: catálogo con variantes (≥ 2 variantes), publicación con variantes (≥ 2), publicación sin variantes, `/up/`, con descuento, sin stock/pausada y uno de MLA; registrar en cada `.meta.json` el `expected` (`PageExtraction`) verificado a ojo contra la página. Anotar en `docs/investigacion.md` la respuesta a la pregunta abierta 1 (si la URL cambia al elegir variante)
- [X] T021 [P] Derivar fixtures sintéticos en `extension/tests/fixtures/mercadolibre/`: uno sin estado embebido (solo JSON-LD + DOM, `ok: true`) y uno con fuentes de precio en desacuerdo (`price_sources_disagree`), cada uno con su `.meta.json` indicando el fixture real de origen
- [X] T022 [P] Prueba de saneado en `extension/tests/unit/fixtures-sanitized.test.ts`: falla si algún fixture versionado contiene patrones de CP (5 dígitos junto a "C.P."/`zip`), región de entrega, `loyalty_level`, `shippingDetails` o tokens (R9, SC-003)
- [X] T023 Prueba guiada por fixtures en `extension/tests/unit/adapters/extract-product-page.test.ts`: para cada `.meta.json`, `extractProductPage(doc, url)` (happy-dom) devuelve exactamente `expected`; nunca `price.minor = 0`; `sourcesAgreeing.length >= 2` cuando `ok: true`; la función no modifica el documento

### Implementación

- [X] T024 Implementar `packages/shared/src/domain/money.ts` (`Money`, `parsePriceText`, `withinTolerance`) hasta pasar T011
- [X] T025 [P] Implementar `packages/shared/src/ports.ts` (`Clock`, `IdGenerator`) y dobles deterministas en `packages/shared/tests/support/fakes.ts` (reloj fijo/avanzable, IDs secuenciales)
- [X] T026 Implementar `packages/shared/src/contracts/api.ts` con Valibot (`strictObject`) para todas las peticiones y respuestas de [contracts/api.md](contracts/api.md), según `data-model.md` › `products.kind`, `products.ml_id`, `observations.price_minor`, `observations.currency`, `observations.title`, `observations.advertised_previous_minor`, `observations.discount_label`, `observations.availability`, `price_points.support` y `extraction_failures.reason`; tipos con `InferOutput`; pasar T012
- [X] T027 Implementar `packages/shared/src/contracts/messages.ts` (unión discriminada por `type` y respuestas de [contracts/extension-messages.md](contracts/extension-messages.md); `PageExtraction` y `ExtractionFailureReason` de [contracts/page-extraction.md](contracts/page-extraction.md)) y exportar todo desde `packages/shared/src/index.ts`; pasar T013
- [X] T028 Escribir `worker/migrations/0001_init.sql` con todas las tablas, `CHECK` e índices de `data-model.md` §1: `products`, `variants`, `installations`, `observations` (incl. `observations.status` y `observations.status_reason` como enumerados, `observations.price_minor > 0`, índices `(variant_id, observed_at)`, `(installation_id, observed_at)`, `(net_group, observed_at)`, `(observed_at)`), `verifications` (`verifications.result`, `verifications.method`), `price_points` (PK compuesta), `net_salts`, `net_groups`, `extraction_failures`
- [X] T029 [P] Crear `worker/src/env.ts` (tipo `Env`: `DB: D1Database`, `ADMIN_TOKEN`, `ALLOWED_ORIGINS`) y `worker/vitest.config.ts` + `worker/tests/setup.ts` con `@cloudflare/vitest-pool-workers` aplicando `worker/migrations` a D1 local antes de cada archivo
- [X] T030 Implementar `worker/src/index.ts`: app Hono con CORS limitado a `ALLOWED_ORIGINS` en `/v1/*`, formato de error `{ error: { code, message } }`, `400 invalid_request` para fallos de Valibot, y `scheduled()` que despacha por expresión cron a funciones vacías (se rellenan en US2)
- [X] T031 Implementar en `worker/src/adapters/d1-repository.ts` `upsertProduct` y `upsertVariant` (`data-model.md` › `products.id`, `variants.id`, `variants.variant_key`, `variants.version` inicial 0) hasta pasar T014
- [X] T032 [P] Crear `extension/manifests/base.json`, `chrome.json` (`background.service_worker`) y `firefox.json` (`background.scripts`, `browser_specific_settings.gecko.id`, `data_collection_permissions` con contenido de sitios web) con los permisos exactos de [contracts/extension-messages.md](contracts/extension-messages.md) § Manifiesto (R18); `<API_ORIGIN>` es un marcador
- [X] T033 Crear `extension/scripts/build.ts`: esbuild en IIFE para `background`, `content`, `onboarding`, `options`; inyecta `API_ORIGIN` (obligatorio, falla sin él); fusiona `base.json` + navegador y sustituye `<API_ORIGIN>`; copia HTML; salida en `extension/dist/chrome` y `extension/dist/firefox`
- [X] T034 [P] Crear `extension/vitest.config.ts` (entorno happy-dom) y `extension/tests/support/fake-browser.ts` (`storage.local`, `runtime`, `alarms`, `notifications` falsos y en memoria)
- [X] T035 Implementar `extension/src/background/settings.ts`: lectura/escritura de `Settings` validada con Valibot y migración por versión según `data-model.md` › `Settings.contributionEnabled` (por defecto `true`), `Settings.noticeShownAt`, `Settings.installationId`, `Settings.schemaVersion`; pasar T015
- [X] T036 Implementar `extension/src/background/api-client.ts` (`fetch` y `API_ORIGIN` inyectados; valida cada respuesta con `@neto/shared`; errores con contexto); pasar T016
- [X] T037 Implementar `extension/src/background/index.ts`: enrutador de `runtime.onMessage` que valida con `messages.ts` y despacha a una tabla de manejadores (vacía por ahora), con `settings.get` funcional; pasar T017
- [X] T038 Implementar `extension/src/adapters/mercadolibre/url.ts` (tipo e ID desde la URL); pasar T018
- [X] T039 [P] Implementar `extension/src/adapters/mercadolibre/json-ld.ts`: lee solo `Product` `sku/productID`, `name`, `offers.price`, `offers.priceCurrency`, `offers.availability` (lista blanca R9; nunca `shippingDetails`)
- [X] T040 [P] Implementar `extension/src/adapters/mercadolibre/embedded-state.ts`: lee de `__NORDIC_RENDERING_CTX__` solo IDs (`item_id`, `catalog_product_id`, `parent_product_id`, `variation_id`), `price`, `original_price`, moneda, vendedor, atributos de variante y disponibilidad (R6, R9)
- [X] T041 [P] Implementar `extension/src/adapters/mercadolibre/dom-price.ts`: precio de contado de `.ui-pdp-price__second-line`/microdatos, precio tachado, etiqueta de descuento, título, variante seleccionada visible; ignora cuotas, cupones y envío (R8)
- [X] T042 Implementar `extension/src/adapters/mercadolibre/extract-product-page.ts`: combina fuentes; exige ≥ 2 precios exactamente iguales, moneda del sitio, variante sin contradicción entre URL/estado/DOM (R7), disponibilidad válida; `advertisedPrevious` solo si es mayor; captura excepciones como `parse_error`; devuelve el motivo enumerado; pasar T023 y T022

**Checkpoint**: dominio base, contratos, D1, esqueletos y adaptador en verde con cobertura ≥ 90 % en `extension/src/adapters`.

---

## Phase 3: User Story 1 – Ver el historial de precios al visitar un producto (Priority: P1) 🎯 MVP

**Goal**: en una página de producto, el panel muestra el historial colaborativo (gráfica,
actual/mín./máx./habitual, primera observación, rango 30 d / 90 d / todo), un estado vacío si no hay
datos y el estado correcto al cambiar de variante.

**Independent Test**: con `price_points` precargados por semilla, abrir el fixture del producto y ver
el historial correcto; un producto sin datos muestra el estado vacío; cambiar de variante nunca
muestra datos de la anterior (quickstart 4.2, 4.3 en su parte de panel, 4.4, 4.11).

### Tests (escribir primero, deben fallar)

- [X] T043 [P] [US1] Pruebas de `computeStats` en `packages/shared/tests/domain/history-stats.test.ts`: por rango 30/90/todo con reloj inyectado; solo puntos `corroborated`/`verified`; habitual = mediana de un precio por día (el último del día, R15); `firstObservedAt`; solo puntos sin confirmar → estadísticos ausentes; nunca mezcla monedas
- [X] T044 [P] [US1] Pruebas de `buildLevels90d` en `packages/shared/tests/domain/price-points.test.ts`: agrupa puntos de 90 días a ±1 %, suma `distinctDays`, toma el máximo de `independentInstallations` y el mejor `support`, excluye lo anterior a 90 días (`data-model.md` › Objetos de dominio `PriceLevel`)
- [X] T045 [P] [US1] Prueba de integración de `GET /v1/history` en `worker/tests/integration/history.test.ts`: variante sin datos → `200` vacío ([contracts/api.md](contracts/api.md)); con `price_points` → `points`, `levels90d`, `lastCorroborated`, `firstObservedAt`; parámetro ausente → `400`; cabecera `Cache-Control: public, max-age=60`; sin `installationId` en la petición
- [X] T046 [P] [US1] Pruebas de `chart-svg.ts` en `extension/tests/unit/panel/chart-svg.test.ts`: gráfica escalonada con escalas correctas; puntos sin confirmar, corroborados y verificados con marcas distintas (FR-012i); serie vacía → sin SVG
- [X] T047 [P] [US1] Pruebas de `render.ts` en `extension/tests/unit/panel/render.test.ts`: estados `loading`, `empty`, `unconfirmed_only`, `history`, `unavailable` y `uncertain` con los textos de [contracts/extension-messages.md](contracts/extension-messages.md); el selector de rango recalcula mín./máx. sin nueva petición (FR-003)
- [X] T048 [P] [US1] Pruebas de `mount.ts` en `extension/tests/unit/panel/mount.test.ts`: host `<div data-neto-panel>` con Shadow DOM insertado después de `.ui-pdp-price__main-container` o flotante si no existe; ningún nodo de ML modificado (comparar `outerHTML` antes/después); una excepción al renderizar deja el host vacío (FR-005)
- [X] T049 [P] [US1] Pruebas de `page-watcher.ts` en `extension/tests/unit/page-watcher.test.ts` con reloj y DOM falsos: re-extrae al cambiar `location.href` (sondeo de 500 ms solo con pestaña visible, `popstate`) y ante mutaciones en el contenedor del precio; extracción `variant_ambiguous` → estado `uncertain` (R7)

### Implementación

- [X] T050 [P] [US1] Implementar `packages/shared/src/domain/history-stats.ts` (`computeStats`, `HistoryStats`); pasar T043
- [X] T051 [P] [US1] Implementar `buildLevels90d` en `packages/shared/src/domain/price-points.ts`; pasar T044
- [X] T052 [US1] Añadir `readHistory(variantId)` a `worker/src/adapters/d1-repository.ts` (lee `price_points` y `variants`, según `data-model.md` › `price_points.support`, `price_points.independent_installations`, `variants.last_corroborated_price_minor`, `variants.version`)
- [X] T053 [US1] Implementar `worker/src/routes/history.ts` (valida query, compone la respuesta con `buildLevels90d`, caché de borde 60 s con clave que incluye `variants.version`, R16) y montarla en `worker/src/index.ts`; pasar T045
- [X] T054 [P] [US1] Crear `worker/seed/001-history.sql` con productos ficticios `MLM000001` (60 días de `price_points` corroborados, quickstart 4.2), `MLM000003` con dos variantes y un producto sin datos; insertar directamente `products`, `variants` y `price_points`
- [X] T055 [US1] Añadir `getHistory` a `extension/src/background/api-client.ts` y el manejador `history.get` en `extension/src/background/index.ts` (`{ ok: false, error: "unavailable" }` ante cualquier fallo de red o esquema, FR-020)
- [X] T056 [P] [US1] Crear `extension/src/content/panel/strings.ts` (todos los textos en español de [contracts/extension-messages.md](contracts/extension-messages.md)) y `extension/src/content/panel/styles.ts` (CSS encapsulado para el Shadow DOM)
- [X] T057 [US1] Implementar `extension/src/content/panel/chart-svg.ts` (SVG a mano, sin librería, R3); pasar T046
- [X] T058 [US1] Implementar `extension/src/content/panel/render.ts` (estados, selector de rango, actual/mín./máx./habitual, primera observación, leyenda de respaldo «confirmado por N personas»/«verificado», FR-012i) usando `computeStats`; pasar T047
- [X] T059 [US1] Implementar `extension/src/content/panel/mount.ts`; pasar T048
- [X] T060 [US1] Implementar `extension/src/content/page-watcher.ts`; pasar T049
- [X] T061 [US1] Implementar `extension/src/content/index.ts`: extrae con el adaptador → monta el panel en `loading` en < 200 ms → `history.get` → `render`; variante incierta → `uncertain`; todo envuelto en `try/catch` para que un fallo nunca afecte a la página (FR-005)
- [X] T062 [US1] Crear `extension/playwright.config.ts` y `extension/tests/e2e/support.ts`: Chromium con la extensión de `dist/chrome` (build con `API_ORIGIN=http://localhost:8787`), `page.route` que sirve los fixtures para `https://www.mercadolibre.com.mx/**` y `https://articulo.mercadolibre.com.mx/**`, y `wrangler dev` con D1 local migrado y sembrado (R21)
- [X] T063 [US1] E2E en `extension/tests/e2e/history.spec.ts`: 4.2 (panel con historial en < 2 s; 30 d recalcula), 4.3 (estado vacío), 4.4 (cambio de variante → otra variante o `uncertain`, nunca la anterior), 4.11 (servicio detenido → «Historial no disponible ahora», página intacta)

**Checkpoint**: US1 funciona sola con datos semilla — MVP visible.

---

## Phase 4: User Story 2 – Contribuir precios de forma anónima al historial común (Priority: P1)

**Goal**: cada visita con contribución activada (y aviso ya mostrado) envía una observación anónima;
el servicio la deduplica, limita, corrobora con reglas resistentes a instalaciones falsas y
regenera los historiales; se puede excluir una instalación y recalcular.

**Independent Test**: con contribución activada, visitar fixtures y comprobar observaciones en D1 sin
datos personales; desactivada, cero peticiones; aviso de primer uso antes del primer envío; pruebas
de integridad en verde (quickstart 4.1, 4.3, 4.5, 4.6 y §5).

### Tests (escribir primero, deben fallar)

- [X] T064 [P] [US2] Pruebas de `evaluateObservation` en `packages/shared/tests/domain/corroboration.test.ts` (R10): 3 instalaciones habilitadas a ±1 % en ±12 h → `corroborated`; dos con el mismo `net_group` cuentan como una; no habilitadas no cuentan; umbral 6 si difiere > 50 % del último corroborado anterior (FR-012e); prioridad `discarded` > `verified` > `corroborated` > `unconfirmed`; verificación que confirma a ±1 % en ±12 h → `verified`, que contradice → `discarded` (`data-model.md` › `observations.status`, `observations.status_reason`, `observations.independent_count`, `verifications.result`)
- [X] T065 [P] [US2] Pruebas de confianza en `packages/shared/tests/domain/trust.test.ts` (R11): `matches`, `discrepancies`, `trust_score = matches − 3 × discrepancies`; habilitada solo con edad ≥ 72 h, ≥ 2 días activos, puntuación ≥ 0 y no excluida (`data-model.md` › `installations.trust_score`, `installations.eligible`, `installations.status`)
- [X] T066 [P] [US2] Pruebas de `checkContext` en `packages/shared/tests/domain/context-check.test.ts` (R13): Jaccard por tokens < 0,5 con el título canónico → `context_mismatch`; sin título canónico no se descarta; vendedor distinto solo en `kind = item`; catálogo nunca se compara por vendedor
- [X] T067 [P] [US2] Pruebas de `aggregateDailyPoints` en `packages/shared/tests/domain/price-points.test.ts`: un punto por día, grupo ±1 % (mediana como representante) y nivel de respaldo; `discarded` no genera puntos (`data-model.md` › `price_points.price_minor`, `price_points.support`)
- [X] T068 [P] [US2] Pruebas de origen de red en `worker/tests/integration/net-origin.test.ts`: IPv6 normalizada a /64; misma IP el mismo día → mismo `net_group`; otro día → grupo distinto; la IP no aparece en ninguna tabla (`data-model.md` › `net_salts`, `net_groups`, `observations.net_group`)
- [X] T069 [P] [US2] Pruebas de integración de `POST /v1/observations` en `worker/tests/integration/observations.test.ts`: `202` con ID e `unconfirmed` + variante sucia; `200 duplicate` (misma instalación + variante + precio en 6 h); `400` por clave extra, moneda distinta a la del sitio o desfase de reloj > 10 min; `observed_at` = hora de recepción; `429` + `Retry-After` al superar 60/h o 300/día por instalación y 300/h o 1.500/día por `net_group` sin guardar nada (R12)
- [X] T070 [P] [US2] Pruebas de recálculo en `worker/tests/integration/recompute.test.ts`: variantes con `dirty_since` → estados recalculados desde `dirty_since − 12 h`, `price_points` regenerados, `version` incrementada, `last_corroborated_*` actualizado, `dirty_since = NULL`; observaciones > 180 días no se recalculan (`data-model.md` › `variants.dirty_since`, `variants.last_corroborated_at`)
- [X] T071 [P] [US2] Pruebas de trabajos horarios y diarios en `worker/tests/integration/jobs.test.ts`: confianza recalculada marca sucias las variantes de instalaciones cuyo `eligible` cambió; `net_salts`/`net_groups` > 48 h borrados; observaciones > 180 días anonimizadas (`installation_id`, `net_group` a `NULL`) y > 400 días borradas (R9, R16)
- [X] T072 [P] [US2] Pruebas de integridad en `worker/tests/integrity/`: `sc006-coordinated-campaign.test.ts` (20 instalaciones, misma red → mín./máx./habitual sin cambios), `fr012e-large-change.test.ts` (3 → `unconfirmed`, 6 → `corroborated`), `sc008-exclusion.test.ts` (excluir por `/admin` → tras el siguiente recálculo ninguna observación suya cuenta en `price_points`), `fr012d-limits.test.ts` (observación 61 en una hora → `429`; tras 48 h no quedan sales ni grupos del día)
- [X] T073 [P] [US2] Pruebas de telemetría y administración en `worker/tests/integration/admin-telemetry.test.ts`: `POST /v1/extraction-failures` → `204` y contador agregado; `/admin/*` sin token → `401`; `exclude`/`restore` cambian `installations.status` y marcan sucias las variantes afectadas desde su primera observación; `GET /admin/extraction-failures?days=7`
- [X] T074 [P] [US2] Pruebas de envío en `extension/tests/unit/observations.test.ts`: `skipped_notice_pending` mientras `Settings.noticeShownAt` es `null`; `skipped_disabled` con `Settings.contributionEnabled = false`; el background añade `installationId` y `clientObservedAt`; mapeo de `202`/`200`/`429`/error a `sent`/`duplicate`/`rate_limited`/`failed`; `extraction.failed` limitado a 1 envío por motivo y hora (`throttled`), sin enviar `not_product_page` ni `out_of_stock`
- [X] T075 [P] [US2] Prueba de privacidad en `extension/tests/unit/privacy.test.ts`: construye la petición `POST /v1/observations` desde cada fixture `ok: true` y falla ante claves fuera de la lista blanca o patrones de CP, región o `loyalty_level` (FR-007, SC-003)

### Implementación

- [X] T076 [P] [US2] Implementar `packages/shared/src/domain/corroboration.ts` (`evaluateObservation`, `ObservationForEvaluation`); pasar T064
- [X] T077 [P] [US2] Implementar `packages/shared/src/domain/trust.ts`; pasar T065
- [X] T078 [P] [US2] Implementar `packages/shared/src/domain/context-check.ts`; pasar T066
- [X] T079 [US2] Implementar `aggregateDailyPoints` en `packages/shared/src/domain/price-points.ts`; pasar T067
- [X] T080 [P] [US2] Implementar `worker/src/adapters/net-origin.ts` (`CF-Connecting-IP`, /64, sal diaria con `crypto.getRandomValues`, HMAC-SHA256 con Web Crypto, `net_group` aleatorio por hash y día); pasar T068
- [X] T081 [P] [US2] Implementar `worker/src/services/rate-limit.ts` (recuentos sobre `observations` por `installation_id` y `net_group` en 1 h y 24 h; límites como constantes con nombre, R12)
- [X] T082 [US2] Añadir a `worker/src/adapters/d1-repository.ts` las operaciones de ingesta, recálculo, confianza y retención: insertar observación, buscar duplicado, marcar variante sucia, cargar ventana de observaciones + instalaciones + verificaciones, guardar estados y `price_points` en lote, actualizar instalaciones (`data-model.md` › `observations.*`, `installations.*`, `variants.dirty_since`)
- [X] T083 [US2] Implementar `worker/src/services/ingest.ts` (validación de desfase, origen de red, límites, duplicado, upsert de producto/variante, inserción con ULID y `Clock` inyectados, marcar sucia)
- [X] T084 [US2] Implementar `worker/src/routes/observations.ts` y montarla; pasar T069
- [X] T085 [US2] Implementar `worker/src/services/recompute.ts` (contexto con `checkContext`, estados con `evaluateObservation`, puntos con `aggregateDailyPoints`, título canónico y vendedor conocido en `products`, `data-model.md` › `products.canonical_title`, `products.known_seller_id`); pasar T070
- [X] T086 [P] [US2] Implementar `worker/src/services/trust-job.ts` y `worker/src/services/retention.ts`
- [X] T087 [US2] Conectar en `worker/src/index.ts` `scheduled()`: cada minuto → recálculo; cada hora → confianza + purga de sales/grupos; diario → retención; pasar T071
- [X] T088 [P] [US2] Implementar `worker/src/routes/telemetry.ts` (`POST /v1/extraction-failures`, limitado por red, agregado en `extraction_failures` por día)
- [X] T089 [US2] Implementar `worker/src/routes/admin.ts` con autenticación Bearer `ADMIN_TOKEN` (comparación de tiempo constante): `exclude`, `restore` y `GET /admin/extraction-failures`; montar ambas rutas; pasar T073 y T072
- [X] T090 [US2] Implementar `extension/src/background/installation.ts` (UUID v4 con `crypto.randomUUID` en la primera ejecución, guardado en `Settings.installationId`)
- [X] T091 [US2] Implementar `extension/src/background/observations.ts` (manejadores `observation.submit` y `extraction.failed`, `postObservation`/`postExtractionFailure` en `api-client.ts`) y registrarlos en `extension/src/background/index.ts`; pasar T074 y T075
- [X] T092 [US2] Crear `extension/src/ui/onboarding.html` y `extension/src/ui/onboarding.ts` (qué se aporta, interruptor de contribución, «Entendido» → `notice.markShown`, comprobación `permissions.contains` y solicitud de hosts en Firefox) y abrirla desde `runtime.onInstalled` (motivo `install`) en `extension/src/background/index.ts` (R19)
- [X] T093 [US2] Añadir el estado `notice` al panel (`render.ts`, `strings.ts`) mostrado mientras `noticeShownAt` sea `null`, con interruptor y «Entendido»; en `extension/src/content/index.ts` enviar `observation.submit` tras una extracción `ok` y `extraction.failed` tras un fallo; texto de estado vacío alternativo con contribución desactivada; reaccionar a `settings.changed`
- [X] T094 [US2] Crear `extension/src/ui/options.html` y `extension/src/ui/options.ts` con el interruptor de contribución (la lista de seguimientos se añade en US4)
- [X] T095 [US2] E2E en `extension/tests/e2e/contribution.spec.ts`: 4.1 (ninguna petición a `/v1/observations` antes del aviso), 4.3 (exactamente 1 observación enviada), 4.5 (contribución desactivada → 0 peticiones, historial visible), 4.6 (fuentes en desacuerdo → sin observación, 1 envío a `/v1/extraction-failures`, página intacta)

**Checkpoint**: US1 + US2 forman el producto mínimo completo (historial alimentado por la comunidad).

---

## Phase 5: User Story 3 – Saber si un descuento es real (Priority: P2)

**Goal**: cuando la página anuncia un precio anterior, el panel muestra «descuento real», «precio de
referencia no observado» o «datos insuficientes», y el indicador «precio más bajo en 90 días»; el
equipo puede registrar verificaciones manuales que sustentan veredictos.

**Independent Test**: con semillas conocidas, los fixtures de descuento producen el veredicto
esperado (quickstart 4.7–4.9) y la prueba de integridad FR-012f no produce «real» con 5
instalaciones en un solo día.

### Tests (escribir primero, deben fallar)

- [X] T096 [P] [US3] Pruebas de `computeVerdict` en `packages/shared/tests/domain/verdict.test.ts` (R15): `insufficient_data` con < 3 puntos corroborados/verificados en 90 d o < 7 días entre primero y último (FR-015); `real` con nivel a ±1 % verificado o con ≥ 5 instalaciones en ≥ 2 días (FR-012f); `reference_not_observed` + `usualPrice` si no hay nivel no descartado; solo respaldo débil → `insufficient_data`; «más bajo en 90 días» con los mismos mínimos (`data-model.md` › Objetos de dominio `Verdict`, `PriceLevel`)
- [X] T097 [P] [US3] Pruebas de `prioritizeVerification` en `packages/shared/tests/domain/verification-priority.test.ts` (R14): orden cambiaría un veredicto > diferencia grande con el último corroborado > instalación nueva; `reasons[]` explica la puntuación (`data-model.md` › Objetos de dominio `VerificationPriority`)
- [X] T098 [P] [US3] Pruebas de verificación en `worker/tests/integration/verifications.test.ts`: `POST /admin/verifications` confirma → observaciones a ±1 % en ±12 h pasan a `verified` tras el recálculo; contradice → `discarded` con `verification_contradicted` y suma una discrepancia a su instalación; `GET /admin/verification-queue?limit=50` ordenada (`data-model.md` › `verifications.result`, `verifications.method`, `verifications.checked_at`)
- [X] T099 [P] [US3] Prueba de integridad en `worker/tests/integrity/fr012f-reference-support.test.ts`: precio de referencia con 5 instalaciones en 1 solo día → el veredicto calculado sobre `GET /v1/history` no es `real`; en 2 días → `real`; y la parte de SC-006: 0 veredictos `real` basados en precios inyectados
- [X] T100 [P] [US3] Pruebas de renderizado del veredicto en `extension/tests/unit/panel/verdict-render.test.ts`: cada `Verdict` con su texto exacto de [contracts/extension-messages.md](contracts/extension-messages.md), precio habitual formateado e indicador «precio más bajo en 90 días»; sin `advertisedPrevious` no se muestra veredicto

### Implementación

- [X] T101 [P] [US3] Implementar `packages/shared/src/domain/verdict.ts` (`computeVerdict`, `isLowestIn90Days`); pasar T096
- [X] T102 [P] [US3] Implementar `packages/shared/src/domain/verification-priority.ts`; pasar T097
- [X] T103 [P] [US3] Crear `worker/src/adapters/verifier.ts` con la interfaz `Verifier` y la implementación manual única (R14; sin implementación automática)
- [X] T104 [US3] Añadir a `worker/src/routes/admin.ts` `POST /admin/verifications` (inserta y marca la variante sucia) y `GET /admin/verification-queue`; pasar T098 y T099
- [X] T105 [US3] Mostrar veredicto e indicador de mínimo de 90 días en `extension/src/content/panel/render.ts` usando `computeVerdict` con `context.advertisedPrevious` y `price` de la extracción (pasados desde `extension/src/content/index.ts`); pasar T100
- [X] T106 [P] [US3] Crear `worker/seed/002-verdicts.sql` con los productos de quickstart 4.7 (30 días, referencia nunca observada), 4.8 (mínimo semilla mayor que el precio del fixture) y 4.9 (5 días de historial), asociados a los fixtures de descuento
- [X] T107 [US3] E2E en `extension/tests/e2e/verdict.spec.ts`: 4.7, 4.8 y 4.9

**Checkpoint**: US1–US3 funcionan de forma independiente.

---

## Phase 6: User Story 4 – Seguir un producto y recibir aviso de bajada (Priority: P3)

**Goal**: seguir una variante con precio objetivo opcional, ver y gestionar la lista, y recibir
exactamente una notificación por precio corroborado/verificado alcanzado.

**Independent Test**: seguir un producto con objetivo, insertar 3 observaciones de instalaciones
habilitadas por debajo, recalcular y forzar la alarma → 1 notificación; repetir → 0 (quickstart 4.10).

### Tests (escribir primero, deben fallar)

- [X] T108 [P] [US4] Pruebas de `decideAlert` en `packages/shared/tests/domain/alerts.test.ts` (R17): con objetivo, último ≤ objetivo y ≠ último avisado → `notify`; sin objetivo, último < anterior y ≠ último avisado; `unconfirmed` nunca avisa; mismo precio ya avisado → no (`data-model.md` › `Watch.targetPriceMinor`, `Watch.lastNotifiedPriceMinor`, Objetos de dominio `AlertDecision`)
- [X] T109 [P] [US4] Pruebas de integración de `POST /v1/variants/latest` en `worker/tests/integration/latest.test.ts`: solo precios `corroborated`/`verified`; variante desconocida → `latest: null`; `previous`; 0 o 51 IDs → `400`
- [X] T110 [P] [US4] Pruebas de seguimientos en `extension/tests/unit/watches.test.ts`: `watch.add`/`remove`/`get` validados; límite de 200 → `limit_reached` (`data-model.md` › `Watch`, límite de 200)
- [X] T111 [P] [US4] Pruebas del sondeo en `extension/tests/unit/watch-poller.test.ts` con `fetch`, reloj y `notifications` falsos: lotes de 50; la petición no contiene `installationId`; actualiza `Watch.lastKnownPriceMinor` y `Watch.lastKnownAt`; notifica una sola vez y guarda `Watch.lastNotifiedPriceMinor`; clic en la notificación abre `Watch.productUrl`

### Implementación

- [X] T112 [P] [US4] Implementar `packages/shared/src/domain/alerts.ts`; pasar T108
- [X] T113 [US4] Añadir `readLatest(variantIds)` a `worker/src/adapters/d1-repository.ts` e implementar `worker/src/routes/latest.ts`; montarla; pasar T109
- [X] T114 [US4] Implementar `extension/src/background/watches.ts` (almacenamiento validado y manejadores `watch.add`/`watch.remove`/`watch.get` registrados en `index.ts`); pasar T110
- [X] T115 [US4] Añadir `getLatest` a `extension/src/background/api-client.ts` e implementar `extension/src/background/watch-poller.ts` y `extension/src/background/notifications.ts`; registrar `alarms.create` cada 60 min y los manejadores de alarma y de clic en `extension/src/background/index.ts`; pasar T111
- [X] T116 [US4] Añadir al panel (`render.ts`, `strings.ts`) el botón «Seguir»/«Dejar de seguir» con precio objetivo opcional (`watch.get`/`watch.add`/`watch.remove`)
- [X] T117 [US4] Añadir a `extension/src/ui/options.ts` y `options.html` la lista de seguimientos con último precio conocido y acción de dejar de seguir (FR-018)
- [X] T118 [P] [US4] Crear `worker/scripts/seed-observations.ts` (inserta N observaciones de instalaciones habilitadas a un precio dado para una variante) y el script `dev:fire-alarm` en `extension/package.json` que dispara la alarma de sondeo en la extensión cargada
- [X] T119 [US4] E2E en `extension/tests/e2e/watch.spec.ts`: escenario 4.10 (1 notificación; repetir sin cambio → 0)

**Checkpoint**: las cuatro historias funcionan de forma independiente.

---

## Phase 7: Polish y transversales

**Purpose**: Firefox, rendimiento, documentación, gobernanza y validación final.

- [X] T120 [P] Añadir `web-ext lint -s extension/dist/firefox` al script `check` (tras el build) y a `.github/workflows/ci.yml`; confirmar las categorías de `data_collection_permissions` en `extension/manifests/firefox.json` (pendiente de R18)
- [X] T121 [P] Añadir en `extension/tests/e2e/history.spec.ts` una aserción de rendimiento: panel (historial o vacío) visible < 2 s en 20 cargas consecutivas (SC-001) y `loading` < 200 ms
- [X] T122 [P] Actualizar `docs/arquitectura.md` con las decisiones tomadas durante la implementación (respuesta a la pregunta abierta 1, ajustes de selectores, desviaciones del plan)
- [X] T123 [P] Proponer la enmienda PATCH de `.specify/memory/constitution.md` que fija herramientas y umbrales (Biome, `tsc --strict`, Vitest, 90/70, `npm run check`) según R4, con Sync Impact Report
- [X] T124 [P] Crear `README.md` raíz: qué es, estructura del monorepo, comandos y enlace a [quickstart.md](quickstart.md)
- [X] T125 Revisar todas las funciones nuevas contra el principio I (≤ ~50 líneas, ≤ 3 niveles de anidamiento, sin código muerto) y que la cobertura cumple 90/70 en `npm run check`
- [X] T126 Ejecutar [quickstart.md](quickstart.md) §1–§5 de punta a punta y dejar constancia del resultado; §6 (humo en Firefox) y §7 (despliegue) quedan para una persona del equipo

---

## Dependencies & Execution Order

### Dependencias entre fases

- **Setup (Fase 1)**: sin dependencias.
- **Foundational (Fase 2)**: depende de Setup; **bloquea** todas las historias. T020 (captura de
  fixtures reales) necesita una persona con sesión en Mercado Libre o un navegador controlado; T023 y
  T042 dependen de él.
- **US1 (Fase 3)**: solo depende de Foundational (usa semilla de `price_points`, no necesita ingesta).
- **US2 (Fase 4)**: depende de Foundational. Toca `render.ts`, `strings.ts`, `content/index.ts` y
  `background/index.ts`, que crea US1: si se hacen en paralelo, coordinar esos archivos o hacer US1
  antes.
- **US3 (Fase 5)**: el dominio (T096–T102) solo depende de Foundational; T104 depende de
  `admin.ts` (T089) y del recálculo (T085) de US2; T105 depende del panel de US1.
- **US4 (Fase 6)**: el dominio (T108, T112) solo depende de Foundational; T113 lee estados
  producidos por US2; T116–T117 dependen del panel de US1 y de las opciones de US2 (T094).
- **Polish (Fase 7)**: tras las historias que se vayan a entregar.

### Dentro de cada historia

- Pruebas → verlas fallar → dominio (`packages/shared`) → adaptadores/servicios del Worker → rutas →
  extensión → e2e.
- Tareas que tocan el mismo archivo (`price-points.ts`, `d1-repository.ts`, `render.ts`,
  `background/index.ts`, `worker/src/index.ts`, `admin.ts`) son secuenciales entre sí.

### Oportunidades de paralelismo

- Setup: T003–T009 en paralelo.
- Foundational: todas las pruebas T011–T018 en paralelo; T039–T041 (fuentes del adaptador) en
  paralelo; el bloque Worker (T028–T031) y el bloque extensión (T032–T037) en paralelo entre sí.
- Funciones de dominio de distintas historias (`history-stats`, `corroboration`, `trust`,
  `context-check`, `verdict`, `verification-priority`, `alerts`) son archivos independientes y
  pueden desarrollarse en paralelo en cuanto termina Foundational.

---

## Parallel Example: User Story 1

```bash
# Pruebas de US1 a la vez (deben fallar):
T043 packages/shared/tests/domain/history-stats.test.ts
T044 packages/shared/tests/domain/price-points.test.ts
T045 worker/tests/integration/history.test.ts
T046 extension/tests/unit/panel/chart-svg.test.ts
T047 extension/tests/unit/panel/render.test.ts
T048 extension/tests/unit/panel/mount.test.ts
T049 extension/tests/unit/page-watcher.test.ts

# Después, en paralelo: dominio + semilla + textos/estilos
T050 history-stats.ts   T051 price-points.ts   T054 seed/001-history.sql   T056 strings.ts + styles.ts
```

## Parallel Example: User Story 2

```bash
# Dominio de integridad en paralelo:
T076 corroboration.ts   T077 trust.ts   T078 context-check.ts
# Adaptadores del Worker en paralelo:
T080 net-origin.ts   T081 rate-limit.ts   T086 trust-job.ts + retention.ts   T088 telemetry.ts
```

---

## Implementation Strategy

### MVP primero (US1)

1. Fase 1 (Setup) → Fase 2 (Foundational; incluye capturar fixtures reales).
2. Fase 3 (US1) → **parar y validar** con quickstart 4.2, 4.3, 4.4 y 4.11 sobre datos semilla.
3. Demo interna del panel.

### Entrega incremental

1. US1 → panel con historial sembrado (MVP visible).
2. US2 → el historial se alimenta de la comunidad con integridad; **primera versión publicable**
   (las dos historias P1).
3. US3 → veredictos de descuento (diferenciador).
4. US4 → seguimientos y avisos.
5. Polish → Firefox, rendimiento, documentación.

### Bloqueantes externos (no técnicos)

- Antes del lanzamiento público: términos de uso de ML (pregunta abierta 3) y auditorías manuales de
  SC-002, SC-003 y SC-009 ([quickstart.md](quickstart.md) §7).
- SC-004 y SC-005 se miden tras el lanzamiento y no tienen tarea de implementación.

## Notes

- `[P]` = archivos distintos y sin dependencias pendientes.
- Cada prueba debe verse fallar antes de implementar (principio II).
- Commit tras cada tarea o grupo lógico; refactors y cambios de comportamiento en commits separados.
- Si un fixture real contradice el contrato de extracción, se corrige primero el fixture y la prueba
  (principio III, R6).
