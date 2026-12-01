# Inventario técnico de cookies y almacenamiento del navegador

**Fecha de verificación:** 1 de diciembre de 2026
**Verificado por:** perfil `docs` (Hermes), tarea Kanban `t_c3fdbcc8`
**Documentos que respalda:** [`POLITICA_DE_COOKIES.md`](./POLITICA_DE_COOKIES.md) y
[`POLITICA_DE_PRIVACIDAD.md`](./POLITICA_DE_PRIVACIDAD.md)

Este anexo existe para que el inventario publicado sea **auditable**. Cada cookie y cada clave de
almacenamiento está atada al archivo y la línea que la produce. Si mañana alguien agrega analítica,
el protocolo de la sección 9 obliga a actualizar este archivo y la política en el mismo commit.

---

## Método de verificación

**Qué se hizo:** lectura del código fuente y de las dependencias instaladas en `node_modules`, más
búsqueda exhaustiva de cualquier escritura a `document.cookie`, `localStorage`, `sessionStorage` e
`IndexedDB`, y de cualquier SDK de analítica o publicidad.

**Qué NO se hizo:** no se levantó la aplicación ni se capturó tráfico de red contra producción. El
inventario es correcto respecto del código en el checkout, pero no es una observación en vivo. La
sección 10 incluye el snippet para confirmarlo en producción.

**Versiones relevantes del entorno verificado:**

| Componente | Versión |
|---|---|
| `@supabase/ssr` | 0.10.2 |
| `@supabase/supabase-js` | ^2.103.3 |
| `next` | ^16.4.6 |
| `idb-keyval` | (dependencia de `cartStore` / `posStore` / `siiStore`) |

**Búsquedas ejecutadas** (desde la raíz del repo):

```bash
grep -rn "document\.cookie" src
grep -rn "localStorage\.\|sessionStorage\." src --include=*.ts --include=*.tsx
grep -rni "gtag\|googletagmanager\|google-analytics\|facebook.*pixel\|fbq(\|hotjar\|clarity\|posthog\|mixpanel\|@vercel/analytics" src package.json next.config.ts
grep -rn "cookies()\.set\|response\.cookies\.set" src --include=*.ts
grep -rn "name: '" src/stores/*.ts
```

---

## 1. Cookies HTTP

Todas las cookies del sitio son `sb-*`, emitidas por Supabase sobre el dominio de la tienda.

| # | Nombre | Evidencia | Atributos | Duración |
|---|---|---|---|---|
| 1 | `sb-<ref>-auth-token` | `src/lib/supabase.ts:4` (`createBrowserClient`), `src/lib/supabase.ts:77` (`cookieOptions`), `src/proxy.ts:136` (refresco en middleware) | `Path=/`, `SameSite=Lax`, `Secure` en producción, `HttpOnly=false` | `Max-Age` 400 días |
| 2 | `sb-<ref>-auth-token.<n>` | `node_modules/@supabase/ssr/dist/main/utils/chunker.js:8` (`MAX_CHUNK_SIZE = 3180`) | Ídem | Ídem |
| 3 | `sb-<ref>-auth-token-code-verifier` | `node_modules/@supabase/ssr/dist/main/createBrowserClient.js:38` (`flowType: "pkce"`), `node_modules/@supabase/auth-js/dist/main/GoTrueClient.js:654` | Ídem | Se elimina al canjear el código |

**Default confirmado en la librería** — `node_modules/@supabase/ssr/dist/main/utils/constants.js:4`:

```js
exports.DEFAULT_COOKIE_OPTIONS = {
    path: "/",
    sameSite: "lax",
    httpOnly: false,
    maxAge: 400 * 24 * 60 * 60,   // 34.560.000 s = 400 días
};
```

**Cookie descartada tras verificar:** `sb-<ref>-auth-token-user`. `@supabase/auth-js` la escribe
solo si existe `userStorage`, y `createBrowserClient.js:44-50` lo asigna únicamente cuando se pasa
`cookies.encode === 'tokens-only'`. Este proyecto no pasa esa opción, así que **esa cookie no
existe**. Se documenta el descarte para que nadie la agregue al inventario por copiar de otro
proyecto.

**Sin cookies propias del proyecto:** no hay `document.cookie =` en `src/`. La única escritura de
cookies fuera de Supabase son los `response.cookies.set` de `src/proxy.ts:136` (refresco de sesión),
`src/app/api/auth/session-sync/route.ts:93` y `src/app/api/auth/sso/route.ts:74`, que reenvían
cookies `sb-*` ya existentes.

