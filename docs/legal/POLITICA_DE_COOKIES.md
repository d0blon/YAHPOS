# Política de Cookies y Tecnologías Similares

**Versión:** 1.0
**Fecha de publicación:** 1 de diciembre de 2026
**Última revisión de contenido técnico:** 1 de diciembre de 2026
**Ruta pública prevista:** `/politica-de-cookies`

| Campo | Valor |
|---|---|
| Responsable del sitio | Austral Market SpA — RUT 21012281-8 |
| Domicilio legal | `[COMPLETAR ANTES DE PUBLICAR]` |
| Correo de privacidad | privacidad@yahpos.com |
| Correo de contacto general | contacto@yahpos.com |
| Plataforma tecnológica | YAHPOS! Tech (proveedor, actúa como encargado del tratamiento) |

> **Estado de este documento:** texto listo para publicación, salvo el domicilio legal marcado
> `[COMPLETAR]`. La verificación técnica que respalda cada fila del inventario está en
> [`INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md`](./INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md), con
> archivo y línea del código que genera cada cookie y cada clave de almacenamiento.

---

## 1. Qué cubre esta política

Esta política informa qué cookies y qué otras formas de almacenamiento en el navegador usa este
sitio: `localStorage`, `sessionStorage`, `IndexedDB` y `Cache Storage` (caché del service worker).

No usamos cookies ni identificadores con fines publicitarios, de perfilamiento ni de analítica de
terceros. El inventario de las secciones 5 a 7 es exhaustivo: **todo lo que el sitio guarda en el
navegador aparece listado ahí**.

---

## 2. Marco legal aplicable

| Norma | Estado a la fecha de esta política | Qué aporta |
|---|---|---|
| **Ley 19.628**, sobre protección de la vida privada | **Vigente** | Regla general: el tratamiento de datos personales requiere consentimiento del titular o autorización legal, y solo puede hacerse para las finalidades permitidas por el ordenamiento |
| **Ley 21.719**, que regula la protección y el tratamiento de los datos personales y crea la Agencia de Protección de Datos Personales | **No vigente.** Publicada el 13-12-2024; su vigencia fue postergada al **15 de octubre de 2027** por la **Ley 21.855** (Diario Oficial 23-11-2026) | Cuando entre en vigencia reemplazará el régimen de la Ley 19.628 y exigirá consentimiento previo, inequívoco y revocable, entre otras obligaciones |
| **Ley 19.496**, sobre protección de los derechos de los consumidores | Vigente | Deber de información veraz y oportuna al consumidor en el comercio electrónico |

**Advertencia relevante:** Chile no tiene una ley específica de cookies equivalente al artículo 22
de la LSSI española. Las cookies que identifican a una persona son datos personales y, por lo tanto,
se rigen por las reglas generales de la Ley 19.628 —hoy— y de la Ley 21.719 —desde el 15-10-2027—.
Esta política se redactó para cumplir con ambos regímenes, de modo que no haya que reescribirla
cuando entre en vigencia la Ley 21.719.

---

## 3. Resumen: qué encontrará en este sitio

**Solo almacenamiento estrictamente necesario y de preferencias.**

- **No** usamos Google Analytics, Google Tag Manager, Meta Pixel ni ningún otro medidor de audiencia.
- **No** usamos cookies publicitarias, de retargeting ni de redes sociales.
- **No** creamos perfiles de navegación ni vendemos datos a terceros.
- **No** mostramos un banner de consentimiento, y esto es deliberado: no hay cookies no esenciales
  que consentir. Un banner que pidiera permiso para algo que no ocurre sería información engañosa.

Si en el futuro se incorpora analítica, publicidad o cualquier cookie no esencial, esta política
cambiará de versión **antes** de que esa cookie se active, y el sitio pedirá consentimiento previo
con un mecanismo que permita rechazar con la misma facilidad con que se acepta (ver sección 10).

---

## 4. Categorías de almacenamiento

