# Research: Historial de precios colaborativo para Mercado Libre

**Feature**: `001-crowd-price-history` | **Fecha**: 2026-11-27 | **Plan**: [plan.md](plan.md)

Resuelve las incógnitas del *Technical Context* del plan. Cada entrada sigue el formato
Decisión / Motivo / Alternativas. Los hallazgos de base están en
[`docs/investigacion.md`](../../docs/investigacion.md) (citado como "inv. §x").

---

## R1. Stack general y lenguaje

- **Decisión**: TypeScript 5.x en modo `strict` en todo el proyecto (extensión, servicio y lógica de
  dominio compartida), organizado como monorepo con *npm workspaces*.
- **Motivo**: un único lenguaje permite compartir la lógica de dominio (corroboración, estadísticos,
  veredictos, avisos) entre la extensión y el servicio sin duplicarla, y que las reglas de FR-012…
  FR-017 tengan una sola implementación con una sola suite de pruebas. npm workspaces es nativo de
  Node (principio IV: sin pnpm/turbo).
- **Alternativas**: JavaScript sin tipos (viola "Tipos estrictos" de la constitución); Rust/Go en el
  servicio (dos lenguajes, dominio duplicado).

## R2. Plataforma del servicio común

- **Decisión**: **Cloudflare Workers** (plan *Workers Paid*) con **Hono** como router, **D1**
  (SQLite) como almacenamiento y **Cron Triggers** para los trabajos periódicos. Elegido por el
  usuario el 2026-11-27.
- **Motivo**: nada que operar, coste inicial casi nulo, despliegue en el borde (ayuda a SC-001) y un
  solo lenguaje. El plan *Paid* (5 USD/mes) es necesario porque el plan gratuito limita el CPU a
  10 ms por invocación, insuficiente para los recálculos de FR-012c; *Paid* da 30 s por defecto.
  D1 serializa las escrituras de una base, lo que simplifica la corroboración (sin carreras).
- **Alternativas**: Node + PostgreSQL en contenedor (portátil, pero hay que operar el servidor);
  Supabase (añade Deno como segundo runtime y otro proveedor).
- **Riesgos**: límite de 10 GB por base D1 (ver R16, retención); dialecto SQLite (sin
  `DISTINCT ON`; se usan funciones de ventana, disponibles en D1).

## R3. Herramientas de la extensión (build, UI, gráfica)

- **Decisión**:
  - Build con **esbuild** y un script propio (`extension/scripts/build.ts`) que genera un bundle
    IIFE por punto de entrada y escribe un `manifest.json` por navegador a partir de
    `manifests/base.json` + `chrome.json`/`firefox.json`.
  - UI del panel en **TypeScript sin framework**, montada en un **Shadow DOM** propio y con estilos
    encapsulados.
  - Gráfica en **SVG generado a mano** (gráfica escalonada, ~150 líneas), sin librería.
  - Textos solo en español (`strings.ts`); sin `chrome.i18n` en v1.
- **Motivo**: principio IV. El panel tiene una sola vista con pocos estados (cargando, vacío, sin
  confirmar, historial, no disponible); un framework o una librería de gráficas añadiría más código
  que el que sustituye. El Shadow DOM aísla estilos en ambos sentidos y cumple FR-005 (no tocar los
  elementos de ML). Keepa usa una UI remota en iframe (inv. §1.2); se descarta porque cargar código
  remoto es justo la superficie de riesgo señalada en inv. §1.10.
- **Alternativas**: WXT o Plasmo (resuelven manifiestos multinavegador y recarga en caliente, pero
  traen decenas de dependencias transitivas y convenciones propias); Vite (válido, pero esbuild
  basta); Preact + uPlot (~15 KB, se reconsiderará si la UI crece al tercer caso real).

## R4. Calidad: formato, lint, tipos, pruebas, cobertura

