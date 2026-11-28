# Feature Specification: Historial de precios colaborativo para Mercado Libre

**Feature Branch**: `001-crowd-price-history`

**Created**: 2026-11-27

**Status**: Draft

**Input**: User description: "Crearemos una extensión para merrcadopago que ayude a los compradores a determinar el historial real de los precios. Usaremos crowd info"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver el historial de precios al visitar un producto (Priority: P1)

Una compradora abre la página de un producto en Mercado Libre. Sin salir de la página, la extensión
le muestra cómo ha cambiado el precio de ese producto a lo largo del tiempo, construido con los
precios que han observado todas las personas que usan la extensión. Así puede saber si el precio
actual es alto, bajo o normal antes de comprar.

**Why this priority**: es el valor central del producto; sin historial visible no hay producto.

**Independent Test**: con datos de historial precargados para un producto, visitar su página y
comprobar que se muestra el historial con fechas y precios correctos, y que un producto sin datos
muestra un estado vacío explicativo.

**Acceptance Scenarios**:

1. **Given** un producto con observaciones de precio de varios días, **When** la persona abre su
   página, **Then** ve una gráfica del precio en el tiempo con el precio mínimo, máximo y actual
   identificados, y la fecha de la primera observación.
2. **Given** un producto que nadie ha observado antes, **When** la persona abre su página, **Then**
   ve un mensaje de que aún no hay historial y de que su visita empieza a construirlo.
3. **Given** una página de producto con variantes (color, talla), **When** la persona cambia de
   variante, **Then** el historial mostrado corresponde a la variante seleccionada.
4. **Given** un historial disponible, **When** la persona elige un rango (30 días, 90 días, todo),
   **Then** la gráfica y los valores mín./máx. se recalculan para ese rango.

---

### User Story 2 - Contribuir precios de forma anónima al historial común (Priority: P1)

Cada vez que alguien con la extensión ve un producto, el precio que la página muestra en ese momento
se aporta al historial común, sin identificar a la persona ni exigir cuenta. Es lo que permite que
el historial exista para todos.

**Why this priority**: sin contribuciones no hay datos; la historia 1 depende de esta.

**Independent Test**: visitar páginas de productos con la contribución activada y verificar que las
observaciones aparecen en el historial común sin datos que identifiquen a la persona; con la
contribución desactivada, verificar que no se envía nada.

**Acceptance Scenarios**:

1. **Given** la contribución activada, **When** la persona visita un producto, **Then** se registra
   una observación con producto, variante, precio, moneda, país y fecha, sin datos personales.
2. **Given** la contribución desactivada en ajustes, **When** la persona visita productos, **Then**
   no se envía ninguna observación y la persona puede seguir viendo historiales.
3. **Given** que el precio no pudo leerse con certeza en la página, **When** la persona la visita,
   **Then** no se registra ninguna observación (nunca un precio inventado o en cero).
4. **Given** una instalación nueva, **When** la extensión se abre por primera vez, **Then** la
   persona ve una explicación clara de qué datos se aportan y cómo desactivarlo, antes de que se
   envíe la primera observación.

---

### User Story 3 - Saber si un descuento es real (Priority: P2)

Cuando una página anuncia un descuento ("antes $X, ahora $Y, -30 %"), la extensión compara el
"precio anterior" anunciado con el historial real y le dice a la persona si el descuento es real,
exagerado o falso.

**Why this priority**: es el diferenciador más útil para decidir una compra, pero requiere que el
historial (P1) ya exista.

**Independent Test**: con un historial conocido, visitar una página cuyo precio tachado sea mayor que
cualquier precio observado y comprobar que se marca como descuento inflado; con un descuento
coherente con el historial, comprobar que se marca como real.

**Acceptance Scenarios**:

1. **Given** un producto cuyo precio "antes" anunciado no se observó en los últimos 90 días,
   **When** la persona abre la página, **Then** ve un aviso de que el precio de referencia no
   coincide con el historial, junto con el precio habitual real.
2. **Given** un producto cuyo precio actual es el más bajo observado en 90 días, **When** la persona
   abre la página, **Then** ve un indicador de "precio más bajo en 90 días".
3. **Given** un historial insuficiente (menos de 7 días o menos de 3 observaciones), **When** la
   página anuncia un descuento, **Then** no se emite veredicto y se indica que faltan datos.

---

### User Story 4 - Seguir un producto y recibir aviso de bajada (Priority: P3)

La persona marca un producto para seguirlo, opcionalmente con un precio objetivo, y recibe un aviso
del navegador cuando el historial común registra un precio igual o menor.

**Why this priority**: aumenta la retención y el valor, pero el producto es útil sin ello.