| Categoría | ¿Se usa hoy? | Requiere consentimiento previo | Detalle |
|---|---|---|---|
| **Estrictamente necesarias** | **Sí** | No | Sostienen el inicio de sesión y la operación de la tienda. Sin ellas el sitio no funciona |
| **Preferencias** | **Sí** | No (se activan por acción del usuario) | Tema visual, correo recordado, configuración de impresora. Solo se escriben cuando el usuario las elige |
| **Analítica / medición** | **No** | Sí, cuando exista | No hay ninguna implementada |
| **Publicidad / marketing** | **No** | Sí, cuando exista | No hay ninguna implementada |
| **Redes sociales / contenido embebido** | **No** | Sí, cuando exista | No hay iframes de terceros en el sitio público |

---

## 5. Inventario de cookies

Todas las cookies del sitio son **propias** (se sirven desde el dominio de la tienda) y las emite la
capa de autenticación. El sufijo `<ref>` corresponde al identificador del proyecto de Supabase que
usa esta instalación.

### 5.1 Cookies estrictamente necesarias

| Cookie | Finalidad | Duración | Tercero / emisor | Atributos |
|---|---|---|---|---|
| `sb-<ref>-auth-token` | Mantener la sesión iniciada. Contiene el token de acceso (JWT), el token de refresco y los metadatos de la sesión que el servidor necesita para autenticar cada request | Hasta **400 días** (`Max-Age` = 34.560.000 s). El token de acceso que contiene dura 1 hora (valor por defecto de Supabase) y se renueva automáticamente mientras la sesión esté activa | Supabase, sobre el dominio de la tienda (cookie propia). Emitida por `@supabase/ssr` | `Path=/`, `SameSite=Lax`, `Secure` en producción, `HttpOnly=false` |
| `sb-<ref>-auth-token.0`, `.1`, … | El mismo contenido de la cookie anterior, dividido en fragmentos de 3.180 caracteres cuando la sesión no cabe en una sola cookie | Igual que la cookie que fragmentan | Ídem | Ídem |
| `sb-<ref>-auth-token-code-verifier` | Verificador del flujo PKCE: evita que un tercero pueda canjear el código de autorización si intercepta la redirección de login (incluido el inicio de sesión con Google) | Se elimina al completarse el intercambio del código (segundos o minutos) | Ídem | Ídem |

**Por qué `HttpOnly=false`:** el cliente de navegador de Supabase necesita leer y escribir esta
cookie para refrescar la sesión. Es una decisión de diseño de la librería, no una omisión. La
mitigación aplicada es la política de seguridad de contenido (CSP) con nonce por request, que
restringe la ejecución de scripts a los del propio sitio.

### 5.2 Cookies de preferencias

Ninguna. Las preferencias se guardan en `localStorage`, no en cookies (sección 6).

### 5.3 Cookies de analítica, publicidad y terceros

**Ninguna.** No hay cookies de Google, Meta, TikTok, LinkedIn, Hotjar, Clarity, PostHog, Mixpanel
ni de ninguna otra plataforma de medición o publicidad.

---

## 6. Almacenamiento local del navegador

Además de cookies, el sitio guarda datos en el navegador. No se transmiten en cada request (a
diferencia de las cookies), pero siguen siendo información almacenada en su dispositivo y se
informan por transparencia.

### 6.1 `localStorage`

| Clave | Qué guarda | Duración | Se escribe cuando |
|---|---|---|---|
| `theme` | Preferencia de tema visual (claro/oscuro) | Hasta que borre los datos del sitio | El usuario cambia el tema |
| `yahpos.login.email` | El correo electrónico escrito en el formulario de acceso, para no reescribirlo | Hasta que borre los datos del sitio, o hasta desmarcar «recordarme» | El usuario marca «recordarme» al iniciar sesión |
| `pendingOrderId` | Identificador de la orden en curso, para recuperarla después de volver de la pasarela de pago | Se elimina al confirmarse la orden | Se inicia un pago con redirección |
| `yahpos_hardware_printer` | Configuración de la impresora térmica del punto de venta | Hasta que borre los datos del sitio | Un operador configura la impresora (solo en el POS) |
| `yahpos-tenant:customer-display:<tienda>` | Estado que se muestra en la pantalla secundaria del cliente en el POS | Hasta que borre los datos del sitio | Se usa el display de cliente (solo en el POS) |
| `yahpos-tenant:<tienda>:yahpos-auth` | Sesión de la aplicación: usuario, rol y tienda activa | Hasta cerrar sesión | Se inicia sesión |

