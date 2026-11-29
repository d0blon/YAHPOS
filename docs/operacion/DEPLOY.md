# Deploy y entornos (staging / producción)

**Vigente desde:** 2026-11-23 · **Dueño:** infra · **Alcance:** aplicación Next.js + base Supabase.

Este documento es la fuente única del camino de despliegue. Si algo no está acá, no es
procedimiento: es improvisación.

---

## 1. Plataforma objetivo (decidida, no supuesta)

| Capa | Plataforma | Evidencia en el repo |
|---|---|---|
| App | **Vercel** (Next.js 16, App Router, output serverless) | `vercel.json` (`"framework": "nextjs"`, `buildCommand`), `next.config.ts`, `README.md` §Stack («Infraestructura: Vercel + Supabase») |
| Base de datos / Auth / Storage | **Supabase** (PostgreSQL + RLS + Realtime) | `supabase/migrations/` (48 archivos, 001→049, hueco 016 intencional), `@supabase/ssr`, `SUPABASE_SERVICE_ROLE_KEY` en `src/lib/supabase.ts` |
| CD | **GitHub Actions** | `.github/workflows/deploy.yml` (este cambio) |
| Tooling de deploy | `vercel` CLI + `supabase` CLI | `scripts/deploy.mjs`, `scripts/db-migrate.mjs` |

No hay Dockerfile ni VPS: el runtime es serverless. Cualquier paso que asuma un proceso
Node persistente (`pm2`, `systemd`) **no aplica** acá.

`vercel.json` quedó mínimo y sin configuración legacy: se eliminó el bloque `env: { NODE_ENV }`
(Vercel lo trata como legacy y `NODE_ENV=production` en el install hace que npm omita
`devDependencies`, que el build necesita) y el install pasó de `npm install` a `npm ci`
(reproducible, respeta el lockfile).

### Consecuencias del runtime serverless

- El build necesita las variables `NEXT_PUBLIC_*`: `src/lib/supabase.ts` lanza en import si
  faltan, así que un build sin ellas falla (no es un warning).
- `SII_ENCRYPTION_KEY` y `SECURITY_SALT` deben existir en **runtime**, no en build.
- El rate limiting usa Upstash porque el proceso no comparte memoria entre invocaciones;
  sin Redis en producción el limitador **hace fail-closed** (`src/lib/ratelimit.ts`).
- No hay cron ni worker en Vercel: las tareas SII/DTE corren dentro de requests.

---

## 2. Entornos

| | `local` | `staging` | `production` |
|---|---|---|---|
| Rama | cualquiera | `staging` | `main` |
| Proyecto Vercel | — | mismo proyecto, scope **Preview** | mismo proyecto, scope **Production** |
| `VERCEL_ENV` reportado | `local` | `preview` | `production` |
| Base de datos | Supabase dev (`SUPABASE_DB_URL`) | **proyecto Supabase staging** (separado) | **proyecto Supabase producción** |
| Datos | fixtures | datos de prueba (`QA-`) | reales |
| Migraciones | manuales | automáticas en cada deploy | automáticas, con respaldo confirmado + aprobación |
| Aprobación | — | automática al pushear `staging` | environment `production` de GitHub (reviewer) |
| Health | `http://localhost:3000/api/health` | URL del deployment preview | dominio de producción |

**Regla dura: staging y producción nunca comparten proyecto Supabase.** Compartir DB
convierte cualquier prueba de staging en un incidente de producción (RLS, folios SII,
correlativos de venta).

Los deployments de preview de Vercel reportan `VERCEL_ENV=preview`; por eso el smoke de
staging espera `--expect-env preview` (no `staging`). El nombre "staging" es del entorno
lógico, no del valor técnico.

---

## 3. Orden de operaciones (el punto central)

```
1. preflight  → vercel pull (env vars del scope) y después el gate de variables (aborta si falta una obligatoria)
2. build      → artefacto local (vercel build), todavía sin publicar
3. migraciones→ aplicar SQL pendiente en la DB del entorno
4. deploy     → publicar el artefacto (vercel deploy --prebuilt)
5. smoke      → /api/ping + /api/health contra la URL publicada
```

Por qué este orden y no otro:

- **Build antes de migrar** para no tocar la DB si el código ni compila.
- **Migrar antes de publicar** porque el código nuevo puede leer columnas nuevas; si se
  publica primero, hay una ventana con errores 500.