**Limpieza:** `src/proxy.ts:250-253` borra todas las cookies `sb-*` cuando detecta un formato
corrupto, para cortar el loop de autenticación.

---

## 2. `localStorage`

| # | Clave | Evidencia | Se escribe cuando |
|---|---|---|---|
| 4 | `theme` | `src/providers/ThemeProvider.tsx:48` (default `storageKey = 'theme'`), `:55` (lectura), `:81` (escritura) | El usuario cambia el tema |
| 5 | `yahpos.login.email` | `src/app/(auth)/login/page.tsx:27` (constante), `:143` (set), `:144` (remove) | Marca «recordarme»; se borra al desmarcar |
| 6 | `pendingOrderId` | `src/app/(cart)/flow-confirmation/page.tsx:25` (lectura), `:43` (remove) | Se inicia un pago con redirección |
| 7 | `yahpos_hardware_printer` | `src/lib/hardware/printer.ts:5`, `:9`, `:15`, `:220` | Un operador configura la impresora del POS |
| 8 | `yahpos-tenant:customer-display:<storeId>` | `src/lib/hooks/useCustomerDisplaySync.ts:67` | Se usa el display de cliente del POS |
| 9 | `yahpos-tenant:<storeId>:yahpos-auth` | `src/stores/authStore.ts:309` (nombre), `:310` (`createTenantStorage`), `src/lib/tenant-state.ts:3` y `:76-79` (prefijo) | Se inicia sesión |

**Nota sobre el prefijo multi-tienda:** `src/lib/tenant-state.ts:76-79`:

```ts
function tenantKey(name: string, storeId: string | null): string | null {
  if (!storeId) return null
  return `${TENANT_STORAGE_PREFIX}${storeId}:${name}`
}
```

Sin tienda activa la clave no se escribe (`return null`). Por eso en el dominio raíz el
almacenamiento queda vacío.

**Claves legacy que se purgan** — `src/lib/tenant-state.ts:6-12`: `austral-market-pos-session`,
`sii-storage`, `austral-market-cart`, `yahpos-customer-display-state`, `yahpos-auth` sin prefijo.
`purgeLegacyTenantKeys()` las elimina, así que no forman parte del inventario vigente.

---

## 3. `IndexedDB`

Base `keyval-store`, almacén `keyval` (default de `idb-keyval`, ver
`node_modules/idb-keyval/dist/index.js:29`).

| # | Clave | Evidencia | Contenido |
|---|---|---|---|
| 10 | `yahpos-tenant:<storeId>:austral-market-cart` | `src/stores/cartStore.ts:139` (nombre), `:140` (`createTenantStorage(idbStorage)`), `:36-45` (adaptador) | Carrito |
| 11 | `yahpos-tenant:<storeId>:austral-market-pos-session` | `src/stores/posStore.ts:630`, `:631`, `:202-206` | Ventas pendientes de sync, documentos SII pendientes, movimientos de caja, historial, log de auditoría |
| 12 | `yahpos-tenant:<storeId>:sii-storage` | `src/stores/siiStore.ts:207`, `:209`, `:7-15` | Estado de la UI de facturación |

**Corrección aplicada durante la verificación:** el primer borrador ubicaba `yahpos-auth` en
IndexedDB. Es incorrecto: `authStore.ts:12-14` define `localStateStorage` sobre
`window.localStorage`, así que esa clave vive en `localStorage` (fila 9). Se corrigió antes de
publicar.

---

## 4. `sessionStorage`

| # | Clave | Evidencia | Contenido |
|---|---|---|---|
| 13 | `sii-pruebas-folio:<storeId>:<tipo>` | `src/app/admin/facturacion/pruebas/components/PruebasSiiPanel.tsx:169` (prefijo), `:225` (set), `:241` (remove) | Marca de tiempo del último envío de prueba al SII |

---

## 5. `Cache Storage` (service worker)

El service worker se registra solo cuando hay tienda resuelta — `src/components/pos/PwaManager.tsx:23`.
Sin tienda, se desregistra (`:8-13`).

Las cachés permitidas están en `next.config.ts:24-35` (`STATIC_ASSET_CACHE_NAMES`):

