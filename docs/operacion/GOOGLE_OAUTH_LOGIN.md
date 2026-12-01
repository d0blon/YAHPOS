# Login con Google — configuración, variables de entorno y handoff a `*.yahpos.cl`

**Vigente desde:** 2026-12-01 · **Responsable:** backend/infra · **Alcance:** login OAuth con
Google en YAHPOS! (Next.js 16 + Supabase Auth) y propagación de la sesión a los subdominios de
tenant.

Este documento permite **recrear o mantener** el login sin conocimiento previo: qué se configura en
Google Cloud, qué en Supabase, qué en el entorno de la app y cómo viaja la sesión de `yahpos.cl` a
`*.yahpos.cl`.

> **Regla de oro.** Los secretos (`client secret`, `SESSION_SECRET`, service role) **no se escriben
> acá ni en el repo**. Este documento dice *dónde* viven y *cómo* rotarlos, nunca su valor.

---

## 0. Cómo funciona (dos modos, una sola sesión)

El botón del login siempre apunta a `GET /api/auth/sso` en el dominio raíz. Esa ruta **decide** qué
flujo usar (`src/app/api/auth/sso/route.ts:15-49`):

| | **Modo A — OAuth hospedado por Supabase** (fallback) | **Modo B — OAuth directo contra Google** (preferido) |
|---|---|---|
| Se activa cuando | falta alguna variable de §3.1 | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET` y redirect URI resuelto están presentes |
| Entrada efectiva | `/api/auth/sso` → `signInWithOAuth` | `/api/auth/sso` → **302** a `/api/auth/login` |
| Quién habla con Google | Supabase Auth | La app (`src/lib/auth/google-oauth.ts`) |
| `redirect_uri` ante Google | `https://<PROJECT_REF>.supabase.co/auth/v1/callback` | `https://yahpos.cl/api/auth/callback` (o `OAUTH_REDIRECT_URI`) |
| Canje del `code` | `exchangeCodeForSession` (PKCE de Supabase) | `exchangeGoogleAuthorizationCode` (client secret en el servidor) |
| Validación de identidad | Supabase valida el `id_token` | La app: firma RS256 + `iss`/`aud`/`exp`/`nonce` + `email_verified` |
| `state` | Lo maneja Supabase (PKCE) | Firmado con `SESSION_SECRET` + cookie `yahpos-oauth-state` |
| Sesión resultante | Cookies `sb-*` de Supabase | **La misma**: `signInWithIdToken` emite sesión de Supabase |

En los dos modos el ruteo posterior (perfil incompleto, tienda, developer, origin confiable) vive en
`src/lib/auth/post-login.ts` y las cookies se escriben con la **misma política de dominio**
(`src/lib/config/session-cookie.ts`, §4).

### 0.1 Modo B, paso a paso

```
Navegador                    App (Next.js)                        Google
   │  click "Continuar con Google" (en <tienda>.yahpos.cl)
   ├───────────────────────────►│ GET /api/auth/sso  (ROOT)
   │                            ├─ 302 /api/auth/login            (Modo B configurado)
   │◄───────────────────────────┤
   ├───────────────────────────►│ GET /api/auth/login
   │                            │  state = HMAC(nonce, next, from_origin) + SESSION_SECRET
   │                            │  cookie HttpOnly yahpos-oauth-state (Path=/api/auth, 600 s)
   │◄── 302 accounts.google.com ┤  scope=openid email profile, redirect_uri exacta
   │  consentimiento ───────────────────────────────────────────►│
   │◄── 302 /api/auth/callback?code=…&state=… ──────────────────┤
   ├───────────────────────────►│ GET /api/auth/callback
   │                            │  1. state: firma + exp + igual a la cookie + from_origin
   │                            │  2. canje del code en oauth2.googleapis.com/token
   │                            │  3. id_token: RS256 (JWKS), iss, aud, exp, nonce, email_verified
   │                            │  4. signInWithIdToken → sesión de Supabase
   │                            │  5. routeAfterLogin (perfil/tienda/developer/origin)
   │◄───────────────────────────┤  Set-Cookie sb-* con Domain=.yahpos.cl (prod)
```

### 0.2 Piezas y archivos (evidencia)

