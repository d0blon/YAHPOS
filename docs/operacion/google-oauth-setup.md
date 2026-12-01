# Google OAuth en YAHPOS! — estado verificado y runbook

> Última verificación: 2026-12-01. Todo lo marcado como **[verificado]** se comprobó
> contra el sistema real (producción, Supabase o Google), no contra documentación.
> Lo marcado como **[pendiente dueño]** requiere la cuenta Google dueña del proyecto
> y no se puede ejecutar sin ella.

---

## 1. Resumen para decidir

| Punto | Estado |
| --- | --- |
| Proveedor Google en Supabase Auth | **ENABLED [verificado]** |
| OAuth Client ID / Secret | **Ya existen y están cargados en Supabase [verificado]** — no se crea uno nuevo |
| Redirect URI registrada en Google | **Una sola: `https://bddpzqayurvhgpllykku.supabase.co/auth/v1/callback` [verificado]** |
| Site URL de Supabase | **Corregida hoy**: `http://localhost:3000` → `https://yahpos.cl` **[verificado]** |
| Allowlist de Redirect URLs | **Corregida hoy**: no contenía ningún callback de `yahpos.cl` ni de localhost:3000 **[verificado]** |
| Pantalla de consentimiento (External / In production / branding) | **[pendiente dueño]** — requiere Google Cloud Console |
| Project ID de Google Cloud | **[pendiente dueño]** — solo se conoce el *project number* `485802755568` |
| Secretos en el repo o en Vercel | **No existen en ninguno de los dos [verificado]** — viven solo en Supabase |

**Corrección importante al alcance del ticket:** este proyecto **no** habla con Google
directamente. El login es `supabase.auth.signInWithOAuth({ provider: 'google' })`
(`src/app/api/auth/sso/route.ts:56-65`), así que Google **nunca** recibe
`https://yahpos.cl/api/auth/callback`. Toda la configuración de redirect URIs del
ticket (apex, subdominio, localhost) corresponde a la **allowlist de Supabase**, no al
cliente OAuth de Google. Ver §3.

---

## 2. Flujo real (3 saltos)

```
Navegador            yahpos.cl                     Supabase Auth / GoTrue        Google
   │  GET /api/auth/sso                                │                          │
   ├──────────────────────────────►│                   │                          │
   │  307 → /auth/v1/authorize?provider=google&redirect_to=https://yahpos.cl/api/auth/callback
   │◄──────────────────────────────┤                   │                          │
   │  GET .../authorize ───────────────────────────────►│                          │
   │  302 → accounts.google.com/o/oauth2/v2/auth?client_id=485802755568-...&redirect_uri=https://bddpzqayurvhgpllykku.supabase.co/auth/v1/callback&scope=email+profile
   │◄───────────────────────────────────────────────────┤                          │
   ├────────────────────────────────────────────────────────────────────────────────►│
   │                                        consent screen + code                   │
   │◄────────────────────────────────────────────────────────────────────────────────┤
   │  GET https://bddpzqayurvhgpllykku.supabase.co/auth/v1/callback?code=... ────────►│
   │                                    GoTrue canjea el code con Google            │
   │◄────────────────────────────────────────────────────────────────────────────────┤
   │  302 → https://yahpos.cl/api/auth/callback?code=...   (valida allowlist)        │
   │◄───────────────────────────────────────────────────┤                          │
   ├──────────────────────────────►│  exchangeCodeForSession → cookies → destino
```

Consecuencias:

1. **La única redirect URI autorizada en Google es la de Supabase.** Cambiarla por
   la de la app rompe el login.
2. La app **no necesita** `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` en Vercel ni en
   `.env.local`: el par está en Supabase → *Authentication → Sign In / Providers → Google*.
3. El multi-tenant no exige un callback por subdominio en Google: Supabase **sí** acepta
   wildcards en su allowlist (`*` = un segmento), y el código ya concentra el flujo en el
   apex y reparte a subdominios vía `from_origin` + `/api/auth/session-sync`
   (`src/app/api/auth/callback/route.ts:50-55,127-129`).

