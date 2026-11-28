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