**Independent Test**: seguir un producto con precio objetivo, registrar una observación por debajo
de ese precio y comprobar que llega un único aviso.

**Acceptance Scenarios**:

1. **Given** un producto seguido con precio objetivo $Y, **When** se registra en el historial común
   un precio ≤ $Y, **Then** la persona recibe un aviso con el precio y un enlace al producto.
2. **Given** una lista de productos seguidos, **When** la persona abre la lista, **Then** ve cada
   producto con su precio más reciente conocido y puede dejar de seguirlo.
3. **Given** que ya se avisó de un precio, **When** se registran más observaciones al mismo precio,
   **Then** no se repite el aviso.

---

### Edge Cases

- Publicación de vendedor y producto de catálogo que representan el mismo artículo: se tratan como
  productos distintos en v1 (ver Assumptions).
- Precios en cuotas, con cupón, con envío o exclusivos para usuarios con suscripción: solo se
  registra el precio de contado visible para cualquier comprador; los demás se ignoran.
- Producto sin stock o publicación pausada: no se registra precio; el historial existente sigue
  visible, marcando la ausencia de stock si se conoce.
- Observaciones atípicas o maliciosas (un precio absurdo, o muchas observaciones falsas de una misma
  instalación): no deben distorsionar el historial mostrado.
- Vendedor que crea muchas instalaciones para inyectar precios altos "pasados" y hacer parecer real
  un descuento falso: los precios que sustentan un veredicto exigen corroboración reforzada o
  verificación (FR-012f), por lo que la campaña no produce un veredicto "descuento real".
- Competidor que inyecta precios bajos falsos para disparar avisos de bajada: los avisos solo se
  disparan con precios corroborados (FR-017).
- Producto poco visitado que nunca alcanza corroboración: sus observaciones se muestran como "sin
  confirmar", sin estadísticos ni veredicto.
- Instalación que resulta fraudulenta después de haber contribuido durante semanas: todas sus
  observaciones se excluyen y los historiales afectados se recalculan (FR-012c).
- Mercado Libre cambia el diseño de sus páginas y el precio deja de poder leerse: la extensión deja
  de contribuir y muestra el historial existente sin romper la página.
- Sin conexión o servicio común caído: la página de Mercado Libre funciona con normalidad y la
  extensión muestra un estado de "historial no disponible".
- Producto de catálogo cuyo vendedor ganador cambia: el precio mostrado puede cambiar sin que ningún
  vendedor haya cambiado el suyo; la observación registra qué vendedor ofrecía ese precio.
- Cambio de moneda o redenominación: cada observación conserva su moneda; no se mezclan monedas en
  una misma gráfica.

## Requirements *(mandatory)*

### Functional Requirements

**Historial y visualización**

- **FR-001**: La extensión MUST detectar cuándo la persona está en una página de producto de
  Mercado Libre e identificar el producto y la variante seleccionada.
- **FR-002**: La extensión MUST mostrar, dentro de la página de producto, el historial de precios
  del producto/variante con precio actual, mínimo, máximo y fecha de la primera observación.
- **FR-003**: Las personas MUST poder elegir el rango temporal mostrado (al menos 30 días, 90 días y
  todo el historial).
- **FR-004**: Cuando no exista historial, la extensión MUST mostrar un estado vacío explicativo en
  lugar de ocultarse o mostrar datos inventados.
- **FR-005**: La extensión MUST NOT alterar, ocultar ni romper el contenido o el funcionamiento
  normal de la página de Mercado Libre, incluso si falla.

**Contribución colaborativa**

- **FR-006**: La extensión MUST registrar una observación (producto, variante, precio de contado,
  moneda, país, fecha y hora) cada vez que una persona con la contribución activada visita una
  página de producto y el precio se lee con certeza.
- **FR-007**: Las observaciones MUST NOT contener datos personales: ni cuenta de Mercado Libre, ni
  historial de navegación ajeno a la página de producto, ni datos de compras, ni la ubicación de la
  persona (la página de producto incluye su región y código postal de entrega; no se envían).
- **FR-008**: La extensión MUST obtener precios únicamente de páginas que la persona visita
  voluntariamente; MUST NOT visitar páginas en segundo plano ni realizar acciones en nombre de la
  persona.
- **FR-009**: Las personas MUST poder activar o desactivar la contribución en cualquier momento, y
  ver el historial independientemente de esa elección.
- **FR-010**: La contribución MUST venir activada por defecto (opt-out). En el primer uso, la
  extensión MUST mostrar un aviso claro de qué se aporta, con un control para desactivarlo en el
  mismo aviso, antes de enviar la primera observación.