- **Publicar antes del smoke** es inevitable: el smoke valida el despliegue real, no el artefacto.
- Si el smoke falla, el deploy **no se da por bueno** y se ejecuta el rollback (§7).

Un solo comando ejecuta los 5 pasos y se detiene en el primero que falle:

```bash
# staging (Vercel preview + Supabase staging)
node scripts/deploy.mjs --target staging

# producción (exige respaldo confirmado y allow-prod explícito)
node scripts/deploy.mjs --target production --i-have-a-backup --allow-prod
```

**Prerrequisito de máquina: que el proyecto esté linkeable.** El paso 1 corre
`vercel pull --yes --environment preview|production` **antes** del gate de variables, así que en
un checkout limpio —sin `.vercel/` y sin `.env.<entorno>`— las variables llegan del proyecto
Vercel y el preflight las valida. Basta con que el CLI pueda resolver el proyecto: o está
linkeado en la máquina, o el proceso trae `VERCEL_TOKEN` + `VERCEL_ORG_ID` +
`VERCEL_PROJECT_ID` (es el caso del workflow, que corre `vercel link` antes).

```bash
vercel link                              # una vez por checkout: escribe .vercel/project.json (git-ignored)
# no hace falta `vercel pull` a mano: deploy.mjs lo corre en el paso 1a
```

El pull se omite con `--skip-pull` cuando las variables ya están en el proceso (o en el
`--env-file` indicado); en ese caso el gate valida solo esas fuentes y falla si falta alguna.

Nunca se publica con `vercel deploy --prod` a mano: ese comando salta los pasos 3 y 5.

Salida esperada (banners, títulos de paso y línea `Pasos:` salen de `scripts/deploy.mjs`; el
resto depende del proyecto):

```
══════════════════════════════════════════════════════════════
 YAHPOS! deploy · target=staging · vercel-env=preview
 Orden: preflight → build → migraciones → deploy → smoke
══════════════════════════════════════════════════════════════

── [1/5] Preflight de variables de entorno ─────────────────────

   → 1a. vercel pull (env vars del scope preview → .vercel/.env.preview.local)
   $ vercel pull --yes --environment preview
   ...
   OK: .vercel/.env.preview.local actualizado desde Vercel.
   → 1b. gate de variables
   $ node scripts/check-env.mjs --target staging --file .vercel/.env.preview.local
   Entorno: staging  |  resultado: PASS
...
── [2/5] Build (artefacto local, todavía sin publicar) ─────────
...
── [5/5] Smoke test contra el despliegue ───────────────────────
PASS  GET /api/ping           123ms  proceso vivo
SMOKE OK — 4 chequeos en 456ms

══════════════════════════════════════════════════════════════
 DEPLOY OK · target=staging
 URL: https://yahpos-abc123.vercel.app
 Pasos: preflight:ok  build:ok  migrations:ok  deploy:ok  smoke:ok
══════════════════════════════════════════════════════════════
```

En `--dry-run` el pull **no se ejecuta** (escribiría secretos en disco): se imprime el comando y,
si no hay `.vercel/.env.<entorno>.local` ni variables en el proceso, el preflight queda como
`preflight:planned` con un AVISO en vez de abortar. Así el plan de 5 pasos se completa sin
credenciales; si el archivo existe (o hay variables en el proceso), el gate corre de verdad.

Si un paso falla, la última línea dice `DEPLOY FALLIDO` y el script no publica nada después de
ese punto; el detalle queda en `.vercel/last-deploy.<target>.json`.

### 3.1 Paso a paso manual (equivalente, para depurar)

```bash
vercel login                                  # una vez por máquina
vercel link                                   # escribe .vercel/project.json (git-ignored)
vercel pull --yes --environment preview       # staging → escribe .vercel/.env.preview.local
node scripts/check-env.mjs --target staging --file .vercel/.env.preview.local
vercel build                                  # producción: vercel build --prod
node scripts/db-migrate.mjs --target staging --plan     # ¿qué falta?
node scripts/db-migrate.mjs --target staging --apply
vercel deploy --prebuilt                      # producción: --prod
node scripts/smoke-deploy.mjs https://<url-del-deploy> --expect-env preview
```

`deploy.mjs` ejecuta esos mismos comandos: `vercel pull` (1a) y `check-env` (1b) dentro del
paso 1, así que en el flujo normal no hay que correrlos a mano.

