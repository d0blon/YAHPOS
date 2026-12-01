# Variables de entorno — inventario y contrato

Documento de referencia para desarrollo, CI y deploy. La plantilla ejecutable es
`.env.example`; este documento explica **qué es cada variable, en qué entorno es
obligatoria y de dónde se obtiene el valor real**.

> **Última verificación del inventario: 2026-12-01**, contra `main` (`4ed770a`).
> Método: barrido de `process.env.*` (acceso por punto y por corchete) sobre `src/`,
> `scripts/`, `next.config.ts`, `jest.config.ts` y `playwright.config.ts` →
> **50 nombres distintos**, contrastados con `scripts/lib/env-schema.mjs` y
> `.env.example`. No se inventaron valores: lo que no tiene valor real se marca
> como **pendiente (D-001)** y lo que se afirma sin poder re-verificarse se marca
> **no verificado**.

---

## 1. Cómo se valida el entorno

Hay tres capas, con un solo contrato de nombres:

| Capa | Archivo | Cuándo corre | Qué hace |
|---|---|---|---|
| Runtime / build de la app | `src/lib/env.ts` (+ `src/instrumentation.ts` y `next.config.ts`) | `next build` (`assertEnv({ phase: 'build' })`) y arranque del servidor (`assertEnv({ phase: 'runtime' })`) | Falla con un mensaje que lista **todas** las variables faltantes o inválidas. |
| Gate de deploy/staging | `scripts/check-env.mjs` + `scripts/lib/env-schema.mjs` | `npm run env:check` (o `:staging` / `:prod`) | Valida presencia y formato por entorno (`local`, `staging`, `production`). |
| Contrato SII | `scripts/sii-env-check.mjs` | `npm run sii:env:check` (y `:net` para conectividad) | Valida certificado, CAF, RUT emisor y ambiente SII. |

> **Corrección 2026-12-01:** versiones anteriores de este documento citaban
> `src/lib/sii/env-config.ts` como contrato SII. **Ese archivo no existe** en
> `main` (verificado con `ls src/lib/sii/`). Las variables `SII_*` las lee
> `scripts/sii-env-check.mjs`; el runtime de la app usa la configuración cifrada
> por tienda (`sii_config`).

Los tres contratos deben mantenerse alineados. Si agregas una variable, actualiza:
`src/lib/env.ts` (si la usa la app), `scripts/lib/env-schema.mjs` (si el gate debe
validarla), `.env.example` y este documento. El repo tiene además tests de paridad
(`env-parity.test.mjs`) para detectar desalineaciones.

### Comportamiento fail-fast

- **Build**: `next.config.ts` llama a `assertEnv({ phase: 'build' })`. Solo exige
  las variables públicas necesarias para compilar/inlinear (`NEXT_PUBLIC_*`).
- **Runtime**: `src/instrumentation.ts` llama a `assertEnv({ phase: 'runtime' })`
  al arrancar (`next dev` / `next start`). Exige las obligatorias del entorno.
- Las variables **recomendadas** que faltan se imprimen como warning, no abortan.
- `SKIP_ENV_VALIDATION=1` permite saltar la validación **solo fuera de
  producción** (`src/lib/env.ts:553`). En producción se ignora.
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
Los niveles de esta tabla son los de `scripts/lib/env-schema.mjs` (el gate).