- **Decisión**:
  - **Biome** para formato y lint (una sola dependencia, configuración en `biome.json`).
  - `tsc --noEmit` con `strict: true`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
  - **Vitest** para unitarias e integración, con `@vitest/coverage-v8` y umbrales por carpeta:
    `packages/shared/src/domain/**` y `extension/src/adapters/**` ≥ 90 %, resto ≥ 70 %.
  - Pruebas del Worker con **`@cloudflare/vitest-pool-workers`** (D1 local real vía Miniflare).
  - Parseo de fixtures HTML en pruebas con **happy-dom** (entorno de Vitest).
  - **Playwright** (Chromium) para los pocos e2e: carga la extensión desempaquetada y sirve los
    fixtures de ML con `page.route`.
  - **web-ext** para `lint` y empaquetado de Firefox, y para la prueba de humo manual en Firefox.
  - Un único comando `npm run check` = format check + lint + typecheck + unitarias + integración +
    cobertura; CI (GitHub Actions) ejecuta el mismo comando y, aparte, los e2e.
- **Motivo**: cumple "Estándares de calidad" de la constitución con el mínimo de herramientas. Biome
  sustituye a ESLint + Prettier + plugins.
- **Alternativas**: ESLint + Prettier (más dependencias y configuración); Jest (más lento, peor
  soporte ESM); jsdom (más pesado que happy-dom; se cambiará si happy-dom no parsea algún fixture).
- **Pendiente de gobernanza**: la constitución pide revisarla al decidir el stack para fijar
  herramientas y umbrales; queda como enmienda PATCH/MINOR posterior a este plan.

## R5. Validación de datos en los límites

- **Decisión**: esquemas **Valibot** en `packages/shared/src/contracts/`, usados por el Worker
  (validador de Hono) y por la extensión (respuestas de red y mensajes entre contextos). Los tipos TS
  se derivan de los esquemas (`InferOutput`).
- **Motivo**: principio I exige forma validada en los límites; Valibot es modular (~1–3 KB en el
  bundle de la extensión) frente a Zod (~13 KB+).
- **Alternativas**: Zod (más popular, más pesado); validación manual (repetitiva y propensa a
  huecos).

## R6. Identificación de producto y variante

- **Decisión**:
  - Clave de producto: `site_id` + `kind` (`catalog` | `item` | `user_product`) + `ml_id`
    normalizado sin guion (`MLM123…`, `MLMU123…`). Publicación y catálogo son productos distintos
    (Assumption de la spec); se guardan ambos IDs cuando la página los expone para unificarlos más
    adelante.
  - Clave de variante: `variation_id` del estado embebido si existe; si no, el ID de catálogo hijo
    (`catalog_product_id` ≠ `parent_product_id`); si no hay variantes, `"default"`.
  - Fuentes por prioridad: URL (tipo y ID), estado embebido `__NORDIC_RENDERING_CTX__`, JSON-LD
    `Product.sku/productID` (inv. §3.5).
- **Motivo**: son los identificadores observados en las tres muestras de inv. §3.5. La regla
  "ID hijo de catálogo como variante" sale de que el catálogo expone `parent_product_id`.
- **Por verificar al capturar fixtures** (pregunta abierta 1): si la URL cambia al elegir variante.
  El diseño no depende de la respuesta (ver R7). Si los fixtures contradicen la regla de variante, se
  corrige primero el fixture y la prueba (principio III).

## R7. Detección de cambio de variante (FR-001, US1-3)

- **Decisión**: el content script vuelve a extraer cuando (a) cambia `location.href` (comprobación
  en `popstate` y cada 500 ms mientras la pestaña está visible) o (b) un `MutationObserver` limitado
  al contenedor del precio detecta cambios. La nueva extracción solo se acepta si las fuentes que
  identifican la variante coinciden entre sí; si el estado embebido quedó obsoleto y no coincide con
  la URL o el DOM, la extracción es **incierta**: no se registra observación (FR-019) y el panel
  pide recargar para ver la variante.
- **Motivo**: no se reemplazan funciones internas de ML (lo que hace Keepa con `selectionHook.js`,
  frágil y con un defecto real, inv. §1.4 y §1.10). Ante la duda, no se registra nada.
- **Alternativas**: inyectar un script en el contexto de la página para interceptar el estado de ML
  (frágil y más invasivo); Navigation API (solo Chromium).

## R8. Lectura del precio "con certeza" (FR-006, FR-019, SC-002, SC-007)