---

## 3. Redirect URIs: dónde va cada una

### 3.1 Google Cloud Console → Clients → *(cliente web existente)*

| URI | Rol |
| --- | --- |
| `https://bddpzqayurvhgpllykku.supabase.co/auth/v1/callback` | **Única autorizada.** Sin wildcards, sin barra final. |

### 3.2 Supabase → Authentication → URL Configuration → Redirect URLs

Estado tras esta tarea **[verificado]**:

```
http://192.168.1.6:3000/login                        (legado, LAN)
http://192.168.1.6:3000/auth/callback                 (legado, LAN, ruta ya inexistente)
https://yahpos.cl/api/auth/callback                   ← añadida
https://*.yahpos.cl/api/auth/callback                 ← añadida (un nivel de subdominio)
http://localhost:3000/api/auth/callback               ← añadida
```

Y `Site URL = https://yahpos.cl` (antes `http://localhost:3000`).

**Por qué estaban mal antes:** con Site URL en localhost y sin ningún callback de
producción en la allowlist, un login exitoso en `yahpos.cl` aterrizaba en
`http://localhost:3000` (fallback de GoTrue) o fallaba el canje. El proveedor estaba
encendido pero el flujo productivo no podía cerrar.

**Tradeoff del cambio:** el fallback de correos (confirmación de cuenta, recuperación de
contraseña) cuando el código no pasa `redirectTo` ahora apunta a producción, no a
localhost. En local, pasar `redirectTo` explícito o usar un proyecto Supabase de
desarrollo (política de Google: no mezclar testing y producción en el mismo cliente).

### 3.3 Evidencia de que Google acepta solo la callback de Supabase

Sondeo con el client ID real, sin sesión Google (Google valida `redirect_uri` antes del
login):

```
302 | https://bddpzqayurvhgpllykku.supabase.co/auth/v1/callback
      → accounts.google.com/v3/signin/identifier        (URI aceptada)
302 | https://yahpos.cl/api/auth/callback
      → accounts.google.com/signin/oauth/error?authError=...redirect_uri_mismatch
302 | https://app.yahpos.cl/api/auth/callback
      → ...redirect_uri_mismatch
302 | http://localhost:3000/api/auth/callback
      → ...redirect_uri_mismatch
```

Conclusión: **no** hay que registrar callbacks de `yahpos.cl` en Google. Si alguien las
registra, no arregla nada y agranda la superficie del cliente.

---

## 4. Lo que falta y solo puede hacer el dueño de la cuenta Google

### 4.1 Datos que hay que leer en la consola (no se pueden deducir)

- **Project ID** del proyecto dueño del client ID `485802755568-osu84tpam0rusm7okeh538m9c5qhbtfj...`
  (el *project number* es `485802755568`; el ID es un string tipo `yahpos-prod-xxxx`).
- **Estado de publicación** de la pantalla de consentimiento (Testing / In production) y
  si hay verificación pendiente.
- **Lista exacta de scopes** registrada.
- **Authorized domains** actuales.

### 4.2 Valores listos para pegar (ya existen en el producto)

| Campo | Valor |
| --- | --- |
| App name | `Yahpos` |
| User type | External |
| Home page | `https://yahpos.cl` |
| Privacy policy | `https://yahpos.cl/privacidad` |
| Terms of service | `https://yahpos.cl/terminos` |
| Authorized domain | `yahpos.cl` |
| Logo (1:1, 512×512, PNG, 33 KB) | `yahpos_oauth_logo_512.png`, adjunto a la tarea `t_679e13ff` |
| Scopes | `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` |

El logo del repo (`public/logos/*`) es horizontal (~1.52:1), no cumple el 1:1 que pide
Google; el adjunto se generó centrando `yahpos_logo_square_master_1024.png` sobre lienzo
512×512 transparente.

### 4.3 Orden de operaciones en la consola

