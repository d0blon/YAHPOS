# Aplicar y verificar 044 (Storage buckets + policies) — tarjeta t_5b1ee56c

Migración: `supabase/migrations/044_storage_buckets_and_policies.sql`
(commit `2338f5b`, rama `backend/t_aadbf4ee`, tarjeta `t_aadbf4ee`, revisada por
`arquitecto` con lente artefacto).
Rollback: `supabase/rollbacks/044_storage_buckets_and_policies.down.sql`.

## 0. Estado

**044 NO está aplicada en producción** (`bddpzqayurvhgpllykku`). Esta tarjeta
dejó todo listo para aplicarla con una sola pasada y verificarla en vivo, pero
**no puede ejecutar DDL**: la sesión no tiene ninguna vía de ejecución SQL
(§1). Aplicar requiere **autorización explícita del dueño** + respaldo/PITR.

sha256 de las fuentes al generar el bundle:

```
044_storage_buckets_and_policies.sql      c2fa0329ca308773996ed9d37da87ed4e46ce89541ab83de1c18631392e54b5c
044_storage_buckets_and_policies.down.sql 419566114e0f5daf51086042b9f6001298417df1b7f6125b125bbf5de0a33cfe
```

| Artefacto | Qué es |
|---|---|
| `APPLY_044_sql_editor.sql` | **Bundle listo para pegar en el SQL Editor** (29 KB): snapshot PRE → bootstrap del historial → preflight EXTRA → 044 verbatim → tracking condicionado → `notify pgrst` → verificaciones POST. Generado, no transcrito. |
| `build_bundle_044.mjs` | Generador del bundle desde la migración/rollback reales, con sha256. |
| `run_bundle_local.mjs` | Ensayo del **bundle** en PostgreSQL 18 (embedded-postgres) sobre un estado previo **fiel al vivo** + prueba negativa del preflight EXTRA + idempotencia + rollback. |
| `run_local.mjs` | Ensayo original de la migración 044 (44 PASS), escrito por `backend`. |
| `live_probe.mjs` | Sonda EN VIVO (sin SQL): buckets con service_role y comportamiento de anon (listado/lectura). `--phase before|after`, `--write-probe` opcional. |
| `last_bundle_run.log` | Salida real de `run_bundle_local.mjs` (40 PASS / 0 FAIL). |
| `last_run_local.log` | Salida real de `run_local.mjs` (44 PASS / 0 FAIL). |
| `last_probe_before.log` | Sonda en vivo pre-044 (2026-11-26, 6 PASS / 0 FAIL). |

## 1. Bloqueo para aplicar en vivo (verificado, no inferido)

| Vía | Estado real (2026-11-26) |
|---|---|
| `psql` | no instalado (tampoco viene en `embedded-postgres`) |
| `supabase` CLI | no instalado (`npx supabase` exigiría login interactivo) |
| `SUPABASE_DB_URL` / `DIRECT_DATABASE_URL` / `SUPABASE_PROJECT_REF` | ausentes del entorno y de `.env.local` |
| `SUPABASE_ACCESS_TOKEN` (Management API) | ausente; no hay `~/.supabase/access-token` |
| `.env.local` | sólo `NEXT_PUBLIC_SUPABASE_URL`, anon key y service_role key |
| `pg-meta` por Kong (`/pg/query`, `/pg/meta/query`, `/pg/`) | **HTTP 404** en los 4 paths ⇒ el gateway no expone DDL |
| SQL Editor del dashboard | redirige a `https://supabase.com/dashboard/sign-in` (sesión cerrada) |
| `vercel env pull` | no hay `.vercel/project.json` ni CLI de Vercel autenticado |
| GitHub Actions (`deploy.yml` tiene `SUPABASE_DB_URL`) | sin `gh` CLI; además 044 está en una rama sin mergear y el workflow despliega la app |

`service_role` **no sirve para DDL**: PostgREST no expone SQL y sus 11 RPCs son
de negocio (ninguna ejecuta DDL/EXPLAIN).

**Se necesita del dueño**: (a) autorización explícita + respaldo/PITR
confirmado, y (b) una de estas vías:

1. **SQL Editor** (la más simple, sin credenciales para nadie): pegar
   `APPLY_044_sql_editor.sql` completo y ejecutar. Deja la evidencia en la
   misma salida (PRE y POST de las dos consultas del criterio de cierre).