- **Decisión**: un precio es cierto si y solo si:
  1. al menos **dos fuentes independientes coinciden exactamente** en el precio de contado (JSON-LD
     `offers.price`, estado embebido `price`, DOM `.ui-pdp-price__second-line` / microdatos);
  2. la moneda se conoce y coincide con la del sitio (`MXN` en MLM);
  3. producto y variante están resueltos sin contradicción (R7);
  4. la disponibilidad no es "sin stock" ni "pausada".
  Si falla cualquier condición, el adaptador devuelve `{ ok: false, reason }` con un código de
  motivo enumerado, que se reporta de forma anónima (FR-019).
- **Motivo**: en inv. §3.5 las tres fuentes coincidieron; exigir dos protege frente a un cambio de
  diseño que rompa una sola (SC-007) y frente a leer un precio en cuotas o tachado por error.
- **Precio de contado**: se toma el precio principal; se ignoran cuotas, cupones, envío y precios
  de suscripción. El precio anterior anunciado se toma de `original_price` o del DOM tachado y va
  solo como contexto.
- **Riesgo abierto** (pregunta 1): el precio podría variar según el usuario (`loyalty_level`).
  Mitigación: la corroboración entre instalaciones independientes (R10) descarta en la práctica
  precios personales, que no coinciden entre personas distintas.

## R9. Privacidad de las observaciones (FR-007, SC-003)

- **Decisión**:
  - El adaptador lee **solo una lista blanca de campos** (IDs, precio, moneda, título, vendedor,
    precio anterior, disponibilidad). Nunca lee `offers.shippingDetails` (región y CP del visitante),
    `loyalty_level`, nombre de usuario ni cookies.
  - El esquema de la API es **cerrado** (`strictObject`): un campo no declarado hace fallar la
    validación en la extensión y en el servidor.
  - El identificador de instalación es un UUID v4 aleatorio (`crypto.randomUUID`) sin relación con
    ninguna cuenta. Solo se envía en `POST /v1/observations`; las lecturas (historial, últimos
    precios, telemetría) **no** lo llevan, para no vincular intereses (productos seguidos) a la
    instalación.
  - El origen de red no se guarda en claro (R12).
  - **Retención del vínculo** instalación↔observación: 180 días; después se anula
    `installation_id` y `net_group` en las observaciones antiguas, cuyo estado queda congelado.
- **Motivo**: el conjunto de productos vistos por una instalación es en sí un rastro de navegación
  dentro de ML; se conserva solo el tiempo necesario para FR-012b/c.
- **Prueba**: prueba de contrato que serializa observaciones a partir de todos los fixtures y
  falla si aparece un CP, región, `loyalty_level` o cualquier clave fuera de la lista blanca
  (cubre SC-003 de forma automática; la auditoría manual de 1.000 observaciones sigue siendo previa
  al lanzamiento).
- **Fixtures**: se capturan con sesión iniciada (inv. §3.5), por lo que contienen datos personales.
  Un script `extension/scripts/sanitize-fixture.ts` los limpia (CP, región, nombre, `loyalty_level`,
  tokens) antes de versionarlos, y una prueba falla si un fixture versionado contiene patrones de
  esos datos.

## R10. Corroboración (FR-012, FR-012a, FR-012e)

- **Decisión**: los estados se **recalculan de forma determinista** a partir de los datos originales
  (observaciones, instalaciones, verificaciones) con una función pura de dominio
  `evaluateObservation`. Para una observación *o* de la variante *v*:
  - Candidatas: observaciones de *v* no descartadas, con `|t − o.t| ≤ 12 h` (ventana de 24 h
    centrada en *o*) y precio dentro de ±1 % del de *o*, de instalaciones **habilitadas** (R11).
  - Recuento independiente = `min(instalaciones distintas, net_group distintos)` entre las
    candidatas. Dos instalaciones que comparten `net_group` cuentan como una (FR-012a).
  - Umbral: 3; o **6** si el precio de *o* difiere > 50 % del último precio corroborado de *v*
    anterior a *o* (FR-012e).
  - Prioridad de estado: *descartada* (contexto contradictorio, verificación contradictoria o
    instalación excluida) > *verificada* (verificación que confirma ±1 % en ±12 h) > *corroborada*
    > *sin confirmar*.
