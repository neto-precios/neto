# Implementation Plan: Historial de precios colaborativo para Mercado Libre

**Branch**: `001-crowd-price-history` | **Date**: 2026-11-27 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-crowd-price-history/spec.md`

## Summary

Extensión de navegador (Chrome y Firefox, MV3) que, en cada página de producto de Mercado Libre
México, lee el precio de contado con certeza (≥ 2 fuentes coincidentes), lo aporta de forma anónima
a un servicio común y muestra en un panel aislado (Shadow DOM) el historial colaborativo con
mín./máx./habitual, veredicto de descuento y opción de seguir el producto. El servicio (Cloudflare
Workers + D1) recibe observaciones, las corrobora con reglas deterministas resistentes a
instalaciones falsas (independencia por grupo de red efímero, confianza por antigüedad y
coincidencias, umbrales reforzados) y sirve historiales agregados. La lógica de dominio se
comparte entre extensión y servicio en un paquete TypeScript común. Detalle de decisiones en
[research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.x (`strict`), Node.js 22 LTS para tooling

**Primary Dependencies**: Hono (router del Worker), Valibot (validación en límites), esbuild (build
de la extensión); desarrollo: Biome, Vitest + `@vitest/coverage-v8`,
`@cloudflare/vitest-pool-workers`, happy-dom, Playwright, Wrangler, web-ext

**Storage**: Cloudflare D1 (SQLite) en el servicio; `storage.local` en la extensión (ajustes,
ID de instalación, seguimientos)

**Testing**: Vitest (unitarias de dominio y adaptador con fixtures reales saneados; integración del
Worker con D1 local); Playwright (e2e en Chromium con fixtures); web-ext lint + humo manual en
Firefox

**Target Platform**: Chrome/Chromium y Firefox ≥ 128 de escritorio (MV3); Cloudflare Workers (plan
Paid)

**Project Type**: Extensión de navegador + servicio web (API) + librería de dominio compartida

**Performance Goals**: panel (historial o vacío) visible < 2 s tras la carga en el 95 % de visitas
(SC-001); `GET /v1/history` p95 < 300 ms en el borde; recálculo de variantes sucias ≤ 1 min tras la
ingesta; exclusión de instalación efectiva < 1 h (SC-008)

**Constraints**: cero datos personales en observaciones (FR-007, SC-003); IP nunca en claro y
sales destruidas a las 48 h (FR-012d); permisos mínimos (`storage`, `alarms`, `notifications` + 2
hosts de ML + API); sin red ni reloj reales en pruebas; nunca un precio inventado; el fallo de la
extensión no afecta a la página (FR-005)

**Scale/Scope**: v1 solo MLM/MXN; 10.000 instalaciones, ≤ 50.000 observaciones/día; retención de
400 días de observaciones originales; 1 panel en página + onboarding + opciones

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio / estándar | Cómo lo cumple el plan | Estado |
| --- | --- | --- |
| **I. Código legible y explícito** | Módulos de propósito único (adaptador ML, dominio, rutas, servicios); datos en límites validados con Valibot (API, mensajes, `storage`) — R5, [contracts/](contracts/) | ✅ |
| **II. Pruebas primero** | Dominio puro (`evaluateObservation`, `computeVerdict`, `computeStats`, `decideAlert`, confianza, prioridad de verificación) desarrollado con TDD; `Clock`, `IdGenerator` y `fetch` inyectados; sin red real (e2e sirven fixtures) — R4, R21 | ✅ |
| **III. Fixtures reales** | Adaptador ML aislado en `extension/src/adapters/mercadolibre`; fixtures capturados con fecha y URL, uno por variante conocida ([page-extraction.md](contracts/page-extraction.md)); saneado obligatorio de datos personales — R6, R9 | ✅ |
| **IV. Simplicidad y dependencias mínimas** | Sin framework de UI ni de gráficas; esbuild en vez de WXT; Biome en vez de ESLint+Prettier; cada dependencia justificada en R2–R5; permisos justificados en R18 | ✅ |
| **V. Fallos visibles** | Extracción devuelve motivo enumerado y nunca precio 0 (R8); telemetría anónima de fallos (R20); errores de red con contexto; estado `unavailable` en panel | ✅ |
| **Estándares de calidad** | Biome + `tsc --strict` + umbrales de cobertura 90/70 + `npm run check` único en local y CI — R4 | ✅ |
| **Flujo y revisión** | Decisiones registradas en [`docs/arquitectura.md`](../../docs/arquitectura.md) | ✅ |

Gate inicial: **PASS** (sin violaciones). Seguimiento: la constitución pide revisarse al decidir el
stack para fijar herramientas concretas (R4) — enmienda PATCH pendiente, no bloqueante.

**Re-evaluación post-diseño (Phase 1)**: **PASS**. El diseño no añade proyectos, capas ni
dependencias fuera de las justificadas. Puntos vigilados:

- El paquete compartido `packages/shared` es el único "proyecto" adicional; se justifica porque
  la misma lógica de corroboración y veredicto se ejecuta en servidor y extensión (evita duplicar
  reglas de FR-012/FR-013).
- La interfaz `Verifier` (R14) existe con una sola implementación manual; no se añade más
  abstracción hasta que la pregunta abierta 2 permita una segunda.

## Project Structure

### Documentation (this feature)

```text
specs/001-crowd-price-history/
├── plan.md              # Este archivo
├── research.md          # Phase 0: decisiones R1–R21
├── data-model.md        # Phase 1: entidades D1, storage.local y objetos de dominio
├── quickstart.md        # Phase 1: guía de validación de punta a punta
├── contracts/
│   ├── api.md                  # API HTTP del servicio + cron
│   ├── page-extraction.md      # Contrato del adaptador de ML + fixtures obligatorios
│   └── extension-messages.md   # Mensajes entre contextos + estados del panel + manifiesto
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks; no lo crea este comando)
```

### Source Code (repository root)

```text
package.json                 # npm workspaces: packages/shared, extension, worker
biome.json
tsconfig.base.json
vitest.workspace.ts
.github/workflows/ci.yml     # npm run check + e2e