| Paso | Archivo | Qué hace |
|---|---|---|
| Botón | `src/app/(auth)/login/page.tsx:163-181` | Navega a `{NEXT_PUBLIC_ROOT_ORIGIN}/api/auth/sso?from_origin=…&next=…`. **Nunca** inicia OAuth en el subdominio. |
| Selector de flujo | `src/app/api/auth/sso/route.ts:15-49` | Si el OAuth directo está configurado, deriva a `/api/auth/login`; si no, usa el flujo de Supabase. |
| Inicio directo | `src/app/api/auth/login/route.ts:29-86` | Valida `from_origin`, exige config, firma el `state`, setea la cookie de flujo y redirige a Google con los 3 scopes. |
| Cliente Google | `src/lib/auth/google-oauth.ts` | `GOOGLE_OAUTH_SCOPES` (30), `readGoogleOAuthConfig` (127), `buildGoogleAuthorizationUrl` (152), `exchangeGoogleAuthorizationCode` (180), `verifyGoogleIdToken` (279). |
| `state` | `src/lib/auth/oauth-state.ts` | HMAC-SHA256 con `SESSION_SECRET` (mín. 32), TTL 600 s, binding con cookie, `looksLikeSealedOAuthState` para distinguir el flujo. |
| Callback | `src/app/api/auth/callback/route.ts:73-202` (`handleDirectFlow`), `:204-268` (`GET`) | Detecta el flujo por la forma del `state` (231), valida, canjea, emite sesión y rutea. El camino de Supabase queda como fallback. |
| Ruteo post-login | `src/lib/auth/post-login.ts:35,56` | `redirectViaSessionSync` y `routeAfterLogin`, compartidos por ambos modos. |
| Política de cookies | `src/lib/config/session-cookie.ts:51-95` | `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` → `Domain` de las cookies de sesión, en todos los escritores. |
| Handoff | `src/app/api/auth/session-sync/route.ts:6-94` | `setSession` y cookies en el host de destino; se usa para dominios propios y como respaldo. |
| Boundary de origen | `src/lib/auth/sso-target.ts:99-137` | `resolveTrustedSsoOrigin`: root, subdominios con tienda activa o `custom_domain` verificado. Falla cerrado. |
| Fail-safe OAuth | `src/proxy.ts` | Si el `code` llega al root `/`, lo reenvía a `/api/auth/callback`. |
| Rutas públicas | `src/proxy.ts` | `/api/auth/callback` y `/api/auth/session-sync` no exigen sesión. |

---

## 1. Google Cloud Console — configuración paso a paso

> Requiere la **cuenta dueña del proyecto** (o rol `Owner`/`Editor`). Los pasos son idempotentes: si
> el recurso existe, se revisa.

### 1.1 Proyecto

1. <https://console.cloud.google.com/projectselector2/home/dashboard> → seleccionar el proyecto o
   crear uno (`Nuevo proyecto`, nombre sugerido `yahpos-oauth`).
2. Anotar **Project ID** y **Project number**. No son secretos, pero se reportan; no se inventan.

### 1.2 Pantalla de consentimiento

1. <https://console.cloud.google.com/auth/overview> (*Google Auth Platform → Overview*) o
   <https://console.cloud.google.com/apis/credentials/consent> (consola clásica).
2. **User Type = External**. `Internal` solo sirve para Google Workspace del mismo dominio y deja
   fuera a los clientes de las tiendas.
3. Branding:
   - Nombre: `Yahpos`.
   - Correo de soporte: el real de `NEXT_PUBLIC_SUPPORT_EMAIL` (**D-001 pendiente**).
   - Logo 120×120 PNG.
   - Dominio autorizado: `yahpos.cl`.
   - Inicio: `https://yahpos.cl`.
   - Privacidad: `https://yahpos.cl/privacidad`.
   - Términos: `https://yahpos.cl/terminos` (solo si la ruta existe).
4. **Publishing status = In production** (`Publicar app`). En `Testing` solo entran los *test users*
   y el resto recibe `access_blocked` (§5.2).

### 1.3 Scopes

Dejar **solo** estos tres (no sensibles; no disparan verificación de Google):

| Scope | Para qué |
|---|---|
| `openid` | Identidad OIDC (`sub`). |
| `https://www.googleapis.com/auth/userinfo.email` | Email y estado de verificación. |
| `https://www.googleapis.com/auth/userinfo.profile` | Nombre y foto. |