- **Cuándo**: la ingesta solo inserta y marca la variante como sucia (`dirty_since`). Un Cron Trigger
  cada minuto recalcula las variantes sucias desde `dirty_since − 12 h`. Las observaciones con más de
  180 días no se recalculan (R9).
- **Motivo**: recalcular desde datos originales hace trivial FR-012c (excluir una instalación y
  recalcular) y mantiene la lógica en una función pura probada con TDD. El `min(…)` es una cota
  conservadora del emparejamiento instalación↔red, suficiente y mucho más simple.
- **Alternativas**: corroboración incremental en la ingesta (más rápida para el usuario, pero
  estado mutable difícil de revertir); emparejamiento bipartito exacto (complejidad sin beneficio
  medible).

## R11. Confianza por instalación (FR-012b)

- **Decisión**: un trabajo horario calcula, a partir de los estados del recálculo anterior (desfase
  intencionado que rompe la circularidad confianza↔corroboración):
  - `matches` = observaciones propias que terminaron *corroboradas* o *verificadas* con al menos
    otras 2 instalaciones;
  - `discrepancies` = observaciones propias *descartadas* + observaciones cuyo precio difiere > 1 %
    de un nivel corroborado/verificado de la misma variante en ±1 h y que nunca se corroboraron;
  - `trust_score = matches − 3 × discrepancies`;
  - **habilitada** para corroborar si: edad ≥ 72 h, actividad en ≥ 2 días distintos,
    `trust_score ≥ 0` y no excluida.
- **Motivo**: sin semilla externa, la única vía de arranque que no depende de corroboración previa
  es la antigüedad y la actividad sostenida; encarece crear instalaciones falsas útiles (hay que
  mantenerlas activas varios días) y, sumado a `net_group`, neutraliza SC-006. Los valores son
  iniciales y ajustables (Assumption de la spec).
- **Alternativas**: puntuación continua ponderada (más difícil de razonar y de probar); semilla de
  instalaciones confiables del equipo (no son independientes entre sí; puede añadirse vía
  verificación manual, R14).

## R12. Origen de red y límites de abuso (FR-012d)

- **Decisión**:
  - El Worker lee `CF-Connecting-IP`; normaliza IPv6 al prefijo /64.
  - Cada día UTC se genera una **sal aleatoria** (tabla `net_salts`) y se calcula
    `net_hash = HMAC-SHA256(sal_del_día, ip)`. La tabla `net_groups` asigna a cada `net_hash` del día
    un `net_group` aleatorio; la observación guarda solo `net_group`.
  - Sales y `net_groups` se **borran a las 48 h**: después, ni con acceso total a la base se puede
    recuperar la IP ni vincular grupos de días distintos.
  - Límites (iniciales): 60 observaciones/hora y 300/día por instalación; 300/hora y 1.500/día por
    `net_group` (redes compartidas: oficinas, CGNAT). Exceso → `429` sin guardar nada.
  - Deduplicado (FR-011): misma instalación + variante + precio en 6 h → `200 duplicate`, sin
    insertar.
  - La hora de la observación es la de **recepción en el servidor**; la hora del cliente solo se usa
    para rechazar desfases > 10 min.
- **Motivo**: FR-012d pide forma no reversible y retención mínima; una sal destruida hace el hash
  irreversible de verdad (un HMAC con secreto fijo sería reversible por fuerza bruta sobre IPv4 si
  el secreto se filtrara).
- **Alternativas**: binding de Rate Limiting de Workers (solo periodos de 10/60 s, no sirve para
  límites diarios); guardar IP truncada (reversible en parte, contradice FR-012d).

## R13. Contexto de la observación (FR-012g)

- **Decisión**: una observación se descarta (`context_mismatch`) si:
  - el título normalizado tiene similitud de Jaccard por tokens < 0,5 con el título canónico del
    producto (el más frecuente entre observaciones corroboradas); o
  - en una publicación (`kind = item`), el `seller_id` difiere del vendedor conocido (en catálogo el
    vendedor cambia legítimamente con la oferta ganadora y no se compara); o
  - declara disponibilidad "sin stock" o "pausada" con precio (la extensión no debería enviarlas).
