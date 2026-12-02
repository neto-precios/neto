# Neto — Investigación

> Documento de hallazgos. Recoge solo lo observado y verificado (o marcado explícitamente como no verificado). **No contiene decisiones de diseño**; esas viven en [`arquitectura.md`](arquitectura.md).
>
> Fecha de la investigación: 2026-11-27.

## Índice

1. [Keepa como referencia](#1-keepa-como-referencia)
2. [Herramientas existentes para Mercado Libre](#2-herramientas-existentes-para-mercado-libre)
3. [Acceso técnico a los datos de Mercado Libre](#3-acceso-técnico-a-los-datos-de-mercado-libre)
4. [Preguntas abiertas](#4-preguntas-abiertas)

---

## 1. Keepa como referencia

### 1.1 Muestra analizada

| Campo     | Valor                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| Extensión | _Keepa – Amazon Price Tracker_                                                                                |
| Versión   | 4.19                                                                                                          |
| ID        | `amptra@keepa.com` (build para Firefox, firmado por Mozilla)                                                  |
| Origen    | XPI instalado en el perfil local de Zen Browser                                                               |
| Método    | Descompresión del XPI y formateo del JS minificado con Prettier; lectura completa (~8.500 líneas formateadas) |

### 1.2 Stack y herramientas

| Aspecto      | Observado                                                                                                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plataforma   | WebExtension **Manifest V2**, background page persistente (`persistent: true`)                                                                                                                      |
| Lenguaje     | JavaScript sin framework (sin React, jQuery ni bundler moderno)                                                                                                                                     |
| Compilación  | **Google Closure Compiler**: polyfills `$jscomp.*`, salida ES3, nombres de una letra                                                                                                                |
| Dependencias | Solo **pako** (zlib en JS, empaquetado con browserify) en `helper.js`                                                                                                                               |
| Transporte   | **WebSocket** (`wss://dyn.keepa.com`, `wss://dyn-2.keepa.com`) con mensajes JSON comprimidos con deflate; XHR para lo demás                                                                         |
| UI           | Remota: iframe `https://keepa.com/keepaBox.html` en la página de producto; opciones en `https://keepa.com/iframe_addon.html`; gráficas emergentes como PNG desde `graph.keepa.com/pricehistory.png` |
| Permisos     | `notifications`, `cookies`, `webRequest`, `webRequestBlocking`, `storage`, `contextMenus` + hosts de Amazon y keepa.com                                                                             |

### 1.3 Archivos

| Archivo                           | Tamaño | Función                                                                                                                       |
| --------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `manifest.json`                   | 2 KB   | Declaración MV2                                                                                                               |
| `chrome/content/background.html`  | <1 KB  | Carga `helper.js` + `keepa.js`; contiene dos iframes ocultos (`keepa_data`, `keepa_data_2`) con `sandbox="allow-same-origin"` |
| `chrome/content/keepa.js`         | 46 KB  | Background: WebSocket, ejecución de trabajos de scraping, manipulación de peticiones, "revelado de stock", telemetría         |
| `chrome/content/helper.js`        | 45 KB  | Librería pako                                                                                                                 |
| `chrome/content/content.js`       | 46 KB  | Content script (`all_frames`, `document_start`) en Amazon y keepa.com                                                         |
| `chrome/content/selectionHook.js` | 5 KB   | Inyectado en el contexto de la página (no minificado)                                                                         |
| `chrome/content/onboard.*`        | 2 KB   | Consentimiento de cookies (solo Firefox)                                                                                      |
| `chrome/content/options.html`     | <1 KB  | Iframe remoto de ajustes                                                                                                      |

### 1.4 Funcionalidad visible

- **Caja de historial**: `content.js` detecta el ASIN y el dominio por regex sobre la URL, busca un punto de inserción con una cascada de selectores (algunos actualizables desde el servidor: `keepaBoxPlaceholder*`) e inserta el iframe remoto. Se comunica con él por `postMessage` (`resize`, `getToken`, `setCookie`, `openPage`, `updateASIN`).
- **Cambio de variante**: `selectionHook.js` se inyecta en la página y reemplaza funciones internas de Amazon (`DetailPage.StateController.setState`, `twisterController.*`, `DetailPageFramework.registerCallback`) para emitir el ASIN seleccionado por `postMessage`.
- **Gráfica al pasar el ratón** (opción `overlayPriceGraph`): `MutationObserver` sobre todos los enlaces a productos; muestra un PNG de `graph.keepa.com`.
- **Menú contextual** "View products on Keepa": recoge los ASIN de los enlaces de la página y abre `keepa.com/#!viewer/<json>`.
- **Móvil**: en lugar del iframe, muestra un PNG estático; el crawler está desactivado.

### 1.5 Identidad y ajustes

- Identificador: **token de 64 caracteres hexadecimales** generado con `crypto.getRandomValues`, guardado como cookie en `https://keepa.com/extension` y replicado en `storage.local`.
- Los ajustes de usuario también son **cookies** en `keepa.com/extension` (`optOut_crawl`, `revealStock`, `s_boxType`, `webGraphType`, `webGraphRange`, …), copiadas a `storage.local`; se sincronizan con `chrome.cookies.onChanged`.
- Si el token cambia (inicio de sesión en la web), se propaga a todas las pestañas y **se recarga la página de background completa**.
- En Firefox, la primera ejecución abre una pantalla de consentimiento de cookies; rechazarla llama a `management.uninstallSelf()`.

### 1.6 Crawler distribuido controlado remotamente

Es la parte principal del código del background.

**Conexión**

```
wss://dyn.keepa.com/apps/cloud/?app=keepaFirefox&version=4.19&i=<timestamp de instalación>&wr=<typeof webRequest>&optOut=<0|1>
subprotocolo WebSocket = token
```

- Reconexión tras un retardo aleatorio de hasta 6 minutos; al fallar rota entre los dos servidores.
- Desactivado si: dispositivo móvil, `optOut_crawl = "1"`, no hay permiso `webRequest`, o (en Chrome) responde una extensión concreta (`hnkcfpcejkafcihlgbojoidoihckciin`).
- **Por defecto `optOut_crawl = "0"`** (participa).

**Mensajes del servidor observados**

| Discriminador           | Acción                                                                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status: 108`           | Estado de invitado / URL del botón de la barra                                                                                                              |
| `timeout: 108108`       | Configuración: `stockData`, selectores de inserción de la caja                                                                                              |
| `key: "o0"`             | Descargar una URL; devolver el HTML o las capturas de unas regex (`contentFilters`)                                                                         |
| `key: "o1"`             | Descargar una URL, renderizarla en iframe oculto y aplicar `scrapeFilters` (selectores CSS, atributo, regex, listas anidadas); devolver datos estructurados |
| `key: "o2"`             | Borrar el tarro de cookies de un dominio                                                                                                                    |
| `key: "hhhh"`           | Registrar un listener bloqueante de cabeceras sobre `<all_urls>`                                                                                            |
| `key: "update"` / `"1"` | Buscar actualización / recargar                                                                                                                             |

**Ejecución de un trabajo**

1. El trabajo puede traer un campo `l`: lista de `{path, index, a, b}`. El background recorre `window[path[0]][path[1]]…` y llama a esa función pasándole uno de sus handlers y los filtros `a`/`b`. Es decir, **el servidor decide qué eventos de `chrome.webRequest` se registran y con qué filtros**.
2. Esos handlers:
   - reescriben las cabeceras de la petición con las que dicta el trabajo (`headers`);
   - usan un **tarro de cookies propio por dominio de Amazon**, persistido comprimido en `localStorage.cache`, y eliminan los `Set-Cookie` de la respuesta;
   - eliminan `X-Frame-Options` para poder cargar Amazon en el iframe oculto;
   - traducen errores de red a códigos 510–533.
3. **Excepción**: si el `timeout` del trabajo termina en `108`, no se sustituye la cabecera `Cookie` ni se eliminan los `Set-Cookie`, es decir, la petición sale con las cookies reales del navegador.
4. Dos vías de parseo: (a) cargar la URL en `keepa_data`, donde `content.js` (con `all_frames`) ejecuta el scraper y devuelve el resultado por `postMessage`; (b) XHR + `srcdoc` en `keepa_data_2` y parseo desde el background.
5. Detección de bloqueo: regex `automated access|api-services-support@` en cuerpo o comentarios HTML → estado 403 y descarte de la sesión.
6. Tras cada trabajo se llama a `console.clear()`.
7. Respuesta al servidor comprimida con pako, con estadísticas de tiempos (`stats.times`).

### 1.7 Scraping pasivo

- En páginas de producto, búsqueda, bestsellers y categorías, `content.js` pide al background los últimos `scrapeFilters` recibidos y los aplica **a la página que el usuario está viendo**; envía el resultado como `f1`.
- Las valoraciones se deduplican en memoria (tope ~1.000 por sesión).
- Al visitar Seller Central o el panel de afiliados se envía un mensaje `m1` con `s<dominio>` o `a<dominio>`.

### 1.8 "Revelar stock"

- Disponible para usuarios Pro y para ofertas con precio oculto (MAP).
- El background abre una sesión separada en Amazon: cambia la dirección a un código postal provisto por el servidor (`stockData.zipCodes`) y hace un **POST de añadir al carrito** con el `offerId`; extrae la cantidad disponible de la respuesta con regex.
- URLs, cuerpos, plantillas de cabeceras (`{COOKIE}`, `{CSRF}`, `{REFERER}`, `{ORIGIN}`, `{LANG}`) y regex llegan del servidor.
- Cola secuencial con reintentos ante 429/430 y bot-detection.
- Resultado mostrado en la página como "N (revealed by ✜ Keepa)".

### 1.9 Telemetría

- Reportes de error: `POST https://dyn.keepa.com/service/bugreport/?user=<token>&type=<navegador>&version=<v>` (con _throttling_ de 10–20 min).
- URL de desinstalación: `https://dyn.keepa.com/app/stats/?type=uninstall&version=…`.

### 1.10 Observaciones de seguridad y calidad

- **Superficie remota**: la combinación de registro dinámico de listeners por ruta (`l`), `webRequestBlocking` y el handler `hhhh` sobre `<all_urls>` permite a quien controle el servidor interceptar y modificar peticiones del navegador.
- Regex recibidas del servidor se ejecutan sin límite (riesgo de ReDoS).
- `postMessage(..., "*")` entre background, iframe y content script.
- El token viaja en la _query string_ de los reportes de error.
- Lógica de scraping duplicada casi íntegramente entre `content.js` y `keepa.js`.

**Defectos encontrados** (referencias al código formateado):

| Ubicación          | Defecto                                                                       |
| ------------------ | ----------------------------------------------------------------------------- |
| `content.js:436`   | `G = G[1]` aplicado sobre un ASIN ya extraído → queda un solo carácter        |
| `content.js:443`   | `sellerId: sellerId` referencia una variable inexistente (el `try` lo oculta) |
| `keepa.js:898`     | `a.csrf = d[1]` toma el segundo carácter del token CSRF                       |
| `selectionHook.js` | Errata `DtwisterController`: ese hook nunca se instala                        |
| `content.js:1505`  | `querySelector(...)[0]` sobre un elemento único                               |

---

## 2. Herramientas existentes para Mercado Libre

Información tomada de fichas de tiendas de extensiones y guías comparativas (algunas con interés comercial). **No se instaló ni probó ninguna.**

### 2.1 Orientadas a compradores (historial de precios)

| Herramienta                                                                                                                | País             | Observaciones                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Melibel](https://chromewebstore.google.com/detail/melibel-mercado-libre-pri/nddmlfpejnoblialbpfmdkibnimmeeoj)             | México           | Gráfica en panel lateral, alertas, sin cuenta; ~79 valoraciones (4.0). Una guía la reporta discontinuada en Chrome; [versión Firefox](https://addons.mozilla.org/en-US/firefox/addon/melibel-price-tracker/) publicada |
| [MercadoInfla](https://chromewebstore.google.com/detail/mercadoinfla/fkgagfgcafeihnihlfpmdglecofeefbb)                     | Argentina        | Variación % respecto al primer y último precio registrado                                                                                                                                                              |
| [Lupa Precios](https://lupaprecios.com/)                                                                                   | Argentina        | Historial de 90 días, detección de descuentos falsos                                                                                                                                                                   |
| [Descuento Real](https://chromewebstore.google.com/detail/descuento-real-historial/pojmcipfgppcjmhhmjaikdchmhmhidbp)       | Colombia y otros | Historial guardado localmente en el navegador; alertas                                                                                                                                                                 |
| [PreçoReal](https://chromewebstore.google.com/detail/pre%C3%A7oreal-hist%C3%B3rico-de-pr/fdniehanecpnaailieinhncnhocknpih) | Brasil           | ~15 usuarios, 2 valoraciones                                                                                                                                                                                           |
| [TrackeoLibre](https://chromewebstore.google.com/detail/trackeolibre/ibnfncobhnpkimhjdmdilfoepcmipmao)                     | —                | Sin detalles verificados                                                                                                                                                                                               |
| PrecioML                                                                                                                   | Argentina        | Plan gratuito limitado a 3 productos / 3 alertas (según guía)                                                                                                                                                          |
| MeliTracker                                                                                                                | Argentina        | Declara estar adaptándose "por cambios en las políticas de Mercado Libre"                                                                                                                                              |
| [MercadoTrack](https://github.com/MercadoTrack/extension-local)                                                            | Argentina        | Código abierto, antiguo, aparentemente poco mantenido                                                                                                                                                                  |
| [Price History Tracker](https://pricehistorytracker.com/mercadolibre/)                                                     | Multi-tienda     | No verificado                                                                                                                                                                                                          |
| RadarLibre, [(des)contamelo](https://descontamelo.com/blog/herramientas-y-comparativas/historial-de-precios-mercado-libre) | —                | Servicios web (pegar enlace), sin extensión                                                                                                                                                                            |

Patrón observado: proyectos pequeños, mayormente de un solo país; varios discontinuados o afectados por cambios de Mercado Libre; ninguno con cobertura multinacional e historial compartido comparable a Keepa.

### 2.2 Orientadas a vendedores

| Herramienta                                                       | Observaciones                                                                                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [Nubimetrics](https://www.nubimetrics.com/producto/mercado)       | Plataforma de inteligencia de mercado: tendencias, ranking de vendedores por categoría, análisis de competencia; planes premium |
| Real Trends                                                       | Seguimiento de competidores y automatización (AR, BR, MX)                                                                       |
| [UpSeller](https://www.upseller.com/es/doc-article/519)           | Extensión con seguimiento de tiendas competidoras; advierte que las políticas de ML pueden limitar los datos de visitas         |
| [GoSmarter](https://www.gosmarter.com.br/extensao-mercado-livre/) | Extensión (Brasil) con puntaje de anuncios y monitoreo de competencia                                                           |
| Seller Analytics by Lexos                                         | Métricas por producto dentro de ML; sin exportación                                                                             |

---

## 3. Acceso técnico a los datos de Mercado Libre

### 3.1 API pública sin autenticación (probado el 2026-11-27)

| Petición                                                                | Resultado                                                                            |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `GET https://api.mercadolibre.com/sites`                                | **200** — lista de sitios (incluye `MLM` México, moneda `MXN`)                       |
| `GET https://api.mercadolibre.com/sites/MLM/search?q=audifonos&limit=1` | **403** `{"message":"forbidden"}`                                                    |
| `GET https://api.mercadolibre.com/items/MLM1234567890`                  | **403** `{"blocked_by":"PolicyAgent","code":"PA_UNAUTHORIZED_RESULT_FROM_POLICIES"}` |

Conclusión observada: los endpoints de búsqueda y detalle de producto **ya no responden de forma anónima**. Algunas guías de terceros todavía los describen como públicos (información desactualizada).

### 3.2 API con autenticación (no verificado)

- Fuentes secundarias indican que los precios se están migrando a `GET /items/{item_id}/prices`, que requiere token OAuth2 Bearer ([Scraperly](https://scraperly.com/scrape/mercado-libre)).
- La documentación oficial de reseñas indica que requiere token válido, pero sin _scope_ especial para ítems públicos ([ML Developers](https://developers.mercadolibre.com.bo/en_us/products-reviews)).
- **No se comprobó** si un token de aplicación registrada da acceso a búsqueda/ítems, ni con qué cuotas.

### 3.3 Páginas web (probado con `curl` el 2026-11-27)

| Petición                                                  | Resultado                                                       |
| --------------------------------------------------------- | --------------------------------------------------------------- |
| `https://www.mercadolibre.com.mx/`                        | 200, HTML completo (~500 KB)                                    |
| `https://listado.mercadolibre.com.mx/audifonos-bluetooth` | Redirección a `/gz/account-verification` (muro de verificación) |

- Los IDs que aparecen en la portada con forma `MLM186863` corresponden a categorías, no a productos.
- La página de producto se inspeccionó después en un navegador real: ver [3.5](#35-página-de-producto-inspeccionada-en-navegador-el-2026-11-27).

### 3.4 Datos generales de la plataforma

- Mercado Libre opera sitios con ID propio y moneda local (p. ej. `MLM`/MXN, `MLA`/ARS, `MLB`/BRL en `mercadolivre.com.br`).
- Existen dos tipos de URL de producto: publicación de vendedor (`MLM-<número>`) y producto de catálogo (`/p/MLM<número>`).

### 3.5 Página de producto (inspeccionada en navegador el 2026-11-27)

Método: Chrome con sesión de Mercado Libre iniciada, lectura del DOM y de los scripts de la página con JavaScript. Muestra: un producto de catálogo (celular, con variantes de color), una publicación de vendedor con variantes (playera) y una página `/up/`.

**Tipos de URL** (se añade un tercero a los de 3.4):

| URL                                      | Identificador        | Observado                                                                                        |
| ---------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------ |
| `/p/MLM<n>`                              | producto de catálogo | Muestra la oferta ganadora (_buy box_) de un vendedor concreto (`item_id`)                       |
| `articulo.mercadolibre.com.mx/MLM-<n>-…` | publicación          | Si la publicación pertenece a un catálogo, **redirige** a `/p/MLM<n>?pdp_filters=item_id:MLM<n>` |
| `/up/MLMU<n>`                            | _user product_       | Producto de vendedor que agrupa publicaciones; expone también un `item_id`                       |

**Dónde está el precio**

| Fuente                                                      | Contenido observado                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSON-LD `Product`                                           | `sku`/`productID` (ID de catálogo, publicación o `MLMU`), `offers.price`, `priceCurrency` (`MXN`), `availability`, `priceValidUntil`. **No** incluye el precio anterior. `offers.shippingDetails` incluye la **región y el código postal de destino del visitante** (dato personal)                         |
| Microdatos                                                  | `itemprop="price"` y `priceCurrency`                                                                                                                                                                                                                                                                        |
| Estado embebido `script#__NORDIC_RENDERING_CTX__` (~610 KB) | `item_id`, `catalog_product_id`, `parent_product_id`, `variation_id`, `user_product_id`, `seller_id`, `seller_name`, `official_store_id`, `price`, `original_price`, `currency_id`, `available_promotions` (`campaign_id`, `original_value`, `value`), `discount` (p. ej. `"28%"`), cuotas, `loyalty_level` |
| DOM (`.ui-pdp-price__main-container`)                       | Precio anterior tachado, precio actual, "% OFF", cuotas                                                                                                                                                                                                                                                     |

- En los tres casos JSON-LD, estado embebido y DOM coincidieron en el precio actual.
- En la página de catálogo, el precio corresponde a la oferta ganadora; si cambia el vendedor ganador, cambia el precio del "producto" sin que ningún vendedor haya cambiado el suyo.
- La página expone a la vez `item_id` y `catalog_product_id`, por lo que una publicación y su producto de catálogo pueden relacionarse.
- El estado embebido incluye `loyalty_level` del visitante. **No se verificó** si el precio mostrado varía según el usuario (nivel de lealtad, suscripción) o la ubicación.
- **Cambio de variante** (verificado al capturar fixtures el 2026-11-28): ML cambia la URL **sin recargar** la página. En catálogo navega a otro producto hijo (`/p/MLM<hijo>?product_trigger_id=…&picker=true`); en publicación añade `?attributes=<ATRIBUTO>:<valor en base64>`. El DOM (selectores y precio) se actualiza, pero el JSON-LD y el estado embebido **siguen siendo los de la variante anterior**. Recargar la URL resultante sí devuelve las tres fuentes coherentes.
- En catálogo, cada combinación de atributos es un producto hijo con su propio ID; el estado embebido expone el padre en `history.parent_product_id`. En publicación, la variante es `variation_id`; incluso publicaciones sin selectores visibles traen uno.
- El estado embebido es JavaScript (`_n.ctx.r={…};…`), no JSON puro, e incluye además del `loyalty_level` el nombre, correo, `user_id`, CP, ciudad y `address_id` del visitante, un `csrfToken` y un ID de dispositivo (`d2id`).
- Una petición a la misma URL **sin cookies** (`fetch` con `credentials: "omit"` desde la propia página) devolvió 200 con un documento de ~12 KB sin datos del producto: solo scripts de medición y de detección de bots.

### 3.6 Documentación y términos de ML Developers (leídos el 2026-11-27)

**Documentación "Ítems y Búsquedas"** (actualizada el 2026-09-10):

- Todos los ejemplos de `/items`, `/sites/{SITE_ID}/search` y `/users/{id}/items/search` usan `Authorization: Bearer`; no se documenta acceso anónimo.
- `/items?ids=` y `/users?ids=` están en deprecación en favor de `/items/bulk?ids=` y `/users/bulk?ids=` (migración antes del 2026-10-25); máximo 20 ítems por llamada.
- En los recursos públicos, `available_quantity` es un valor de referencia por rangos (1, 50, 100, …), no el stock real.
- La página de error 403 lista como causas: scopes inválidos, app bloqueada, usuario inactivo, IP no permitida. No menciona el error `PolicyAgent` observado en 3.1.
- **No se verificó** si un token de aplicación (sin usuario) permite leer ítems de terceros: requiere registrar una app.

**Términos y Condiciones del Programa de Desarrolladores (MX)** — cláusulas relevantes:

| Cláusula | Contenido (resumen)                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.13     | "Contenido de Mercado Libre" = datos que ML pone a disposición vía la API; excluye la información obtenida por el desarrollador con independencia de ML y de la API |

---

## 4. Preguntas abiertas

1. ~~¿Qué expone una página de producto de ML?~~ Respondida en 3.5, también si cambia la URL al elegir variante (sí, sin recargar). Queda: ¿varía el precio mostrado según el usuario (lealtad, suscripción) o la ubicación?
2. ¿Una app registrada en ML Developers obtiene acceso a `/items/bulk` y `/search` para ítems de terceros? ¿Con qué cuotas? (Términos leídos en 3.6; el acceso no se probó.) ¿Permitiría ML, con la autorización expresa de la cláusula 5.4, usar la API para verificar precios de un historial?
3. ¿Qué dicen los términos de uso de ML sobre extensiones que leen precios de páginas visitadas por el usuario?
4. ¿Qué cambio de política afectó a MeliTracker y UpSeller, y cuándo?
5. ¿Cuál es el estado real (usuarios activos, mantenimiento) de Melibel y del resto de competidores?
6. Disponibilidad del nombre definitivo (existe la cadena comercial "Tiendas Neto" en México).
7. ¿Es viable que la extensión aporte una prueba criptográfica de que un precio provino de Mercado Libre, usando zkTLS / TLSNotary (TLSNotary, DECO, Reclaim Protocol u otros)? Contexto: una sesión TLS normal no produce una firma verificable por terceros (el contenido se autentica con claves simétricas que el cliente también conoce) y una extensión no tiene acceso a la sesión TLS. A investigar: coste por prueba (tiempo, datos transferidos) con páginas de ~500 KB; soporte en navegador y necesidad de proxy; quién actúa como notario y qué garantías da si es el propio servicio; madurez y mantenimiento de las implementaciones; compatibilidad con el muro de verificación y los términos de ML.
