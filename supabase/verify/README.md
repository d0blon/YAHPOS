# `supabase/verify/` — laboratorios de migraciones

Cada carpeta levanta un PostgreSQL **efímero** (no toca la DB viva), aplica un baseline propio y
verifica una migración o una propiedad del conjunto. Son la evidencia ejecutable de que el repo
reconstruye el esquema y de que las migraciones son idempotentes.

| Carpeta | Qué verifica |
|---|---|
| `000/` | `000_baseline.sql` + `001..0NN` aplican desde cero, doble pasada y delta 0; bundles del SQL Editor (`bundle_000_fresh.sql`, `bundle_000_live.sql`) |
| `041/` | ciclo de vida de documentos DTE (`sii_document_events`) |
| `043_048/` | bundle del SQL Editor de 043 (RLS por rol) + 048 (PIN supervisor) y matriz por rol |
| `044/` | buckets y policies de Storage |
| `047/` | catálogo anónimo fail-closed |
| `050/` | consentimientos de cookies (ACL y post-condiciones) |
| `051/` | archivo legal (ACL `service_role`, append-only, outbox) |
| `052/` | dinero CLP: 15 CHECK + 4 `ALTER TYPE`, preflight y rollback |
| `idempotencia/` | segunda pasada de un subconjunto de migraciones sin error ni delta |

## Requisitos

Los harness importan dos paquetes que **no están en `package.json`** (a propósito: `embedded-postgres`
arrastra binarios por plataforma de ~100 MB y engordaría cada `npm ci`, incluido CI):

```bash
npm install --no-save pg embedded-postgres
```

Versiones con las que se validaron: `pg@8.23.1`, `embedded-postgres@18.7.0-beta.19`
(PostgreSQL 18.7). Sin ese paso, `node supabase/verify/<lab>/run_local.mjs` falla con
`ERR_MODULE_NOT_FOUND: Cannot find package 'embedded-postgres'`.

## Cómo correr

```bash
cd <raíz del repo>
node supabase/verify/000/run_local.mjs        # cada lab imprime PASS/FAIL y sale != 0 si falla
node supabase/verify/051/run_local.mjs
node supabase/verify/idempotencia/run_local.mjs
```

- Windows: los labs usan `initdbFlags: ['--encoding=UTF8','--locale=C']`. Si un run aborta, matá el
  `postmaster` huérfano y borrá el data dir antes de reintentar.
- Los `*.log` y `last_run_before.json` son salidas de corridas: no se versionan.
- Los labs `*-live*` / `live_probe.mjs` sí apuntan a la DB real (sólo lectura o probes
  controlados) y necesitan `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y
  `SUPABASE_SERVICE_ROLE_KEY` en el entorno. **No** correrlos contra producción sin autorización.