| Variable | Alcance | L | S | P | Secreta | Propósito | Ejemplo (no real) |
|---|---|:-:|:-:|:-:|:-:|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | público | ● | ● | ● | no | URL del proyecto Supabase; se inlinea en el bundle. | `https://tu-proyecto.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | público | ● | ● | ● | no | Anon key; pública por diseño, RLS protege los datos. | `eyJhbG...NiIs...` |
| `SUPABASE_SERVICE_ROLE_KEY` | servidor | ● | ● | ● | **sí** | Service role; bypassa RLS. Solo `createAdminClient()` y scripts. | `eyJhbG...NiIs...` |
| `NEXT_PUBLIC_ROOT_ORIGIN` | público | ● | ● | ● | no | Origin raíz para SSO; sin ella `src/proxy.ts` responde 500. `localhost` solo vale en local. | `https://app.yahpos.cl` |
| `NEXT_PUBLIC_ROOT_DOMAIN` | público | ○ | ○ | ○ | no | Host CNAME del root (sin scheme/puerto) para resolver tenant por dominio. **D-001: pendiente.** | `root.yahpos.cl` |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | público | ○ | ○ | ○ | no | Correo público de soporte (footer, upgrade, editor). **D-001: pendiente.** | `soporte@yahpos.cl` |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | público | ○ | ○ | ○ | no | WhatsApp de soporte; default en código `56912345678`. | `56912345678` |
| `SECURITY_SALT` | servidor | ○ | ● | ● | **sí** | Salt scrypt del secreto maestro. Cambiarlo invalida lo cifrado. | `salt-aleatorio-largo` |
| `SII_ENCRYPTION_KEY` | servidor | ○ | ● | ● | **sí** | AES-256-GCM para CAF/certificados. **Exactamente 32 caracteres.** | `0123456789abcdef0123456789abcdef` |
| `MASTER_KEY_ENCRYPTED` | servidor | ○ | ○ | ○ | **sí** | Secreto maestro cifrado del panel developer. Sin él, el login developer falla. | `iv:payload` |
| `DEV_TOKEN_SECRET` | servidor | ○ | ◐ | ● | **sí** | HMAC de la cookie del panel developer (mín. 16 chars). | `secreto-aleatorio-largo` |
| `UPSTASH_REDIS_REST_URL` | servidor | ○ | ● | ● | no | Redis para rate limiting distribuido. Sin él, en producción el límite falla cerrado. | `https://tu-instancia.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | servidor | ○ | ● | ● | **sí** | Token de Upstash. | `AXxxASQg...` |
| `BLUMI_SANDBOX_URL` | servidor | ○ | ◐ | ● | no | Base URL del cliente Blumi (DTE); fail-closed en producción. | `https://dte.blumi.cl/api/v1/sandbox` |
| `OPENAI_API_KEY` | servidor | ○ | ○ | ○ | **sí** | IA (descripciones). Sin key, esa función se deshabilita. | `sk-...` |
| `GEMINI_API_KEY` | servidor | ○ | ○ | ○ | **sí** | OCR de facturas de proveedor (`gemini-1.5-flash`). | `AIza...` |
| `PAYMENT_PROVIDER` | servidor | ○ | ○ | ○ | no | Declarada en el contrato (`flow` \| `transbank`), pero **ningún módulo la lee** (verificado 2026-12-01). El proveedor efectivo sale de `settings` por tienda. | `transbank` |
| `DB_MODE` | servidor | ○ | ○ | ○ | no | Etiqueta informativa de `/api/health`. Solo `supabase` implementado. | `supabase` |
| `SII_ENV` | scripts | ○ | ○ | ○ | no | Ambiente SII por defecto: `certification` (maullín) / `production` (palena). | `certification` |
| `SII_BASE_URL` | scripts | ○ | ○ | ○ | no | Override de host SII para mock/proxy. Vacío = canónico. | `https://maullin.sii.cl` |
| `SII_CERT_PATH` | scripts | ○ | ○ | ○ | no | Ruta al PFX/P12 fuera del repo. | `C:/secrets/emisor.pfx` |
| `SII_CERT_PASSWORD` | scripts | ○ | ○ | ○ | **sí** | Password del PFX. | `(secreto)` |
| `SII_CERT_PFX_BASE64` | scripts | ○ | ○ | ○ | **sí** | Alternativa: PFX en base64 para CI/secret manager. | `MIIK...` |
| `SII_CAF_DIR` | scripts | ○ | ○ | ○ | no | Directorio de CAF; fuera de git. | `certs/sii/caf` |
| `SII_RUT_EMISOR` | scripts | ○ | ○ | ○ | no | RUT del emisor sin puntos (cruza certificado y CAF). | `76123456-0` |
| `SII_TIMEOUT_MS` | scripts | ○ | ○ | ○ | no | Timeout de red contra el SII (default 30000). | `30000` |

`SII_*` **no las lee la app en runtime**: las consumen `scripts/sii-env-check.mjs`
y las herramientas de firma locales. El runtime multi-tenant lee el certificado
desde la configuración cifrada por tienda (`sii_config`).

`NODE_ENV` la administra Next.js: no se configura a mano. `vercel.json` la fuerza
a `production` (revisar si eso sigue siendo deseado al definir el deploy).

### 2.1 Variables que el código lee y el gate todavía no valida

Estas tres existen, se usan y pueden tumbar una funcionalidad, pero **no están en
`scripts/lib/env-schema.mjs`**: `npm run env:check` no las revisa. Se documentan acá
para que el template no las pierda.

