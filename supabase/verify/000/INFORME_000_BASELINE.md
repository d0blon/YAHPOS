# 000_baseline.sql — el repo ya reconstruye el esquema vivo desde cero

**Tarjeta:** `t_7eb8ff02` (infra) · **Rama:** `infra/t_7eb8ff02` @ `0b9907d` (3 commits) · **Motor:**
PostgreSQL 18.7 real (`embedded-postgres` del `node_modules`, sin docker/psql/CLI de Supabase) ·
**DB viva:** no se tocó (ni GET: se usó el snapshot del OpenAPI que QA ya había tomado).

**Clone limpio verificado:** `git clone --single-branch --branch infra/t_7eb8ff02` sobre un
directorio nuevo, `git status --porcelain` = 0 archivos, y desde ahí corrieron los 5 labs:
000 (17 PASS), bundles (7 PASS), idempotencia (23 PASS), 050 (50 PASS), 051 (31 PASS). Logs en
`final_*.log` adjuntos a la tarjeta. Gates en ese mismo clone: `eslint` exit 0, `tsc --noEmit` 0
errores; el build ya estaba verde (exit 0, 103/103) en `1d6ccb5` y no hubo cambios de código después.

---

## 0. Veredicto

> El repo **sí** reconstruye el esquema vivo desde cero: `000 → 001..051` aplican en orden sin un
> solo error en PG18, la doble pasada da **delta 0**, y el esquema resultante es **idéntico al vivo**
> en todo lo que el OpenAPI expone (39/39 tablas, 428/428 columnas, tipos y NOT NULL).

| Criterio de aceptación | Resultado | Evidencia |
|---|---|---|
| `node supabase/verify/000/run_local.mjs` → 0 FAIL desde un clone limpio | **SÍ** | `000_clean_clone.log`: 17 PASS / 0 FAIL, exit 0 |
| `000 + 001..051` en orden sin errores (PG18) | **SÍ** | 50/50 migraciones OK en la pasada 1 |
| Doble pasada con delta 0 | **SÍ** | `delta de esquema entre pasadas = 0` |
| Header declara lo no verificable | **SÍ** | §"QUÉ ES Y QUÉ NO" de `000_baseline.sql` + §4 de este informe |
| Bundles del SQL Editor validados | **SÍ** | `verify_bundle_000.mjs`: 7 PASS / 0 FAIL |

Los otros tres labs siguen verdes desde el mismo clone limpio: `idempotencia` 23 PASS,
`050` 50 PASS, `051` 31 PASS.

---

## 1. Qué es `000_baseline.sql`

`supabase/migrations/000_baseline.sql` (904 líneas) es **DDL aditivo e idempotente** que lleva una
base vacía a la forma de la DB viva. No es un dump y no tiene una sola sentencia de DML.

- **39 tablas** con 428 columnas, 178 NOT NULL, 157 defaults, 41 columnas de PK compuesta/simple y
  **35 FKs**, todo medido en el OpenAPI de PostgREST (`GET /rest/v1/`, service_role).
- Se **genera**, no se escribe a mano: `supabase/verify/000/gen_baseline_000.mjs` a partir de
  `supabase/verify/000/live-schema.snapshot.json` (snapshot sin datos ni PII, con el sha256 del
  OpenAPI de origen). `run_local.mjs` verifica con `--check` que el archivo versionado sea el que
  produce el generador: si alguien lo edita a mano, el lab falla.
- **Quedan fuera a propósito** las 3 tablas que sólo crea 051 y que hoy no existen en vivo
  (`legal_documents`, `legal_archive_events`, `legal_archive_outbox`): 000 tiene que ser no-op en la
  DB viva, y crearlas ahí sería drift.

### Por qué "forma viva" y no "pre-001"

El camino de reconstruir un estado pre-001 (lo que existía antes de la primera migración) es
imposible de verificar: ese estado no está en ningún lado. Lo que sí se puede medir es la forma
actual, y las migraciones **ya están escritas de forma tolerante** (`create table if not exists` en
las 25 tablas que crean, `add column` siempre bajo guarda de `information_schema`), así que correr
`000` (forma viva) + `001..051` produce exactamente la forma viva y cada migración se vuelve un
no-op honesto. Eso es lo que mide el lab, y es la variante "más simple" que la tarjeta autorizaba.