`npm run` equivalentes: `env:check`, `db:plan`, `db:migrate`, `deploy:dry`, `deploy:staging`,
`deploy:production`, `smoke`, `rollback:list`.

### 3.2 CI/CD

`.github/workflows/deploy.yml`:

| Evento | Target | Notas |
|---|---|---|
| push a `staging` | staging | automático, sin aprobación |
| push a `main` | production | environment `production` (reviewer obligatorio) |
| `workflow_dispatch` | el que se elija | permite `skip_migrations` y `backup_confirmed` |

El workflow **no duplica** las variables de la app: `vercel pull` las trae del scope correcto
del proyecto Vercel. Lo único que vive en GitHub son los secretos de acceso a las plataformas
(§4.3).

**Orden dentro del runner (2026-11-29).** El workflow hace `vercel link` y después invoca
`deploy.mjs`; el pull de variables lo corre el propio script en el paso 1a, así que el job **no**
necesita un paso `vercel pull` aparte. `[1/5]` completa en un runner limpio siempre que el CLI
pueda leer las variables: si están marcadas como **Secret** en Vercel, `vercel pull` escribe el
literal `[SENSITIVE]` y el gate falla a propósito (§4.4) — hay que cambiarlas a tipo **Config**
o exportarlas en el job. No verificado en un runner real desde este checkout (sin `gh`/token).

`skip_migrations` existe para releases que no tocan esquema. Si el release incluye SQL y se
omite, el deploy puede quedar leyendo columnas inexistentes: usarlo solo con verificación
explícita del diff de `supabase/migrations/`.

---

## 4. Variables de entorno por entorno

El esquema ejecutable (niveles, formatos y mensajes) está en `scripts/lib/env-schema.mjs`,
que replica `src/lib/env.ts` (`ENV_SPEC`, la fuente de verdad del runtime usada por
`next.config.ts` y `src/instrumentation.ts`). Si los dos divergen, **manda `src/lib/env.ts`**:
el gate de deploy se actualiza en el mismo commit que el runtime. El inventario completo (qué
es cada variable y **de dónde se obtiene el valor**) vive en [`docs/env.md`](../env.md); la
plantilla para copiar es `.env.example`. Acá va la matriz operativa: **qué se configura, dónde
y quién**.

### 4.1 Obligatorias por entorno

| Variable | local | staging | prod | ¿Secreta? | Dónde se configura | Quién |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✔ | ✔ | ✔ | no | Vercel env (Build + Runtime) | infra |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✔ | ✔ | ✔ | no (pública, RLS la protege) | Vercel env (Build + Runtime) | infra |
| `SUPABASE_SERVICE_ROLE_KEY` | ✔ | ✔ | ✔ | **sí** | Vercel env (Runtime, Sensitive) | infra/owner |
| `NEXT_PUBLIC_ROOT_ORIGIN` | ✔ | ✔ | ✔ | no | Vercel env (Build + Runtime) | infra |
| `SECURITY_SALT` | – | ✔ | ✔ | **sí** | Vercel env (Runtime, Sensitive) | owner |
| `SII_ENCRYPTION_KEY` (32 chars) | – | ✔ | ✔ | **sí** | Vercel env (Runtime, Sensitive) | owner |
| `DEV_TOKEN_SECRET` (≥16) | – | recomendada | ✔ | **sí** | Vercel env (Runtime, Sensitive) | owner |
| `UPSTASH_REDIS_REST_URL` | – | ✔ | ✔ | **sí** | Vercel env (Runtime, Sensitive) | owner |
| `UPSTASH_REDIS_REST_TOKEN` | – | ✔ | ✔ | **sí** | Vercel env (Runtime, Sensitive) | owner |
| `BLUMI_SANDBOX_URL` | – | recomendada | ✔ | no | Vercel env (Runtime) | owner |
| `TRUSTED_PROXY_HOPS` | – | – | recomendada (AVISO) | no | Vercel env (Runtime, **Preview y Production**) | owner |

`SECURITY_SALT` y `SII_ENCRYPTION_KEY` son **material criptográfico estable**: si cambian sin
rotar los datos, todo lo cifrado con el valor anterior queda ilegible (PFX/CAF en `sii_config`,
secretos de pago por tienda en `settings`). No son "un secret más": son llaves.

