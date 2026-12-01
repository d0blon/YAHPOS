# Variables de entorno — inventario y contrato

Documento de referencia para desarrollo, CI y deploy. La plantilla ejecutable es
`.env.example`; este documento explica **qué es cada variable, en qué entorno es
obligatoria y de dónde se obtiene el valor real**.

> Última verificación del inventario: **2026-11-23**, medida con
> `grep` sobre `src/`, `scripts/`, `next.config.ts` y contraste con `.env.local`.
> No se inventaron valores: las variables sin valor real se marcan como
> **pendientes (D-001)**.
>
> **Re-verificado el 2026-11-29:** la matriz de la §2 se contrastó fila por fila contra
> `scripts/lib/env-schema.mjs` y `src/lib/env.ts`; los niveles `staging` que no coincidían
> quedaron corregidos. El estado de los scripts está en `docs/operacion/DEPLOY.md` §9.
>
> **Ampliado el 2026-12-01:** se incorporaron `CONSENT_HASH_SECRET` y `CRON_SECRET`, leídas de
> `src/lib/env.ts` (`ENV_SPEC`, commit `2a00334`, tarjeta t_54403882). El gate de deploy ya las
> replica en `scripts/lib/env-schema.mjs` (tarjeta `t_d88cf1b8`): en `production` avisa si faltan
> y bloquea valores cortos o de ejemplo (ver §1, §2 y §5).

---

## 1. Cómo se valida el entorno

Hay tres capas, con un solo contrato de nombres:

| Capa | Archivo | Cuándo corre | Qué hace |
|---|---|---|---|
| Runtime / build de la app | `src/lib/env.ts` | `next build` (`next.config.ts`) y arranque del servidor (`src/instrumentation.ts`) | Falla con un mensaje que lista **todas** las variables faltantes o inválidas. |
| Gate de deploy/staging | `scripts/check-env.mjs` + `scripts/lib/env-schema.mjs` | `npm run env:check` (o `env:check:staging` / `env:check:prod`) | Valida presencia y formato por entorno (`local`, `staging`, `production`). |
| Contrato SII | `src/lib/sii/env-config.ts` + `scripts/sii-env-check.mjs` | `npm run sii:env:check` | Valida certificado, CAF, RUT emisor y ambiente SII. |

Los tres deben mantenerse alineados. Si agregas una variable, actualiza:
`src/lib/env.ts` (si la usa la app), `.env.example` y este documento.

El gate ya cubre `TRUSTED_PROXY_HOPS` (D-008): con `--target production`, si la
variable **falta** imprime un aviso visible (`AVISO` en la tabla + bloque
`AVISOS`) y el deploy sigue (`exit 0`); cualquier valor que no sea un entero
`>= 1` (`0`, negativos, decimales, texto) **bloquea** (`exit 1`). En `local` y
`staging` es opcional.

`CONSENT_HASH_SECRET` y `CRON_SECRET` siguen el mismo patrón (tarjeta
`t_d88cf1b8`): en `production`, si **faltan** → `AVISO` + `exit 0`; si están
presentes pero inválidas (menos de 32 y 16 caracteres, respectivamente, o con valor de ejemplo) →
`BLOQUEANTES` + `exit 1`. Ese bloqueo por formato es agnóstico al target: una
variable corta también falla en `local` y `staging`, mientras que su ausencia en
esos entornos es `optional` y no genera aviso.

### Comportamiento fail-fast

- **Build**: `next.config.ts` llama a `assertEnv({ phase: 'build' })`. Solo exige
  las variables públicas necesarias para compilar/inlinear (`NEXT_PUBLIC_*`).
- **Runtime**: `src/instrumentation.ts` llama a `assertEnv({ phase: 'runtime' })`
  al arrancar (`next dev` / `next start`). Exige las obligatorias del entorno.
- Las variables **recomendadas** que faltan se imprimen como `[env] …` warning,
  no abortan.
- `SKIP_ENV_VALIDATION=1` permite saltar la validación **solo fuera de
  producción** (para experimentos locales). En producción se ignora.
- El mensaje nunca imprime valores: solo nombres, motivo y longitud cuando aplica.

Ejemplo de salida:

