# Contrato: API del servicio común (v1)

**Base**: `https://<API_ORIGIN>/v1` | **Formato**: JSON UTF-8 | **Esquemas**: Valibot en
`packages/shared/src/contracts/api.ts` (fuente de verdad; este documento los describe).

Reglas generales:

- Todos los objetos de petición son **cerrados**: una clave no declarada → `400`.
- Dinero: `{ "minor": <entero > 0>, "currency": "MXN" }`.
- Errores: `{ "error": { "code": "<código>", "message": "<texto>" } }`.
- Las lecturas **no** llevan ID de instalación (R9).
- CORS: solo el origen de la extensión (`chrome-extension://<id>`, `moz-extension://<uuid>`); las
  peticiones salen del background.

---

## `POST /v1/observations` — aportar una observación (FR-006, FR-011, FR-012d)

Petición:

```json
{
  "installationId": "7d3c…-uuid-v4",
  "clientObservedAt": 1795000000000,
  "product": {
    "siteId": "MLM",
    "kind": "catalog",
    "mlId": "MLM123456",
    "linkedItemId": "MLM987654321",
    "linkedCatalogId": null
  },
  "variant": { "key": "MLM123457", "attributes": { "Color": "Azul" } },
  "price": { "minor": 459900, "currency": "MXN" },
  "context": {
    "title": "Celular X 128 GB Azul",
    "sellerId": "123456",
    "advertisedPrevious": { "minor": 639900, "currency": "MXN" },
    "discountLabel": "28% OFF",
    "availability": "in_stock"
  },
  "parserVersion": "1.0.0",
  "extensionVersion": "0.1.0"
}
```

Validación: `kind` ∈ {`catalog`,`item`,`user_product`}; `price.currency` = moneda del sitio;
`advertisedPrevious.minor > price.minor` si existe; `availability` ∈ {`in_stock`,`unknown`};
`|clientObservedAt − ahora| ≤ 10 min`; `title` 1–300 caracteres.

Respuestas:

| Código | Cuerpo | Cuándo |
| --- | --- | --- |
| `202` | `{ "result": "accepted", "observationId": "01J…" }` | Insertada como `unconfirmed`; variante marcada para recálculo |
| `200` | `{ "result": "duplicate" }` | Misma instalación + variante + precio en 6 h |
| `400` | error `invalid_request` | Esquema o reglas de validación |
| `429` | error `rate_limited` + cabecera `Retry-After` | Límite por instalación o por red (R12) |

---

## `GET /v1/history` — historial de una variante (FR-002, FR-003, FR-012i, FR-013)

Query: `siteId`, `kind`, `mlId`, `variantKey` (obligatorios).

`200`:

```json
{
  "variantId": "MLM:catalog:MLM123456:MLM123457",
  "currency": "MXN",
  "firstObservedAt": 1790000000000,
  "points": [
    { "day": "2026-10-01", "price": { "minor": 499900, "currency": "MXN" },
      "support": "corroborated", "independentInstallations": 4,
      "firstSeenAt": 1790000000000, "lastSeenAt": 1790030000000 }
  ],
  "levels90d": [
    { "price": { "minor": 639900, "currency": "MXN" }, "support": "corroborated",
      "independentInstallations": 7, "distinctDays": 3, "lastSeenAt": 1793000000000 }
  ],
  "lastCorroborated": { "price": { "minor": 459900, "currency": "MXN" }, "at": 1795000000000 },
  "generatedAt": 1795000060000
}
```

- Variante sin datos: `200` con `points: []`, `levels90d: []`, `firstObservedAt: null`,
  `lastCorroborated: null` (estado vacío, FR-004). Nunca `404` por falta de historial.
- `points` incluye todos los días (el rango se aplica en la extensión, FR-003); `support` permite
  distinguir puntos sin confirmar, corroborados y verificados (FR-012i).
- Caché en el borde 60 s (`Cache-Control: public, max-age=60`), clave con `variants.version`.

---

## `POST /v1/variants/latest` — últimos precios de seguimientos (FR-017, FR-018)

Petición: `{ "variantIds": ["MLM:catalog:MLM123456:MLM123457", …] }` (1–50).

`200`:

```json
{
  "variants": [
    { "variantId": "MLM:catalog:MLM123456:MLM123457",
      "latest": { "price": { "minor": 449900, "currency": "MXN" }, "at": 1795100000000, "support": "corroborated" },
      "previous": { "price": { "minor": 459900, "currency": "MXN" }, "at": 1795000000000 } }
  ]
}
```

Solo precios `corroborated`/`verified`. Variante desconocida o sin datos: `latest: null`.

---

## `POST /v1/extraction-failures` — telemetría anónima (FR-019)

Petición: `{ "siteId": "MLM", "pageKind": "catalog", "reason": "price_sources_disagree",
"parserVersion": "1.0.0", "extensionVersion": "0.1.0" }`. `reason` ∈ el enumerado de
[page-extraction.md](page-extraction.md). Respuesta `204`. Limitado por red.

---

## Administración (`/admin/*`) — solo equipo

Autenticación: `Authorization: Bearer <ADMIN_TOKEN>` (secreto de Wrangler). Sin CORS.

| Endpoint | Cuerpo | Efecto |
| --- | --- | --- |
| `POST /admin/installations/:id/exclude` | `{ "reason": "…" }` | `status = excluded`; marca sucias todas las variantes afectadas desde su primera observación (FR-012c, SC-008) |
| `POST /admin/installations/:id/restore` | `{}` | Revierte la exclusión y recalcula |
| `POST /admin/verifications` | `{ "variantId", "price", "checkedAt", "result", "note" }` | Registra verificación manual (R14) y marca la variante sucia |
| `GET /admin/verification-queue?limit=50` | — | Observaciones priorizadas para verificar (R14) |
| `GET /admin/extraction-failures?days=7` | — | Contadores agregados |

---

## Trabajos programados (Cron Triggers)

| Frecuencia | Trabajo |
| --- | --- |
| cada minuto | Recalcular variantes con `dirty_since` (R10), regenerar `price_points`, incrementar `version` |
| cada hora | Recalcular confianza de instalaciones (R11); marcar sucias las variantes de instalaciones cuyo `eligible` cambió |
| cada hora | Borrar `net_salts`/`net_groups` > 48 h (R12) |
| diario | Retención: anonimizar observaciones > 180 días; borrar observaciones > 400 días (R9, R16) |