El Modo B los fija en código (`GOOGLE_OAUTH_SCOPES`, `google-oauth.ts:30`). El Modo A usa los del
proveedor configurado en Supabase (§1.5): revisar que no haya extras.

### 1.4 Credencial OAuth

1. <https://console.cloud.google.com/apis/credentials> → `Crear credenciales` → **ID de cliente de
   OAuth** → **Aplicación web**. Nombre: `yahpos-web`.
2. **URIs de redireccionamiento autorizados** — registrar los que correspondan a los modos que se
   usarán (Google exige coincidencia exacta, sin comodines):

   ```
   https://yahpos.cl/api/auth/callback                      ← Modo B (obligatorio si se usa)
   https://<PROJECT_REF>.supabase.co/auth/v1/callback       ← Modo A (fallback)
   http://localhost:3000/api/auth/callback                  ← Modo B en desarrollo
   ```

   - `<PROJECT_REF>` sale de `NEXT_PUBLIC_SUPABASE_URL` (`https://<ref>.supabase.co`).
   - Proyecto Supabase de staging → **su propio** callback.
3. **Orígenes autorizados de JavaScript**: vacío (flujo server-side, sin `gsi/client`).
4. Guardar y copiar `Client ID` y `Client secret` (el secret no se vuelve a mostrar).

### 1.5 Cargar las credenciales

- **Modo B:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_REDIRECT_URI` y `SESSION_SECRET` en
  Vercel (Production y Preview) y `.env.local` (§3).
- **Modo A:** las mismas credenciales en <https://supabase.com/dashboard/project/_/auth/providers>
  → **Google** → `Enable` → pegar → confirmar scopes → `Save`.

Los dos consumidores pueden convivir: el Modo B gana cuando está configurado y el A queda como
respaldo.

---

## 2. Redirect URIs: tres capas, ninguna con comodines en Google

| Capa | Dónde se configura | Valor exacto | ¿Comodines? |
|---|---|---|---|
| 1. Google → destino | Google Cloud → Credenciales → *URIs de redireccionamiento autorizados* | `https://yahpos.cl/api/auth/callback` (B)<br>`https://<PROJECT_REF>.supabase.co/auth/v1/callback` (A) | **No.** Coincidencia exacta de scheme, host, puerto y path. |
| 2. Supabase → app (`redirectTo`) | Supabase → Authentication → **URL Configuration** → *Redirect URLs* | `https://yahpos.cl/api/auth/callback`<br>`https://*.yahpos.cl/api/auth/callback`<br>`http://localhost:3000/api/auth/callback` | **Sí** (`*` = un segmento sin `.` ni `/`; `**` = cualquier secuencia). |
| 3. App → callback efectivo | `OAUTH_REDIRECT_URI` (B) o `{NEXT_PUBLIC_ROOT_ORIGIN}/api/auth/callback` (A y B si la variable falta) | debe coincidir con la capa 1 | — |

En *URL Configuration* de Supabase, además: **Site URL** = `https://yahpos.cl`. Si apunta a la raíz
sin path, el proxy reenvía el `code` a `/api/auth/callback`; funciona, pero deja un 302 extra.

### 2.1 La regla de los comodines

Google **no** admite `https://*.yahpos.cl/...`: cada subdominio sería una entrada más y un tenant
nuevo rompería el login hasta editar la consola. Por eso el callback se concentra en el apex:

1. El login, esté donde esté, navega al root (`/api/auth/sso`).
2. El callback es siempre `https://yahpos.cl/api/auth/callback` (B) o el de Supabase (A).
3. Desde ahí se devuelve al usuario a **su** host con la sesión ya creada.

Resultado: **agregar un subdominio no requiere tocar Google Cloud**.

### 2.2 Localhost

- Modo B: `http://localhost:3000/api/auth/callback` en Google y en `OAUTH_REDIRECT_URI` (o dejar que
  se derive de `NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000`).
- Modo A: el mismo URI en el allowlist de **Supabase** (el de Google sigue siendo el de Supabase).

---

## 3. Variables de entorno

### 3.1 Variables del OAuth directo

Declaradas en `src/lib/env.ts` (`ENV_SPEC`), `.env.example`, `docs/env.md` §2 y el gate
`scripts/lib/env-schema.mjs`. En los tres entornos son **opcionales/recomendadas en producción**: si
faltan, el deploy **no** falla (aviso `AVISO`), el login cae al Modo A y `/api/auth/sso` deja de
derivar a `/api/auth/login`. Un valor **presente pero inválido** sí bloquea el gate
(`blocksWhenInvalid`).