```
[env] Configuración inválida (production): 3 problema(s)

  ✗ NEXT_PUBLIC_SUPABASE_URL — faltante (obligatoria en production)
  ✗ SII_ENCRYPTION_KEY — debe tener exactamente 32 caracteres (actual: 12)
  ✗ NEXT_PUBLIC_ROOT_ORIGIN — debe ser solo el origin, sin path, query ni hash (ej: https://app.ejemplo.cl)

Revisa .env.example (plantilla) y docs/env.md (inventario y cómo obtener cada valor).
```

---

## 2. Inventario

Leyenda de entornos: **L** = local/dev, **S** = staging, **P** = producción.
`●` obligatoria · `◐` recomendada (warning si falta) · `○` opcional · `—` no aplica.

| Variable | Alcance | L | S | P | Secreta | Propósito | Ejemplo (no real) |
|---|---|:-:|:-:|:-:|:-:|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | público | ● | ● | ● | no | URL del proyecto Supabase; se inlinea en el bundle. | `https://tu-proyecto.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | público | ● | ● | ● | no | Anon key; pública por diseño, RLS protege los datos. | `eyJhbGciOiJIUzI1NiIs...` |
| `SUPABASE_SERVICE_ROLE_KEY` | servidor | ● | ● | ● | **sí** | Service role; bypassa RLS. Solo `createAdminClient()` y scripts. | `eyJhbGciOiJIUzI1NiIs...` |
| `NEXT_PUBLIC_ROOT_ORIGIN` | público | ● | ● | ● | no | Origin raíz para SSO; sin ella `src/proxy.ts` responde 500. | `https://app.yahpos.cl` |
| `NEXT_PUBLIC_ROOT_DOMAIN` | público | ○ | ○ | ◐ | no | Host CNAME del root (sin scheme/puerto) para resolver tenant por dominio. **D-001: pendiente.** | `root.yahpos.cl` |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | público | ○ | ○ | ◐ | no | Correo público de soporte (footer, upgrade, editor). **D-001: pendiente.** | `soporte@yahpos.cl` |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | público | ○ | ○ | ○ | no | WhatsApp de soporte; default en código `56912345678`. | `56912345678` |
| `SECURITY_SALT` | servidor | ○ | ● | ● | **sí** | Salt scrypt del secreto maestro. Cambiarlo invalida lo cifrado. | `salt-aleatorio-largo` |
| `SII_ENCRYPTION_KEY` | servidor | ○ | ● | ● | **sí** | AES-256-GCM para CAF/certificados. **Exactamente 32 caracteres.** | `0123456789abcdef0123456789abcdef` |
| `MASTER_KEY_ENCRYPTED` | servidor | ○ | ○ | ◐ | **sí** | Secreto maestro cifrado del panel developer. Sin él, el login developer falla. | `iv:payload` |
| `DEV_TOKEN_SECRET` | servidor | ○ | ◐ | ● | **sí** | HMAC de la cookie del panel developer (mín. 16 chars). | `secreto-aleatorio-largo` |
| `CONSENT_HASH_SECRET` | servidor | ○ | ◐ | ◐ | **sí** | Pimienta HMAC-SHA256 (mín. 32 chars) con la que `/api/consent` hashea IP y user-agent antes de guardarlos en `cookie_consents` (nunca en claro). Sin ella `POST /api/consent` responde **503** (fail-closed). | `3f9a…(64 hex)` |
| `CRON_SECRET` | servidor | ○ | ◐ | ◐ | **sí** | Bearer token de `/api/consent/purge`, que aplica la retención de 730 días. Sin ella el endpoint responde **503**. Vercel Cron lo manda solo si existe en el entorno del deployment. | `9c1e…(≥16)` |
| `GOOGLE_CLIENT_ID` | servidor | ○ | ○ | ◐ | no | OAuth Client ID de Google (Web application). Con él (y las 3 siguientes) el login usa `/api/auth/login` directo, con `redirect_uri` propio en vez del de `*.supabase.co`; sin él cae al flujo hospedado por Supabase. | `1234-abc.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | servidor | ○ | ○ | ◐ | **sí** | Client secret del OAuth Client de Google. Solo servidor; sin él el intercambio de `code` falla. | `GOCSPX-…` |
| `OAUTH_REDIRECT_URI` | servidor | ○ | ○ | ◐ | no | `redirect_uri` EXACTA registrada en Google Cloud; debe terminar en `/api/auth/callback`. Si falta se deriva `<NEXT_PUBLIC_ROOT_ORIGIN>/api/auth/callback`. | `https://yahpos.cl/api/auth/callback` |
| `SESSION_SECRET` | servidor | ○ | ○ | ◐ | **sí** | HMAC-SHA256 del `state` de OAuth (CSRF) del login directo con Google (mín. 32 chars). Sin ella `/api/auth/login` responde error de configuración. | `openssl rand -hex 32` |
| `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` | público | ○ | ○ | ◐ | no | `Domain` de las cookies de sesión: `.yahpos.cl` en producción para compartir el login con `*.yahpos.cl`; vacío en localhost (host-only). Pública: se inlinea en el bundle del navegador para que su refresh escriba la misma cookie. | `.yahpos.cl` |
| `UPSTASH_REDIS_REST_URL` | servidor | ○ | ● | ● | no | Redis para rate limiting distribuido. Sin él, en producción el límite falla cerrado. | `https://tu-instancia.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | servidor | ○ | ● | ● | **sí** | Token de Upstash. | `AXxxASQg...` |
| `TRUSTED_PROXY_HOPS` | servidor | ○ | ○ | ◐ | no | Saltos de proxy propios que escriben `X-Forwarded-For`; el rate limit toma la IP contando desde la derecha. Sin valor, o inválido, no se confía en el header y todos comparten un bucket (fail-closed). **D-008.** En Vercel: `1`. | `1` |
| `BLUMI_SANDBOX_URL` | servidor | ○ | ◐ | ● | no | Base URL del cliente Blumi (DTE); fail-closed en producción. | `https://dte.blumi.cl/api/v1/sandbox` |
| `OPENAI_API_KEY` | servidor | ○ | ○ | ○ | **sí** | IA (descripciones). Sin key, esa función se deshabilita. | `sk-...` |
| `GEMINI_API_KEY` | servidor | ○ | ○ | ○ | **sí** | OCR de facturas de proveedor. | `AIza...` |
| `PAYMENT_PROVIDER` | servidor | ○ | ○ | ○ | no | `flow` o `transbank`; cualquier otro valor => transbank. | `transbank` |
| `DB_MODE` | servidor | ○ | ○ | ○ | no | Etiqueta informativa de `/api/health`. Solo `supabase` implementado. | `supabase` |
| `SII_ENV` | servidor | ○ | ○ | ○ | no | Ambiente SII por defecto: `certification` (maullín) / `production` (palena). | `certification` |
| `SII_BASE_URL` | servidor | ○ | ○ | ○ | no | Override de host SII para mock/proxy. Vacío = canónico. | `https://maullin.sii.cl` |
| `SII_CERT_PATH` | servidor | ○* | ○* | ○* | no | Ruta al PFX/P12 fuera del repo (*solo herramientas SII). | `C:/secrets/emisor.pfx` |
| `SII_CERT_PASSWORD` | servidor | ○* | ○* | ○* | **sí** | Password del PFX (*solo herramientas SII). | `(secreto)` |
| `SII_CERT_PFX_BASE64` | servidor | ○ | ○ | ○ | **sí** | Alternativa: PFX en base64 para CI/secret manager. | `MIIK...` |
| `SII_CAF_DIR` | servidor | ○ | ○ | ○ | no | Directorio de CAF; fuera de git. | `certs/sii/caf` |
| `SII_RUT_EMISOR` | servidor | ○ | ○ | ○ | no | RUT del emisor sin puntos (cruza certificado y CAF). | `76123456-0` |
| `SII_TIMEOUT_MS` | servidor | ○ | ○ | ○ | no | Timeout de red contra el SII. | `30000` |
| `FLOW_SANDBOX` | servidor | — | — | — | no | **Sin uso**: el gate la marca `unused`. Las credenciales de pago viven cifradas por tienda en `settings`. | `true` |
| `SUPABASE_URL` | scripts | ○ | ○ | ○ | no | Alias legado de `NEXT_PUBLIC_SUPABASE_URL` para scripts `*.mjs`. | `https://tu-proyecto.supabase.co` |
| `STORE_ID` | scripts | ○ | ○ | ○ | no | UUID de tienda para scripts de seed/validación. | `00000000-0000-...` |
| `TEST_USER_PASSWORD` | scripts | ○ | ○ | ○ | **sí** | Password del usuario de pruebas de `setup_test_user.mjs`. | `(secreto)` |
| `ALLOW_SIGNUP_PROBE` | scripts | ○ | ○ | ○ | no | Habilita probe destructiva de signup (`0`/`1`). | `0` |