`TRUSTED_PROXY_HOPS` (D-008) no es un secreto: es la topología. En Vercel el edge sobrescribe
`X-Forwarded-For` con la IP del cliente → **`1`**. Sin la variable —o con un valor que no sea
entero ≥ 1— el rate limit de auth no confía en el header y usa un bucket global *fail-closed*:
al 6.º intento **nadie** puede autenticarse. El gate la marca *recomendada* en `production`: si
falta imprime `AVISO` y el deploy sigue (`exit 0`); si está mal escrita (`0`, negativos,
decimales, texto) **bloquea** (`exit 1`). Se carga en Runtime y conviene tenerla en Preview y
Production, para que staging no herede el bucket global.

### 4.2 Opcionales y sin uso

| Variable | Estado | Efecto si falta |
|---|---|---|
| `OPENAI_API_KEY` | opcional | descripciones con IA deshabilitadas |
| `GEMINI_API_KEY` | opcional | OCR de facturas de proveedor deshabilitado |
| `MASTER_KEY_ENCRYPTED` | opcional (recomendada en producción, legacy) | fallback del secreto de firma developer; sin ella el login developer falla (la app opera) |
| `NEXT_PUBLIC_ROOT_DOMAIN` | opcional (recomendada en prod) | sin resolución de tiendas por CNAME propio |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` / `NEXT_PUBLIC_SUPPORT_EMAIL` | opcional | placeholder de contacto |
| `PAYMENT_PROVIDER` | opcional | default `transbank` |
| `DB_MODE` | opcional | informativo, default `supabase` |
| `SII_ENV` | opcional | default del ambiente SII para scripts (`certification`/`production`); el motor usa `sii_config.environment` por tienda |
| `SII_BASE_URL` | opcional | sin override del host SII (solo para proxy/mock) |
| `SII_CERT_PATH`, `SII_CERT_PASSWORD`, `SII_CERT_PFX_BASE64` | opcional (secretos) | los scripts de verificación SII no pueden abrir el PFX; **el runtime no los necesita** (los certificados viven cifrados en `sii_config`) |
| `SII_CAF_DIR`, `SII_RUT_EMISOR`, `SII_TIMEOUT_MS` | opcional | solo tooling de verificación SII |
| `SII_API_URL`, `SII_ENVIRONMENT` | **obsoletas** | fueron reemplazadas por `SII_ENV`/`SII_BASE_URL`; si aparecen en un `.env` viejo, borrarlas |
| `FLOW_SANDBOX` | **sin uso** | las credenciales de pago se guardan cifradas en `settings`, no en el entorno |

Ninguna variable SII de esta tabla se configura en el platform store de Vercel: son de
tooling local/CI. Lo que sí debe estar en Vercel es `SII_ENCRYPTION_KEY` (§4.1), que descifra
los certificados y CAF almacenados en la base.

### 4.3 Secretos de plataforma (GitHub Actions)

Por **environment** de GitHub (`staging` y `production`), distintos entre sí:

| Secret | Para qué |
|---|---|
| `VERCEL_TOKEN` | CLI/API de Vercel |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | a qué proyecto desplegar |
| `SUPABASE_ACCESS_TOKEN` | `supabase link` / `db push` |
| `SUPABASE_PROJECT_REF` | proyecto de ese entorno |
| `SUPABASE_DB_URL` | conexión directa (5432) para el modo `psql` del runner |

Los crea el **owner del repositorio** (acceso a Vercel y Supabase). Un agente solo puede
verificar su presencia, nunca leer su valor.

### 4.4 Cómo verificar que el secret store quedó bien

```bash
# 1) local: el entorno lógico debe pasar el gate
node scripts/check-env.mjs --target staging --file .vercel/.env.preview.local   # exit 0

# 2) remoto: comparar nombres y scopes reales del proyecto
vercel env ls preview
vercel env ls production