packages/shared/
├── src/
│   ├── domain/
│   │   ├── money.ts                    # Money, parseo a unidades mínimas, tolerancia ±1 %
│   │   ├── corroboration.ts            # evaluateObservation (R10)
│   │   ├── trust.ts                    # elegibilidad y puntuación (R11)
│   │   ├── context-check.ts            # título/vendedor (R13)
│   │   ├── price-points.ts             # agregación diaria y niveles 90 d (R16)
│   │   ├── history-stats.ts            # actual/mín./máx./habitual por rango (FR-002/003)
│   │   ├── verdict.ts                  # computeVerdict, más bajo en 90 d (R15)
│   │   ├── alerts.ts                   # decideAlert (R17)
│   │   └── verification-priority.ts    # cola de verificación (R14)
│   ├── contracts/
│   │   ├── api.ts                      # esquemas Valibot de la API
│   │   └── messages.ts                 # esquemas de mensajes de la extensión
│   └── ports.ts                        # Clock, IdGenerator
└── tests/                              # unitarias de dominio (TDD)

extension/
├── manifests/{base,chrome,firefox}.json
├── scripts/
│   ├── build.ts                        # esbuild + manifiesto por navegador
│   └── sanitize-fixture.ts             # limpia datos personales de capturas (R9)
├── src/
│   ├── adapters/mercadolibre/          # ÚNICO lugar con selectores/JSON-LD/estado embebido
│   │   ├── extract-product-page.ts
│   │   ├── url.ts  json-ld.ts  embedded-state.ts  dom-price.ts
│   ├── background/
│   │   ├── index.ts  api-client.ts  settings.ts  installation.ts
│   │   ├── observations.ts  watches.ts  watch-poller.ts  notifications.ts
│   ├── content/
│   │   ├── index.ts  page-watcher.ts   # detección de página y cambio de variante (R7)
│   │   └── panel/ mount.ts  render.ts  chart-svg.ts  styles.ts  strings.ts
│   └── ui/ onboarding.{html,ts}  options.{html,ts}
└── tests/
    ├── fixtures/mercadolibre/          # <fecha>-<caso>.html + .meta.json (saneados)
    ├── unit/  integration/  e2e/

worker/
├── wrangler.jsonc
├── migrations/0001_init.sql
├── seed/*.sql
├── src/
│   ├── index.ts                        # Hono app + scheduled()
│   ├── routes/ observations.ts  history.ts  latest.ts  telemetry.ts  admin.ts
│   ├── services/ ingest.ts  recompute.ts  trust-job.ts  retention.ts  rate-limit.ts
│   ├── adapters/ d1-repository.ts  net-origin.ts  verifier.ts
│   └── env.ts
└── tests/ integration/  integrity/

docs/
├── investigacion.md
└── arquitectura.md                     # decisiones (creado en este plan)
```

**Structure Decision**: monorepo con tres workspaces. `packages/shared` contiene dominio puro y
contratos (sin dependencias de navegador ni de Cloudflare) y es importado por `extension` y
`worker`. El adaptador de ML vive en la extensión porque solo ella lee páginas; el adaptador de D1 y
de origen de red viven en el Worker. Esta separación permite probar el dominio sin DOM ni base de
datos y localizar cualquier rotura por cambios de ML en un solo directorio con fixtures.

## Complexity Tracking

Sin violaciones de la constitución que justificar.