| Variable | Formato validado | Dónde se configura | Si falta |
|---|---|---|---|
| `GOOGLE_CLIENT_ID` | `^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$` | Vercel (Build + Runtime) y `.env.local` | Modo A |
| `GOOGLE_CLIENT_SECRET` | mínimo 16 caracteres; **secreto** | Vercel (Runtime, Sensitive) y `.env.local` | Modo A |
| `OAUTH_REDIRECT_URI` | `http(s)`, sin credenciales, query ni hash; path debe terminar en `/api/auth/callback` | Vercel y `.env.local` | se deriva `{ROOT_ORIGIN}/api/auth/callback` |
| `SESSION_SECRET` | mínimo **32** caracteres; **secreto** (HMAC del `state`) | Vercel (Runtime, Sensitive) y `.env.local` | Modo A |
| `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` | dominio con al menos un punto, sin scheme/puerto/path; `.yahpos.cl` en producción, **vacío** en localhost | Vercel y `.env.local` | cookies host-only: el login **no** se comparte con `*.yahpos.cl` |

Notas:

- `SESSION_SECRET` no firma la sesión (la firma Supabase); firma el `state` anti-CSRF. Rotarlo
  invalida solo logins en vuelo (TTL 600 s).
- `OAUTH_REDIRECT_URI` es la única fuente que debe coincidir **carácter por carácter** con Google.
  Si el host público no es el root (proxy, dominio alterno), se define explícita.
- El Modo A no usa estas variables de OAuth; la que también lo afecta es `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN`,
  porque la política de cookies es compartida por ambos modos (§4).
- `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` es pública a propósito: Next solo inlinea en el bundle las
  variables con prefijo `NEXT_PUBLIC_`, y el cliente de navegador necesita el mismo `Domain` para que
  el refresh de token no cree una cookie paralela host-only. No es un secreto: viaja visible en
  `Set-Cookie`.

### 3.2 Variables que ya existían y siguen siendo necesarias

| Variable | Obligatoria | Dónde | Para qué |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Sí (build + runtime) | Vercel (Build + Runtime), `.env.local` | Cliente Supabase; su host es el callback de Google en Modo A. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sí (build + runtime) | Vercel (Build + Runtime), `.env.local` | `signInWithOAuth`, `signInWithIdToken`, `setSession`. Pública por diseño. |
| `NEXT_PUBLIC_ROOT_ORIGIN` | Sí (build + runtime) | Vercel (Build + Runtime), `.env.local` | Dominio raíz del SSO y base del callback. Sin ella el proxy responde **500** (fail-closed). |
| `NEXT_PUBLIC_ROOT_DOMAIN` | Recomendada (D-001) | Vercel, `.env.local` | Host del root para resolver tenant por dominio. No interviene en el callback. |

`SUPABASE_SERVICE_ROLE_KEY` **no** se necesita para el login.

### 3.3 Verificar la configuración

```bash
npm run env:check -- --target local        # muestra nivel y estado de cada variable
npm run env:check -- --target production   # AVISO si falta una recomendada; exit 1 si es inválida
```

Salida real del 2026-12-01 en `local` (extracto): las cinco variables aparecen como `optional` con
estado `--` cuando no están en el entorno. En `production`, ausencia = `AVISO` + `exit 0`; formato
inválido = bloqueante (`exit 1`). Inventario completo: [`docs/env.md`](../env.md) §2.

### 3.4 Si agregás una variable (regla del proyecto)

Toca **tres** lugares o el deploy miente: `src/lib/env.ts` (`ENV_SPEC`), `.env.example` y
`docs/env.md` §2; y `scripts/lib/env-schema.mjs` si el gate debe bloquear por ella.

### 3.5 Rotación

**Client secret de Google:**

1. Google Cloud → Credenciales → cliente OAuth → `Restablecer secreto` (el anterior sobrevive ~24 h).
2. Actualizar **todos los consumidores**: `GOOGLE_CLIENT_SECRET` en Vercel (Production y Preview) +
   `.env.local`; y, si el Modo A sigue activo, Supabase → Auth → Providers → Google.
3. Redeploy y probar login (§6). Si falla: `redirect_uri_mismatch` (§5.1) o `code_exchange_failed`
   (secret/`redirect_uri` distintos entre autorización y canje).