| Caché | Vigencia (`maxAgeSeconds`) |
|---|---|
| `google-fonts-webfonts` | 31.536.000 (1 año) |
| `google-fonts-stylesheets` | 604.800 (7 días) |
| `static-font-assets` | 604.800 (7 días) |
| `static-image-assets` | 2.592.000 (30 días) |
| `next-static-js-assets` | 86.400 (1 día) |
| `next-image` | 86.400 (1 día) |
| `static-audio-assets` | 86.400 (1 día) |
| `static-video-assets` | 86.400 (1 día) |
| `static-js-assets` | 86.400 (1 día) |
| `static-style-assets` | 86.400 (1 día) |

Más el precache de Workbox que genera `public/sw.js` en cada build.

**Sobre las dos cachés de Google Fonts:** las reglas existen porque vienen del array por defecto de
`@ducanh2912/next-pwa` y se conservan por allowlist. Pero las tipografías se cargan con
`next/font/google` (`src/app/layout.tsx:2`), que las descarga en el build y las sirve desde el
propio dominio. **No hay request a `fonts.googleapis.com` en tiempo de ejecución**, así que esas
cachés quedan vacías. La CSP de `src/proxy.ts:25` y `:28` permite esos dominios por herencia, no
porque se usen.

---

## 6. Evidencia negativa: lo que NO existe

| Categoría | Resultado de la búsqueda |
|---|---|
| `document.cookie` en código propio | **0 coincidencias** |
| Google Analytics / GTM | **0 coincidencias** en `src`, `package.json`, `next.config.ts` |
| Meta Pixel / `fbq` | **0 coincidencias** |
| Hotjar, Clarity, PostHog, Mixpanel | **0 coincidencias** |
| `@vercel/analytics`, `@vercel/speed-insights` | **No están en `package.json`** |
| Banner o componente de consentimiento | **No existe** ningún archivo `*consent*`, `*cookie-banner*` o similar en `src` |
| Cookies de terceros en el sitio público | **Ninguna**. El único iframe del proyecto está en `src/components/admin/PendingAdjustmentsTab.tsx:449` (vista de PDF, admin) |
| Cookies de sesión propias del framework | **Ninguna**. Next 16 no emite cookies por defecto |

**Consecuencia de diseño:** al no existir almacenamiento no esencial, el sitio no muestra banner de
consentimiento. Esto es correcto, no una omisión: pedir consentimiento para cookies que no existen
sería una declaración engañosa.

---

## 7. Discrepancias detectadas en la página `/privacidad` actual

La página vigente (`src/app/(shop)/privacidad/page.tsx`) se redactó como texto de marketing y no
cumple el estándar de información exigible. Hallazgos:

| # | Línea | Problema | Acción propuesta |
|---|---|---|---|
| 1 | `:83` | «Protegido por encriptación de grado militar AES-256» — no describe una medida verificable del servicio | **Eliminar.** Reemplazado por la tabla de medidas reales (§10 de la nueva política) |
| 2 | `:33` | Dice que recopila «nombre, RUT, correo y datos transaccionales», pero omite teléfono, dirección, puntos, datos del POS y logs | Corregido: tabla de categorías |
| 3 | — | No informa **base legal** de ningún tratamiento | Corregido: tabla de finalidad/fundamento |
| 4 | — | No informa **plazos de conservación** | Corregido: 6 años para lo tributario, con fuente |
| 5 | — | No identifica al **responsable** (razón social, RUT) ni distingue responsable de encargado | Corregido |
| 6 | — | No informa **destinatarios** ni **transferencias internacionales** | Corregido |
| 7 | `:75` | «contactarnos a través de los canales oficiales» — no hay canal ni procedimiento | Corregido: correo, requisitos y plazo |
| 8 | — | No tiene **versión ni fecha** | Corregido: v1.0, 2026-12-01 |
| 9 | — | No menciona cookies ni enlaza a una política de cookies | Corregido: enlace a `/politica-de-cookies` |
| 10 | — | La ruta `/politica-de-cookies` **no existe**; el pie solo enlaza `/privacidad` y `/terminos` | Pendiente: crear la ruta (ver sección 11) |

---

## 8. Campos que el dueño debe completar antes de publicar

