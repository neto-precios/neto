# Quickstart: validar el historial de precios colaborativo

**Feature**: `001-crowd-price-history` | Guía de validación de punta a punta. Los detalles de
formato están en [contracts/](contracts/) y [data-model.md](data-model.md); aquí solo cómo
ejecutarlo y qué esperar.

## Requisitos previos

- Node.js 22 LTS y npm 10+.
- Chromium/Chrome reciente y Firefox ≥ 140 (prueba de humo; ver D30 en `docs/arquitectura.md`).
- `npx playwright install chromium` (solo para e2e).
- Para desplegar: cuenta de Cloudflare con *Workers Paid* y `npx wrangler login`.

## 1. Instalar y verificar calidad

```bash
npm install
npm run check        # formato + lint + tipos + unitarias + integración + cobertura
```

Esperado: todo en verde; cobertura ≥ 90 % en `packages/shared/src/domain` y
`extension/src/adapters`, ≥ 70 % en el resto; suite unitaria < 60 s.

## 2. Servicio local

```bash
npm run -w worker db:migrate:local     # aplica worker/migrations/*.sql a D1 local
npm run -w worker db:seed:local        # carga worker/seed/*.sql (escenarios de abajo)
npm run -w worker dev                  # wrangler dev en http://localhost:8787
```

Comprobación rápida:

```bash
curl -s "http://localhost:8787/v1/history?siteId=MLM&kind=catalog&mlId=MLM000001&variantKey=default" | jq '.points | length'
```

Esperado: `> 0` para el producto semilla con historial; `0` (y `200`) para uno inexistente.

## 3. Extensión local

```bash
API_ORIGIN=http://localhost:8787 npm run -w extension build   # dist/chrome y dist/firefox
```

- Chrome: `chrome://extensions` → modo desarrollador → "Cargar descomprimida" → `extension/dist/chrome`.
- Firefox: `npx web-ext run -s extension/dist/firefox` (y `npx web-ext lint -s extension/dist/firefox`).

## 4. Escenarios de validación

Los datos semilla definen estos productos (IDs ficticios `MLM00000N`). Los e2e de Playwright
(`npm run -w extension test:e2e`) automatizan 4.1–4.6 en Chromium sirviendo fixtures saneados en
lugar de ML real.

| # | Escenario | Pasos | Resultado esperado | Cubre |
| --- | --- | --- | --- | --- |
| 4.1 | Aviso de primer uso | Instalación nueva | Se abre onboarding; ninguna petición a `/v1/observations` hasta que el aviso se ha mostrado | US2-4, FR-010 |
| 4.2 | Historial | Abrir fixture del producto con 60 días de datos corroborados | Panel con gráfica, actual/mín./máx./habitual y primera observación en < 2 s; cambiar a 30 d recalcula mín./máx. | US1-1, US1-4, SC-001 |
| 4.3 | Estado vacío | Abrir fixture de producto sin datos | "Aún no hay historial…"; se envía 1 observación | US1-2, FR-004 |
| 4.4 | Variantes | En fixture con variantes, cambiar de variante | El panel muestra la otra variante o el estado `uncertain`; nunca datos de la variante anterior | US1-3, R7 |
| 4.5 | Contribución desactivada | Desactivar en opciones y visitar productos | Cero peticiones a `/v1/observations`; el historial sigue visible | US2-2, FR-009 |
| 4.6 | Precio incierto | Fixture con fuentes en desacuerdo | Sin observación; 1 envío a `/v1/extraction-failures`; página intacta | US2-3, FR-019, SC-007 |
| 4.7 | Descuento falso | Fixture con precio tachado nunca observado (producto semilla con 30 días) | "El precio de referencia no aparece…" + precio habitual | US3-1, FR-013 |
| 4.8 | Más bajo en 90 días | Fixture con precio actual < mínimo semilla | Indicador "precio más bajo en 90 días" | US3-2, FR-014 |
| 4.9 | Datos insuficientes | Producto semilla con 5 días de historial y descuento | Sin veredicto; "Aún no hay datos suficientes…" | US3-3, FR-015 |
| 4.10 | Aviso de bajada | Seguir producto con objetivo; insertar con el script de semilla 3 observaciones de instalaciones habilitadas por debajo del objetivo; esperar al recálculo y forzar la alarma (`npm run -w extension dev:fire-alarm`) | Exactamente 1 notificación; repetir sin cambio de precio → 0 | US4-1, US4-3, FR-017 |
| 4.11 | Sin servicio | Detener `wrangler dev` y abrir un producto | Panel "Historial no disponible ahora"; la página de ML funciona | FR-020 |

