#!/usr/bin/env node
/**
 * build_bundle_044.mjs — genera APPLY_044_sql_editor.sql a partir de la
 * migración real (sin transcripción manual), con sha256 para evidencia.
 *
 * Uso:
 *   node supabase/verify/044/build_bundle_044.mjs
 *
 * Estructura del bundle (una sola pasada por el SQL Editor de Supabase):
 *   0. snapshot PRE (sólo lectura) de buckets y policies → queda en la salida
 *   1. bootstrap de supabase_migrations.schema_migrations (misma tabla que el CLI)
 *   2. preflight fail-closed EXTRA (sólo lectura), incluido el chequeo que pidió
 *      la revisión de t_aadbf4ee: policies de escritura visibles a anon/
 *      authenticated SIN predicado de bucket_id (no detectadas por 044 §4.3,
 *      que sólo busca el literal true)
 *   3. 044_storage_buckets_and_policies.sql VERBATIM (con su begin/commit y sus
 *      post-condiciones §4)
 *   4. tracking de la versión 044 CONDICIONADO a que las post-condiciones se
 *      cumplan (si no, no registra y aborta)
 *   5. notify pgrst (recarga del schema cache)
 *   6. verificaciones POST de sólo lectura: las dos consultas del criterio de
 *      cierre de la tarjeta + el chequeo extra de policies sin bucket_id
 *
 * NO modifica supabase/migrations/**: sólo lee los archivos y escribe el bundle.
 * No usa meta-comandos de psql: todo es SQL válido para el SQL Editor.
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const migName = '044_storage_buckets_and_policies.sql'
const downName = '044_storage_buckets_and_policies.down.sql'
const outFile = resolve(here, 'APPLY_044_sql_editor.sql')

const migBuf = readFileSync(resolve(repo, 'supabase/migrations', migName))
const downBuf = readFileSync(resolve(repo, 'supabase/rollbacks', downName))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const stamp = new Date().toISOString()
const migSql = migBuf.toString('utf8').replace(/\r\n/g, '\n')

const policies044 = [
  'tenant_select_store_logos',
  'tenant_insert_store_logos',
  'tenant_delete_store_logos',
  'platform_manage_site_assets',
  'tenant_manage_sii_xml',
  'tenant_manage_invoice_files',
  'tenant_manage_sii_files',
]
const policyList = policies044.map((p) => `'${p}'`).join(', ')

const header = `-- ============================================================================
-- APPLY_044_sql_editor.sql — GENERADO por build_bundle_044.mjs, NO editar a mano.
-- Generado: ${stamp}
-- Tarjeta: t_5b1ee56c · migración de t_aadbf4ee (revisada, 44/44 PASS en lab)
--
-- Aplica, en una sola pasada por el SQL Editor de Supabase:
--   0. snapshot PRE de storage.buckets y de pg_policies (queda en la salida)
--   1. bootstrap de supabase_migrations.schema_migrations
--   2. preflight EXTRA fail-closed (policies de escritura sin bucket_id)
--   3. ${migName} (verbatim, con su begin/commit)
--   4. tracking de la versión 044, condicionado a las post-condiciones de 044 §4
--   5. recarga del schema cache de PostgREST
--   6. verificaciones POST de sólo lectura (= criterio de cierre de la tarjeta)
--
-- PRERREQUISITOS (docs/operacion/DEPLOY.md §7):
--   * Respaldo o PITR confirmado.
--   * Autorización explícita del dueño para migrar producción.
--   * 025/038/039 ya aplicadas (get_store_id(), is_platform_role(), grants).
--     Si falta algo, 044 aborta en su preflight §0 sin tocar nada.
--
-- NOTAS:
--   * 044 trae su propio begin/commit: si falla, se revierte entera.
--   * 044 es idempotente: re-ejecutar el bundle es seguro (converge drift).
--   * Rollback: supabase/rollbacks/${downName} (no borra buckets).
--   * Si el preflight EXTRA (paso 2) aborta, NO se aplicó nada: hay policies de
--     escritura amplias fuera del inventario de 044 y el dueño debe decidir.
--
-- sha256 de las fuentes:
--   ${migName}: ${sha(migBuf)}
--   ${downName}: ${sha(downBuf)}
-- ============================================================================

-- ============================================================================
-- 0. Snapshot PRE (sólo lectura) — queda en la salida del SQL Editor
-- ============================================================================
select '=== PRE 1: storage.buckets ===' as seccion;
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets
 order by id;

select '=== PRE 2: policies de storage.objects ===' as seccion;
select policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
 order by policyname;

-- ============================================================================
-- 1. Bootstrap del historial de migraciones (idempotente)
-- ============================================================================
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text,
  created_by text,
  idempotency_key text,
  rollback text[],
  inserted_at timestamptz not null default now()
);

-- ============================================================================
-- 2. Preflight EXTRA fail-closed (sólo lectura) — no aplica nada
--    Pedido por la revisión de t_aadbf4ee: 044 §4.3 sólo detecta el literal
--    true; una policy de escritura amplia tipo auth.role() = 'authenticated'
--    SIN predicado de bucket_id pasaría desapercibida.
-- ============================================================================
do $preflight044$
declare
  r record;
  v_n int := 0;
  v_buckets constant text[] := array['store-logos','site-assets','sii-xml-archive','invoice-files','sii_files'];
  v_pred text;
begin
  if to_regclass('storage.objects') is null then
    raise exception 'PREFLIGHT 044: storage.objects no existe; ¿proyecto sin Supabase Storage?';
  end if;

  -- 2.a Policies de escritura visibles a anon/authenticated SIN bucket_id.
  for r in
    select policyname, cmd, roles, qual, with_check
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and roles && array['public','anon','authenticated']::name[]
     order by policyname
  loop
    v_pred := coalesce(r.qual, '') || ' ' || coalesce(r.with_check, '');
    if v_pred not like '%bucket_id%' then
      v_n := v_n + 1;
      raise warning 'PREFLIGHT 044: policy de escritura SIN bucket_id: % (cmd=%, roles=%, qual=%, check=%)',
        r.policyname, r.cmd, array_to_string(r.roles, ','), r.qual, r.with_check;
    end if;
  end loop;
  if v_n > 0 then
    raise exception 'PREFLIGHT 044 FAIL-CLOSED: % policy(ies) de escritura en storage.objects sin predicado de bucket_id. 044 no las gobierna: revisar antes de aplicar. No se aplicó nada.', v_n;
  end if;

  -- 2.b Inventario PRE de los 5 buckets (informativo).
  for r in
    select id, public, file_size_limit from storage.buckets
     where id = any(v_buckets) order by id
  loop
    raise notice 'PREFLIGHT 044: bucket % public=% limit=%', r.id, r.public, r.file_size_limit;
  end loop;
end
$preflight044$;

-- ============================================================================
-- 3. ${migName} (verbatim)
-- ============================================================================
${migSql}

-- ============================================================================
-- 4. Tracking de la versión 044 (condicionado a las post-condiciones de 044 §4)
--    Si algo no cuadra, no registra la versión y aborta el resto del bundle.
-- ============================================================================
insert into supabase_migrations.schema_migrations (version, name)
select '044', '${migName}'
 where (select count(*) from storage.buckets
         where id in ('store-logos','site-assets','sii-xml-archive','invoice-files','sii_files')) = 5
   and (select count(*) from pg_policies
         where schemaname = 'storage' and tablename = 'objects'
           and policyname in (${policyList})) = ${policies044.length}
   and not exists (select 1 from pg_policies
                    where schemaname = 'storage' and tablename = 'objects'
                      and policyname = 'public_read_store_logos')
   and not exists (select 1 from pg_policies
                    where schemaname = 'storage' and tablename = 'objects'
                      and cmd in ('INSERT','UPDATE','DELETE','ALL')
                      and roles && array['public','anon']::name[])
on conflict (version) do nothing;

do $track044$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '044') then
    raise exception 'TRACKING 044: la versión NO quedó registrada; las post-condiciones de 044 no se cumplen (ver errores arriba)';
  end if;
end
$track044$;

-- ============================================================================
-- 5. Recargar el schema cache de PostgREST
-- ============================================================================
notify pgrst, 'reload schema';

-- ============================================================================
-- 6. Verificaciones POST de sólo lectura (= criterio de cierre de t_5b1ee56c)
-- ============================================================================
select '=== POST 1: storage.buckets (esperado 5 filas; invoice-files 5242880 + allowlist; resto null) ===' as seccion;
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets
 order by id;

select '=== POST 2: policies de storage.objects (esperado 7 de 044; 0 public_read_store_logos; 0 escrituras true) ===' as seccion;
select policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
 order by policyname;

select '=== POST 2b: policies de escritura (barrido pedido en la revisión de t_aadbf4ee) ===' as seccion;
select policyname, cmd, roles,
       (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%bucket_id%' as tiene_bucket_id,
       (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%is_platform_role%' as por_plataforma,
       (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%get_store_id%' as por_tienda,
       (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%foldername%' as por_carpeta
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and cmd in ('INSERT','UPDATE','DELETE','ALL')
 order by policyname;

select '=== POST 3: conteos de control ===' as seccion;
select
  (select count(*) from storage.buckets
    where id in ('store-logos','site-assets','sii-xml-archive','invoice-files','sii_files')) as buckets_044,
  (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
    and policyname in (${policyList})) as policies_044,
  (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
    and policyname = 'public_read_store_logos') as public_read_store_logos,
  (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
    and cmd in ('INSERT','UPDATE','DELETE','ALL')
    and (btrim(coalesce(with_check,'')) in ('true','(true)')
         or btrim(coalesce(qual,'')) in ('true','(true)'))) as escrituras_true,
  (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
    and cmd in ('INSERT','UPDATE','DELETE','ALL')
    and roles && array['public','anon']::name[]) as escrituras_anon,
  (select count(*) from storage.objects) as objetos_totales;

select '=== POST 4: versión registrada ===' as seccion;
select version, name, inserted_at
  from supabase_migrations.schema_migrations
 where version = '044';
`

writeFileSync(outFile, header)
console.log(`OK ${outFile}`)
console.log(`  ${migName} sha256=${sha(migBuf)}`)
console.log(`  ${downName} sha256=${sha(downBuf)}`)
console.log(`  bytes=${Buffer.byteLength(header)}`)