\* El runtime multi-tenant lee el certificado desde la configuración cifrada por
tienda (`sii_config`). `SII_CERT_*` aplica a las herramientas/CLI y al deploy que
firma documentos localmente. En la matriz van como `○*`: ni el gate de deploy ni el runtime de
la app las exigen —son obligatorias solo para `npm run sii:env:check` y los scripts que firman
localmente—, y cargar el PFX en Vercel no sirve: el runtime lee el certificado cifrado de
`sii_config`.

`NEXT_PUBLIC_ROOT_DOMAIN`, `NEXT_PUBLIC_SUPPORT_EMAIL` y `MASTER_KEY_ENCRYPTED` figuran como ◐
solo en producción porque `src/lib/env.ts` las marca *recommended* (warning en runtime) **y** el
gate de deploy (`scripts/lib/env-schema.mjs`) las marca `recommended` con `warnWhenAbsent` desde
la tarjeta `t_84662846`: en `--target production`, si faltan → `AVISO` + `exit 0`, y `--strict`
las bloquea; si están presentes pero inválidas tampoco bloquean el deploy normal (solo `--strict`).
En `local` y `staging` siguen `optional` y no generan aviso en el gate (el warning de runtime sí
depende solo de `NODE_ENV=production`, no del nombre del entorno).