---

## 2. Parches mínimos a migraciones existentes (10 archivos)

El lab demostró que 10 migraciones **no podían aplicarse contra el esquema vivo**: estaban escritas
para formas intermedias que la DB real ya no tiene. Sin tocarlas, "000 → 001..051 sin errores" es
imposible. Todos los cambios son guardas; **ninguno** dropea nada, cambia tipos ni toca datos.

| # | Archivo | Error al aplicar | Causa raíz | Arreglo |
|---|---|---|---|---|
| 1 | `006_consolidate_schema.sql` | `42703 ss.store_id does not exist` | `store_settings` existía sin `store_id` (la PK/FK viva es `id → stores.id`) y la guarda sólo miraba que la tabla existiera | guarda por `information_schema.columns` |
| 2 | `012_fix_subscription_schema.sql` | `42703 max_products … does not exist` | el seed usaba el modelo viejo (`max_products`/`max_users`); vivo tiene `limit_products`/`limit_users` | `DO` con guarda + `NOTICE` + `RETURN` |
| 3 | `014_populate_subscriptions.sql` | `42703 current_period_start … does not exist` | vivo sólo tiene `current_period_end` | `DO` con guarda + `NOTICE` |
| 4 | `015_standardize_saas_tiers.sql` | `23502 null value in column "price"` | `subscription_tiers.price` es NOT NULL **sin default** en vivo; el seed no la setea | guarda en el `WHERE` de los 3 INSERT + `NOTICE` |
| 5 | `020_consolidate_seals.sql` | `42703 sellos_count … does not exist` | `sellos_count` sólo existió en el modelo viejo (020 la dropea) | `DO` con guarda + `NOTICE` |
| 6 | `026_security_fix_rls_holes.sql` | `42710 policy store_isolation_policy … already exists` (y en 2ª pasada las de `stores`) | 001 y la propia 026 crean la misma policy; la 2ª pasada repite | `drop policy if exists` antes de cada `create policy` |
| 7 | `033_update_sii_config_emisor.sql` | `42703 dv_emisor … does not exist` (y `updated_at`) | el comentario del archivo decía que el UPDATE "la ignora silenciosamente": **es falso**, Postgres aborta con 42703. En vivo no existen `dv_emisor` ni `updated_at` en `sii_config` | `SET` armado por `EXECUTE` según las columnas que existan |
| 8 | `034_security_fix_cross_tenant_and_rls.sql` | (delta ≠ 0 en la 2ª pasada) | el barrido `FORCE RLS` recorre las tablas con RLS **en ese momento**; en la 2ª pasada ya existe `store_supervisor_pin_attempts` (creada por 049 después) y le pone FORCE — lo que **rompería** `verify_store_supervisor_pin`, que escribe como dueño | exclusión explícita de esa tabla, documentada |
| 9 | `038_multi_tenant_hardening.sql` | `42710 tenant_select_own_store … already exists` | crea 13 policies sin `drop … if exists` | `drop policy if exists` antes de cada una |
| 10 | `043_rls_role_scoped_policies.sql` | `P0001 043 POST: policies permisivas no previstas (drift): master_catalog_submissions.deny_anon_…` | 036 crea 2 policies deny-all permissivas que 043 no contempla: **043 nunca se pudo aplicar, ni en vivo ni en un lab** | `drop policy if exists` de las 2 (son no-op semánticos: `USING false`) |

---

## 3. Objetos que el OpenAPI no expone y hubo que inferir

Todo lo de esta sección está en `000` con **guarda de catálogo**: si el objeto ya existe, no se
toca (no-op en vivo); si falta, se crea y se emite `NOTICE`.

- **Unicidades** (inferidas de migraciones que sólo pudieron correr si existían):
  `merchants(user_id)` — la necesita el `ON CONFLICT (user_id)` de 004;
  `user_stores(user_id, store_id)` — la necesita 017. La guarda compara **forma** (columnas), no
  nombre, así que no duplica el índice si en vivo se llama distinto.
