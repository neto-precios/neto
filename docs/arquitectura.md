# Neto — Arquitectura

> Decisiones de diseño. Los hallazgos sin decisión viven en [`investigacion.md`](investigacion.md).
> Detalle y alternativas de cada decisión en
> [`specs/001-crowd-price-history/research.md`](../specs/001-crowd-price-history/research.md)
> (citado como R*n*).

## Componentes

```text
┌────────────────── Navegador (Chrome / Firefox, MV3) ──────────────────┐
│ Página de producto ML                                                  │
│   └─ content script ── adaptador ML (único que lee DOM/JSON-LD/estado) │
│        └─ panel en Shadow DOM (historial, veredicto, seguir)           │
│ background ── API client, ajustes, ID de instalación, seguimientos,    │
│               alarmas (sondeo horario), notificaciones                 │
└──────────────────────────────┬─────────────────────────────────────────┘
                               │ HTTPS JSON (esquemas Valibot compartidos)
┌──────────────────────────────▼─────────────────────────────────────────┐
│ Cloudflare Worker (Hono)                                               │
│   ingesta → D1 (observaciones originales) → recálculo por cron (1 min) │
│   → price_points → GET /v1/history (caché 60 s en el borde)            │
│   trabajos: confianza (1 h), purga de sales de red (48 h), retención   │
└────────────────────────────────────────────────────────────────────────┘
packages/shared: dominio puro (corroboración, confianza, estadísticos,
veredicto, avisos) + contratos, usado por extensión y Worker.
```

## Decisiones

| #   | Decisión                                                                                                    | Fecha      | Ref. |
| --- | ----------------------------------------------------------------------------------------------------------- | ---------- | ---- |
| D1  | TypeScript estricto en todo el proyecto; monorepo con npm workspaces                                        | 2026-11-27 | R1   |
| D2  | Servicio en Cloudflare Workers (Paid) + Hono + D1 + Cron Triggers                                           | 2026-11-27 | R2   |
| D3  | Extensión MV3 sin framework de UI; panel en Shadow DOM; gráfica SVG propia; build con esbuild               | 2026-11-27 | R3   |
| D4  | Biome, `tsc --strict`, Vitest (+ pool de Workers), Playwright, web-ext; `npm run check` único               | 2026-11-27 | R4   |
| D5  | Validación en límites con Valibot, esquemas compartidos y cerrados                                          | 2026-11-27 | R5   |
| D6  | Precio cierto = ≥ 2 fuentes coincidentes; ante duda no se registra                                          | 2026-11-27 | R8   |
| D7  | Observaciones con lista blanca de campos; ID de instalación solo en la escritura; vínculo retenido 180 días | 2026-11-27 | R9   |
| D8  | Estados de observación recalculados de forma determinista desde datos originales                            | 2026-11-27 | R10  |
| D9  | Independencia por `net_group` diario aleatorio; sales destruidas a las 48 h                                 | 2026-11-27 | R12  |
| D10 | Confianza: elegible tras 72 h y 2 días de actividad sin discrepancias netas                                 | 2026-11-27 | R11  |
| D11 | Verificación manual en v1; automática detrás de `Verifier` hasta resolver acceso a la API                   | 2026-11-27 | R14  |
| D12 | Veredicto calculado en la extensión con niveles de 90 días enviados por el servicio                         | 2026-11-27 | R15  |
| D13 | Seguimientos locales + sondeo horario sin ID de instalación                                                 | 2026-11-27 | R17  |
| D14 | Permisos: `storage`, `alarms`, `notifications` + hosts de ML y API                                          | 2026-11-27 | R18  |

## Decisiones tomadas durante la implementación (feature 001)