**`SESSION_SECRET`:** `openssl rand -hex 32`; actualizar Vercel + `.env.local`; redeploy. No afecta
sesiones ya emitidas.

**`NEXT_PUBLIC_SESSION_COOKIE_DOMAIN`:** cambiarlo **invalida** las cookies existentes (el navegador guarda otro
`Domain`). Planificarlo como cierre de sesión masivo. Staging debe usar su propio sufijo
(`.staging.yahpos.cl`) para no compartir sesión con producción.

**`NEXT_PUBLIC_ROOT_ORIGIN`:** mueve el callback; actualizar Google, `OAUTH_REDIRECT_URI`, allowlist
de Supabase y DNS **antes** del redeploy.

**Anon key de Supabase:** Project Settings → API → `Rotate`; actualizar Vercel y `.env.local`.
**JWT secret de Supabase:** invalida todas las sesiones; no rotarlo en horario de operación.

---

## 4. Handoff de sesión a `*.yahpos.cl`

### 4.1 Mecanismo primario: `Domain` compartido

`src/lib/config/session-cookie.ts` es la **política única**. Todos los escritores de cookies de auth
la usan:

| Escritor | Archivo |
|---|---|
| Callback (ambos modos) | `src/app/api/auth/callback/route.ts` |
| Handoff | `src/app/api/auth/session-sync/route.ts` |
| Proxy (refresh de token) | `src/proxy.ts` |
| Cliente de navegador | `src/lib/supabase.ts` (`createBrowserClient` con `cookieOptions`) |

Comportamiento según `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN`:

| Entorno | Valor | Efecto |
|---|---|---|
| Producción | `.yahpos.cl` | La cookie `sb-*` nace en el apex y el navegador la envía a `yahpos.cl` **y** a `*.yahpos.cl`: el login se reconoce sin re-login. |
| Staging | `.staging.yahpos.cl` | Aísla la sesión de producción. |
| Localhost | vacío | Cookie host-only (el navegador rechaza `Domain=localhost`). |

Si **un solo** escritor usara host-only, el navegador guardaría dos cookies con el mismo nombre y la
sesión se partiría; por eso la política está centralizada y no se deriva del host de la request
(`.vercel.app` está en la lista de sufijos públicos donde `Domain` está prohibido).

> **Sobre `HttpOnly`:** las cookies `sb-*` **no** son HttpOnly, porque `createBrowserClient` las lee
> para refrescar el token. La cookie del flujo OAuth (`yahpos-oauth-state`) **sí** es HttpOnly,
> `SameSite=Lax`, `Path=/api/auth` y `Secure` en HTTPS. Si se exige HttpOnly para la sesión, hay que
> abandonar el refresh en el navegador y refrescar solo en el servidor (cambio de arquitectura, no
> de configuración).

### 4.2 Mecanismo secundario: `session-sync`

Se mantiene para: (a) `custom_domain` fuera de `.yahpos.cl`, donde el `Domain` compartido no aplica;
(b) despliegues sin `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN`. Es el mismo camino de antes:

1. `routeAfterLogin` decide el destino (`post-login.ts:56`).
2. Si el destino es otro host, redirige a
   `https://<host>/api/auth/session-sync?access_token=…&refresh_token=…&next=…`.
3. `session-sync` hace `setSession` y responde `Set-Cookie` en ese host + HTML que redirige al
   `next` sanitizado.

Costo conocido: los tokens viajan una vez en el query string (HTTPS, ruta pública, `next`
sanitizado). Mitigación: no loguear query strings en ese path. Migrar a POST o a un código de un
solo uso es una mejora pendiente.

### 4.3 Secuencia completa (usuario en `<tienda>.yahpos.cl`)

1. `/login` → botón → `{ROOT_ORIGIN}/api/auth/sso?from_origin=https://<tienda>.yahpos.cl&next=…`.
2. `resolveTrustedSsoOrigin` valida `from_origin` (root, subdominio con tienda activa o
   `custom_domain` verificado). Si no: `/login?error=invalid_origin`.
3. Modo B: `/api/auth/login` firma el `state`. Modo A: `signInWithOAuth`.
4. Callback en el apex. Se crea la sesión y `routeAfterLogin` decide el destino.
5. Si `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN=.yahpos.cl`, la cookie ya es válida en toda la zona: el redirect al
   subdominio no necesita re-login. Si no, se pasa por `session-sync`.