- **FR-011**: El sistema MUST agregar las observaciones de todas las personas en un único historial
  por producto/variante y país, descartando duplicados cercanos en el tiempo de una misma
  instalación.
**Integridad de los datos colaborativos**

Amenaza principal: un vendedor que inyecta precios altos "pasados" para que su descuento falso
parezca real; secundaria: un competidor que inyecta precios bajos falsos. Una instalación anónima es
barata de crear, por lo que ninguna defensa puede depender solo del número de instalaciones.

- **FR-012**: Una observación MUST tener uno de estos estados: *sin confirmar*, *corroborada*,
  *verificada* o *descartada*. Solo las corroboradas y verificadas cuentan para mínimo, máximo,
  precio habitual, veredictos y avisos.
- **FR-012a**: Una observación MUST pasar a *corroborada* cuando al menos 3 instalaciones
  independientes observan el mismo precio (tolerancia ±1 %) para la misma variante en una ventana
  de 24 horas. Dos instalaciones MUST NOT contar como independientes si comparten origen de red en
  esa ventana o si alguna tiene confianza por debajo del umbral mínimo (FR-012b).
- **FR-012b**: El sistema MUST mantener un nivel de confianza por instalación: las nuevas empiezan
  con confianza baja; la confianza sube cuando sus observaciones coinciden con precios corroborados o
  verificados y baja cuando discrepan. Las observaciones de instalaciones bajo el umbral mínimo
  MUST NOT contar para corroboración.
- **FR-012c**: El sistema MUST conservar las observaciones originales y poder excluir todas las de
  una instalación (incluidas las pasadas), recalculando los historiales afectados.
- **FR-012d**: El sistema MUST limitar el número de observaciones aceptadas por instalación y por
  origen de red en un periodo. El origen de red MUST guardarse solo de forma no reversible y
  únicamente el tiempo necesario para estos límites y para FR-012a.
- **FR-012e**: Un precio que difiera más de un 50 % del último precio corroborado de la variante
  MUST requerir el doble de instalaciones independientes (6) o verificación para corroborarse.
- **FR-012f**: Un precio que sustente un veredicto "descuento real" (el precio de referencia
  anunciado) MUST estar *verificado*, o corroborado por al menos 5 instalaciones independientes en
  al menos 2 días distintos.
- **FR-012g**: Cada observación MUST incluir el contexto visible en la página (título, vendedor,
  precio anterior anunciado si lo hay, disponibilidad). Las observaciones cuyo contexto contradiga
  lo conocido del producto MUST descartarse.
- **FR-012h**: El sistema SHOULD verificar directamente con Mercado Libre una muestra de
  observaciones, priorizando: las que cambiarían un veredicto, las que difieren mucho del último
  precio corroborado y las de instalaciones nuevas. Una observación confirmada pasa a *verificada*;
  una contradicha pasa a *descartada* y reduce la confianza de su instalación. (Depende de la
  viabilidad del acceso a los datos: ver Assumptions.)
- **FR-012i**: La extensión MUST mostrar el nivel de respaldo de los datos: puntos "sin confirmar"
  distinguibles de los "confirmados por N personas" y de los "verificados".

**Veredicto de descuento**

- **FR-013**: Cuando la página anuncie un precio anterior o porcentaje de descuento, la extensión
  MUST compararlo con el historial y mostrar uno de: "descuento real", "precio de referencia no
  observado" o "datos insuficientes".
- **FR-014**: La extensión MUST indicar cuándo el precio actual es el más bajo observado en los
  últimos 90 días.
- **FR-015**: La extensión MUST NOT emitir veredicto con menos de 7 días de historial corroborado o
  menos de 3 observaciones corroboradas o verificadas en el rango.

**Seguimiento y avisos**

- **FR-016**: Las personas MUST poder seguir un producto, opcionalmente con un precio objetivo, sin
  crear una cuenta.
- **FR-017**: La extensión MUST avisar mediante una notificación del navegador cuando el historial
  común registre un precio corroborado o verificado igual o menor al objetivo (o una bajada, si no
  hay objetivo), una sola vez por precio alcanzado. Los precios sin confirmar MUST NOT disparar
  avisos.
- **FR-018**: Las personas MUST poder ver y gestionar su lista de productos seguidos.

**Robustez**

- **FR-019**: Si el precio no puede leerse con certeza, la extensión MUST NOT registrar observación
  y MUST registrar el fallo de forma anónima para detectar cambios en Mercado Libre.
- **FR-020**: Si el historial común no está disponible, la extensión MUST indicarlo en su espacio de
  la página sin afectar al resto de la página.

### Key Entities

- **Producto**: artículo identificado por su ID de Mercado Libre y país (sitio); puede ser
  publicación de vendedor o producto de catálogo. Tiene título y enlace.