2. **DB URL**: exportar `SUPABASE_DB_URL` (nunca commitear) y
   `node scripts/db-migrate.mjs --target production --plan` →
   `--apply --i-have-a-backup --allow-prod`.
   **Ojo:** en este working tree hay migraciones sin trackear (045/046/047 de
   otras tarjetas) y `db:migrate` aplica *todas* las pendientes: usar un
   checkout limpio de `backend/t_aadbf4ee` o el bundle.
3. **Management API**: `POST /v1/projects/<ref>/database/query` con un PAT
   (`sbp_…`) y el contenido del bundle. No requiere la password de la base.

## 2. Qué hace el bundle (y qué agrega sobre 044)

`APPLY_044_sql_editor.sql`, en orden:

0. Snapshot **PRE** de `storage.buckets` y `pg_policies` (queda en la salida).
1. Bootstrap idempotente de `supabase_migrations.schema_migrations`.
2. **Preflight EXTRA fail-closed (sólo lectura)** — es el chequeo que pidió la
   revisión de `t_aadbf4ee`: aborta si hay alguna policy de **escritura** en
   `storage.objects` visible a `anon`/`public`/`authenticated` **sin predicado
   de `bucket_id`** (044 §4.3 sólo detecta el literal `true`, así que una
   policy tipo `auth.role() = 'authenticated'` sin bucket pasaría inadvertida).
   Si aborta, **no se aplicó nada**.
3. `044_storage_buckets_and_policies.sql` **verbatim** (begin/commit propio +
   post-condiciones §4 fail-closed).
4. Tracking de la versión `044` **condicionado** a que se cumplan las
   post-condiciones (5 buckets, 7 policies, `public_read_store_logos` ausente,
   0 escrituras visibles a anon/public). Si no, no registra y aborta.
5. `notify pgrst, 'reload schema'`.
6. Verificaciones **POST** de sólo lectura: las dos consultas del criterio de
   cierre + barrido de policies de escritura con `tiene_bucket_id`,
   `por_plataforma`, `por_tienda`, `por_carpeta` + conteos de control.

## 3. Ensayo local del bundle (hecho, no pendiente)

`node supabase/verify/044/run_bundle_local.mjs` → **40 PASS / 0 FAIL**
(`last_bundle_run.log`). El estado previo del lab es **fiel al vivo**: los 5
buckets ya existen con sus flags/límites/MIME, `public_read_store_logos` viva,
policies de 038, un logo en `store-logos`, XMLs en `sii-xml-archive` y
`schema_migrations` con 001..042.

Cubre: convergencia de buckets, retiro de `public_read_store_logos` y de las
policies de site-assets de 038, exactamente 7 policies, 0 escrituras `true`, 0
escrituras visibles a anon/public, 0 escrituras sin `bucket_id`, tracking
registrado, anon sin lectura/escritura (42501 en los 5 buckets), aislamiento
por tienda (positivo/negativo, `invoice-files` folder[2], site-assets sólo
plataforma), idempotencia (2ª pasada), rollback → post-038 y re-aplicación.

Además, prueba negativa del preflight EXTRA: con una policy
`for insert to authenticated with check ((auth.jwt() ->> 'role') = 'authenticated')`
creada a mano, el bundle **aborta** con `PREFLIGHT 044 FAIL-CLOSED` y deja el
catálogo intacto (no aplica a ciegas).

## 4. Salida esperada de las dos consultas del criterio de cierre

**Esto es la salida del LAB (PostgreSQL 18, estado previo fiel al vivo), no de
producción.** La salida real de producción la produce el bundle (paso 0 = PRE,
paso 6 = POST) o las dos consultas de abajo pegadas a mano.

Consulta 1 — `select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id;`

| id | public | file_size_limit | allowed_mime_types |
|---|---|---|---|
| invoice-files | false | 5242880 | `{application/pdf,image/png,image/jpeg,image/webp}` |
| sii-xml-archive | false | null | null |
| sii_files | false | null | null |
| site-assets | true | null | null |
| store-logos | true | null | null |

Consulta 2 — `select policyname, cmd, roles, qual, with_check from pg_policies where schemaname='storage' and tablename='objects' order by policyname;`

