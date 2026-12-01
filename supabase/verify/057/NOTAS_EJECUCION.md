# Notas de ejecución — migración `057_store_floor_plans`

**Tarjeta:** `t_479f0a46` (backend) · **Fecha:** 2026-12-01
**Spec:** `docs/operacion/futuro/floor-plan-2d-mvp-spec.md` (§3–§4, §11, §14)

| Archivo | Rol | sha256 |
|---|---|---|
| `supabase/migrations/057_store_floor_plans.sql` | migración (up) | `3a4be9bc58863a086c56a34f8ec502dc6cdb7671ece2790b44e34c7f4be29411` |
| `supabase/rollbacks/057_store_floor_plans.down.sql` | rollback (down) | `0e6b3c450d1082bff9782f45ae6229f524af6a1522725b73558db4931b592ed1` |
| `supabase/verify/057/00_baseline.sql` | PRE del lab (rola/anónimos, auth, stubs, helpers) | `aacc545ccd03762d0855b3d637bf8dfacd90a2034980aa5964d7490b5c88527f` |
| `supabase/verify/057/10_seed.sql` | identidades del lab (2 tiendas, 5 roles) | `ee5e4d5629d059c792b4d7d7cb99d2919e2bd69f1bda652cfe064d3e05943543` |
| `supabase/verify/057/run_local.mjs` | lab PostgreSQL 18 embebido, 96 checks | `24a4755d45a6d90af5b8af5ab4678618bd99ba09b0affd26d60b4b2fb9f6858b` |

Los hashes son del **blob commiteado** (`git show HEAD:<archivo> | sha256sum`), no del archivo en el working tree
(Windows lo puede tener con CRLF).

## 0. Estado: NO aplicada, NO desplegada

- La migración **no se aplicó** a staging ni producción, **no se tocó ningún entorno
  remoto**, no hay `supabase link`, no hay `db push` y no hay deploy.
- Vive en la rama de integración `merge/floorplan-mvp` (junto al editor y la API), lista
  para revisión; el backend original fue `backend/t_479f0a46`.
- Aplicarla en cualquier entorno vivo requiere **autorización escrita del dueño** y
  respaldo previo (`docs/operacion/DEPLOY.md` §7). Sin eso, no se corre.

## 1. Qué hace la migración (una sola transacción)

1. **Preflight fail-closed** (patrón `043:42-54`): exige `public.stores`,
   `public.branches`, `auth.users`, los helpers `public.get_store_id()` (025:10-18) y
   `public.has_store_role(text[])` (043:78-92) y los roles `anon`/`authenticated`/
   `service_role`. Si falta algo, aborta sin escribir nada.
2. **FK compuesta**: agrega `branches_id_store_id_key unique (id, store_id)` a
   `public.branches` (spec §3.3). Es la única tabla existente que se toca; `id` ya es PK,
   así que no puede rechazar filas existentes.
3. **Tabla `public.store_floor_plans`** con las 13 columnas del spec §3.2:
   `id`, `store_id`, `branch_id`, `name`, `layout` (JSONB), `status`, `version`,
   `created_by`, `updated_by`, `created_at`, `updated_at`, `published_at`, `published_by`.
   - `DEFAULT` de `layout` = **plano válido de 10×10 m**
     `{"version":1,"room":{"ancho_cm":1000,"alto_cm":1000},"fixtures":[]}`
     (corrección C-04; el default que proponía la tarjeta violaba el contrato).
   - 7 constraints nombradas del spec + 4 FK inline (`store_id→stores`,
     `created_by/updated_by/published_by→auth.users`).
4. **Índices**: PK, `(store_id, branch_id, updated_at desc)` y el **único parcial**
   `(store_id, branch_id) where status='published'` (un solo oficial por sucursal;
   la garantía es de la DB, no de la API).
5. **Trigger** `trg_touch_store_floor_plan` → `updated_at = now()` y `version = version+1`
   en cada UPDATE (revisión optimista del §3.6, no la versión del esquema del layout).
6. **RLS forzada** (`ENABLE` + `FORCE`) con 2 policies:
   - `SELECT` para `authenticated` si `store_id = get_store_id()` y rol ∈
     `{owner, admin, manager, cashier, warehouse, developer}`;
   - `FOR ALL` (escritura) para `authenticated` si `store_id = get_store_id()` y rol ∈
     `{owner, admin}` (decisión D-02 del dueño, 2026-12-01: los trabajadores solo ven;
     es **más estricta** que `MANAGEMENT_ROLES` de `src/lib/api-utils.ts:10`).
   - `revoke all` a `anon` (en Supabase las default privileges darían ALL a `anon` en
     toda tabla nueva: el revoke es obligatorio), `grant` DML a `authenticated` y `all`
     a `service_role`.
