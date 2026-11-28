# Contrato: mensajes entre contextos de la extensión y UI en página

**Esquemas**: `packages/shared/src/contracts/messages.ts` (Valibot). Todo mensaje recibido se
valida; uno inválido se descarta y se registra (principio V).

## Contextos

| Contexto | Archivo | Responsabilidad |
| --- | --- | --- |
| Content script | `extension/src/content/index.ts` | Detectar página, extraer (adaptador), montar panel, reaccionar a cambio de variante |
| Background | `extension/src/background/index.ts` | Red (API), ajustes, ID de instalación, seguimientos, alarmas, notificaciones |
| Onboarding / Opciones | `extension/src/ui/*.html` | Aviso de primer uso, interruptor de contribución, lista de seguimientos |

## Mensajes content → background (`runtime.sendMessage`)

| `type` | Carga | Respuesta |
| --- | --- | --- |
| `history.get` | `{ product, variantKey }` | `{ ok: true, history: HistoryResponse } \| { ok: false, error: "unavailable" }` |
| `observation.submit` | `PageExtraction` con `ok: true` | `{ result: "sent" \| "duplicate" \| "skipped_disabled" \| "skipped_notice_pending" \| "rate_limited" \| "failed" }` |
| `extraction.failed` | `{ reason, pageKind }` | `{ result: "sent" \| "throttled" \| "skipped" }` |
| `settings.get` | `{}` | `Settings` sin `installationId` |
| `settings.setContribution` | `{ enabled }` | `{ ok: true }` (añadido en implementación, D23) |
| `notice.markShown` | `{}` | `{ ok: true }` |
| `watch.add` | `{ variantId, productUrl, title, attributesLabel, currency, targetPriceMinor }` | `{ ok: true } \| { ok: false, error: "limit_reached" }` |
| `watch.remove` | `{ variantId }` | `{ ok: true }` |
| `watch.get` | `{ variantId }` | `Watch \| null` |
| `watch.list` | `{}` | `Watch[]` (página de opciones; añadido en implementación, D23) |

El content script **nunca** recibe ni envía el `installationId`; lo añade el background al llamar a
`POST /v1/observations`.

## Mensajes background → UI

- `settings.changed` (difusión por `storage.onChanged`): el panel se actualiza si cambia la
  contribución.

## Contrato de UI del panel en página

Montado en un host `<div data-neto-panel>` con Shadow DOM, insertado **después** del contenedor de
precio (`.ui-pdp-price__main-container`) o, si no se encuentra, como panel flotante. Nunca modifica
ni oculta elementos de ML (FR-005). Cualquier excepción del panel se captura y deja el host vacío.

| Estado | Contenido mínimo | Requisito |
| --- | --- | --- |
| `notice` | Aviso compacto de qué se aporta + interruptor + "Entendido" | FR-010 |
| `loading` | Indicador; aparece en < 200 ms | SC-001 |
| `empty` | "Aún no hay historial; tu visita empieza a construirlo" (o "…activa la contribución…" si está desactivada) | FR-004 |
| `unconfirmed_only` | Puntos sin confirmar, sin mín./máx./veredicto | Edge case "producto poco visitado" |
| `history` | Gráfica, selector 30 d / 90 d / todo, actual, mín., máx., habitual, primera observación, leyenda de respaldo, veredicto o "más bajo en 90 días", botón Seguir | FR-002, FR-003, FR-012i, FR-013, FR-014, FR-016 |
| `unavailable` | "Historial no disponible ahora" | FR-020 |
| `uncertain` | "No pudimos leer el precio de esta variante; recarga la página" | R7 |

Textos de veredicto:

| `Verdict` | Texto |
| --- | --- |
| `real` | "Descuento real: este precio de referencia se observó en los últimos 90 días" |
| `reference_not_observed` | "El precio de referencia no aparece en el historial. Precio habitual: $X" |
| `insufficient_data` | "Aún no hay datos suficientes para valorar este descuento" |

## Manifiesto (resumen; detalle en research R18)

```text
permissions:       storage, alarms, notifications
host_permissions:  https://www.mercadolibre.com.mx/*, https://articulo.mercadolibre.com.mx/*, <API_ORIGIN>/*
content_scripts:   matches = los dos hosts de ML, run_at = document_idle
background:        Chrome → service_worker; Firefox → scripts (+ gecko.id, data_collection_permissions)
options_ui:        options.html (seguimientos + contribución)
```
