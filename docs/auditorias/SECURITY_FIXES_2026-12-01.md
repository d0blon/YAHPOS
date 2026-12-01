# Fase 1 — Seguridad crítica: env, developer emails y secretos

- **Tarea:** `t_9cc7971d` (board `yahpos`, perfil `backend`)
- **Fecha:** 2026-12-01 (UTC-03)
- **Repo:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next`
- **Snapshot del árbol:** `HEAD = 1e82edb`, rama del worktree compartido `sii/t_280f75c0`
  (el puntero lo mueven otros workers durante la corrida), baseline de la Fase 0 en el tag
  `phase0-baseline-2026-12-01` / `docs/auditorias/PHASE0_BASELINE_2026-12-01.md`.
- **Modo:** código y configuración. **No** se tocó la DB, **no** se aplicaron migraciones,
  **no** se hizo deploy, **no** se commiteó ni pusheó (árbol compartido y sucio: `git diff`
  sobre los archivos tocados incluye WIP de otros workers; cada cambio propio va con ancla).
- **Fuera de alcance respetado:** `src/proxy.ts` (zona roja), `src/app/api/auth/callback`
  (zona roja), `src/stores/**` y `src/components/**` (frontend), migraciones, `package.json`.
- **Referencia de hallazgos:** `docs/auditorias/HARDCODES_2026-12-01.md` (C-01, C-02, A-09).

---

## 1. Resumen ejecutivo

| Hallazgo | Sev. | Estado tras Fase 1 | Evidencia |
|---|---|---|---|
| **C-01** — `SII_ENCRYPTION_KEY` de `.env.example` pasaba el validador de producción | CRÍTICO | **CERRADO** (código ya venía de `t_2feae70f`; acá se **verificó ejecutando**) + test de contrato nuevo que impide la regresión | §2 |
| **C-02** — `DEVELOPER_EMAILS` con 2 Gmail personales, versionado y usado como autorización | CRÍTICO | **CERRADO en código/config para el servidor.** PII fuera del repo y del bundle. Queda 1 dependencia de Frontend (`authStore`) y 1 acción del dueño (cargar la variable) | §3 |
| **A-09 / D-005** — PAT `sbp_…ff0c` sin revocar | ALTO | **ABIERTO** (requiere al dueño; el token no está en el repo) | §4.2 |
| **PFX de prueba en la historia de git** (`pruebas-local/certificado/test.pfx`) | MEDIO | **ABIERTO/ACEPTADO** (material sintético autofirmado, no es credencial SII real; ya destrackeado) | §4.3 |
| **Drift del contrato de entorno** (`.env.example` ↔ `ENV_SPEC` ↔ gate) | MEDIO | **PARIDAD verificada**; agregada `DEVELOPER_EMAILS` a las 3 capas; drifts restantes documentados como intencionales o reportados | §5 |
| **Secretos evidentes** (service_role, JWT, PAT, PFX, PEM, passwords) | CRÍTICO si hubiera | **0 secretos reales versionados.** 2 falsos positivos verificados | §4 |

Lo que **no** cambió: ninguna decisión de autorización del servidor. `src/proxy.ts` sigue
decidiendo el acceso a `/developer` con la misma constante `DEVELOPER_EMAILS`, que ahora se
alimenta del entorno en vez de estar hardcodeada.

---

## 2. C-01 — `SII_ENCRYPTION_KEY` de `.env.example`

### Estado

`.env.example:244` ya trae `SII_ENCRYPTION_KEY=change-me-32-char-aes-key-123456` (32 caracteres,
prefijo `change-me`) desde `t_2feae70f`, junto con la denylist de secretos de ejemplo en
`src/lib/env.ts` (`EXAMPLE_SECRET_VALUES`) y su espejo en `scripts/lib/env-schema.mjs`.
`t_2feae70f` ya había cerrado el hallazgo; **esta tarea lo verificó con ejecución real** y le
agregó una defensa anti-regresión.

### Evidencia (real, no inferida)

Gate de deploy contra la plantilla tal cual:

```console
$ node scripts/check-env.mjs --target production --file .env.example
SII_ENCRYPTION_KEY                required     runtime  PLACE    ← valor de ejemplo/placeholder
...
BLOQUEANTES:
  - inválida SII_ENCRYPTION_KEY (valor de ejemplo/placeholder)
EXIT=1
```

Es decir: copiar `.env.example` a producción **no arranca**, que es exactamente lo que C-01 pedía.

### Defensa nueva (test de contrato)

En `src/__tests__/unit/env.test.ts` se agregó:

1. **`ningún secreto de .env.example pasa como válido en producción (C-01)`** — lee las
   asignaciones activas de `.env.example`, y para cada variable con `secret: true` exige que el
   validador de runtime la marque (error o, si es opcional, aviso). Si alguien vuelve a poner un
   hex con forma de clave en la plantilla, el test rompe.
2. **`el placeholder de SII_ENCRYPTION_KEY tiene 32 caracteres y se rechaza en producción`** —
   fija la longitud (el validador exige 32 exactos) y el mensaje de rechazo.

No se duplicó la denylist: sigue viviendo solo en `src/lib/env.ts` + `scripts/lib/env-schema.mjs`.

---

## 3. C-02 — `DEVELOPER_EMAILS` con Gmail personales

### Antes

`src/lib/constants.ts` (5 líneas) exportaba una lista hardcodeada con **dos Gmail personales** y
`soporte@yahpos.com`. Se versionaba en git y se importaba desde:

| Consumidor | Runtime | Uso |
|---|---|---|
| `src/proxy.ts:263` | middleware/edge | Decide el acceso a `/developer` (**autorización real**) |
| `src/lib/auth/post-login.ts:87` | servidor | Rol para la redirección post-login |
| `src/app/developer/actions/stores.ts:99-103` | servidor | Asigna `role='developer'` a esos perfiles al crear tienda |
| `src/stores/authStore.ts:99,228` | **navegador** (`'use client'`) | `isDev` para badge/rol de UI |

El propio `HARDCODES_2026-12-01.md` documentó que los correos aparecían en el bundle público
(`grep -rl "al3alts@gmail.com" .next/static` → `chunks/5225-*.js`).

### Después

`src/lib/constants.ts` ahora deriva la lista SOLO del entorno:

```ts
export const DEVELOPER_EMAILS: string[] = parseDeveloperEmails(process.env.DEVELOPER_EMAILS)
```

- **Servidor/edge:** `process.env.DEVELOPER_EMAILS` (lista separada por comas, normalizada a
  minúsculas, deduplicada). Ahí la lista **sí** autoriza, igual que antes.
- **Navegador:** la variable no existe en el bundle ⇒ lista vacía. En el cliente esta lista nunca
  autorizó nada; el rol autoritativo es `profiles.role` y las rutas `/developer` las decide el
  proxy en el servidor.
- **Sin variable ⇒ lista vacía (fail-closed):** nadie obtiene el rol developer por email.
- **Nunca `NEXT_PUBLIC_`:** lo prohíbe la nota del propio hallazgo (volvería al bundle).

El export mantiene el mismo nombre y tipo (`string[]`) a propósito: `src/proxy.ts` (zona roja) y
`src/app/developer/actions/stores.ts` no se tocaron y siguen compilando igual.

### Evidencia

1. **Repo limpio:** `grep -rn "al3alts@gmail\|rodrigoa.nunez1@gmail" src/` → **0**.
2. **Bundle limpio** (build real, ver §7):
   - `.next/static` → **0** archivos con los Gmail (antes: `chunks/5225-*.js`).
   - `.next/server` → **0**.
   - `.next/cache/webpack/*` → 9 archivos: **cache local de builds previos**, gitignoreado y no
     desplegable (se limpia con `rm -rf .next/cache`; no forma parte del artefacto).
3. **Middleware:** el bundle del edge conserva el lookup de runtime
   (`process.env.DEVELOPER_EMAILS`, no se inlinea el valor) → la lista se lee del entorno del
   deployment, igual que el resto de los secretos server-side.
4. **Tests:** `src/__tests__/unit/developer-emails.test.ts` (nuevo) cubre fail-closed, parseo,
   minúsculas y deduplicación. En `env.test.ts` y `env-schema.test.mjs` se agregó el contrato de
   la variable (rango, formato, `blocksWhenInvalid`, aviso por ausencia).

### Límite conocido (regresión de UI, no de seguridad)

`src/stores/authStore.ts` sigue importando `DEVELOPER_EMAILS` y, en el navegador, la lista ahora es
`[]`: `isDev` es siempre `false` en el cliente y el rol sale de `profile.role` / `user_stores.role`.

- **Acceso:** no se pierde. `/developer` lo sigue permitiendo `src/proxy.ts` con la lista del
  servidor.
- **UI:** si un developer no tiene `profiles.role = 'developer'` en la base, el badge
  "Desarrollador" y el enlace del sidebar pueden no mostrarse (el panel sigue accesible por URL).
- **Causa:** el arreglo correcto (`authStore` consumiendo el rol del servidor, no una lista de
  correos) está en `src/stores/**`, **fuera del scope de backend**.
- **Seguimiento:** tarjeta **`t_80fb9a82`** (perfil `frontend`), hija de esta tarea.

### Acción del dueño (bloqueante operativa)

`DEVELOPER_EMAILS` **no está cargada en ningún entorno** todavía; el repo ya no tiene los correos.
Antes del próximo deploy hay que cargar la allowlist real (separada por comas) en:

- Vercel → Production y Preview (Environment Variables, **sin** prefijo `NEXT_PUBLIC_`).
- `.env.local` de cada entorno de desarrollo.

Sin ella la lista queda vacía: el panel `/developer` sigue decidiendo por `profiles.role`, pero
ningún correo obtiene el rol developer automáticamente.

### Decisión pendiente del dueño (no ejecutada)

El fix definitivo que propone la auditoría es mover la allowlist a una tabla
`platform_admins(user_id, granted_by, granted_at, revoked_at)` con revocación inmediata y auditoría
en DB. Eso requiere DDL y una migración → **fuera de Fase 1** (prohibido tocar DB). El env var es el
paso intermedio que la propia auditoría acepta.

---

## 4. Barrido de secretos

### 4.1 Archivos versionados (`HEAD`, solo lectura)

Comandos: `git grep -I -n -E "<patrones>" -- .` con patrones de JWT (`eyJhbGciOi`), `service_role`,
`sb_secret_`, `sbp_`, `ghp_`, `github_pat_`, `glpat-`, `xox[baprs]-`, `sk-…`, `AIza…`, `GOCSPX-`,
`-----BEGIN … PRIVATE KEY-----`, connection strings con credenciales y asignaciones
`(api_key|token|secret|password) = "<16+ chars>"`.

| Categoría | Resultado |
|---|---|
| JWT / anon key / service_role reales | **0**. Las únicas apariciones de `eyJ` son los placeholders `eyJhbG...VCJ9...` de `docs/env.md` y `src/lib/env.ts` |
| PAT (`sbp_`, `ghp_`, `github_pat_`, `glpat_`, `xox*`) | **0** en el repo (D-005 sigue vigente: el token existe, pero no está versionado) |
| PFX / P12 / PEM / KEY / JKS | 1 caso en **historia** (§4.3); **0** en `HEAD` |
| Passwords hardcodeadas | Solo fixtures sintéticos: `scripts/sii-dev-fixtures.mjs` (`dev-only`) y `src/lib/sii/certificacion/fixtures.ts` (`clave-certificado-prueba`) |
| `.env*` versionados | Solo `.env.example`. `.gitignore` cubre `.env*` (con `!.env.example`), `/certs/`, `*.pfx`, `*.p12`, `*.pem`, `*.key`, `pruebas-local/certificado/` |
| CI (`.github/workflows/ci.yml`) | Stubs explícitos (`ci_stub_*`, `ci-stub-sii-key-0000000000000000`), no secretos reales |

**Falsos positivos verificados (no son secretos):**

- `scripts/generar-dd-correcto.ts:166` — los marcadores `-----BEGIN RSA PRIVATE KEY-----` están
  dentro de un template literal que **construye** la clave en runtime con
  `forge.pki.rsa.setPrivateKey(...)` a partir de los componentes del CAF. No hay material de clave.
- `src/app/api/auth/__tests__/direct-oauth-flow.test.ts:30` y
  `src/lib/auth/__tests__/google-oauth.test.ts:21` — `GOCSPX...7890`, constante de test.

### 4.2 D-005 — PAT `sbp_…ff0c` sin revocar

`docs/operacion/REGISTRO_BUGS.md` §D-005 (S1, DIFERIDO) sigue abierto: el token está **fuera** del
repo, pero no fue revocado. Requiere acceso a la cuenta de Supabase → **acción del dueño**, solo se
reporta (el registro está fuera de mi scope y no se modificó).

### 4.3 PFX en la historia de git

```console
$ git rev-list --objects --all | grep -Ei '\.(pfx|p12|pem|key)$'
5d906f6a8ae5396a61e61a7e07ba00a251c73d5b pruebas-local/certificado/test.pfx
$ git log --all --oneline --name-status -- pruebas-local/certificado/test.pfx
e986b65 chore(security): deja de trackear pruebas-local/certificado/test.pfx (...)
D  pruebas-local/certificado/test.pfx
04dd848 feat: limpieza global, fix CSP HTTPS, docs colaborador y multi-tenant
A  pruebas-local/certificado/test.pfx
```

Verificación del material (sin imprimir claves):

```console
$ openssl x509 -in pruebas-local/certificado/cert.pem -noout -subject -issuer -dates
subject=C=CL, ST=Region Metropolitana, L=Santiago, O=YAHPOS Test, CN=76123456-7
issuer=C=CL, ST=Region Metropolitana, L=Santiago, O=YAHPOS Test, CN=76123456-7
notBefore=Nov 14 04:21:00 2026 GMT / notAfter=Nov 14 04:21:00 2027 GMT
```

- Es un certificado **autofirmado sintético** (`O=YAHPOS Test`, RUT ficticio `76123456-7`), generado
  por `scripts/sii-dev-fixtures.mjs` (que documenta "NO SIRVE PARA CERTIFICAR ANTE EL SII").
- **No es el certificado SII real**: no hay ningún otro PFX/P12 en toda la historia.
- Ya está destrackeado (`e986b65`) y el path está en `.gitignore`. Sigue en la historia y en
  `origin` (`github.com/d0blon/YAHPOS.git`, el commit está en `main` y en varias ramas).
- **Recomendación:** no vale la pena reescribir la historia (rompe clones/PRs y el material es
  sintético). Si el dueño quiere higiene total: `git filter-repo --path pruebas-local/certificado/`
  + force-push coordinado. **No se hizo** (prohibido reescribir historia sin pedido explícito).

### 4.4 Transcripción versionada con env (`docs/archivo/session-ses_2182.md`)

7806 líneas / 307.889 bytes de una sesión vieja que **escribe un `.env.local`**. Se clasificaron
todas las asignaciones de variables sensibles **sin imprimir valores** (script descartable que
reporta nombre, longitud y clase): `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SII_CERT_PASSWORD`, `MASTER_KEY_ENCRYPTED`, `OPENAI_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`,
`TRANSBANK_API_KEY`.

Resultado: **todas son placeholders** (`your-…`, `***`, `...`, vacías). Marcadores globales en el
archivo: `eyJhbGciOi` **0**, `sbp_` **0**, `sb_secret_` **0**, `ghp_` **0**, `github_pat_` **0**,
`BEGIN … PRIVATE KEY` **0**, `GOCSPX-` **0**.

Conclusión: no hay secreto real en la transcripción. Sí es **deuda de higiene** (307 KB de sesión
versionados); pertenece a Fase 2 (revisión de documentos sin trackear/ignorar).

---

## 5. `.env.example` ↔ `src/lib/env.ts` ↔ `scripts/lib/env-schema.mjs`

### Cómo se midió

Listas de nombres extraídas de las tres fuentes y comparadas con `comm` (mismo criterio que el test
de paridad `scripts/lib/__tests__/env-parity.test.mjs`):

```console
$ grep -oE '^[A-Z][A-Z0-9_]+=' .env.example | tr -d '=' | sort -u   # activas
$ grep -oE '^#[[:space:]]?[A-Z][A-Z0-9_]+=' .env.example | ...      # comentadas
$ grep -oE "name: '[A-Z][A-Z0-9_]*'" src/lib/env.ts
$ grep -oE "name: '[A-Z][A-Z0-9_]*'" scripts/lib/env-schema.mjs
```

### Resultado

| Comparación | Diferencia | Veredicto |
|---|---|---|
| `.env.example` vs `ENV_SPEC` | `FLOW_SANDBOX` (el archivo dice explícitamente "no la agregues"; el gate la lista como `unused`) y `SKIP_ENV_VALIDATION` (escape hatch leído directo en `env.ts:784`, ignorado si el target es producción) | **Intencional**, documentado en el propio `.env.example` |
| `ENV_SPEC` vs gate | El gate no conoce `ALLOW_SIGNUP_PROBE`, `STORE_ID`, `SUPABASE_URL`, `TEST_USER_PASSWORD` (todas "solo scripts") | **Reportado** (§5.1). No se agregaron: el gate es de deploy y esas variables no afectan al deploy |
| gate vs `ENV_SPEC` | `FLOW_SANDBOX` (`unused` histórico) | **Intencional** |

Antes de esta tarea: **43 variables** en `.env.example`, **41** en `ENV_SPEC` y **38** en el gate
(la diferencia son las 4 "solo scripts" que el gate no conoce y `FLOW_SANDBOX`, que solo está en el
gate). Después: **44 / 42 / 39**, con `DEVELOPER_EMAILS`
agregada simultáneamente en `src/lib/env.ts:402`, `scripts/lib/env-schema.mjs:94`,
`.env.example:52-58` y `docs/env.md:100`.

Contrato de la variable nueva:

| Capa | Declaración |
|---|---|
| `ENV_SPEC` (runtime) | `scope: 'server'`, `secret: false`, opcional en los 3 entornos, `recommended` en production, validador `isEmailList` (rechaza correo inválido y `@example.com`) |
| Gate (deploy) | `level: optional/optional/recommended`, `format: 'email-list'`, **`blocksWhenInvalid: true`**, `warnWhenAbsent: ['production']` + `absentWarning` |
| `.env.example` | Comentada, con `dev1@example.com,dev2@example.com` a propósito: descomentarla tal cual **bloquea** el gate (obliga a cargar los reales) |

Comportamiento verificado con el gate real:

```console
# allowlist válida
$ node scripts/check-env.mjs --target production --file <valid.env>
Entorno: production  |  resultado: PASS
DEVELOPER_EMAILS                  recommended  runtime  OK
EXIT=0

# allowlist de ejemplo
$ node scripts/check-env.mjs --target production --file <example.env>
DEVELOPER_EMAILS                  recommended  runtime  PLACE
BLOQUEANTES:
  - inválida DEVELOPER_EMAILS (valor de ejemplo/placeholder)
EXIT=1
```

### 5.1 Drift reportado (no corregido)

`ALLOW_SIGNUP_PROBE` habilita una probe **destructiva** de signup
(`scripts/test_signup_store_metadata.mjs`) y está en `.env.example` + `ENV_SPEC`, pero **no** en el
gate. Si alguien la deja en `1` en el entorno de producción, ningún chequeo lo detecta. Es un riesgo
bajo (solo la leen scripts, la app no la usa) y agregarla al gate implica decidir si debe bloquear
con `1` en producción — decisión de contrato que no corresponde a esta tarea. **No se cambió.**

---

## 6. Cambios aplicados (archivo por archivo)

| Archivo | Cambio | Ancla |
|---|---|---|
| `src/lib/constants.ts` | Se elimina la lista hardcodeada (2 Gmail + 1 corporativo). `DEVELOPER_EMAILS` se deriva de `process.env.DEVELOPER_EMAILS` (split, trim, minúsculas, dedupe). Sin variable ⇒ `[]` (fail-closed). Doc del porqué y de por qué nunca `NEXT_PUBLIC_` | archivo completo (35 líneas); export en `:34` |
| `src/lib/env.ts` | Nuevo validador `isEmailList` + entrada `DEVELOPER_EMAILS` en `ENV_SPEC` (server, no secreta, opcional + `recommended` en production con `recommendedNote`) | `isEmailList` `:175`; spec `:402` |
| `scripts/lib/env-schema.mjs` | Entrada `DEVELOPER_EMAILS` en `ENV_SCHEMA` (`recommended` en production, `warnWhenAbsent`, `blocksWhenInvalid`) + caso `email-list` en `checkFormat` | spec `:94`; formato `:471` |
| `.env.example` | Bloque documentado de `DEVELOPER_EMAILS` (comentado, ejemplo `@example.com`, prohibición de `NEXT_PUBLIC_`, fail-closed) | `:52-58` |
| `docs/env.md` | Fila en el inventario + excepción de `blocksWhenInvalid` en la explicación de las ◐ + pendiente en §5 | `:100`, `:140-153`, `:312+` |
| `src/__tests__/unit/env.test.ts` | +1 bloque de contrato `.env.example` (C-01) y +5 casos de `DEVELOPER_EMAILS` (formato, example.com, aviso por ausencia, server-only) | fin del archivo |
| `src/__tests__/unit/developer-emails.test.ts` | **Nuevo**: fail-closed, parseo/minúsculas/dedupe de la allowlist | archivo nuevo |
| `scripts/lib/__tests__/env-schema.test.mjs` | Se agrega `DEVELOPER_EMAILS` a la lista esperada de avisos + test dedicado del contrato en el gate | `:61`, `:82+` |

Sin cambios (a propósito): `src/proxy.ts`, `src/lib/auth/post-login.ts`,
`src/app/developer/actions/stores.ts`, `src/stores/authStore.ts`, `middleware.ts`,
`package.json`, migraciones, `.env.local`.

> **Nota de árbol compartido:** `src/lib/env.ts`, `.env.example`, `docs/env.md` y
> `src/__tests__/unit/env.test.ts` ya estaban modificados por otros workers antes de esta tarea, y
> `scripts/lib/__tests__/env-schema.test.mjs` está **sin trackear** (deuda de Fase 2). Por eso
> `git diff --stat` de esos archivos muestra más líneas que las de esta tabla: las anclas permiten
> aislar cada hunk. **No se commiteó nada.**

---

## 7. Gates ejecutados (evidencia cruda, 2026-12-01)

| Gate | Comando | Resultado |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **exit 0** |
| ESLint (src) | `npx eslint src/` | **exit 0**, 0 errores |
| ESLint (script del repo) | `npm run lint` | **0 errores**, 1 warning ajeno preexistente: `supabase/verify/043_048/live_matrix.mjs:31 'randomUUID' is defined but never used` (WIP de otro worker, archivo no tocado) |
| Tests unitarios | `npx jest` | **76 suites / 928 tests passed**, exit 0. `env.test.ts` = 36 casos; `developer-emails.test.ts` = 3 |
| Tests de scripts | `npm run test:scripts` | **25/25 passed** (incluye paridad runtime↔gate) |
| Build | `npm run build` | **exit 0** — `✓ Compiled successfully in 9.6s` |
| Gate de deploy (plantilla) | `node scripts/check-env.mjs --target production --file .env.example` | **exit 1** — `SII_ENCRYPTION_KEY … PLACE` (C-01) |
| Gate de deploy (allowlist) | idem con `DEVELOPER_EMAILS=dev1@yahpos.cl,dev2@yahpos.cl` | **PASS, exit 0** |
| Gate de deploy (placeholder) | idem con `DEVELOPER_EMAILS=dev1@example.com` | **exit 1**, bloqueante |
| Bundle | `grep -rl "al3alts@gmail.com" .next/static .next/server` | **0 archivos** (antes: `chunks/5225-*.js`) |

Sin `--strict` en los gates de entorno: con `--strict` las `recommended` ausentes también bloquean,
y el `.env.local` real no se leyó (prohibido). El gate se corrió contra archivos construidos para
la prueba y contra la plantilla.

---

## 8. Lo que NO se hizo (y por qué)

1. **Commit / push:** el protocolo del repo (`docs/operacion/COLLABORATION_PROTOCOL.md` §1.4/§6.1)
   exige pedido explícito del dueño. Los cambios quedan en el working tree.
2. **Tocar `src/proxy.ts`:** zona roja (Infra). No hizo falta: el export mantiene nombre y tipo.
3. **Tocar `src/stores/authStore.ts`:** fuera del scope de backend → tarjeta `t_80fb9a82`.
4. **`NEXT_PUBLIC_DEVELOPER_EMAILS`:** prohibido por C-02; la allowlist no debe volver al bundle.
5. **Tabla `platform_admins`:** requiere DDL/migración → Fase 2+ y decisión del dueño.
6. **Rotar credenciales / revocar el PAT D-005:** requiere acceso a las cuentas → dueño.
7. **Reescribir la historia de git** para el PFX sintético: destructivo y sin beneficio real.
8. **Agregar `ALLOW_SIGNUP_PROBE` y las 3 variables "solo scripts" al gate:** cambio de contrato
   fuera de alcance; reportado en §5.1.

---

## 9. Acciones requeridas (ordenadas)

| # | Quién | Acción | Bloquea |
|---|---|---|---|
| 1 | **Dueño** | Cargar `DEVELOPER_EMAILS` (correos reales, separados por coma) en Vercel Production + Preview y en `.env.local`. **Sin `NEXT_PUBLIC_`** | Operación del panel developer por email (fail-closed hasta entonces) |
| 2 | **Dueño** | Revocar el PAT `sbp_…ff0c` y rotar las claves que correspondan (D-005) | Seguridad |
| 3 | **Frontend** | `t_80fb9a82`: `authStore` deja de inferir developer por email; usa `profiles.role` / flag del servidor | Badge/enlace del panel para developers sin rol en DB |
| 4 | **Dueño** | Decidir si se migra la allowlist a `platform_admins` (revocación inmediata + auditoría) | Escalabilidad de la operación |
| 5 | **Infra** | Fase 2: versionar `scripts/lib/__tests__/env-schema.test.mjs` (hoy sin trackear) y los demás archivos que los scripts referencian | Reproducibilidad |

---

## 10. No verificado (declarado, no inventado)

- **Vercel/Edge real:** no hubo deploy. El bundle del middleware conserva
  `process.env.DEVELOPER_EMAILS` como lookup de runtime (verificado en
  `.next/server/middleware.js`), pero **no se probó en Vercel** que la variable llegue a la función
  edge en producción. Es el mismo mecanismo que usan `NEXT_PUBLIC_SUPABASE_*` y compañía, así que
  el riesgo es bajo, pero queda como "no verificado" hasta el primer deploy con la variable cargada.
- **Estado de `profiles.role` de los dos Gmail en la DB viva:** no se consultó la DB (regla de la
  tarea). Por eso no puedo afirmar si el badge developer seguirá apareciendo sin el cambio de
  Frontend; solo puedo afirmar que el acceso por `/developer` no se pierde.
- **`.env.local` real:** no se leyó (prohibido). Los gates se corrieron contra `.env.example` y
  contra archivos temporales construidos para la prueba.
- **`npm run lint` global:** el único warning es de un archivo de otro worker
  (`supabase/verify/043_048/live_matrix.mjs`), no de esta tarea. Si ese WIP cambia, el conteo puede
  variar.