7. **RPC `public.publish_store_floor_plan(uuid, integer)`** `SECURITY INVOKER`
   (`search_path` fijo): desmarca el publicado anterior de la sucursal y marca el nuevo
   en la misma transacción; valida `expected_version` (`P0002`), exige rol `owner`/`admin`
   (`42501`) y no puede publicar filas de otra tienda (la RLS se aplica igual).
8. **Post-condiciones fail-closed**:
   - estructura: 13 columnas/tipos/nulabilidad, las 7 constraints del spec validadas,
     FK de 2 columnas, los 4 índices, índice parcial con `status='published'`, trigger
     habilitado y DEFAULT del layout con `room`; si la tabla ya existía con otra forma,
     **aborta** (no deja el esquema a medias);
   - RLS/grants/RPC: `relrowsecurity`+`relforcerowsecurity`, 2 policies exactas, ninguna
     para `anon`, `anonymous` sin DML, `authenticated` con DML, RPC INVOKER con
     `search_path`, `anon` sin EXECUTE.
9. `notify pgrst, 'reload schema'` y `commit`.

## 2. Numeración (ADR-003)

`053`–`055` están reclamadas por `infra/t_3d7b93c0` (`dinero_clp_escala`,
`dinero_dte_numeric`, `dinero_columnas_sin_contrato`) y `056` por `sii/t_3bad983e`
(`get_next_folio_membership_guard`), verificado con `git ls-tree` en todas las ramas
locales y remotas. Por eso esta migración toma **057**, no la `053` tentativa del spec.
`node scripts/check-migration-numbering.mjs` da `duplicados: 0`, `fuera de orden: 0` y
reporta `053`–`056` como huecos **informativos** (los llenan esas ramas al integrarse).

## 3. Cómo probarla en local (sin credenciales, recomendado)

```bash
node supabase/verify/057/run_local.mjs
```

Levanta un PostgreSQL 18 efímero con `embedded-postgres` (ya en `node_modules`), crea 4
bases (`lab_pre`, `lab_main`, `lab_shape`, `lab_down`), aplica el baseline + seed y corre
**96 checks**: preflight, estructura, defaults/CHECKs, FK compuesta, matriz RLS completa,
trigger, único parcial, RPC, idempotencia, drift de estructura y rollback (incluido el
aborto `2BP01` con vista dependiente). Salida esperada: `TODO OK · 96 checks` y exit 0.
No usa `SUPABASE_DB_URL`, no se conecta a ningún proyecto y no deja el clúster corriendo.

## 4. Cómo aplicarla en una base local propia

Con `psql` y una base local que ya tenga `stores`, `branches`, `auth.users` y los helpers
de 025/043 (si no, el preflight aborta):

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction \
  -f supabase/migrations/057_store_floor_plans.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -c "insert into supabase_migrations.schema_migrations (version, name)
      values ('057', '057_store_floor_plans.sql') on conflict (version) do nothing;"
```

O con el runner del repo (usa `SUPABASE_DB_URL`/`DIRECT_DATABASE_URL` del target):

```bash
node scripts/db-migrate.mjs --target local --plan   # ver qué falta, no aplica
node scripts/db-migrate.mjs --target local --apply  # aplica en transacción + tracking
```

Notas: `set local lock_timeout='5s'` y `statement_timeout='60s'`; si hay bloqueos, la
migración aborta sin cambios. Re-aplicarla es seguro (idempotente).

## 5. Staging / producción: BLOQUEADO sin autorización

- **No** correr `db:migrate --target staging|production` con esta tarjeta. Requiere
  autorización escrita del dueño + respaldo/PITR confirmado (DEPLOY.md §7).
- Orden del deploy: `build` → migraciones → deploy de la app (DEPLOY.md §3).
- Antes de aplicar, `node scripts/db-migrate.mjs --target <env> --plan` y revisar que el
  hueco 053–056 sea el esperado.
- Verificación posterior sugerida (con identidades reales): owner A lee sus planos;
  owner B ve 0 filas de A; `manager` y `cashier` reciben 403/`42501` al escribir; `anon`
  401/`42501`; segundo `published` en la misma sucursal devuelve `23505`; la RPC deja ≤ 1
  oficial.

## 6. Rollback

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction \
  -f supabase/rollbacks/057_store_floor_plans.down.sql
```