| # | Decisión | Fecha | Motivo |
| --- | --- | --- | --- |
| D15 | Al elegir variante, ML cambia la URL sin recargar y deja obsoletos JSON-LD y estado embebido: la extracción exige que URL, JSON-LD, IDs embebidos y selección del DOM coincidan; si no, `variant_ambiguous` y el panel pide recargar | 2026-11-28 | Respuesta a la pregunta abierta 1, verificada al capturar fixtures (`docs/investigacion.md` §3.5). Confirma R7 |
| D16 | En catálogo, el producto es `history.parent_product_id` y la variante el ID hijo de la URL; en publicación, la variante es `variation_id` (existe aunque no haya selectores); en `/up/`, `default` | 2026-11-28 | Estructura observada en los fixtures; coincide con el ejemplo del contrato de la API |
| D17 | Fixtures saneados por **lista blanca** (solo las ramas del estado embebido, del JSON-LD y del DOM que lee el adaptador) | 2026-11-28 | Las capturas con sesión incluyen nombre, correo, `user_id`, CP, ciudad, `address_id`, `csrfToken` y `d2id`; borrar por lista negra no es fiable en 300 KB de estado |
| D18 | Fixture "sin stock" sintético (derivado de una publicación real) | 2026-11-28 | No se encontró una página real sin stock durante la captura. **Pendiente**: sustituirlo por una captura real |
| D19 | Vitest 4 con `test.projects` (sustituye a `vitest.workspace.ts`), cobertura con **istanbul** y `@cloudflare/vitest-plugin` | 2026-11-27 | `vitest.workspace.ts` desaparece en Vitest 4; v8 no funciona con el pool de Workers; `vitest-pool-workers` está deprecado en favor de `vitest-plugin` |
| D20 | Añadir dependencias con `npx npm@11 install`; `npm ci` (CI) funciona con npm 10 | 2026-11-27 | npm 10.9 falla al resolver peers (`Cannot read properties of null (reading 'edgesOut')`) |
| D21 | Shadow DOM **abierto** | 2026-11-28 | Mismo aislamiento de estilos; el panel solo muestra datos públicos y así es accesible para tecnologías de apoyo y e2e |
| D22 | El panel se vuelve a montar si ML re-renderiza el bloque que lo contenía, y el observador del precio se reengancha al contenedor nuevo | 2026-11-28 | Fallo encontrado por el e2e 4.4 |
| D23 | Mensajes añadidos al contrato: `settings.setContribution`, `watch.list`; `extraction.failed` puede responder `skipped` | 2026-11-28 | El interruptor del panel/opciones y la lista de opciones necesitan escribir/leer sin tocar el almacenamiento directamente |
| D24 | Con fallos de extracción distintos de `variant_ambiguous` el panel no se monta | 2026-11-28 | Sin identidad de producto no hay historial que mostrar; la página queda intacta (FR-005) |
| D25 | La telemetría tampoco se envía con la contribución desactivada ni antes del aviso | 2026-11-28 | Coherencia con FR-009/FR-010: "desactivar" significa que no sale nada |
| D26 | Límite de telemetría por red en memoria del isolate (aproximado) | 2026-11-28 | Evita guardar nada que identifique la red; la extensión ya limita a 1 envío por motivo y hora |
| D27 | Verificación `confirmed` a precio P: observaciones fuera de ±1 % de P en ±12 h se descartan; `contradicted` a precio P: se descartan las que están a ±1 % de P | 2026-11-28 | Concreta "confirma o contradice" del modelo de datos |
| D28 | Niveles de 90 días: mejor respaldo del grupo; días e instalaciones se cuentan solo con los puntos de ese respaldo | 2026-11-28 | Que puntos sin confirmar no conviertan un día corroborado en "≥ 2 días" (FR-012f) |
| D29 | Medianas "inferiores" (habitual, representante de grupo) | 2026-11-28 | Con número par de valores se devuelve un precio realmente observado |
| D30 | Firefox ≥ 140 (antes 128) y `data_collection_permissions.required = [websiteContent, browsingActivity]` | 2026-11-28 | `data_collection_permissions` existe desde Firefox 140 (ESR actual); se envía qué productos se visitan, no solo su contenido. **Pendiente**: confirmar en la revisión de AMO, en especial con el modelo opt-out (FR-010) |
| D31 | Semillas locales con los IDs de los fixtures reales (además de `MLM000001`) | 2026-11-28 | Los e2e sirven los fixtures reales; los IDs ficticios del quickstart no aparecerían en ninguna página |
| D32 | Formato de dinero y fechas propio (sin `Intl`) | 2026-11-28 | La salida de `Intl` cambia entre versiones de ICU (p. ej. "sep" frente a "sept") |
| D33 | `ALLOWED_ORIGINS` acepta comodines por esquema; por defecto `moz-extension://*` | 2026-11-28 | Firefox aplica CORS al background aunque haya permiso de host y asigna un `moz-extension://<uuid>` distinto por instalación, así que no se puede enumerar (Chrome sí lo omite). La API es pública, anónima y sin cookies; los límites son por instalación y red. Encontrado en la prueba de humo manual (quickstart §6). En producción se añade `chrome-extension://<id>` |

## Revisión del principio I (2026-11-28)

Ninguna función supera 3 niveles de anidamiento; Biome limita además la complejidad cognitiva a 15 y
`tsc --noUnusedLocals --noUnusedParameters` no detecta código muerto. Superan ~50 líneas solo estas
fábricas, que hacen de módulo con estado: agrupan funciones internas de menos de 50 líneas que
comparten dependencias inyectadas:

| Fábrica | Líneas | Por qué se mantiene así |
| --- | --- | --- |
| `extension/src/content/controller.ts` › `createContentController` | ~117 | Estado de la página (generación, seguimiento, última observación enviada) compartido por `refresh` y `handleAction` |
| `extension/src/content/panel/render.ts` › `createPanelView` | ~92 | Estado del rango elegido; los bloques sin estado viven en `sections.ts` |
| `extension/src/background/api-client.ts` › `createApiClient` | ~88 | `fetch` y origen inyectados, compartidos por las cuatro operaciones |
| `extension/src/background/observations.ts` › `createObservationHandlers` | ~64 | Dos manejadores que comparten ajustes, API y reloj |
| `extension/src/background/watches.ts` › `createWatchStore` | ~56 | Lectura validada compartida por las operaciones del almacén |