| Variable | Entorno | Archivo que la lee | Efecto si falta |
|---|---|---|---|
| `CONSENT_HASH_SECRET` | producción | `src/lib/consent.ts`, `src/app/api/consent/route.ts` | En producción `POST /api/consent` falla cerrado: no se registra el consentimiento. Mínimo 32 caracteres. |
| `CRON_SECRET` | producción (cron) | `src/app/api/consent/purge/route.ts` | `POST /api/consent/purge` responde 503 y la purga queda deshabilitada (fail-closed). Mínimo 16 caracteres; se envía como `Authorization: Bearer <secreto>`. |
| `TRUSTED_PROXY_HOPS` | opcional | `src/lib/request-ip.ts` | Sin definir se ignora `X-Forwarded-For` y se usa el socket. Con un valor inválido, el rate limit avisa y no confía en el header. Entero ≥ 1 (en Vercel: `1`). |

> Deuda declarada: incorporarlas al gate requiere tocar `scripts/lib/env-schema.mjs`
> y `src/lib/env.ts` (código), fuera del alcance de esta tarea de documentación.
> Quedan anotadas en el informe de reconciliación 2026-12-01 y en `.env.example`.

### 2.2 Variables de plataforma (no configurar)

Las provee el entorno de ejecución; no se cargan a mano ni van en el template:

| Variable | Quién la provee | Uso |
|---|---|---|
| `NODE_ENV` | Node / Next.js | `production` en build y `next start` |
| `NEXT_RUNTIME` | Next.js | `src/instrumentation.ts` solo valida en `nodejs` |
| `CI` | GitHub Actions / runner | Playwright y scripts |
| `VERCEL_ENV`, `VERCEL_REGION`, `VERCEL_GIT_COMMIT_SHA` | Vercel | `/api/health` |
| `GIT_COMMIT_SHA` | Build propio / Vercel | `/api/health` (fallback del SHA) |
| `NODE_OPTIONS` | `npm run dev` y `ci.yml` | Heap de Node (`--max-old-space-size`) |

### 2.3 Documentadas en informes, **inexistentes** en `main`

El informe `docs/operacion/PRESENTABILIDAD_2026-12-01.md` describe un WIP que nunca
se commiteó. Verificado con `grep` sobre `src/`, `scripts/` y `next.config.ts`
el 2026-12-01: **0 referencias** a cada una de estas.

| Variable | Estado real |
|---|---|
| `NEXT_PUBLIC_ALLOW_INDEX` | **No existe como variable.** Desde esta tarea (2026-12-01) `src/app/layout.tsx` fija `robots: { index: false, follow: false }` de forma incondicional mientras el sitio siga en desarrollo; no hay `src/app/robots.ts` ni lectura de entorno. |
| `AI_ENABLED` | No existe. `src/lib/ai/openai.ts` solo mira `OPENAI_API_KEY`. |
| `SII_HTTP_TIMEOUT_MS` | No existe. `src/lib/sii/envio.ts` no lee timeouts por entorno. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_REDIRECT_URI`, `SESSION_SECRET` | No existen. El login es Supabase Auth (SSR) + SSO propio (`src/app/api/auth/sso`), sin OAuth directo de Google. |
| `DEVELOPER_EMAILS` | **No es variable de entorno.** Es una constante en `src/lib/constants.ts` (correos con acceso al panel developer). |

No las configures: no cambian nada y desvían el diagnóstico.

---

## 3. De dónde se obtiene cada valor

| Variable(s) | Origen |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase Dashboard → *Project Settings* → *API*. La service role key se revela con el botón *Reveal*. |
| `NEXT_PUBLIC_ROOT_ORIGIN` | Dominio raíz de la plataforma. Local: `http://localhost:3000`. Staging/prod: el dominio real (`https://staging.yahpos.cl`, `https://app.yahpos.cl`). |
| `NEXT_PUBLIC_ROOT_DOMAIN`, `NEXT_PUBLIC_SUPPORT_EMAIL` | **Pendiente D-001** — el dueño debe entregarlos. Mientras tanto hay fallback en código. |
| `SECURITY_SALT`, `DEV_TOKEN_SECRET` | Generar con `openssl rand -base64 32`. Deben ser estables entre despliegues. |
| `SII_ENCRYPTION_KEY` | `openssl rand -hex 16` (32 caracteres). **No rotar sin ejecutar** `scripts/rotate-sii-encryption-key.mjs`, o los CAF/PFX cifrados quedan ilegibles. |
| `MASTER_KEY_ENCRYPTED` | Se genera con `scripts/reset_master_key.js` (pide la password maestra y el TOTP). |
| `CONSENT_HASH_SECRET` | `openssl rand -hex 32` (64 caracteres; el mínimo es 32). Estable: rotarla invalida los hashes de consentimiento previos. |
| `CRON_SECRET` | `openssl rand -hex 24`. Se configura además en el scheduler que llama a `/api/consent/purge`. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash Console → base de datos → *REST API*. |
| `BLUMI_SANDBOX_URL` | Proveedor Blumi (documentación de integración DTE). Sandbox: `https://dte.blumi.cl/api/v1/sandbox`. |
| `OPENAI_API_KEY` | platform.openai.com → *API keys*. |
| `GEMINI_API_KEY` | Google AI Studio → *Get API key*. |
| `SII_CERT_PATH`, `SII_CERT_PASSWORD`, `SII_CERT_PFX_BASE64` | Certificado digital del emisor (SII). Guardar fuera del repo (`certs/` está ignorado). |
| `SII_RUT_EMISOR`, `SII_CAF_DIR` | Datos del emisor y carpeta local de CAF (`certs/sii/caf`). |
| `SUPABASE_ACCESS_TOKEN` | Supabase → *Account Settings* → *Access Tokens*. Lo usa `scripts/db-migrate.mjs`. |
| `SMOKE_URL` | URL del deployment a verificar; la usa `scripts/smoke-deploy.mjs`. |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Vercel → *Account Settings* / *Project Settings*. Las usa `scripts/rollback.mjs`. |
| `STORE_ID`, `TEST_USER_PASSWORD`, `ALLOW_SIGNUP_PROBE`, `ALLOW_PROD_MIGRATIONS`, `BACKUP_CONFIRMED` | Se definen al correr los scripts; no hay valor de producción. |