| policyname | cmd | roles | predicado |
|---|---|---|---|
| platform_manage_site_assets | ALL | {authenticated} | `bucket_id='site-assets' AND is_platform_role()` |
| tenant_delete_store_logos | DELETE | {authenticated} | `bucket_id='store-logos' AND foldername(name)[1]=get_store_id()::text` |
| tenant_insert_store_logos | INSERT | {authenticated} | idem (with_check) |
| tenant_manage_invoice_files | ALL | {authenticated} | `bucket_id='invoice-files' AND foldername(name)[1]='stores' AND foldername(name)[2]=get_store_id()::text` |
| tenant_manage_sii_files | ALL | {authenticated} | `bucket_id='sii_files' AND foldername(name)[1]=get_store_id()::text` |
| tenant_manage_sii_xml | ALL | {authenticated} | `bucket_id='sii-xml-archive' AND foldername(name)[1]=get_store_id()::text` |
| tenant_select_store_logos | SELECT | {authenticated} | `bucket_id='store-logos' AND foldername(name)[1]=get_store_id()::text` |

Conteos de control (paso 6 del bundle): `buckets_044=5`, `policies_044=7`,
`public_read_store_logos=0`, `escrituras_true=0`, `escrituras_anon=0`.
`objetos_totales` debe ser **el mismo que antes** (044 no toca objetos).

## 5. Verificación post-aplicación (en vivo, sin SQL)

```bash
# 0) estado observable (listado/lectura con anon) — debe dar 0 PASS/FAIL
node --env-file=.env.local supabase/verify/044/live_probe.mjs --phase after

# 1) prueba fuerte: objeto REAL temporal en store-logos, medido con anon, y
#    borrado al final (verifica conteo). Requiere autorización del dueño
#    porque escribe en producción.
node --env-file=.env.local supabase/verify/044/live_probe.mjs --phase after --write-probe
```

Esperado post-044: `anon LIST store-logos` → **0 filas**; `anon GET
/object/authenticated/store-logos/<objeto>` → **400/403** (nunca 200); URL
pública (`/object/public/...`) → **200** (el bucket sigue `public=true` y la app
usa `getPublicUrl()`, es el contrato); anon no escribe en ninguno de los 5
buckets. El `--write-probe` deja el bucket en su conteo inicial (`limpieza` en
el JSON).

Caso negativo real cross-tenant (opcional, ya probado en lab): con un usuario
de la tienda A, `POST /storage/v1/object/invoice-files/stores/<tienda_B>/invoices/x.pdf`
debe devolver **403 con 42501**.

## 6. Rollback

```sql
-- supabase/rollbacks/044_storage_buckets_and_policies.down.sql
```

Restaura el estado post-038 (incluida `public_read_store_logos`) y **no borra
buckets**. Reabre el agujero de lectura pública por Storage: usar sólo si 044
rompe algo y se va a re-aplicar corregida. Ensayado en el lab (paso 6).

## 7. Residual del control 16 del checklist

`docs/seguridad/CHECKLIST_SEGURIDAD.md` §16 sigue en ✅ con residual
("044 no aplicada en producción"). **El residual NO se puede quitar hasta
aplicar 044.** Al quitarlo, corregir además el conteo (dato verificado en la
tabla de 20 controles): el documento dice `**Resultado:** 16 ✅ + 4 ⚠️`, pero la
tabla tiene **17 ✅ + 3 ⚠️** (los ⚠️ son los controles **3, 9 y 19**). La nota
histórica de §2 ("15 ✅ + 5 ⚠️ … los ⚠️ de v1.5 eran 3/9/19") también es
inconsistente: 5 ⚠️ no cuadra con 3 ítems listados.

## 8. Notas de la revisión (`arquitecto`) atendidas

1. Conteo del checklist: corregido en §7 de este README (no se editó `docs/`
   porque esta tarjeta es Infra y el residual sigue vivo hasta aplicar).
2. Consulta extra `pg_policies` por escrituras sin `bucket_id`: implementada
   como **preflight fail-closed** del bundle + verificación POST
   (`tiene_bucket_id`) y **probada con caso negativo** en el lab.
3. Arnés que dependía de `supabase/verify/047/00_baseline.sql` (no trackeado):
   ese fixture existe en este working tree y ambos ensayos corrieron; si se
   reproduce desde un checkout limpio hay que commitearlo primero. No afecta la
   aplicación de 044 en vivo (el bundle es autocontenido).