### 6.2 `IndexedDB`

Base de datos local `keyval-store`, almacén `keyval`. Se usa para los datos operativos que deben
sobrevivir a un corte de conexión. **Todas las claves llevan el prefijo `yahpos-tenant:<tienda>:`**
para que los datos de una tienda no se mezclen con los de otra.

| Clave | Qué guarda | Duración |
|---|---|---|
| `yahpos-tenant:<tienda>:austral-market-cart` | Contenido del carrito de compra | Hasta que se completa o se vacía el carrito |
| `yahpos-tenant:<tienda>:austral-market-pos-session` | Sesión de punto de venta: ventas pendientes de sincronizar, documentos SII pendientes, movimientos de caja y registro de auditoría local | Hasta cerrar sesión |
| `yahpos-tenant:<tienda>:sii-storage` | Estado de la interfaz de facturación electrónica | Hasta cerrar sesión |

> El detalle de `austral-market-pos-session` incluye datos operativos del negocio (montos, medios de
> pago, folios). Se guardan localmente para permitir operar sin conexión y se sincronizan con el
> servidor cuando vuelve la red. No se comparten con terceros.

### 6.3 `sessionStorage`

| Clave | Qué guarda | Duración |
|---|---|---|
| `sii-pruebas-folio:<tienda>:<tipo>` | Marca de tiempo del último envío de prueba al SII, para evitar duplicados por doble clic | Hasta cerrar la pestaña |

---

## 7. Service worker y caché del navegador

El sitio registra un service worker (`/sw.js`) que guarda en `Cache Storage` los archivos estáticos
para que la tienda y el punto de venta carguen rápido y funcionen con conectividad intermitente. No
contiene datos personales: son archivos del propio sitio (JavaScript, CSS, imágenes, tipografías).

| Caché | Contenido | Vigencia máxima |
|---|---|---|
| Precache de Workbox | Assets del build de la aplicación | Se renueva con cada despliegue |
| `static-image-assets` | Imágenes de productos y del sitio | 30 días |
| `static-js-assets`, `static-style-assets`, `next-static-js-assets`, `next-image` | JavaScript, CSS e imágenes optimizadas | 1 día |
| `static-font-assets`, `google-fonts-stylesheets` | Tipografías | 7 días |
| `google-fonts-webfonts` | Tipografías | 1 año |
| `static-audio-assets`, `static-video-assets` | Audio y video | 1 día |

**Nota sobre tipografías:** las fuentes se sirven desde el propio dominio (se descargan en el build
con `next/font`). Las reglas de caché para `fonts.gstatic.com` y `fonts.googleapis.com` existen en
el service worker generado pero **no se activan en la práctica**, porque el sitio no hace requests a
Google en tiempo de ejecución. No hay transferencia de su IP a Google por este concepto.

El service worker se registra solo cuando el sitio resuelve una tienda (subdominio de tienda). En el
dominio raíz se desregistra.

---

## 8. Terceros y transferencias internacionales

| Proveedor | Rol | Qué recibe | Cookies en su dominio |
|---|---|---|---|
| **Supabase** | Encargado: autenticación y base de datos | Credenciales, sesión, datos de la cuenta y de las transacciones | No aplica: la cookie se emite en el dominio de la tienda |
| **Vercel** | Encargado: hosting y entrega del sitio | Logs técnicos de request (IP, user-agent) | No |
| **Pasarelas de pago** (MercadoPago, Transbank Webpay, Tuu) | Responsables independientes durante el pago | Datos de la transacción y del medio de pago | **Sí**, en el dominio de cada pasarela, bajo su propia política. No las controlamos ni las listamos aquí |
| **Blumi** | Encargado: emisión de documentos tributarios electrónicos | Datos del emisor y del documento | No: es una integración servidor a servidor |