`CONSENT_HASH_SECRET` y `CRON_SECRET` son *recommended* en `src/lib/env.ts` (`ENV_SPEC`), no
obligatorias: si faltan, `validateEnv()` devuelve `ok: true` y solo imprime el aviso
`[env] CONSENT_HASH_SECRET: recomendada en production; sin ella POST /api/consent responde 503
(fail-closed: no se persiste IP/UA sin pimienta)` (y el equivalente de `CRON_SECRET`). La app
arranca y el resto del sitio opera; lo que queda deshabilitado es el consentimiento de cookies.
Si están **presentes pero demasiado cortas** (menos de 32 y 16 caracteres), en producción (build y
runtime) sí son **error bloqueante**: `debe tener al menos 32 caracteres (actual: N)`.

El gate de deploy ya las conoce (`scripts/lib/env-schema.mjs`, tarjeta `t_d88cf1b8`) y las trata
como *recomendadas* **solo con `--target production`**: si faltan, las lista con `AVISO` en la
tabla y en el bloque `AVISOS (no bloquean el deploy)` (`exit 0`); con `--strict` la ausencia pasa a
`BLOQUEANTES` (`[strict] … (falta)`) y deja de figurar en `AVISOS`. Si están presentes pero por
debajo del mínimo (32 y 16) o con valor de ejemplo, van a `BLOQUEANTES` (`exit 1`). Ese bloqueo
por formato es agnóstico al target —igual que `TRUSTED_PROXY_HOPS`—, así que una variable corta
también hace fallar el gate en `local` y `staging`, mientras que su **ausencia** en esos entornos
es `optional` y no genera aviso (`warnings: []`, fila `--`). Llevan ◐ en la columna S porque el
aviso de ausencia lo emite el runtime al arrancar (`assertEnv({ phase: 'runtime' })`) en cualquier
proceso con `NODE_ENV=production` —staging/Preview incluido—, no porque el gate avise en staging:
con `--target staging` el gate calla.

`NODE_ENV` la administra Next.js: no se configura a mano ni en `vercel.json`. El bloque
`env: { NODE_ENV }` se eliminó porque Vercel lo trata como legacy y `NODE_ENV=production` en el
install hace que npm omita `devDependencies` (que el build necesita). Vercel la fija en
`production` para build y runtime.

---

## 3. De dónde se obtiene cada valor