- **Motivo**: reglas simples y explicables que detectan inyección de precios con contexto inventado.
  Mientras no hay título canónico (producto nuevo) no se descarta por título.

## R14. Verificación con Mercado Libre (FR-012h, SHOULD)

- **Decisión**: v1 incluye la **verificación manual**: un endpoint de administración registra
  verificaciones hechas por una persona del equipo que abre la página real (`method = manual`). La
  priorización de qué verificar (cambiaría un veredicto > gran diferencia con el último corroborado
  > instalación nueva) es una función pura de dominio y alimenta una cola consultable por la
  administración. La verificación automática queda detrás de una interfaz `Verifier` sin
  implementación real.
- **Motivo**: la API de ítems responde 403 sin autenticación (inv. §3.1); no se ha probado si una app
  registrada tiene acceso ni si los términos lo permiten (preguntas 2 y 3); el Worker tampoco puede
  descargar páginas de ML (muro de verificación, inv. §3.3). La verificación manual sí es viable,
  sirve para las auditorías de SC-009 y da una vía de arranque a la confianza.
- **Alternativas**: verificación automática por API (bloqueada por pregunta abierta 2); zkTLS
  (fuera de v1 por la spec; pregunta 7).

## R15. Veredicto, precio habitual y "más bajo en 90 días" (FR-013…FR-015)

- **Decisión** (función pura `computeVerdict`, ejecutada en la extensión con datos del historial):
  - Solo cuentan observaciones *corroboradas* o *verificadas* (FR-012).
  - **Datos insuficientes** si en los últimos 90 días hay < 3 puntos corroborados/verificados o
    entre el primero y el último hay < 7 días (FR-015).
  - **Descuento real** si existe en los últimos 90 días un nivel de precio a ±1 % del precio
    anterior anunciado que esté *verificado* o con **respaldo fuerte**: ≥ 5 instalaciones
    independientes en ≥ 2 días UTC distintos (FR-012f).
  - **Precio de referencia no observado** si el precio anunciado no aparece en ningún nivel (de
    ningún estado salvo descartado) de los últimos 90 días.
  - Si el precio anunciado aparece solo con respaldo débil (corroborado sin respaldo fuerte o sin
    confirmar): **datos insuficientes** (nunca se afirma "real" ni "no observado" sin base).
  - **Precio habitual** = mediana de los precios diarios corroborados/verificados (un valor por día:
    el último del día) en el rango.
  - **Más bajo en 90 días**: precio actual de la página ≤ mínimo corroborado/verificado de 90 días,
    con los mismos mínimos de datos de FR-015.
- **Motivo**: el servidor envía niveles con su respaldo (`independent_installations`,
  `distinct_days`, `verified`); el cálculo es local para recalcular al cambiar de rango sin pedir
  datos otra vez (FR-003) y comparte código con el servidor por el paquete común.

## R16. Agregados, escala y retención

- **Decisión**:
  - Tabla derivada `price_points` (una fila por variante, día, precio y estado) regenerada en cada
    recálculo de variante; el endpoint de historial lee solo de ella.
  - Respuestas de historial cacheadas en el borde (Cache API) 60 s, invalidadas por versión de
    variante (`variants.version` en la clave).
  - Observaciones originales: 400 días; `price_points` indefinidamente. Fallos de extracción
    agregados por día.
  - Escala objetivo v1: 10.000 instalaciones, hasta 50.000 observaciones/día (~15 MB/día).
- **Motivo**: lecturas baratas y rápidas (SC-001) y crecimiento dentro de 10 GB de D1 con la
  retención de 400 días (~6 GB en el peor caso de la escala objetivo).

## R17. Avisos de precio (FR-016…FR-018)

- **Decisión**: los seguimientos se guardan en `storage.local` (la spec los sitúa en el
  dispositivo). Un `chrome.alarms` cada 60 min llama a `POST /v1/variants/latest` (hasta 50
  variantes por llamada, **sin** ID de instalación) y la función pura `decideAlert` decide:
  - con objetivo: último precio corroborado/verificado ≤ objetivo y ≠ último precio avisado;
  - sin objetivo: último precio corroborado/verificado < precio corroborado anterior y ≠ último
    avisado;
  - nunca con precios sin confirmar (FR-017).
  La notificación (`notifications`) abre la URL del producto al hacer clic.