### 4.4 Agregar un subdominio nuevo (checklist)

| # | Paso | Dónde | Verificación |
|---|---|---|---|
| 1 | DNS `*.yahpos.cl` → proyecto Vercel | Proveedor DNS | `curl -sI https://nuevo.yahpos.cl/api/ping` → `200` |
| 2 | Fila activa en `stores` con `subdomain = 'nuevo'` | Supabase | `select subdomain, is_active from stores where subdomain='nuevo';` |
| 3 | Vínculo usuario↔tienda (`user_stores` o `profiles.store_id`) | Supabase | `post-login.ts` lo consulta |
| 4 | Allowlist de Supabase cubre `https://*.yahpos.cl/api/auth/callback` | Supabase → URL Configuration | Login sin `redirect_to not allowed` |
| 5 | Si es `custom_domain`: `stores.custom_domain` verificado | Supabase | `resolveTrustedSsoOrigin` lo acepta; si no, `invalid_origin` |

Google Cloud **no** se toca. Si el subdominio no tiene fila activa en `stores`, el SSO falla cerrado
(`invalid_origin`): es el comportamiento esperado.

---

## 5. Troubleshooting

### 5.1 `redirect_uri_mismatch`

**Dónde:** pantalla de Google (`Error 400: redirect_uri_mismatch`) con el URI recibido.

**Causa:** el `redirect_uri` enviado no está registrado exacto. Según el modo: Modo B envía
`OAUTH_REDIRECT_URI` (o el derivado del root); Modo A envía el de `<PROJECT_REF>.supabase.co`.

**Diagnóstico:**

1. Leer el URI exacto del error.
2. Comparar con Google Cloud → Credenciales → cliente → *URIs de redireccionamiento autorizados*.
3. Verificar `http` vs `https`, barra final, `www`, puerto, y que el `PROJECT_REF` sea el del
   proyecto Supabase en uso.
4. En Modo B, comparar además con `OAUTH_REDIRECT_URI` en Vercel (Production y Preview) y con el
   que usa el canje: autorización y token deben usar el mismo valor.

**Fix:** registrar/alinear el URI (tarda ~5 min en propagar).

### 5.2 `access_blocked` / app no verificada

**Síntoma:** `Error 403: access_blocked` o `Access blocked: … has not completed the verification
process`; solo entran los *test users*.

**Causa:** consent screen en `Testing`.

**Fix:** publicar la app (`In production`, §1.2). Con `openid/email/profile` no hay verificación de
scopes sensibles; si la consola la exige por logo/dominio, completar el formulario. Mientras se
espera: *test users* explícitos, no como solución permanente.

### 5.3 Email no verificado

- **Modo B:** `verifyGoogleIdToken` exige `email_verified === true`; si no, el callback responde
  `/login?error=email_not_verified` y no crea sesión.
- **Modo A:** el callback no revisa `email_verified` ni `email_confirmed_at`. Para cuentas Google el
  email ya viene verificado por Google/Supabase; las cuentas email/password dependen de
  *Auth → Email → Confirm email*.
- **Endurecer Modo A:** en `callback/route.ts`, tras `exchangeCodeForSession`, rechazar si
  `data.user.email_confirmed_at` es nulo (`/login?error=email_not_confirmed`) y agregar el caso en
  `src/app/api/auth/__tests__/sso-flow.test.ts`.

### 5.4 Errores del flujo