| Variable(s) | Origen |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase Dashboard → *Project Settings* → *API*. La service role key se revela con el botón *Reveal*. |
| `NEXT_PUBLIC_ROOT_ORIGIN` | Dominio raíz de la plataforma. Local: `http://localhost:3000`. Staging/prod: el dominio real (`https://staging.yahpos.cl`, `https://app.yahpos.cl`). |
| `NEXT_PUBLIC_ROOT_DOMAIN`, `NEXT_PUBLIC_SUPPORT_EMAIL` | **Pendiente D-001** — el dueño debe entregarlos. Mientras tanto hay fallback en código. |
| `SECURITY_SALT`, `DEV_TOKEN_SECRET` | Generar con `openssl rand -base64 32`. Deben ser estables entre despliegues. |
| `CONSENT_HASH_SECRET`, `CRON_SECRET` | Generar en local con `openssl rand -hex 32` (64 caracteres hex; los mínimos son 32 y 16). `CONSENT_HASH_SECRET` tiene que ser **estable** mientras se quiera comparar la evidencia: los hashes ya guardados no se pueden recalcular con otra pimienta, así que rotarla no rompe la app (nunca se leen) pero corta la correlación con lo anterior. `CRON_SECRET` debe usar solo caracteres válidos en un header HTTP (el hex cumple): Vercel lo lee del entorno **del deployment** y lo envía como `Authorization: Bearer <valor>` en cada ejecución del cron, de modo que rotarlo exige redeploy. Ninguno lo genera el hosting: hay que crearlos y cargarlos (§4). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console → *APIs & Services* → *Credentials* → OAuth Client ID tipo **Web application** del proyecto de Yahpos. El secret se revela una sola vez y va solo al secret manager / variables de Vercel (Runtime). |
| `OAUTH_REDIRECT_URI` | Debe coincidir **carácter por carácter** con una de las *Authorized redirect URIs* del cliente OAuth: `http://localhost:3000/api/auth/callback` (local) y `https://yahpos.cl/api/auth/callback` (producción). Google no acepta comodines de subdominios. |
| `SESSION_SECRET` | Generar con `openssl rand -hex 32` (64 caracteres). Firma el `state` de OAuth (CSRF) del login directo con Google; rotarlo solo invalida los logins en curso (≤10 min). |
| `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` | No es secreto: en producción `.yahpos.cl` (para que `*.yahpos.cl` comparta la sesión) y vacío en localhost. Lleva el prefijo `NEXT_PUBLIC_` porque el cliente de navegador debe verla inlineada en el bundle. |
| `SII_ENCRYPTION_KEY` | `openssl rand -hex 16` (32 caracteres). **No rotar sin ejecutar** `npm run` → `scripts/rotate-sii-encryption-key.mjs`, o los CAF/PFX cifrados quedan ilegibles. |
| `MASTER_KEY_ENCRYPTED` | Se genera con `scripts/reset_master_key.js` (pide la password maestra y el TOTP). |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash Console → base de datos → *REST API*. |
| `TRUSTED_PROXY_HOPS` | No es un secreto: sale de la topología del deploy. Vercel sobrescribe `X-Forwarded-For` con la IP del cliente → `1`. Si hay además un proxy propio (nginx, Cloudflare) que **agrega** el header, ese salto también cuenta (`2`). Si el proxy no envía `X-Forwarded-For`, dejar la variable vacía: el rate limit seguirá funcionando con un bucket global. |
| `BLUMI_SANDBOX_URL` | Proveedor Blumi (documentación de integración DTE). Sandbox: `https://dte.blumi.cl/api/v1/sandbox`. |
| `OPENAI_API_KEY` | platform.openai.com → *API keys*. |
| `GEMINI_API_KEY` | Google AI Studio → *Get API key*. |
| `SII_CERT_PATH`, `SII_CERT_PASSWORD`, `SII_CERT_PFX_BASE64` | Certificado digital del emisor (SII). Guardar fuera del repo (`certs/` está ignorado). |
| `SII_RUT_EMISOR`, `SII_CAF_DIR` | Datos del emisor y carpeta local de CAF (`certs/sii/caf`). |
| `STORE_ID`, `TEST_USER_PASSWORD` | Se definen al correr los scripts; no hay valor de producción. |

---

## 4. Configuración por entorno

### Local

```bash
cp .env.example .env.local
# completar los valores reales de Supabase + service role + SII_ENCRYPTION_KEY
npm run dev
```