Los proveedores de infraestructura (Supabase, Vercel) pueden almacenar datos fuera de Chile. Al
usar el sitio usted consiente esta transferencia, que es necesaria para prestar el servicio. La
Ley 21.719, cuando entre en vigencia, exigirá formalizar estas transferencias con garantías
contractuales adecuadas; el proveedor deberá actualizar esta sección antes del 15-10-2027.

**No vendemos, arrendamos ni cedemos datos personales a terceros con fines publicitarios.**

---

## 9. Cómo ver y borrar lo que el sitio guarda

### 9.1 Desde el propio sitio

- **Cerrar sesión** elimina la cookie de sesión `sb-<ref>-auth-token` y las claves de sesión y de
  tienda activa del almacenamiento local.
- **Desmarcar «recordarme»** en el formulario de acceso elimina `yahpos.login.email`.

### 9.2 Desde el navegador

| Navegador | Ruta |
|---|---|
| Chrome / Edge | Configuración → Privacidad y seguridad → Cookies y otros datos de sitios → Ver todos los datos y permisos del sitio |
| Firefox | Ajustes → Privacidad y seguridad → Cookies y datos del sitio → Administrar datos |
| Safari | Preferencias → Privacidad → Gestionar datos de sitios web |

Borrar los datos del sitio cierra su sesión. Deberá volver a iniciar sesión; no se pierde ninguna
compra ya confirmada, porque las órdenes viven en el servidor y no en el navegador.

### 9.3 Bloqueo total

Si bloquea todas las cookies, el sitio seguirá mostrando el catálogo, pero **no podrá iniciar sesión
ni comprar**, porque la autenticación depende de la cookie de sesión. Es la consecuencia esperable
de que la única cookie existente sea la que sostiene el acceso.

---

## 10. Consentimiento y cómo revocarlo

**Hoy no se solicita consentimiento porque no hay nada que consentir.** Todas las cookies del sitio
son estrictamente necesarias y están exentas de consentimiento previo: sin ellas no hay inicio de
sesión ni carrito. Las preferencias se activan por una acción explícita del usuario, no por defecto.

Si en el futuro se incorpora almacenamiento no esencial, el proveedor se compromete a:

1. **Bloquearlo antes del consentimiento.** La cookie o el script no se carga hasta que el usuario
   acepte. No se usa consentimiento implícito ni «al continuar navegando usted acepta».
2. **Pedir consentimiento previo, inequívoco y específico**, con una acción afirmativa.
3. **Ofrecer rechazo tan fácil como la aceptación**: mismo nivel visual, misma cantidad de clics.
4. **Permitir revocar** en cualquier momento, con la misma facilidad, desde un enlace permanente en
   el pie del sitio.
5. **Versionar esta política antes** de activar la nueva categoría e incorporarla al inventario de
   la sección 5.
6. **Registrar la prueba del consentimiento**, porque la Ley 21.719 pone en el responsable la carga
   de probar que lo obtuvo.

---

## 11. Cambios y versionado

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-12-01 | Versión inicial. Inventario verificado contra el código en producción: 2 cookies de Supabase (una fragmentable), 6 claves de `localStorage`, 3 de `IndexedDB`, 1 de `sessionStorage` y 10 cachés de service worker. Sin analítica ni publicidad |

Cada cambio de contenido sube la versión y queda registrado en esta tabla. La fecha de la cabecera
es la de la última modificación efectiva, no la de la última visita.

---

## 12. Contacto

Para consultas sobre cookies, para ejercer sus derechos sobre datos personales o para pedir el
detalle de un tratamiento:

**privacidad@yahpos.com**

Ver también la [Política de Privacidad](/privacidad), que explica qué datos personales tratamos,
con qué finalidad, por cuánto tiempo y cómo ejercer sus derechos.