| `?error=` | Modo | Causa | Fix |
|---|---|---|---|
| `oauth_not_configured` | B | Falta una variable de §3.1 o el redirect URI no es válido | Log `[Auth Login]/[Auth Callback] OAuth directo sin configurar. Faltan: …` (solo nombres) |
| `invalid_state` | B | Firma/expiración inválidas, `state` de otra pestaña, cookie ausente o `from_origin` distinto al firmado | Repetir el login en la misma pestaña; no compartir URLs de callback; `SESSION_SECRET` estable |
| `missing_code` | B | Google no devolvió `code` (ni `error`) | Repetir; confirmar que el consentimiento se completó |
| `code_expired` | B | `invalid_grant`: code usado o vencido | Repetir el login (no recargar el callback) |
| `code_exchange_failed` | B | Google rechazó el canje (secret o `redirect_uri` incorrectos, red) | Revisar `GOOGLE_CLIENT_SECRET` y que el `redirect_uri` del canje sea el mismo de la autorización |
| `invalid_id_token` | B | Firma, `iss`, `aud`, `exp`, `nonce` o formato inválidos | Verificar `GOOGLE_CLIENT_ID` (audiencia) y reloj del servidor |
| `email_not_verified` | B | `email_verified=false` en el `id_token` | Usar cuenta con email verificado |
| `oauth_temporarily_unavailable` | B | No se pudo obtener el JWKS de Google | Reintentar; revisar salida a `www.googleapis.com` |
| `user_not_authorized` | B | Supabase rechazó el alta (`signups not allowed`, usuario baneado/deshabilitado) | Revisar *Auth → Providers/Settings* y el usuario en Supabase |
| `email_not_confirmed` | B | Supabase exige confirmación y la cuenta no está confirmada | Confirmar el usuario o ajustar la política de Supabase |
| `consent_cancelled` | B | El usuario canceló (`error=access_denied`) | Nada: es cancelación explícita |
| `oauth_provider_error` | B | Otro `error` devuelto por Google | Leer el log `[Auth Callback] El proveedor devolvió error=…` |
| `invalid_origin` | A/B | `from_origin` no es root, subdominio con tienda activa ni custom domain verificado | Revisar `stores` e `is_active` (§4.4) |
| `sso_failed` | A | `signInWithOAuth` falló (provider deshabilitado o credenciales inválidas) | Supabase → Auth → Providers → Google; *Logs → Auth* |
| `sync_failed` / `sync_missing_tokens` | A/B | El redirect a `session-sync` perdió tokens o `setSession` falló | Logs `[Session Sync Log]`; no recortar el query string en proxies |
| `auth_failed` | A | `exchangeCodeForSession` falló (code expirado, PKCE perdido) | Iniciar el flujo en el root; no loguear en dos pestañas |
| `bad_code_verifier` | A | OAuth iniciado en el subdominio (PKCE en otro host) | Usar siempre `/api/auth/sso` en el root |
| `unexpected` | A/B | Excepción no controlada en el callback | Log `[Auth Callback] Unexpected error` |
| `500` en cualquier ruta | A/B | `NEXT_PUBLIC_ROOT_ORIGIN` falta o es inválida | `npm run env:check`; `root-origin.ts` |
| Login en el root rebota al landing | A/B | El proxy bloquea `/login`, `/admin` y `/pos` en el apex | Intencional: el login de tenant se hace en el subdominio |
| Sesión creada pero el subdominio pide login | A/B | `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` vacío (host-only) y `session-sync` no corrió | Definir `.yahpos.cl` en producción; repetir el flujo desde el botón |
| Cookie duplicada / sesión "partida" | A/B | Un escritor usa host-only y otro `Domain` | Todos deben usar `getSessionCookieOptions`; borrar cookies del sitio |

---

## 6. Verificación reproducible

### 6.1 Pruebas automatizadas (sin credenciales)

```bash
npx jest src/lib/auth src/app/api/auth          # 7 suites, 108 tests (2026-12-01)
npm run env:check -- --target local
```

Suites: `sso-flow.test.ts` y `session-sync-protocol.test.ts` (Modo A y handoff),
`direct-oauth-flow.test.ts` (Modo B: `state` firmado y cookie de flujo, canje, `email_unverified`,
`invalid_grant`, cancelación del proveedor, `Domain` compartido, limpieza del `state`),
`google-oauth.test.ts` (firma RS256, `aud`, `exp`, `nonce`, scopes), `oauth-state.test.ts` (firma,
TTL, binding) y `sso-target.test.ts` (boundary de `from_origin`).

También cubren: rechazo de `from_origin` ajeno antes del exchange, tokens solo a origins confiables,
sanitización de `next` (`//host`, `/\host`, separadores codificados), fallo cerrado sin tokens,
cookie `Secure` según protocolo y selección de tienda sin dominios literales.

### 6.2 Prueba manual local

1. `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `SESSION_SECRET` (`openssl rand -hex 32`). `OAUTH_REDIRECT_URI` puede omitirse (se deriva);
   `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` **vacío**.
2. Google Cloud: `http://localhost:3000/api/auth/callback` registrado. Supabase: el mismo URI en el
   allowlist (Modo A).