Obligatorias reales en local: `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`NEXT_PUBLIC_ROOT_ORIGIN`. El resto puede quedar vacío: se avisa, no se aborta.

Para el consentimiento no hace falta configurar nada en local: `src/lib/consent.ts` usa una
pimienta fija de desarrollo (`yahpos-dev-consent-pepper-not-for-production`) cuando
`CONSENT_HASH_SECRET` falta o es más corta que 32 caracteres. Si faltan, fuera de
`NODE_ENV=production` no generan ni aviso; si están presentes pero mal formadas, solo un warning
(verificado el 2026-12-01 con `validateEnv({ target: 'development' })`). Solo si se quiere probar
la purga hay que definir `CRON_SECRET`; sin él `/api/consent/purge` responde 503.

### CI (GitHub Actions)

El build **no** necesita secretos reales. Usar valores dummy (nunca secretos
reales en el YAML) y dejarlos en `env:` del workflow:

```yaml
env:
  NEXT_PUBLIC_SUPABASE_URL: https://ci.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ci-anon-key-not-a-real-key-00000000000000000000
  NEXT_PUBLIC_ROOT_ORIGIN: http://localhost:3000
  SUPABASE_SERVICE_ROLE_KEY: ci-service-role-key-not-a-real-key-000000000000000
  SII_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef"
  SECURITY_SALT: ci-security-salt-not-real-000000
  DEV_TOKEN_SECRET: ci-dev-token-secret-not-real
  UPSTASH_REDIS_REST_URL: https://ci.upstash.io
  UPSTASH_REDIS_REST_TOKEN: ci-upstash-token-not-real-000000
  TRUSTED_PROXY_HOPS: "1"
  BLUMI_SANDBOX_URL: https://dte.blumi.cl/api/v1/sandbox
  NEXT_PUBLIC_ROOT_DOMAIN: ci.yahpos.cl
  NEXT_PUBLIC_SUPPORT_EMAIL: ci@yahpos.cl
  NEXT_PUBLIC_SUPPORT_WHATSAPP: "56911111111"
  PAYMENT_PROVIDER: transbank
  DB_MODE: supabase
```

Solo `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y
`NEXT_PUBLIC_ROOT_ORIGIN` son necesarias para `next build`; el resto evita
warnings y permite que `npm run check-env` pase en staging.
Las claves reales (si algún job las necesita) van en *Repository secrets*.

`CONSENT_HASH_SECRET` y `CRON_SECRET` tampoco hacen falta en CI: el build no las exige
(`requirement.build: false` en `ENV_SPEC`) y el gate corre con `--target local`, donde son
`optional` y su ausencia no genera aviso, así que el workflow no las declara.

### Staging y producción

Configurar en el secret store del hosting (Vercel → *Settings* → *Environment
Variables*, o el secret manager equivalente), separadas por entorno. Nunca en
el repositorio.

Además de las obligatorias, para que el consentimiento de cookies funcione hay que cargar
`CONSENT_HASH_SECRET` y `CRON_SECRET` en **Runtime** (Production; en Preview también si se va a
probar el banner allí). Sin ellas el resto del sitio opera, pero `POST /api/consent` y
`/api/consent/purge` responden 503. `CRON_SECRET` tiene que existir en el entorno del deployment
que ejecuta el cron, porque Vercel lo toma de ahí para firmar la llamada; si se rota, hay que
redeployar. Generación y formato: §3.

Orden recomendado de un deploy:

1. Definir/verificar variables del entorno (`npm run env:check -- --target staging`).
2. `npm run build`
3. Migraciones (`npm run db:migrate` o el procedimiento de `docs/operacion/DEPLOY.md`).
4. `npm start` / publicar. El arranque valida el entorno y falla si falta algo.
5. `smoke-deploy` / health check (`/api/health`).

Responsable de cargar los secretos: el dueño del proyecto (Blaz Baez). El CI no
debe escribir secretos; solo consumirlos.

---

## 5. Pendientes y deuda conocida

- **D-001**: faltan los valores reales de `NEXT_PUBLIC_ROOT_DOMAIN` y
  `NEXT_PUBLIC_SUPPORT_EMAIL` en `.env.local`. Se declaran como recomendadas
  (warning), no se inventan.