| Campo | Estado | Dónde |
|---|---|---|
| Domicilio legal del responsable | **Falta** | Cabecera de ambas políticas |
| Existencia real del buzón `privacidad@yahpos.com` | **No verificado.** Aparece en la página actual, pero no hay evidencia de que reciba correo | Ambas políticas |
| Confirmación de que el RUT 21012281-8 corresponde a Austral Market SpA | **Parcialmente verificado.** Proviene del certificado SII del emisor (`docs/arquitectura/DECISIONES.md:125`) y de la razón social en `docs/auditorias/simulation-report.md`, que es un reporte **mock** | Cabecera de ambas políticas |
| Nombre y contacto del delegado de protección de datos | **No aplica hoy.** La Ley 21.719 lo exigirá desde el 15-10-2027 según el volumen de tratamiento | Agregar antes de esa fecha |
| Plazo de retención de logs de Vercel | **No verificado.** No está configurado en el código; depende del plan contratado | §7 de la política de privacidad |
| Plazo de respuesta a solicitudes de derechos (15 días hábiles) | **Compromiso asumido en el texto**, no un plazo legal citado | §8 de la política de privacidad |

---

## 9. Protocolo cuando se agregue una cookie o un script nuevo

Cualquier PR que agregue analítica, publicidad, A/B testing, chat o un embed de terceros **debe**
incluir, en el mismo commit:

1. **Actualizar la tabla de §5** de `POLITICA_DE_COOKIES.md` con nombre, finalidad, duración,
   tercero y base legal.
2. **Subir la versión** y agregar la fila en §11 (historial de cambios).
3. **Actualizar este anexo** con la evidencia (`archivo:línea`) que produce la cookie.
4. **Implementar el bloqueo previo**: el script no se carga hasta el consentimiento. Sin esto, el
   cambio no es mergeable.
5. **Implementar el banner** con rechazo de igual jerarquía visual que la aceptación.
6. **Implementar la revocación** con enlace permanente en el pie.
7. **Registrar la prueba del consentimiento** (fecha, versión de la política, elección).

Los puntos 4 a 7 son obligatorios desde el 15-10-2027 por la Ley 21.719; adelantarlos evita
reescribir la implementación.

---

## 10. Cómo confirmar el inventario en producción

Pegar en la consola del navegador, en el dominio de la tienda, después de iniciar sesión:

```js
// Cookies visibles para JS (HttpOnly=false en todas las nuestras)
console.table(document.cookie.split('; ').map(c => {
  const i = c.indexOf('=');
  return { nombre: c.slice(0, i), largo: c.length - i - 1 };
}));

// localStorage
console.table(Object.keys(localStorage).map(k => ({ clave: k, bytes: localStorage[k].length })));

// sessionStorage
console.table(Object.keys(sessionStorage).map(k => ({ clave: k, bytes: sessionStorage[k].length })));

// Cache Storage
caches.keys().then(ks => console.table(ks));
```

**Resultado esperado:** solo claves `sb-*` en cookies; `theme`, `yahpos.login.email`,
`yahpos-tenant:*` en `localStorage`; `sii-pruebas-folio:*` en `sessionStorage` (solo admin); las
cachés de la sección 5. **Cualquier otro nombre es una discrepancia** y debe documentarse acá.

Las cookies `HttpOnly=true` no aparecen en `document.cookie`; para verlas, usar DevTools →
Application → Cookies. En este proyecto no hay ninguna, porque `DEFAULT_COOKIE_OPTIONS` fija
`httpOnly: false`.

---

## 11. Pendiente de implementación (no es documentación)

La ruta `/politica-de-cookies` **no existe** en `src/app/(shop)/`. Este perfil (`docs`) tiene
prohibido editar `.tsx`, así que la implementación se delegó a una tarjeta separada del perfil
`frontend`.

Requisitos de esa implementación:

1. Crear `src/app/(shop)/politica-de-cookies/page.tsx` con el texto de
   `docs/legal/POLITICA_DE_COOKIES.md`.
2. Reemplazar el contenido de `src/app/(shop)/privacidad/page.tsx` con el texto de
   `docs/legal/POLITICA_DE_PRIVACIDAD.md`.
3. Agregar el enlace «Cookies» al pie (`src/components/layout/Footer.tsx`), junto a «Legal» y
   «Privacidad».
4. Mantener el estilo visual del resto de las páginas legales (`glass-card`, `max-w-4xl`).
5. Completar los `[COMPLETAR]` con los datos de la sección 8 antes de publicar.