- **Motivo**: sin cuentas ni push del servidor; el sondeo horario basta para un aviso de bajada y
  respeta la privacidad.
- **Alternativas**: Web Push desde el Worker (requiere registrar la suscripción en el servidor y
  vincularla a seguimientos: más datos personales y más infraestructura).

## R18. Manifiesto, permisos y particularidades de navegador

- **Decisión**: Manifest V3 en ambos navegadores.
  - Permisos: `storage`, `alarms`, `notifications`.
  - `host_permissions`: `https://www.mercadolibre.com.mx/*`, `https://articulo.mercadolibre.com.mx/*`
    y el origen de la API. Sin `tabs`, `webRequest`, `cookies`, `scripting` ni `<all_urls>`.
  - Chrome: `background.service_worker`; Firefox: `background.scripts` (event page) y
    `browser_specific_settings.gecko` con `id` y **`data_collection_permissions`** (obligatorio para
    extensiones nuevas en AMO desde nov. 2025) declarando contenido de sitios web.
  - Las peticiones de red salen del background (los content scripts de MV3 están sujetos a CORS de
    la página).
  - La onboarding comprueba `permissions.contains` por si Firefox no concedió los hosts en la
    instalación y ofrece concederlos.
- **Motivo**: principio IV (permisos mínimos, cada uno justificado en el plan); contraste explícito
  con los permisos de Keepa (inv. §1.2).
- **Por verificar en implementación**: categorías exactas de `data_collection_permissions` y su
  relación con el modelo opt-out (FR-010) en la revisión de AMO.

## R19. Aviso de primer uso (FR-010)

- **Decisión**: `runtime.onInstalled` (motivo `install`) abre `onboarding.html` con la explicación y
  el interruptor de contribución. Además, si `noticeShownAt` es nulo, el panel en página muestra el
  aviso compacto antes que nada. **Ninguna observación se envía mientras `noticeShownAt` sea nulo.**
- **Motivo**: garantiza FR-010 aunque la pestaña de onboarding se cierre o la abra un bloqueador.

## R20. Telemetría de fallos de extracción (FR-019, principio V)

- **Decisión**: `POST /v1/extraction-failures` con `{site_id, page_kind, reason, parser_version,
  extension_version}`; sin URL completa, sin ID de instalación. El servidor agrega contadores por
  día; la extensión limita a 1 envío por motivo y hora.
- **Motivo**: detectar cambios de diseño de ML (SC-007) sin datos personales.

## R21. Pruebas e2e y entorno local

- **Decisión**: `wrangler dev` con D1 local y migraciones aplicadas + datos semilla
  (`worker/seed/*.sql`); la extensión se construye con `API_ORIGIN=http://localhost:8787`.
  Playwright abre Chromium con la extensión, intercepta `https://www.mercadolibre.com.mx/**` y
  sirve los fixtures saneados. Firefox se valida con `web-ext lint` y una prueba de humo manual
  documentada en [quickstart.md](quickstart.md).
- **Motivo**: e2e deterministas sin tocar ML (principio II: sin red real).

---

## Resumen de incógnitas resueltas

| Incógnita del Technical Context | Resuelta en |
| --- | --- |
| Lenguaje y monorepo | R1 |
| Plataforma del servicio | R2 (decisión del usuario) |
| Build/UI/gráfica de la extensión | R3 |
| Herramientas de calidad y pruebas | R4 |
| Validación en límites | R5 |
| Identidad de producto/variante | R6, R7 |
| Lectura cierta del precio | R8 |
| Privacidad | R9 |
| Algoritmos de integridad | R10–R14 |
| Veredictos y estadísticos | R15 |
| Escala, almacenamiento, retención | R16 |
| Avisos | R17 |
| Permisos y diferencias de navegador | R18, R19 |

Quedan **dependencias externas abiertas** que no bloquean el plan pero sí el lanzamiento público:
términos de uso de ML (pregunta 3), acceso a la API para verificación automática (pregunta 2) y si
el precio varía por usuario (pregunta 1).
