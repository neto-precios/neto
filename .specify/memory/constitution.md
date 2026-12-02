<!--
Sync Impact Report
==================
Version change: 1.0.0 → 1.0.1
Bump rationale: PATCH. Concreta las herramientas y umbrales de "Estándares de calidad" ahora que el
stack está decidido (lo pedía la propia constitución). No cambia ningún principio ni regla.

Modified sections:
- Estándares de calidad: se añade la lista "Herramientas vigentes" (Biome, tsc --strict, Vitest con
  istanbul, umbrales 90/70, `npm run check`).

Templates/artefactos revisados:
- .specify/templates/plan-template.md: sin cambios (el Constitution Check sigue siendo genérico) ✅
- specs/001-crowd-price-history/research.md (R4): ya describe estas herramientas ✅
- docs/arquitectura.md: D4 y D19 registran la decisión ✅

Deferred items / TODOs: ninguno.
-->

# Neto Constitution

## Core Principles

### I. Código legible y explícito

- El código MUST optimizarse para ser leído por otra persona: nombres que describen la intención,
  funciones con una sola responsabilidad y sin efectos secundarios ocultos.
- Las funciones MUST NOT superar ~50 líneas ni 3 niveles de anidamiento sin una justificación
  escrita en la revisión; los módulos MUST tener un propósito único y nombrable.
- Los comentarios MUST explicar el *porqué* (restricciones, decisiones, hallazgos de
  `docs/investigacion.md`), no repetir el *qué*.
- El código muerto, comentado o duplicado MUST eliminarse en el mismo cambio que lo deja obsoleto.
- Los datos que cruzan límites (mensajes entre contextos de la extensión, respuestas de red,
  almacenamiento) MUST tener una forma tipada o validada explícitamente.

**Rationale**: Neto depende de fuentes externas cambiantes; el código que se entiende rápido es el
que se puede arreglar rápido cuando Mercado Libre cambia algo.

### II. Pruebas primero (NO NEGOCIABLE)

- Toda lógica de dominio (normalización de precios, cálculo de historial, detección de cambios,
  reglas de alertas) MUST desarrollarse con TDD: prueba escrita → prueba falla → implementación →
  refactor.
- Todo bug corregido MUST venir acompañado de una prueba que lo reproduce y fallaba antes del arreglo.
- Las pruebas MUST ser deterministas: sin red real, sin reloj real ni aleatoriedad no controlada;
  el tiempo y la red se inyectan.
- Las pruebas MUST describir comportamiento observable, no detalles de implementación, de modo que
  un refactor que no cambia comportamiento no rompa pruebas.
- Un cambio con pruebas en rojo o desactivadas sin issue enlazado MUST NOT integrarse.

**Rationale**: las pruebas son la especificación ejecutable; sin ellas cada cambio en un sistema que
procesa datos ajenos es una apuesta.

### III. Integraciones externas probadas con fixtures reales

- Todo parser o cliente de una fuente externa (páginas de producto de ML, JSON-LD, estado embebido,
  API pública) MUST tener pruebas contra fixtures capturados de respuestas reales, guardados en el
  repositorio con su fecha y URL de origen.
- Cada variante conocida (publicación, catálogo, sin stock, con variantes, país distinto) MUST tener
  al menos un fixture.
- El acceso a fuentes externas MUST pasar por una capa adaptadora aislada; el dominio MUST NOT
  depender de selectores DOM ni de formatos de respuesta crudos.
- Cuando una fuente cambie, el primer paso MUST ser capturar el nuevo fixture y ver la prueba fallar.

**Rationale**: la investigación muestra que el acceso a datos de ML es frágil y está sujeto a
cambios de política; aislarlo y fijarlo con fixtures convierte las roturas en fallos de prueba
localizados en vez de bugs en producción.

### IV. Simplicidad y dependencias mínimas

- Se MUST implementar la solución más simple que cumpla la especificación actual (YAGNI); las
  abstracciones se introducen al tercer caso real, no antes.
- Cada dependencia nueva MUST justificarse en el plan o en la revisión (qué resuelve, tamaño,
  mantenimiento, licencia, permisos que implica) y preferirse la plataforma nativa cuando baste.
- Los permisos de la extensión MUST ser los mínimos necesarios; cada permiso añadido MUST
  justificarse igual que una dependencia.
- La complejidad que viole este principio MUST registrarse en la sección *Complexity Tracking* del
  plan con la alternativa simple descartada y el motivo.

**Rationale**: cada dependencia, permiso o capa es coste de mantenimiento permanente y superficie de
riesgo; un proyecto pequeño solo se mantiene si sigue siendo pequeño.