- `SII_API_URL`, `SII_ENVIRONMENT`, `FLOW_SANDBOX`, `POSTGRES_URL` figuran en
  documentación histórica pero **ningún archivo del código las lee** (verificado
  con `grep`). No configurarlas.
- `MASTER_KEY_ENCRYPTED`: en producción es recomendada; sin ella el panel
  developer no permite login, pero la app opera.
- **D-008**: cerrado en código en el commit `2ee9c84`: el helper
  `src/lib/request-ip.ts` resuelve la IP y `src/proxy.ts` ya no lee
  `x-forwarded-for` por su cuenta. **Pendiente de deploy:** setear
  `TRUSTED_PROXY_HOPS=1` en Vercel Production y Preview, y verificar el límite
  en producción. Sin la variable, el rate limit de auth usa un bucket global
  (fail-closed): al 6.º intento nadie puede autenticarse. `npm run env:check --
  --target production` ya la conoce (aviso si falta, error si no es entero
  `>= 1`), así que el olvido se ve antes de publicar.
- **Consentimiento de cookies (migración 050):** `CONSENT_HASH_SECRET` y `CRON_SECRET` son
  *recomendadas*, pero su ausencia **deshabilita la función** (503 en `POST /api/consent` y en
  `/api/consent/purge`), no solo la degrada. Desde la tarjeta `t_d88cf1b8` el gate de deploy
  también las conoce: `node scripts/check-env.mjs --target production` las marca *recomendadas*
  (`AVISO` + `exit 0` si faltan) y bloquea (`exit 1`) si están por debajo de 32/16 caracteres o
  con valor de ejemplo; en `local` y `staging` su ausencia es silenciosa. El recordatorio de
  deploy ya no depende solo del warning de runtime. Además `vercel.json` no declara `crons`, así
  que la purga de 730 días no corre sola hasta que se programe (tarjeta de infra `t_8dadb2ac`), y
  la migración `050` **no** está aplicada en la base viva todavía (según `t_54403882`: no había
  `SUPABASE_DB_URL`).

---

## 6. Seguridad: secretos y rotación

Estado verificado el 2026-11-23:

- `.env.local` **no** está trackeado (`git ls-files` solo devuelve
  `.env.example`). `.gitignore` cubre `.env*` excepto `.env.example`.
- `pruebas-local/certificado/test.pfx` estaba **trackeado** con material de clave
  privada. Se removió del índice (`git rm --cached`) y el directorio está
  ignorado. Si ese PFX fue alguna vez el certificado real del SII, **revocarlo y
  renovarlo**; si era autofirmado de pruebas, no requiere rotación.
- `scratch/get_user.ts` contenía una key de Supabase hardcodeada en el historial
  (removida en el commit `592fc9d`). Como sigue en el historial de git, **rotar
  service role key y anon key** en Supabase.
- `scripts/setup_test_user.mjs` tenía el password del usuario de pruebas
  hardcodeado. Ahora se lee de `TEST_USER_PASSWORD` (fail-closed). **Rotar el
  password de `antigravity@patagoniapos.cl`** en Supabase Auth.
- `scripts/rcof-validacion.ts` contiene `PFX_PASSWORD = 'prueba123'`: es la
  password documentada de un fixture autofirmado de `dte-parity`, no un secreto
  real.
- `docs/archivo/session-ses_2182.md` contiene `[REDACTED]` en lugar de claves
  (verificado); no hay secretos reales ahí.

Checklist de rotación recomendado:

1. Supabase → *Project Settings* → *API* → rotar service role y anon keys.
2. Cambiar password del usuario de pruebas.
3. Regenerar `SII_ENCRYPTION_KEY` solo con `rotate-sii-encryption-key.mjs`.
4. Revisar el PFX del SII y su vigencia.
5. Confirmar `git log --all -- .env .env.local` vacío antes de publicar el repo.

---

## 7. Variables que NO son de entorno

Los secretos de pago (`flow`, `webpay/transbank`, `blumi`, `mercadopago`, `tuu`)
se guardan **cifrados por tienda** (AES-256-GCM) en la tabla `settings` y se
administran desde el panel admin. No agregarlas al entorno. Detalle:
`docs/arquitectura/PAYMENTS-ARCHITECTURE.md`.