- **Funciones** que 039 exige por firma y que **ningún archivo del repo crea**:
  `increment_product_stock(uuid,text,integer)` (la llama el código en
  `src/app/api/admin/inventory/adjustments/[id]/approve/route.ts:61` y
  `src/app/api/v1/bot/inventory/update/route.ts:52`), `get_merchant_id()`,
  `get_current_store_id()`, `current_user_role()`, `es_admin()`,
  `sync_product_to_global_catalog()`, `sync_product_distributor_to_global()`.
  **Cuerpos inferidos** (nombre + uso en policies). Las dos `sync_*` se crean como trigger mínimo
  (`return new`): su cuerpo real no está versionado y 039 sólo necesita la firma.

---

## 4. Lo que NO se pudo verificar (declarado, no adivinado)

El OpenAPI de PostgREST no expone estos objetos, así que `000` no los reconstruye y la fuente de
verdad son las migraciones:

| Objeto | Estado |
|---|---|
| **Policies / RLS** | Los crean 001/025/026/034/038/043/047/050/051. El lab mide que se crean, **no** que el conjunto coincida con el vivo. |
| **Índices** | No reconstruibles. El repo crea los suyos (019/020/024/037/046/049…); los que existan sólo en vivo se pierden en un proyecto nuevo. |
| **Triggers** | Idem (035/036/040/041/045 los crean; los que sólo viven en vivo no se reproducen). |
| **ACLs / grants** | No reconstruibles. Se delega en los **default privileges de Supabase** (toda tabla nueva nace con ALL para anon/authenticated/service_role); el PRE del lab los reproduce, si no el lab mentiría. |
| **CHECKs** | No reconstruibles (026/040/041/049/050/051 agregan los suyos). |
| **`numeric(p,s)`** | El OpenAPI sólo dice `numeric`. En 000 quedan `numeric` sin precisión. |
| **Unicidad ≠ PK** | Sólo las 2 inferidas de §3. Cualquier otra única que exista en vivo no se reproduce. |
| **identity vs serial** | Los PK enteros se crean `generated by default as identity`; en vivo podrían ser `serial` (el OpenAPI no distingue). |
| **Orden de columnas** | Se respetó el del OpenAPI (`attnum` vivo) para las 428 columnas. |

---

## 5. Hallazgos nuevos (para el dueño)

1. **`public.users` queda con RLS APAGADO** en la reconstrucción, y con los default privileges de
   Supabase eso significa `anon` con `SELECT` sobre toda la tabla. Ninguna migración la protege
   (036 le crea `deny_anon_users`, que **es inerte si RLS está apagado**). Si en vivo está igual es
   una fuga de PII. Verificación de 1 línea:
   `select relrowsecurity from pg_class where oid = 'public.users'::regclass;`
2. **043 nunca pudo aplicarse** (ni en vivo ni en ningún lab) por las dos policies de 036. Queda
   arreglado, pero conviene revisar si en vivo 043 está aplicada: si lo está, la DB tiene policies
   `rls043_%`; si no, sigue faltando todo el modelo de RLS por rol.
3. **033 tenía un comentario falso** ("si no existe, el UPDATE la ignora silenciosamente"). Un
   `UPDATE` sobre una columna inexistente aborta con `42703`. Si alguien copió ese patrón a otro
   archivo, tiene el mismo bug latente.
4. **`store_supervisor_pin_attempts` no debe llevar FORCE RLS**: el definer
   `verify_store_supervisor_pin` escribe como dueño y con FORCE + 0 policies quedaría bloqueado.
   El barrido de 034 lo forzaba en la 2ª pasada (delta ≠ 0 y regresión funcional). Ahora está excluido.
5. En un proyecto nuevo quedan **5 tablas con RLS y 0 policies** (`cookie_consents`, las 3 `legal_*`,
   `store_supervisor_pin_attempts`): es a propósito (sólo service_role / definer), pero conviene
   saberlo antes de debuggear un 403.

---

## 6. Lab y bundles