### V. Fallos visibles y diagnosticables

- Los errores MUST NOT silenciarse: se manejan con una acción concreta o se propagan con contexto
  (qué operación, qué entrada, qué fuente).
- Un dato que no se pudo extraer MUST representarse como ausente/desconocido, nunca como un valor
  inventado (p. ej., precio 0).
- El código MUST registrar los fallos de extracción y de red de forma estructurada y sin datos
  personales del usuario, para poder detectar cuándo una fuente cambió.

**Rationale**: un precio incorrecto mostrado con confianza es peor que ningún precio; la
mantenibilidad exige poder diagnosticar fallos sin reproducirlos a ciegas.

## Estándares de calidad

- **Formato y lint**: el proyecto MUST usar un formateador automático y un linter con configuración
  versionada; su salida limpia es requisito para integrar.
- **Tipos**: el código MUST pasar un verificador de tipos estático en modo estricto (o equivalente
  del lenguaje elegido).
- **Cobertura**: la lógica de dominio y los adaptadores de fuentes externas MUST mantener una
  cobertura de líneas ≥ 90 %; el resto del código ≥ 70 %. La cobertura MUST NOT bajar en un cambio
  sin justificación escrita.
- **Pirámide de pruebas**: mayoría de pruebas unitarias rápidas; pruebas de integración para los
  límites entre contextos y adaptadores; pocas pruebas end-to-end para los flujos críticos de usuario.
- **Velocidad**: la suite unitaria MUST ejecutarse en menos de 60 segundos para que se corra en
  cada cambio.
- **Automatización**: todas las verificaciones anteriores MUST ejecutarse con un único comando local
  y en CI sobre cada cambio.
- **Herramientas vigentes** (decididas en la feature 001, `docs/arquitectura.md` D4 y D19):
  - Formato y lint: Biome (`biome.json`), sin advertencias.
  - Tipos: `tsc` con `strict`, `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`.
  - Pruebas: Vitest (proyectos por workspace; Worker con `@cloudflare/vitest-plugin`), Playwright para
    e2e y `web-ext lint` para Firefox.
  - Cobertura (istanbul): ≥ 90 % de líneas en `packages/shared/src/domain/**` y
    `extension/src/adapters/**`; ≥ 70 % en el resto.
  - Comando único: `npm run check` (formato, lint, tipos, pruebas con cobertura y `web-ext lint`); CI
    lo ejecuta y, aparte, los e2e.

## Flujo de desarrollo y revisión

- Toda feature sigue el flujo Spec Kit: `specify` → `clarify` (si hay ambigüedad) → `plan` →
  `tasks` → `implement`. El plan MUST incluir un *Constitution Check* contra estos principios.
- Los cambios MUST ser pequeños y enfocados: un propósito por cambio; refactors y cambios de
  comportamiento en commits separados.
- Todo cambio MUST revisarse (por otra persona o, como mínimo, una autorrevisión con checklist
  explícita) verificando: pruebas nuevas o actualizadas, cumplimiento de los principios I–V y
  documentación afectada actualizada.
- **Definition of Done**: pruebas en verde, verificaciones de calidad en verde, documentación
  actualizada (`docs/`, README o comentarios de decisión) y sin TODO nuevos sin issue asociado.
- Las decisiones de diseño MUST registrarse en `docs/arquitectura.md` (o ADRs); los hallazgos sin
  decisión permanecen en `docs/investigacion.md`.

## Governance

- Esta constitución prevalece sobre cualquier otra práctica o convención del proyecto. Ante
  conflicto, se cumple la constitución o se enmienda; no se ignora.
- **Enmiendas**: se proponen como un cambio a `.specify/memory/constitution.md` con su motivación,
  el impacto en plantillas y artefactos existentes y, si aplica, un plan de migración. Se aprueban
  al integrarse tras revisión.
- **Versionado** (semántico):
  - MAJOR: eliminación o redefinición incompatible de un principio o regla de gobierno.
  - MINOR: principio o sección nuevos, o ampliación material de una guía.
  - PATCH: aclaraciones, redacción o correcciones sin cambio semántico.
- **Cumplimiento**: cada plan (`/speckit-plan`) y cada revisión MUST verificar los principios; toda
  excepción MUST quedar justificada por escrito en el plan (*Complexity Tracking*) o en la revisión.
  `/speckit-analyze` trata las violaciones de principios MUST como hallazgos críticos.
- La constitución MUST revisarse cuando se decida el stack técnico para concretar herramientas y
  umbrales de los *Estándares de calidad*.

**Version**: 1.0.1 | **Ratified**: 2026-11-27 | **Last Amended**: 2026-11-28