---

## 4. Configuración por entorno

### Local

```bash
cp .env.example .env.local
# completar los valores reales de Supabase + service role + SII_ENCRYPTION_KEY
npm run env:check
npm run dev
```

Obligatorias reales en local: `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`NEXT_PUBLIC_ROOT_ORIGIN`. El resto puede quedar vacío: se avisa, no se aborta.

### CI (GitHub Actions)

El build **no** necesita secretos reales. `.github/workflows/ci.yml` usa dummies
públicos, válidos por formato y sin apuntar a ningún servicio real:

```yaml
env:
  NEXT_PUBLIC_SUPABASE_URL: https://ci-stub.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ci_stub_anon_key_0000000000000000000000000000
  SUPABASE_SERVICE_ROLE_KEY: ci_stub_service_role_key_000000000000000000000000
  NEXT_PUBLIC_ROOT_ORIGIN: https://ci-stub.yahpos.internal
  SECURITY_SALT: ci-stub-salt-0123456789
  DEV_TOKEN_SECRET: ci-stub-dev-token-secret-0123456789
  SII_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef"
  SII_ENV: certification
  FLOW_SANDBOX: "true"
  BLUMI_SANDBOX_URL: https://dte.blumi.cl/api/v1/sandbox
  NEXT_PUBLIC_SUPPORT_WHATSAPP: "56912345678"
  UPSTASH_REDIS_REST_URL: https://ci-stub.upstash.io
  UPSTASH_REDIS_REST_TOKEN: ci_stub_upstash_token_0000000000000000
```

(Valores re-leídos de `ci.yml` el 2026-12-01. `FLOW_SANDBOX` está en el YAML pero
el código no la lee: el gate la marca como `unused`; no la agregues al template.)

Solo `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y
`NEXT_PUBLIC_ROOT_ORIGIN` son necesarias para `next build`; el resto evita
warnings y permite que el gate pase en staging. Las claves reales (si algún job
las necesita) van en *Repository secrets*.

### Staging y producción

Configurar en el secret store del hosting (Vercel → *Settings* → *Environment
Variables*, o el secret manager equivalente), separadas por entorno. Nunca en
el repositorio.

Orden recomendado de un deploy:

1. Definir/verificar variables del entorno (`npm run env:check:prod`).
2. `npm run build`
3. Migraciones (`npm run db:plan`, luego `npm run db:migrate`; procedimiento en `docs/operacion/DEPLOY.md`).
4. `npm start` / publicar. El arranque valida el entorno y falla si falta algo.
5. `npm run smoke` (`/api/health`).