- **Variante**: combinación de atributos (color, talla…) de un producto con precio propio; un
  producto sin variantes tiene una variante única.
- **Observación de precio**: precio de contado, moneda, fecha y hora en que se vio una variante,
  más el contexto visible (título, vendedor, precio anterior anunciado, disponibilidad); tiene un
  estado (sin confirmar, corroborada, verificada, descartada). Asociada a una instalación anónima,
  nunca a una persona.
- **Instalación anónima**: identificador aleatorio de una instalación de la extensión, usado solo
  para deduplicar, corroborar y limitar abusos; tiene un nivel de confianza. No se vincula a
  identidad alguna.
- **Verificación**: comprobación hecha por el servicio directamente con Mercado Libre del precio de
  una variante en un momento; confirma o contradice observaciones.
- **Historial de precios**: serie agregada de observaciones por variante y país, con estadísticos
  derivados (mínimo, máximo, precio habitual, primera observación).
- **Seguimiento**: producto/variante que una instalación sigue, con precio objetivo opcional y
  último precio notificado; se guarda en el dispositivo de la persona.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El historial (o el estado vacío) aparece en la página de producto en menos de 2
  segundos tras cargarse la página en el 95 % de las visitas.
- **SC-002**: El precio registrado coincide con el precio de contado mostrado en la página en al
  menos el 99 % de las observaciones auditadas manualmente.
- **SC-003**: Cero observaciones contienen datos personales en una auditoría de una muestra de 1.000
  observaciones.
- **SC-004**: A los 3 meses del lanzamiento, al menos el 50 % de las visitas a productos de la
  extensión muestran un historial con 7 días o más de datos.
- **SC-005**: Al menos el 80 % de las personas encuestadas entienden, tras ver el panel, si el
  precio actual es bueno o no, sin explicación adicional.
- **SC-006**: En pruebas de abuso, una campaña de hasta 20 instalaciones falsas coordinadas desde un
  mismo origen de red no cambia el mínimo, máximo ni precio habitual mostrado, y produce 0
  veredictos "descuento real" basados en precios inyectados.
- **SC-008**: Tras marcar una instalación como fraudulenta, ninguna de sus observaciones influye en
  los historiales mostrados en menos de 1 hora.
- **SC-009**: En la auditoría manual, al menos el 99 % de los precios mostrados como confirmados o
  verificados coinciden con el precio real que tuvo el producto en esa fecha.
- **SC-007**: Cuando Mercado Libre cambia el diseño de su página de producto, la extensión no
  produce errores visibles en la página y deja de registrar observaciones en el 100 % de los casos
  en que no puede leer el precio con certeza.

## Assumptions

- "merrcadopago" se interpreta como **Mercado Libre** (el marketplace donde se ven precios de
  productos), coherente con `docs/investigacion.md`; Mercado Pago es solo el medio de pago.
- La versión 1 cubre **Mercado Libre México** (MLM, MXN); el modelo de datos admite varios países
  para ampliarlo después.
- Navegadores de escritorio (Chrome/Chromium y Firefox) son el objetivo de v1; móvil queda fuera.
- No se requiere cuenta de usuario: identidad anónima por instalación.
- Contribución activada por defecto con aviso y opción de desactivarla (decidido el 2026-11-27);
  se considera aceptable porque las observaciones no contienen datos personales (FR-007).
- El historial empieza con la primera observación colaborativa; no se importan datos históricos de
  terceros en v1.
- Publicación de vendedor y producto de catálogo se tratan como productos distintos; unificarlos
  queda fuera de v1 (la página expone ambos identificadores, así que es viable más adelante). El
  historial de un producto de catálogo refleja el precio de la oferta ganadora en cada momento.
- Solo se registra el precio de contado visible para cualquier comprador (sin cuotas, cupones,
  envío ni precios exclusivos de suscripción).
- Existe un servicio común que recibe y agrega observaciones; sus detalles se definen en el plan.
- El uso de datos de páginas visitadas debe ser compatible con los términos de Mercado Libre
  (pregunta abierta n.º 3 de la investigación); es una dependencia legal a validar antes del
  lanzamiento público.
- Los umbrales de integridad (3 instalaciones, ±1 %, 24 h, 50 %, 5 instalaciones en 2 días) son
  valores iniciales ajustables tras medir el volumen real de contribuciones.
- Las pruebas criptográficas de origen (zkTLS/TLSNotary) quedan fuera de v1; su viabilidad es la
  pregunta abierta n.º 7 de la investigación. Una conexión HTTPS normal no produce una firma
  verificable por terceros, por lo que no sirve por sí sola como prueba.