Dropea trigger, funciones (`touch_store_floor_plan`, `publish_store_floor_plan`), la
tabla, la constraint `branches_id_store_id_key` y la fila de tracking `057`. Es
idempotente y re-aplicable. **Sin `CASCADE` a propósito**: si una vista depende de la
tabla, aborta (`2BP01`) en vez de arrastrar objetos en silencio. Es **destructivo** para
los layouts: en un entorno con datos exige respaldo y autorización.

## 7. Decisiones y desviaciones respecto del spec

1. **Número 057** en lugar de 053 (ADR-003, ver §2).
2. **`DEFAULT` de layout válido** de 10×10 m (C-04); el de la tarjeta no cumplía §2.2.
3. **Preflight ampliado** a `auth.users` y a los 3 roles de Supabase además de
   `stores`/`branches`/helpers: las FK de auditoría y los `grant/revoke` los necesitan y
   un error críptico de rol inexistente no es fail-closed.
4. **Post-condición de estructura en dos bloques**: columnas y DEFAULT antes de crear
   índices/trigger (así una tabla pre-existente con otra forma aborta con mensaje propio
   en vez de fallar con `42703`), y constraints/índices/trigger después.
5. **"7 constraints" del spec = 7 nombradas**; en `pg_constraint` hay 11 porque las 4 FK
   inline (`references ...`) también son constraints. El lab verifica las 7 del spec y
   las 11 totales.
6. **Una sola policy `FOR ALL` de escritura** + una `SELECT` de staff (no tres policies
   separadas), como pide §4.2 para no reabrir la escritura con un `OR`.
7. **`grant execute` a `authenticated` sobre `touch_store_floor_plan()`** además del
   revoke a `public`/`anon`: es una función de trigger, no se puede invocar directo, pero
   el grant evita cualquier duda con `SECURITY INVOKER` en el rol que dispara el UPDATE.

## 8. Evidencia de verificación (2026-12-01)

| Gate | Resultado |
|---|---|
| `node supabase/verify/057/run_local.mjs` | **96/96 PASS**, exit 0 (PostgreSQL 18.7.0-beta.19 embebido; 93 del backend + 3 de D-02) |
| `node scripts/check-migration-numbering.mjs` | OK: 0 duplicados, 0 fuera de orden; 057 con rollback |
| `npm run lint` | exit 0, 0 errores (solo warning de `.eslintignore` deprecado) |
| `npx tsc --noEmit` | exit 0 |
| `npm test` | 58 suites / 561 tests PASS |
| `npm run build` | exit 0 (con env dummy; `public/` restaurado) |

Casos cubiertos por el lab (los 4 de la tarjeta + los 4 de contrato del spec §4.7):
miembro de la tienda lee y escribe; usuario de otra tienda no lee (0 filas) ni escribe
(`42501`) ni actualiza/borra (0 filas); `anon` bloqueado en tabla y RPC; segundo
`published` en la misma sucursal falla por `23505`; FK compuesta `23503`; `cashier` y
`manager` no escriben ni publican (D-02); `version` +1 y `updated_at` avanza; RPC
publica/desmarca con ≤ 1 oficial, `P0002` por versión y `42501` para
`cashier`/`manager`/otra tienda/anon. Extras: preflight, drift de estructura,
idempotencia del up, rollback idempotente/re-aplicable y aborto `2BP01` con dependientes.

## 9. Decisiones del dueño (ratificadas 2026-12-01)

- **D-01** (plano por tienda y sucursal), **D-02** (owner/admin editan; trabajadores solo
  ven) y **D-03** (borrador + publicado) quedaron ratificadas y ya están aplicadas en la
  migración. D-02 cambió la policy de escritura y el guard de la RPC de
  `{owner, admin, manager}` a `{owner, admin}`; el detalle está en ADR-015 de
  `docs/arquitectura/DECISIONES.md` y en el acta §9 del spec.
- **D-04** (importar imagen/PDF) y **D-06** (plantillas por rubro) quedaron fuera del MVP.
- **D-05**: export PNG ya entregado; PDF queda como Fase B (tarjeta `t_f3cb7620`).
- La matriz no se puede cambiar solo en la DB: `FLOOR_PLAN_WRITE_ROLES` de
  `src/lib/floorplan/access.ts` debe cambiar en el mismo commit o la API devuelve 403.