3. `npm run dev` → <http://tienda.localhost:3000/login> (el apex bloquea `/login`; resolver local en
   `docs/operacion/DEV_LOCALHOST_WINDOWS.md`).
4. Click en "Continuar con Google" → consentimiento → volver al subdominio con sesión.
5. DevTools → Cookies: `sb-<ref>-auth-token` en el host del subdominio; `yahpos-oauth-state` en el
   apex **solo** durante el flujo (se borra al terminar).

### 6.3 Prueba manual producción (cuenta Google real)

| # | Acción | Resultado esperado |
|---|---|---|
| 1 | `https://yahpos.cl` → subdominio real → `/login` → Google | Sin `redirect_uri_mismatch` ni `access_blocked` |
| 2 | Volver al subdominio | Sesión activa, sin segundo login |
| 3 | DevTools → Cookies del apex y del subdominio | `sb-*` con `Domain=.yahpos.cl`, `Secure`, `SameSite=Lax` |
| 4 | Navegar a otro subdominio con tienda | Reconoce la sesión sin re-login (misma cookie) |
| 5 | Cancelar el consentimiento | `/login?error=consent_cancelled`, sin tokens en la URL |
| 6 | Supabase → Logs → Auth / logs de Vercel | Un evento por intento; `[Auth Callback] Login Google directo OK (sub=…)` sin tokens |

---

## 7. Bitácora

| Fecha | Responsable | Cambio | Estado |
|---|---|---|---|
| 2026-12-01 | backend/infra (tarjeta `t_145ca0c1`) | Documento creado: selector de flujo, OAuth directo, tres capas de redirect URIs, cinco variables, política de cookie compartida y troubleshooting. Verificado contra `src/app/api/auth/**`, `src/lib/auth/**`, `src/lib/config/*`, `src/proxy.ts`, `src/lib/env.ts`, `.env.example`, `scripts/lib/env-schema.mjs`, `docs/env.md` y salida real de `npm run env:check`. | **Vigente** |
| 2026-12-01 | backend/infra (tarjeta `t_617edb66`) | OAuth directo con Google: `/api/auth/login`, canje + validación de `id_token`, `state` firmado, `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` y contrato de env. Suites `google-oauth`, `oauth-state` y `direct-oauth-flow`: **108 tests verdes** (verificado 2026-12-01). | **Implementado; sin E2E** |
| 2026-12-01 | backend/infra (tarjeta `t_679e13ff`) | Consent screen, scopes y redirect URIs en Google Cloud; credenciales en Vercel/Supabase | **Pendiente** (requiere la cuenta del dueño) |
| 2026-12-01 | backend/infra (tarjeta `t_5e8aaa23`) | Prueba E2E real en `https://yahpos.cl` con cuenta Google | **Pendiente** |

**Gaps conocidos y dueño:**

| Gap | Impacto | Dueño |
|---|---|---|
| Sin validación E2E en producción | Los unit tests no prueban la consola de Google, el consentimiento real ni las cookies del navegador | backend/infra |
| Cookies `sb-*` sin `HttpOnly` | Un XSS puede leer el token de sesión (limitación de `@supabase/ssr`) | backend |
| Tokens en query string de `session-sync` | Exposición en logs si un proxy los persiste | backend/infra |
| Modo A no valida `email_verified` | Cuentas locales sin confirmar podrían operar si Supabase no exige confirmación | backend |
| `NEXT_PUBLIC_ROOT_DOMAIN` y `NEXT_PUBLIC_SUPPORT_EMAIL` sin valor real | Branding del consent screen incompleto (D-001) | dueño |

---

## 8. Referencias

- Google Cloud — Credenciales: <https://console.cloud.google.com/apis/credentials>
- Google Cloud — Consent screen: <https://console.cloud.google.com/auth/overview>
- Supabase — Providers (Google): <https://supabase.com/dashboard/project/_/auth/providers>
- Supabase — URL Configuration: <https://supabase.com/dashboard/project/_/auth/url-configuration>
- Supabase — Redirect URLs (wildcards): <https://supabase.com/docs/guides/auth/redirect-urls>
- Supabase — Auth logs: <https://supabase.com/dashboard/project/_/logs/auth-logs>
- Repo: `docs/env.md` (variables), `docs/operacion/DEPLOY.md` (entornos y Vercel),
  `docs/guias/GUIA_CONEXIONES.md` §login, `docs/operacion/DEV_LOCALHOST_WINDOWS.md`.