# 3) después de publicar, la app lo confirma en runtime
curl -s https://<url>/api/health | jq '{ok, env, release, db}'
```

`vercel pull` **no puede leer** las variables marcadas como *Secret* en Vercel: escribe el
literal `[SENSITIVE]`. El gate lo trata como ausente (`AVISO: N variable(s) llegaron como
[SENSITIVE]`, exit 1) en vez de darlo por válido, porque `vercel build` incrustaría ese
placeholder en el artefacto (las `NEXT_PUBLIC_*` se inlinean en el build). Para un build
prebuilt local las variables de app tienen que ser de tipo **Config** o estar exportadas en el
proceso.

El punto 3 es el único que prueba que la variable llegó al runtime: una variable cargada solo
en "Build" no existe en la función serverless.

---

## 5. Health check y smoke

| Endpoint | Tipo | Qué prueba | Respuesta OK |
|---|---|---|---|
| `GET /api/ping` | liveness | el proceso responde, sin tocar DB | `200 {"message":"pong"}` |
| `GET /api/health` | readiness | Supabase responde (`subscription_tiers`) + identidad del deploy | `200 {"ok":true,...}` / `503` si la DB falla |

`/api/health` expone además `env` (`VERCEL_ENV`), `release` (SHA corto), `region` y
`checks.db`. Eso permite afirmar **qué** versión está publicada, no solo que algo responde.

`/api/ping` y `/api/health` están **exentos de la resolución de tenant** (`src/proxy.ts`):
responden en cualquier host, incluida la URL `*.vercel.app` del deployment, precisamente para
que el smoke (`redirect: 'manual'`) pueda validar un deploy sin dominio propio. El resto de las
rutas **sí** redirige (307) al root cuando el host no corresponde a una tienda: eso es
fail-closed por diseño, no un deploy roto. Consecuencia práctica: el smoke se corre contra la
URL del deployment, pero para recorrer páginas a mano hay que usar el dominio del entorno.

```bash
node scripts/smoke-deploy.mjs https://<url> --expect-env preview --expect-release <sha>
```

El script reintenta (cold start), valida headers de seguridad mínimos y falla con exit 1 si
cualquier chequeo falla. Un deploy sin smoke verde es un deploy no verificado.

---

## 6. Primer setup (una sola vez)

1. **Proyecto Vercel**: importar `d0blon/YAHPOS`, framework Next.js. Rama de producción `main`.
2. **Rama `staging`**: crearla desde `main` (`git push origin main:staging`). Sus pushes
   generan deployments Preview.
3. **Proyecto Supabase staging**: crear proyecto aparte; anotar URL, anon key, service role y
   la cadena directa (`postgresql://...` puerto 5432).
4. **Cargar variables**: Vercel → Project → Settings → Environment Variables. Repetir por scope
   (Preview / Production). Las sensibles deben marcarse como *Sensitive*.
5. **Upstash**: una base Redis por entorno (o prefijos distintos) y cargar URL/token.
6. **GitHub environments**: crear `staging` y `production`; en `production` activar
   *Required reviewers*. Cargar los secrets de §4.3 en cada uno.
7. **Baseline de migraciones** (solo la DB que ya existía hecha a mano):
   ```bash
   supabase link --project-ref <ref>
   supabase migration list          # columnas local | remoto
   # por cada migración YA aplicada a mano, sin volver a ejecutarla:
   supabase migration repair --status applied <version>
   ```
   Sin baseline, `supabase db push` intenta reaplicar 001→049 sobre un esquema que ya las tiene.
8. **Dominios**: dominio raíz en Vercel; wildcard `*.dominio` para tiendas; CNAME por tienda si
   se usa `NEXT_PUBLIC_ROOT_DOMAIN`. Actualizar `NEXT_PUBLIC_ROOT_ORIGIN` por entorno.
9. **Primer deploy**: `vercel link` + `vercel pull --yes --environment preview` (§3) y después
   `node scripts/deploy.mjs --target staging`; el smoke tiene que quedar verde.

---

## 7. Rollback

### 7.1 App (código / build)

Vercel conserva todos los deployments. El rollback es instantáneo y no requiere rebuild:

```bash
node scripts/rollback.mjs --target production --list          # ver últimos deployments
node scripts/rollback.mjs --target production --to https://<url-anterior> --yes
# equivalente con CLI: vercel rollback <url>
```

Después del rollback, **siempre**:

```bash
node scripts/smoke-deploy.mjs https://<url-anterior> --expect-env production
```

Si el problema es de código y no de datos, la alternativa auditable es `git revert <sha>` y un
deploy normal (deja rastro en git; el rollback de Vercel no).

### 7.2 Base de datos (si se aplicaron migraciones)

El rollback de app **no revierte SQL**. Dos escenarios:

| Caso | Acción |
|---|---|
| Migración compatible (aditiva: `ADD COLUMN` nullable, `CREATE TABLE`, `CREATE INDEX`) | No hacer nada. El código anterior ignora lo nuevo. |
| Migración incompatible (`DROP`, `ALTER TYPE`, `NOT NULL` sin default, backfill) | Restaurar por PITR o aplicar migración inversa. |

**PITR (Supabase)**: Dashboard → Database → Backups → *Point in Time Recovery* → elegir el
timestamp previo a la migración. El restore crea un proyecto nuevo: hay que actualizar
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` del
entorno y volver a desplegar. Verificar con `/api/health` y una lectura de datos real.

**Migración inversa**: escribir `supabase/migrations/0NN_rollback_<motivo>.sql` con el SQL
contrario (recrear columna/tabla desde un dump, revertir tipo), aplicarla con
`node scripts/db-migrate.mjs --target <entorno> --apply` y recién entonces redesplegar la app
anterior. No se "desaplica" una migración borrando su fila de `schema_migrations`.

**Regla de diseño** que hace esto barato: migraciones *expand → contract*. En un mismo release
nunca se agrega y se usa en el mismo paso la columna nueva; el `DROP` va en el release
siguiente, cuando ya no hay código que dependa de lo viejo.

### 7.3 Secretos

No se rotan como parte de un rollback. Cambiar `SECURITY_SALT` o `SII_ENCRYPTION_KEY` invalida
datos cifrados: la rotación es un procedimiento propio (`scripts/rotate-sii-encryption-key.mjs`
existe para SII) y va fuera del rollback.

### 7.4 Checklist post-rollback

- [ ] `/api/health` con `ok:true` y `release` = versión esperada.
- [ ] `/api/ping` responde.
- [ ] Login de una tienda real funciona (auth + RLS).
- [ ] POS: una venta de prueba no falla.
- [ ] Si hubo restore de DB: `sii_config` y `settings` descifran (certificado/CAF legibles).
- [ ] Incidente anotado en `docs/operacion/REGISTRO_BUGS.md` con hora, URL y sha revertido.

---

## 8. Troubleshooting conocido

| Síntoma | Causa | Fix |
|---|---|---|
| Todos los requests → `500 "Configuración de origen raíz inválida."` | `NEXT_PUBLIC_ROOT_ORIGIN` ausente o con path/query | setear origin limpio (ej. `https://app.dominio.cl`) y redesplegar |
| Build falla en `Supabase: Faltan NEXT_PUBLIC_SUPABASE_URL...` | variables solo en Runtime, no en Build | cargarlas también para Build en el scope correcto |
| Login/registro bloqueados en producción | Upstash sin configurar → rate limit fail-closed | cargar `UPSTASH_REDIS_REST_URL/TOKEN` |
| `CRITICAL SECURITY ERROR: SII_ENCRYPTION_KEY must be exactly 32 characters` | key con largo distinto de 32 | corregir el valor (no truncar a mano) |
| PFX/CAF ilegibles tras un deploy | cambió `SII_ENCRYPTION_KEY`/`SECURITY_SALT` | volver al valor anterior; rotar con script, no a mano |
| `supabase db push` quiere aplicar 001→049 sobre una DB existente | falta baseline | §6.7 (`migration repair --status applied`) |
| Deploy OK pero smoke falla en `entorno desplegado` | se comparó contra `staging` en vez de `preview` | usar `--expect-env preview` para staging |
| Hueco `016` en la secuencia de migraciones | no existe `016_*.sql` (015 → 017) | confirmado intencional en la auditoría de migraciones; no inventar el archivo |
| `deploy.mjs` aborta en `[1/5]` con «No se pudieron traer las variables del proyecto Vercel (`vercel pull` falló)» | el checkout/runner no puede resolver el proyecto: no hay `.vercel/project.json` ni `VERCEL_TOKEN`/`VERCEL_ORG_ID`/`VERCEL_PROJECT_ID` | `vercel link --yes --project <id> --scope <org>` o exportar las tres variables, y repetir (§3) |
| `[1/5]` falla con «N variable(s) llegaron como `[SENSITIVE]`» | variables de app marcadas como **Secret** en Vercel: el CLI no puede leerlas y el build incrustaría el placeholder | cambiarlas a tipo Config o exportarlas en el proceso/CI (§4.4) |
| Smoke devuelve **307** en `/api/ping` o `/api/health` sobre `*.vercel.app` | deployment viejo, sin la exención de sondas de `src/proxy.ts` | redesplegar `staging`; si persiste, revisar §5 |
| Un recorrido de páginas en `*.vercel.app` redirige al root | no hay tienda para ese host: fail-closed por diseño | usar el dominio del entorno o el host de una tienda; el smoke no se ve afectado (§5) |

