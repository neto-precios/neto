# Data Model: Historial de precios colaborativo

**Feature**: `001-crowd-price-history` | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

Convenciones:

- **Dinero**: enteros en unidades mínimas (`price_minor`, centavos para MXN) + `currency` ISO 4217.
  Nunca `float`; un precio desconocido es ausencia (`null`/no enviado), nunca `0` (principio V).
- **Tiempo**: milisegundos epoch UTC (`INTEGER`). "Día" = día UTC (`YYYY-MM-DD`).
- **IDs**: texto. Las tablas viven en D1 (SQLite) salvo las marcadas como *extensión*
  (`storage.local`).

---

## 1. Entidades del servicio (D1)

### `products`

| Campo | Tipo | Notas |
| --- | --- | --- |
| `id` | TEXT PK | `{site_id}:{kind}:{ml_id}`, p. ej. `MLM:catalog:MLM123456` |
| `site_id` | TEXT | `MLM` en v1 |
| `kind` | TEXT | `catalog` \| `item` \| `user_product` |
| `ml_id` | TEXT | ID normalizado sin guion |
| `linked_item_id` | TEXT NULL | `item_id` visto junto a un catálogo (para unificar en el futuro) |
| `linked_catalog_id` | TEXT NULL | `catalog_product_id` visto en una publicación |
| `canonical_title` | TEXT NULL | Título más frecuente entre observaciones corroboradas (R13) |
| `known_seller_id` | TEXT NULL | Solo `kind = item` (R13) |
| `created_at` | INTEGER | |

Validación: `kind` en el enumerado; `ml_id` cumple `^ML[A-Z]U?\d+$`.

### `variants`

| Campo | Tipo | Notas |
| --- | --- | --- |
| `id` | TEXT PK | `{product_id}:{variant_key}` |
| `product_id` | TEXT FK → products | |
| `variant_key` | TEXT | `variation_id`, ID de catálogo hijo o `default` (R6) |
| `attributes_json` | TEXT NULL | `{"Color":"Azul"}` tal como lo muestra la página; solo para mostrar |
| `last_corroborated_price_minor` | INTEGER NULL | Para FR-012e |
| `last_corroborated_at` | INTEGER NULL | |
| `dirty_since` | INTEGER NULL | Desde cuándo recalcular; `NULL` = al día (R10) |
| `version` | INTEGER | Se incrementa en cada recálculo; parte de la clave de caché (R16) |

### `installations`

| Campo | Tipo | Notas |
| --- | --- | --- |
| `id` | TEXT PK | UUID v4 generado en la extensión |
| `created_at` | INTEGER | Primera observación recibida |
| `active_days` | INTEGER | Días UTC distintos con observaciones |
| `matches` | INTEGER | R11 |
| `discrepancies` | INTEGER | R11 |
| `trust_score` | INTEGER | `matches − 3 × discrepancies` |
| `eligible` | INTEGER (0/1) | Habilitada para corroborar (R11) |
| `status` | TEXT | `active` \| `excluded` |
| `excluded_at` | INTEGER NULL | |
| `excluded_reason` | TEXT NULL | Texto libre del equipo |
| `trust_updated_at` | INTEGER | |

Reglas: `eligible = age ≥ 72 h ∧ active_days ≥ 2 ∧ trust_score ≥ 0 ∧ status = active`.

### `observations`

Datos originales; **nunca se borran ni se editan** salvo `status`/`status_reason` (derivados) y la
anonimización por retención.

| Campo | Tipo | Notas |
| --- | --- | --- |
| `id` | TEXT PK | ULID generado por el servidor |
| `variant_id` | TEXT FK → variants | |
| `installation_id` | TEXT NULL FK | `NULL` tras 180 días (R9) |
| `net_group` | TEXT NULL | Grupo de red aleatorio del día (R12); `NULL` tras 180 días |
| `observed_at` | INTEGER | Hora de **recepción** en el servidor (R12) |
| `client_observed_at` | INTEGER | Solo para controlar desfase |
| `price_minor` | INTEGER | > 0 |
| `currency` | TEXT | Debe coincidir con la moneda del sitio |
| `title` | TEXT | Contexto (FR-012g), ≤ 300 caracteres |
| `seller_id` | TEXT NULL | |
| `advertised_previous_minor` | INTEGER NULL | Precio anterior anunciado (> `price_minor`) |
| `discount_label` | TEXT NULL | Texto tal cual, p. ej. `28% OFF` |
| `availability` | TEXT | `in_stock` \| `unknown` (sin stock/pausada no se envían) |
| `parser_version` | TEXT | |
| `extension_version` | TEXT | |
| `status` | TEXT | `unconfirmed` \| `corroborated` \| `verified` \| `discarded` |
| `status_reason` | TEXT NULL | `context_mismatch` \| `verification_contradicted` \| `installation_excluded` |
| `independent_count` | INTEGER | Recuento del último recálculo (R10) |
| `evaluated_at` | INTEGER NULL | |

Índices: `(variant_id, observed_at)`, `(installation_id, observed_at)`,
`(net_group, observed_at)`, `(observed_at)` para retención.

**Transiciones de estado** (recalculadas, no secuenciales; el estado es función de los datos
actuales):

```text
                     ┌─────────────── contexto contradictorio / instalación excluida /
                     │                verificación contradice ──────────────► discarded
 (ingesta) ──► unconfirmed ──(≥3 indep., o ≥6 si |Δ|>50 %)──► corroborated
                     │                         │
                     └──────(verificación confirma ±1 %, ±12 h)──────────────► verified
```