## 5. Pruebas de integridad (servicio)

```bash
npm run -w worker test -- integrity
```

Escenarios automatizados (Vitest + D1 local, reloj inyectado):

- **SC-006**: 20 instalaciones con el mismo origen de red aportan un precio alto "pasado" → mín.,
  máx. y habitual sin cambios y 0 veredictos "real".
- **FR-012e**: precio > 50 % por debajo del último corroborado con 3 instalaciones → sigue
  `unconfirmed`; con 6 → `corroborated`.
- **FR-012f**: precio de referencia con 5 instalaciones en 1 solo día → veredicto no es "real".
- **SC-008**: excluir una instalación por `/admin` → tras el siguiente recálculo, ninguna de sus
  observaciones cuenta (comprobado sobre `price_points`).
- **FR-012d**: observaciones 61–… de una instalación en una hora → `429`; tras 48 h no quedan
  `net_salts` ni `net_groups` de ese día.
- **FR-007/SC-003**: la serialización de todos los fixtures no contiene claves fuera de la lista
  blanca ni patrones de CP/región.

## 6. Prueba de humo en Firefox (manual, antes de publicar)

1. `npx web-ext run -s extension/dist/firefox` apuntando al servicio local.
2. Verificar que la onboarding detecta y solicita los permisos de host si no están concedidos.
3. Repetir 4.2, 4.3 y 4.11 a mano en una página de fixture servida localmente.

## 7. Despliegue (cuando todo lo anterior pase)

```bash
npx wrangler d1 migrations apply neto --remote -c worker/wrangler.jsonc
npx wrangler secret put ADMIN_TOKEN -c worker/wrangler.jsonc
npm run -w worker deploy
API_ORIGIN=https://<dominio-api> npm run -w extension build
```

Bloqueante antes del lanzamiento público: validar los términos de uso de ML (pregunta abierta 3)
y completar la auditoría manual de SC-002/SC-003/SC-009.

## Registro de validación

**2026-11-28** (implementación inicial, Node 22.23, Chromium de Playwright r1255):

| Sección | Resultado |
| --- | --- |
| §1 | `npm run check` en verde: 383 pruebas (suite completa en ~15 s), cobertura 87,8 % global, ≥ 90 % en `domain` y `adapters`, `web-ext lint` sin avisos |
| §2 | Migración y semilla aplicadas; `MLM000001` devuelve 60 puntos; un producto inexistente, `200` con historial vacío |
| §3 | Build de Chrome y Firefox con `API_ORIGIN=http://localhost:8787` |
| §4 | 13 e2e en verde: 4.1–4.11 (4.10 vía `__netoPollWatches`, equivalente a `dev:fire-alarm`) + SC-001 (20 cargas: panel < 200 ms, historial < 2 s) |
| §5 | 7 pruebas de integridad en verde (SC-006, FR-012d, FR-012e, FR-012f, SC-008) |
| §6 | 2026-11-28, Firefox ≥ 140 con complemento temporal, contra páginas **reales** de ML (no fixtures): historial, veredicto, estado vacío, contribución (202 y `duplicate` al recargar), variante (estado `uncertain` sin recargar, variante correcta tras recargar), seguir/dejar de seguir con y sin objetivo, lista en opciones y contribución desactivada. Encontró y se corrigieron 3 fallos: CORS en Firefox (D33), «Actual» tomado del historial en vez de la página, y el panel perdido cuando ML vuelve a renderizar su bloque |
| §7 | 2026-11-28: D1 `neto` creada (WNAM) y migraciones 0001–0002 aplicadas en remoto; `ADMIN_TOKEN` cargado como secreto; worker desplegado en `https://neto-api.neto-worker.workers.dev`. Humo: `/v1/history` 200, `/admin` 401 sin token y 404 con token, preflight CORS `moz-extension://*` 204 |

Notas: los escenarios usan los IDs de los fixtures reales (D31); "sin stock" es un fixture sintético
hasta tener una captura real (D18).