```
supabase/verify/000/
├── 00_platform.sql            # PRE: roles, auth.*, storage.*, extensiones, publicación, default privileges
├── run_local.mjs              # 000 + 001..051, paridad vs snapshot, doble pasada, guardas estáticas
├── snapshot_from_openapi.mjs  # OpenAPI → live-schema.snapshot.json (sin datos ni PII)
├── live-schema.snapshot.json  # 39 tablas / 428 columnas / sha256 del OpenAPI de origen
├── gen_baseline_000.mjs       # snapshot → migrations/000_baseline.sql (con --check)
├── build_bundle_000.mjs       # bundles para el SQL Editor (nunca transcribe SQL)
├── bundle_000_fresh.sql       # proyecto vacío: 000 + 001..051 + tracking + verificación final
├── bundle_000_live.sql        # DB viva: sólo 000 (no-op) + registro de la versión '000'
└── verify_bundle_000.mjs      # corre ambos bundles enteros como un solo query en PG18
```

`run_local.mjs` no sólo mide "aplica": compara **tabla por tabla y columna por columna** el esquema
reconstruido contra el snapshot del OpenAPI y falla si falta/sobra una tabla o columna, si cambia un
tipo o si cambia la nullability. También verifica estáticamente que `000` no tenga `drop table`,
`drop column`, `truncate`, `alter column type` ni DML.

**Bundles** (SQL puro, sin meta-comandos; tracking condicionado en
`supabase_migrations.schema_migrations`, `notify pgrst, 'reload schema'` al final):

- `bundle_000_fresh.sql` — preflight fail-closed (aborta si `public` tiene tablas), aplica las 51
  migraciones y termina con una verificación que exige 51 versiones trackeadas + 39 tablas del
  baseline. Validado: aplica entero en 0,5 s y **rechaza** una segunda ejecución con `P0001`.
- `bundle_000_live.sql` — para la DB viva: preflight de las 39 tablas y sólo registra `000`. Validado
  como no-op (delta de esquema 0, no duplica la versión).

---

## 7. Cómo reproducir / regenerar

```bash
# 1) el lab completo (no toca ninguna DB externa)
node supabase/verify/000/run_local.mjs

# 2) los bundles
node supabase/verify/000/build_bundle_000.mjs
node supabase/verify/000/verify_bundle_000.mjs

# 3) si cambia el esquema vivo: refrescar el snapshot y regenerar 000
OPENAPI_FETCHED_AT=<fecha> node supabase/verify/000/snapshot_from_openapi.mjs <openapi.json>
node supabase/verify/000/gen_baseline_000.mjs      # --check para sólo comparar
```

## 8. Aplicación en vivo — NO ejecutada

Nada se aplicó a la DB viva. Para dejar el repo y la DB alineados hay una tarjeta hija **bloqueada**
(`00_baseline` en vivo) que pide autorización del dueño + respaldo confirmado y usará
`bundle_000_live.sql` (no-op + registro de la versión `000`). Orden recomendado cuando se autorice:

1. `select count(*) from supabase_migrations.schema_migrations;` (respaldo del estado actual)
2. correr `bundle_000_live.sql` completo en el SQL Editor
3. verificar que el preflight diga `PREFLIGHT OK: las 39 tablas del baseline ya existen` y que al
   final haya `000 registrada en schema_migrations`
4. recién después, las migraciones que sigan pendientes (041 → 051 en el orden real; 043/047/049
   dependen de que 043 esté aplicada).

## 9. Hash de los artefactos

| archivo | sha256 |
|---|---|
| `supabase/migrations/000_baseline.sql` | `2372fbf33cc9129005ddd2bb4912a689483da8383a514405611fe7a8532738cd` |
| `supabase/verify/000/live-schema.snapshot.json` | `b28b43983136942a280094b4517b2c8d90ee79e45f7991f31f773008f11a964a` |
| OpenAPI de origen (`GET /rest/v1/`, 2026-12-01) | `19c8cfe466407208d72e3e9396106ea690db525dce0e8e31699b5f9f1ce94037` |
| `bundle_000_fresh.sql` | `78c58b962f8cd141b9a3de88a16388e9048beed71befbd50068dede29c8ed4b6` |
| `bundle_000_live.sql` | `a25f56820afed84debeed35ed89545d6d1e3117321029767ad71b930a6979f78` |