- Un recálculo puede devolver una observación de `corroborated` a `unconfirmed` (p. ej., si se
  excluye una instalación que contaba). `discarded` también es reversible si se revierte la
  exclusión.
- Prioridad: `discarded` > `verified` > `corroborated` > `unconfirmed`.

### `verifications`

| Campo | Tipo | Notas |
| --- | --- | --- |
| `id` | TEXT PK | |
| `variant_id` | TEXT FK | |
| `price_minor` | INTEGER | |
| `currency` | TEXT | |
| `checked_at` | INTEGER | Momento de la comprobación |
| `result` | TEXT | `confirmed` \| `contradicted` |
| `method` | TEXT | `manual` en v1; `api` reservado (R14) |
| `note` | TEXT NULL | |

Efecto: confirma (→ `verified`) o contradice (→ `discarded`) las observaciones de la variante a
±12 h de `checked_at`, con precio a ±1 % (confirmación) o fuera de ±1 % (contradicción).

### `price_points` (derivada)

Regenerada por variante en cada recálculo; es lo único que lee el endpoint de historial.

| Campo | Tipo | Notas |
| --- | --- | --- |
| `variant_id` | TEXT | PK compuesta |
| `day` | TEXT | PK compuesta, `YYYY-MM-DD` |
| `price_minor` | INTEGER | PK compuesta; representante del grupo ±1 % (mediana) |
| `currency` | TEXT | PK compuesta |
| `support` | TEXT | PK compuesta: `unconfirmed` \| `corroborated` \| `verified` |
| `independent_installations` | INTEGER | Máx. recuento independiente del día para ese nivel |
| `first_seen_at` / `last_seen_at` | INTEGER | |

Las observaciones `discarded` no generan puntos.

### `net_salts` y `net_groups` (efímeras, ≤ 48 h)

| Tabla | Campos | Notas |
| --- | --- | --- |
| `net_salts` | `day` PK, `salt` (32 bytes aleatorios), `created_at` | Se borra a las 48 h |
| `net_groups` | `net_hash` PK, `day`, `net_group` (aleatorio), `created_at` | Se borra a las 48 h |

### `extraction_failures` (agregada)

| Campo | Tipo |
| --- | --- |
| `day`, `site_id`, `page_kind`, `reason`, `parser_version`, `extension_version` | PK compuesta |
| `count` | INTEGER |

---

## 2. Entidades de la extensión (`storage.local`)

Validadas con Valibot al leer (los datos guardados por una versión anterior pueden tener otra
forma).

### `Settings`

| Campo | Tipo | Notas |
| --- | --- | --- |
| `contributionEnabled` | boolean | `true` por defecto (FR-010) |
| `noticeShownAt` | number \| null | Ninguna observación se envía mientras sea `null` (R19) |
| `installationId` | string (UUID) | Generado en la primera ejecución |
| `schemaVersion` | number | Migración de almacenamiento |

### `Watch` (Seguimiento)

| Campo | Tipo | Notas |
| --- | --- | --- |
| `variantId` | string | Igual que `variants.id` del servicio |
| `productUrl` | string | Enlace de la notificación |
| `title` | string | |
| `attributesLabel` | string \| null | "Azul, 128 GB" |
| `currency` | string | |
| `targetPriceMinor` | number \| null | Opcional (FR-016) |
| `lastKnownPriceMinor` | number \| null | Último corroborado/verificado conocido (FR-018) |
| `lastKnownAt` | number \| null | |
| `lastNotifiedPriceMinor` | number \| null | Evita repetir aviso (FR-017) |
| `createdAt` | number | |

Límite: 200 seguimientos (sondeo en lotes de 50).

---

## 3. Objetos de dominio (en memoria, `packages/shared/src/domain`)

| Objeto | Forma | Uso |
| --- | --- | --- |
| `Money` | `{ minor: number; currency: string }` | Comparaciones con tolerancia ±1 % (`withinTolerance`) |
| `PageExtraction` | `{ ok: true; product; variant; price: Money; context } \| { ok: false; reason: ExtractionFailureReason }` | Salida del adaptador de ML ([contrato](contracts/page-extraction.md)) |
| `ObservationForEvaluation` | id, installationId, netGroup, observedAt, price, eligible, excluded, contextOk | Entrada de `evaluateObservation` (R10) |
| `PriceLevel` | `{ price: Money; support; independentInstallations; distinctDays; lastSeenAt }` | Niveles de 90 días para veredictos (R15) |
| `HistoryStats` | `{ current; min; max; usual; firstObservedAt } ` (campos opcionales si no hay datos corroborados) | Panel y FR-002/FR-003 |
| `Verdict` | `real` \| `reference_not_observed` \| `insufficient_data` (+ `usualPrice` opcional) | FR-013 |
| `AlertDecision` | `{ notify: false } \| { notify: true; price: Money }` | FR-017 |
| `VerificationPriority` | `{ observationId; score; reasons[] }` | Cola de R14 |

---

## 4. Relaciones

```text
products 1───* variants 1───* observations *───1 installations
                    │  1───* verifications
                    └──1───* price_points (derivada de observations + verifications)
net_salts 1───* net_groups ···(net_group copiado en)··· observations

[extensión] Settings (1)   Watch * ──(variantId)──► variants (servicio, por valor)
```