1. `console.cloud.google.com` → seleccionar el proyecto del client ID → anotar **Project ID**.
2. **Google Auth Platform → Branding**: nombre, logo, home page, privacidad, términos,
   correo de soporte. Guardar.
3. **Branding → Authorized domains**: añadir `yahpos.cl`.
4. **Data Access (Scopes)**: dejar exactamente los 3. No agregar nada más.
5. **Audience**: User type = External; pasar a **In production** (publish app).
6. **Clients** → el cliente web existente → confirmar que la única redirect URI es la de
   Supabase (§3.1). No crear un cliente nuevo: renovar el secret invalidaría el login en
   producción sin ganancia.
7. **No** copiar `client_id`/`client_secret` a Vercel ni a `.env.local`: ya viven en
   Supabase. Si alguna vez hay que rotarlos: Google Console → nuevo secret → pegar en
   Supabase → *Sign In / Providers → Google* → guardar, y probar el login.

### 4.4 Advertencia sobre "branding completo"

Según la documentación de Google, la sección *Authorized domains* **debe incluir también
el dominio de las redirect URIs del cliente web**
([brand-verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)):

> "The Authorized domains section also needs to include the redirect URIs or JavaScript
> origins authorized in your 'Web application' OAuth application types."

Hoy esa redirect vive en `bddpzqayurvhgpllykku.supabase.co`, cuyo *top private domain* es
`supabase.co` y **no es nuestro**, así que no se puede verificar en Search Console.
Consecuencia probable: nombre y logo propios no se muestran y el usuario ve
`<project-id>.supabase.co` en la pantalla de consentimiento.

Dos caminos:

- **A (mínimo, suficiente para login):** dejar el client ID como está, consent screen
  External **In production** con los 3 scopes no sensibles. El login funciona sin
  verificación; el branding puede quedar sin mostrar.
- **B (branding completo):** Supabase **custom domain** (`auth.yahpos.cl`) → nueva redirect
  URI `https://auth.yahpos.cl/auth/v1/callback` en Google → authorized domain `yahpos.cl`
  (verificado en Search Console) → enviar brand verification. Cambia la redirect URI del
  cliente: exige actualizar también el provider en Supabase.

Decisión pendiente del dueño; este documento no la toma por él.

---

## 5. Verificación posterior (sin credenciales)

```bash
# 1. Google acepta la redirect de Supabase (302 a signin = OK)
curl -sS -o /dev/null -D - "https://accounts.google.com/o/oauth2/v2/auth?client_id=485802755568-osu84tpam0rusm7okeh538m9c5qhbtfj.apps.googleusercontent.com&redirect_uri=https%3A%2F%2Fbddpzqayurvhgpllykku.supabase.co%2Fauth%2Fv1%2Fcallback&response_type=code&scope=email%20profile&state=x" | grep -i "^location"

# 2. GoTrue sigue mandando a Google con ese client y scope email+profile
curl -sS -o /dev/null -D - "https://bddpzqayurvhgpllykku.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fyahpos.cl%2Fapi%2Fauth%2Fcallback" | grep -iE "^HTTP|^location"

# 3. La app arranca el flujo apuntando al apex
curl -sS -o /dev/null -D - "https://yahpos.cl/api/auth/sso" | grep -i "^location"
```

Prueba definitiva (requiere una cuenta Google de prueba): login en `https://yahpos.cl/login`
→ debe volver a `https://yahpos.cl/api/auth/callback` y terminar en `/admin`, `/developer`
o la tienda del usuario, **nunca** en `localhost:3000`.

---

## 6. Datos que NO van a este documento ni al repo

`client_secret`, refresh tokens, códigos. El par actual está en Supabase (secreto de la
plataforma, enmascarado en la UI como `GOCSPX…`); el repo y Vercel no contienen ni
`GOOGLE_CLIENT_ID` ni `GOOGLE_CLIENT_SECRET` **[verificado con `grep -rn` sobre el árbol
y `npx vercel env ls`]**.