---

## 9. Estado verificado

### 9.1 Re-verificación 2026-11-29

Ejecutado en este checkout, con salida real y sin credenciales de Vercel ni de Supabase:

| Comprobación | Resultado real |
|---|---|
| `node scripts/check-env.mjs --target local` | **PASS**, exit 0 (usa `.env.local` de la máquina) |
| `node scripts/check-env.mjs --target staging` sin variables | **FAIL**, exit 1; 8 bloqueantes: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_ROOT_ORIGIN`, `SECURITY_SALT`, `SII_ENCRYPTION_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| `node scripts/deploy.mjs --target staging --dry-run` | **exit 0**: completa los 5 pasos; `[1/5]` imprime `vercel pull` como `[dry-run]` y deja `preflight:planned` con AVISO (checkout sin `.vercel/` ni variables en el proceso). Con un CLI `vercel` de prueba (shim) que escribe un `.vercel/.env.preview.local` con las 8 obligatorias, `[1/5]` pasa a `preflight:ok` (§3) |
| Un `.env` con las obligatorias puestas como `[SENSITIVE]` | **FAIL** exit 1: el AVISO lista las 9 variables y el JSON trae `redacted`; el gate no da un falso PASS con el placeholder |
| `node scripts/db-migrate.mjs --target staging --plan` | 48 archivos (001→049), hueco `016` detectado; **exit 1**: `psql no está en PATH` (esperado sin cliente instalado) |
| `check-env --target production` con las obligatorias y **sin** `TRUSTED_PROXY_HOPS` | **PASS** exit 0 con `AVISO` («…bucket global (fail-closed)… En Vercel definir TRUSTED_PROXY_HOPS=1») |
| Igual, con `TRUSTED_PROXY_HOPS=0` | **FAIL** exit 1: `debe ser un entero positivo` (bloqueante) |
| `node scripts/smoke-deploy.mjs …` | **no ejecutado**: no hay deployment publicado en este entorno |

**No verificado, requiere credenciales del owner:**

- Deploy real a staging (falta `VERCEL_TOKEN` + proyecto linkeado y un proyecto Supabase staging).
- Variables cargadas en el secret store de Vercel (no hay acceso a la API de Vercel desde este entorno).
- Migraciones aplicadas contra la DB de staging (falta `SUPABASE_DB_URL`).
- Primer run del workflow en GitHub (falta `gh`/token en esta máquina).

En cuanto existan `VERCEL_TOKEN`, `VERCEL_PROJECT_ID` y `SUPABASE_DB_URL` de staging, la
verificación es un solo comando: `node scripts/deploy.mjs --target staging`.

### 9.2 Verificación 2026-11-23 (histórica)

Registro de lo medido esa fecha. Una fila **ya no reproduce** en el checkout actual: el conteo
de migraciones (hoy 48 archivos, no 39). El `--dry-run` de 5 pasos volvió a reproducirse al
corregir el orden pull → preflight (`t_b728a431`). El fixture de variables de esa sesión no está
en el repo (`.env.staging` y `.vercel/` son git-ignored), así que esa fila no es reproducible
por un tercero.

| Comprobación | Resultado (2026-11-23) |
|---|---|
| `node scripts/check-env.mjs --target local` | PASS (usa `.env.local` real) |
| `node scripts/check-env.mjs --target staging` sin variables | FAIL exit 1, lista de bloqueantes correcta |
| `node scripts/check-env.mjs --target staging --file <fixture>` | PASS exit 0 |
| `node scripts/deploy.mjs --target staging --dry-run` | plan completo de 5 pasos, exit 0 |
| `node scripts/db-migrate.mjs --target staging --plan` | detecta 39 migraciones y el hueco 016; aborta pidiendo psql/CLI |
| `node scripts/smoke-deploy.mjs http://localhost:3000 --expect-env local` | PASS 4/4 (con `/api/health` extendido) |
| `GET /api/health` en local | `{"ok":true,"db":"supabase","env":"local","release":"unknown","checks":{"db":"ok"}}` |