Responsable de cargar los secretos: el dueño del proyecto (Blaz Baez). El CI no
debe escribir secretos; solo consumirlos.

---

## 5. Pendientes y deuda conocida

- **Gate incompleto (nuevo, 2026-12-01):** `CONSENT_HASH_SECRET`, `CRON_SECRET` y
  `TRUSTED_PROXY_HOPS` se leen en código pero no están en `env-schema.mjs`; el
  gate no las bloquea. Ver §2.1.
- **`PAYMENT_PROVIDER` sin lector:** declarada en `src/lib/env.ts` y en el esquema,
  pero ningún módulo la consulta. O se implementa, o se retira del contrato.
- **D-001**: faltan los valores reales de `NEXT_PUBLIC_ROOT_DOMAIN` y
  `NEXT_PUBLIC_SUPPORT_EMAIL` en `.env.local`. Se declaran como opcionales, no se
  inventan.
- **`SII_API_URL`, `SII_ENVIRONMENT`, `FLOW_SANDBOX`, `POSTGRES_URL`** figuran en
  documentación histórica pero **ningún archivo del código las lee** (verificado
  con `grep`). No configurarlas.
- **Node distinto entre workflows:** `.nvmrc` fija 24 y lo usan `ci.yml` y
  `sii-env-check.yml`, pero `deploy.yml` fija `node-version: 22`. Unificar es una
  decisión de Infra; no se tocó en esta tarea.
- **`MASTER_KEY_ENCRYPTED`**: en producción es opcional; sin ella el panel
  developer no permite login, pero la app opera.
- **`vercel.json`** fija `NODE_ENV=production`; revisar al definir entornos.

---

## 6. Seguridad: secretos y rotación

Estado re-verificado el **2026-12-01** en `main`:

- `.env.local` **no** está trackeado: `git ls-files` sobre el repo devuelve
  únicamente `.env.example`. `.gitignore` cubre `.env*` excepto la plantilla.
- **Ningún `.pfx` está trackeado** (`git ls-files | grep .pfx` → vacío).
  `AGENTS.md` y `CLAUDE.md` también están ignorados (líneas 86–87 de `.gitignore`):
  son archivos locales del dueño, no forman parte del repo.

Hallazgos históricos de la auditoría 2026-11-23 (**no re-verificados en esta
pasada**; se conservan porque afectan la rotación):

- `pruebas-local/certificado/test.pfx` estuvo **trackeado** con material de clave
  privada y se removió del índice (`git rm --cached`). Si ese PFX fue alguna vez
  el certificado real del SII, **revocarlo y renovarlo**; si era autofirmado de
  pruebas, no requiere rotación.
- `scratch/get_user.ts` contenía una key de Supabase hardcodeada en el historial
  (removida en el commit `592fc9d`). Como sigue en el historial de git, **rotar
  service role key y anon key** en Supabase.
- `scripts/setup_test_user.mjs` tenía el password del usuario de pruebas
  hardcodeado; hoy se lee de `TEST_USER_PASSWORD` (fail-closed). **Rotar el
  password de `antigravity@patagoniapos.cl`** en Supabase Auth.
- `scripts/rcof-validacion.ts` contiene `PFX_PASSWORD = 'prueba123'`: es la
  password documentada de un fixture autofirmado de `dte-parity`, no un secreto
  real.
- `docs/archivo/session-ses_2182.md` contiene `[REDACTED]` en lugar de claves
  (verificado); no hay secretos reales ahí.

Checklist de rotación recomendado:

1. Supabase → *Project Settings* → *API* → rotar service role y anon keys.
2. Cambiar password del usuario de pruebas.
3. Regenerar `SII_ENCRYPTION_KEY` solo con `scripts/rotate-sii-encryption-key.mjs`.
4. Revisar el PFX del SII y su vigencia.
5. Confirmar `git log --all -- .env .env.local` vacío antes de publicar el repo.

---

## 7. Variables que NO son de entorno

- Los secretos de pago (`flow`, `webpay/transbank`, `blumi`, `mercadopago`, `tuu`)
  se guardan **cifrados por tienda** (AES-256-GCM) en la tabla `settings` y se
  administran desde el panel admin. No agregarlas al entorno. Detalle:
  `docs/arquitectura/PAYMENTS-ARCHITECTURE.md`.
- `DEVELOPER_EMAILS`: lista de correos con acceso al panel developer. Vive como
  constante en `src/lib/constants.ts`; no hay soporte de entorno para ella en
  `main`.
