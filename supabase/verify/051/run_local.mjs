#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL real (embedded-postgres) de
 * `051_legal_archive.sql`.
 *
 * Qué valida (sin tocar producción):
 *   1. 051 se aplica sobre una base con forma Supabase + 044 ya aplicada, y sus
 *      post-condiciones fail-closed pasan.
 *   2. Ruta canónica del contrato (v1 = {folio}.{ext}, v2+ = {folio}.v{n}-{sha8}.{ext})
 *      calculada por legal_archive_object_path().
 *   3. Flujo real: prepare → subir (objeto en storage.objects) → confirm. Sin objeto
 *      en el bucket, confirm FALLA (R-16). Reintento idempotente (mismo sha = misma
 *      reserva; ya registrado = YA_EXISTE).
 *   4. Versionado: bytes distintos para el mismo folio ⇒ v2 con sufijo de hash, v1
 *      intacta, vista legal_documents_current apuntando a la última.
 *   5. Inmutabilidad: UPDATE siempre 0A000; DELETE/TRUNCATE 0A000 sin ticket de purga;
 *      con `set local legal.purge_ticket` el borrado pasa y deja evento auditado.
 *   6. Constraints: path que no corresponde, retención menor al piso, sha no hex,
 *      tipo/formato/MIME/tamaño inválidos ⇒ 23514.
 *   7. Privacidad: el IP en claro es imposible por CHECK (events) y por validación
 *      (log_access); no existe columna `ip`.
 *   8. Roles: anon/authenticated 42501 en tablas y RPCs; service_role sin DELETE ni
 *      UPDATE sobre legal_documents.
 *   9. Concurrencia: 6 reservas simultáneas del mismo folio con bytes distintos ⇒ 6
 *      versiones distintas (advisory lock), sin colisiones.
 *  10. Rollback: deja la base sin tablas/funciones, NO borra objetos ni el bucket con
 *      contenido; re-aplicar 051 es idempotente.
 *
 * Uso:
 *   node supabase/verify/051/run_local.mjs
 *
 * Requiere `embedded-postgres` (ya en node_modules del repo). Base efímera.
 */
import EmbeddedPostgres from 'embedded-postgres'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const read = (...p) => readFileSync(resolve(...p), 'utf8')

const baseline047 = read(repo, 'supabase/verify/047/00_baseline.sql')
const mig044 = read(repo, 'supabase/migrations/044_storage_buckets_and_policies.sql')
const mig051 = read(repo, 'supabase/migrations/051_legal_archive.sql')
const down051 = read(repo, 'supabase/rollbacks/051_legal_archive.down.sql')

const STORE1 = '11111111-0000-4000-8000-000000000001'
const STORE2 = '11111111-0000-4000-8000-000000000002'

const sha = (seed) => createHash('sha256').update(seed).digest('hex')

// Baseline 047 (forma viva) + pgcrypto en `extensions` como Supabase.
const baseline = baseline047.replace(
  'create extension if not exists pgcrypto;',
  'create schema if not exists extensions;\ncreate extension if not exists pgcrypto with schema extensions;'
)

const seed = `
insert into public.stores (id, name, slug, tier, config) values
  ('${STORE1}', 'Lab Austral', 'lab-austral', 'basico', '{}'::jsonb),
  ('${STORE2}', 'Lab Otra',    'lab-otra',    'basico', '{}'::jsonb);
`

// ── Storage shim: forma real de Supabase Storage (storage-api) ───────────────
const storageShim = `
create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  owner uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  public boolean not null default false,
  avif_autodetection boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text
);
alter table storage.buckets enable row level security;

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text,
  owner uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_accessed_at timestamptz not null default now(),
  metadata jsonb,
  path_tokens text[] generated always as (string_to_array(name, '/')) stored,
  version text,
  owner_id text,
  user_metadata jsonb
);
alter table storage.objects enable row level security;

grant all on storage.buckets to anon, authenticated, service_role;
grant all on storage.objects to anon, authenticated, service_role;

create or replace function storage.foldername(name text) returns text[]
language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end $$;

create or replace function storage.filename(name text) returns text
language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[array_length(_parts, 1)];
end $$;

grant execute on function storage.foldername(text) to anon, authenticated, service_role;
grant execute on function storage.filename(text) to anon, authenticated, service_role;
`

let failures = 0
let currentSql = ''
async function run(client, sql, labelOrParams, maybeLabel) {
  currentSql = sql
  const params = Array.isArray(labelOrParams) ? labelOrParams : undefined
  const label = Array.isArray(labelOrParams) ? maybeLabel : labelOrParams
  console.log(`   → ${label}`)
  return params ? client.query(sql, params) : client.query(sql)
}
function check(name, cond, detail = '') {
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`)
}
async function one(client, sql, params) {
  const r = await client.query(sql, params)
  return r.rows[0]
}
async function asRole(client, role, sql, params) {
  await client.query('reset role')
  await client.query(`set role ${role}`)
  try {
    return await client.query(sql, params)
  } finally {
    await client.query('reset role')
  }
}
async function asRoleError(client, role, sql, params) {
  try {
    await asRole(client, role, sql, params)
    return null
  } catch (e) {
    return e
  }
}
async function errorOf(client, sql, params) {
  try {
    await client.query(sql, params)
    return null
  } catch (e) {
    return e
  }
}

const dataDir = resolve(os.tmpdir(), `yahpos-lab-051-${Date.now()}`)
const port = 55000 + Math.floor(Math.random() * 2000)
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  port,
  user: 'postgres',
  password: 'postgres',
  persistent: false,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: (m) => { if (/\b(ERROR|FATAL|PANIC)\b/.test(m)) console.error('[pg]', m) },
  onError: (e) => console.error('[pg:err]', e),
})

function withTimeout(p, ms, label) {
  return Promise.race([
    Promise.resolve(p),
    new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timeout`)), ms)),
  ]).catch((e) => console.error('[cleanup]', e.message))
}

// Helper: prepare con todos los parámetros nombrados.
const PREPARE = `
  select * from public.legal_archive_prepare(
    p_store_id      => $1,
    p_tipo          => $2,
    p_folio         => $3,
    p_formato       => $4,
    p_fecha_emision => $5::date,
    p_sha256        => $6,
    p_size_bytes    => $7,
    p_content_type  => $8
  )`

const CONFIRM = `
  select * from public.legal_archive_confirm(
    p_outbox_id  => $1,
    p_sha256     => $2,
    p_size_bytes => $3
  )`

let client
try {
  console.log(`\n=== lab local PostgreSQL · puerto ${port} ===`)
  await pg.initialise()
  await pg.start()
  client = pg.getPgClient()
  await client.connect()

  console.log('\n== 0. baseline con forma Supabase + seed + Storage shim ==')
  await run(client, baseline, 'baseline 047 (roles, auth.uid, stores, RLS)')
  await run(client, storageShim, 'storage shim (buckets/objects/foldername)')
  await run(client, seed, 'seed (2 tiendas para la FK)')

  console.log('\n== 1. pre-estado: 044 aplicada (R-17 vivo) ==')
  await run(client, mig044, '044 storage_buckets_and_policies')
  const pre = await one(client, `
    select
      (select count(*)::int from storage.buckets where id = 'sii-xml-archive') as bucket,
      (select count(*)::int from pg_policies
        where schemaname='storage' and tablename='objects'
          and policyname='tenant_manage_sii_xml') as policy_r17`)
  check('pre-estado: bucket sii-xml-archive existe', pre.bucket === 1)
  check('pre-estado: tenant_manage_sii_xml viva (el agujero que cierra 051)', pre.policy_r17 === 1)

  console.log('\n== 2. aplicar 051 (post-condiciones incluidas) ==')
  await run(client, mig051, '051 legal_archive')

  for (const t of ['legal_documents', 'legal_archive_outbox', 'legal_archive_events']) {
    const shape = await one(client, `
      select c.relrowsecurity as rls, c.relforcerowsecurity as forced,
             (select count(*)::int from pg_policies where schemaname='public' and tablename=$1) as pol
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname='public' and c.relname=$1`, [t])
    check(`${t}: RLS forzada y 0 policies`, shape?.rls === true && shape?.forced === true && shape.pol === 0,
      JSON.stringify(shape))
  }

  const grants = await one(client, `
    select
      has_table_privilege('anon','public.legal_documents','select') as anon_s,
      has_table_privilege('authenticated','public.legal_documents','insert') as auth_i,
      has_table_privilege('service_role','public.legal_documents','select') as svc_s,
      has_table_privilege('service_role','public.legal_documents','insert') as svc_i,
      has_table_privilege('service_role','public.legal_documents','update') as svc_u,
      has_table_privilege('service_role','public.legal_documents','delete') as svc_d,
      has_table_privilege('service_role','public.legal_archive_events','delete') as svc_ed`)
  check('anon/authenticated sin privilegios', grants.anon_s === false && grants.auth_i === false)
  check('service_role SELECT/INSERT legal_documents', grants.svc_s && grants.svc_i)
  check('service_role SIN UPDATE/DELETE legal_documents (no hay borrado en la app)',
    grants.svc_u === false && grants.svc_d === false)
  check('service_role SIN DELETE en events', grants.svc_ed === false)

  const trgs = await one(client, `
    select count(*)::int as n from pg_trigger where not tgisinternal and tgname in
      ('legal_documents_append_only','legal_documents_no_truncate',
       'legal_archive_events_append_only','legal_archive_events_no_truncate')`)
  check('4 triggers de inmutabilidad', trgs.n === 4, `n=${trgs.n}`)

  const fn = await one(client, `
    select
      (select prosecdef from pg_proc where oid = to_regprocedure('public.legal_archive_prepare(uuid,text,integer,text,date,text,bigint,text,text,text,uuid)')) as prep_secdef,
      has_function_privilege('anon','public.legal_archive_prepare(uuid,text,integer,text,date,text,bigint,text,text,text,uuid)','execute') as anon_exec,
      has_function_privilege('authenticated','public.legal_archive_confirm(uuid,text,bigint,uuid,text,text,text)','execute') as auth_exec,
      has_function_privilege('service_role','public.legal_archive_confirm(uuid,text,bigint,uuid,text,text,text)','execute') as svc_exec`)
  check('RPC prepare SECURITY DEFINER', fn.prep_secdef === true)
  check('anon/authenticated sin EXECUTE en RPCs', fn.anon_exec === false && fn.auth_exec === false)
  check('service_role con EXECUTE en RPC', fn.svc_exec === true)

  const bucket = await one(client, `
    select public, file_size_limit, allowed_mime_types,
           (select count(*)::int from pg_policies
             where schemaname='storage' and tablename='objects'
               and (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''legal-archive''%') as pol
      from storage.buckets where id='legal-archive'`)
  check('bucket legal-archive privado', bucket?.public === false)
  check('bucket legal-archive 16 MiB', Number(bucket?.file_size_limit) === 16777216, String(bucket?.file_size_limit))
  check('bucket legal-archive SIN policies', bucket?.pol === 0)
  check('R-17: tenant_manage_sii_xml retirada', (await one(client, `
    select count(*)::int as n from pg_policies
     where schemaname='storage' and tablename='objects' and policyname='tenant_manage_sii_xml'`)).n === 0)

  console.log('\n== 3. ruta canónica y flujo prepare → subir → confirm ==')
  const pathFn = await one(client, `
    select public.legal_archive_object_path($1::uuid,'2026-03-07','39',123,'XML',1,repeat('a',64)) as v1,
           public.legal_archive_object_path($1::uuid,'2026-03-07','39',123,'XML',2,repeat('a',8)||repeat('b',56)) as v2`,
    [STORE1])
  check('v1 = legal/{store}/{yyyy}/{mm}/{tipo}/{folio}.xml',
    pathFn.v1 === `legal/${STORE1}/2026/03/39/123.xml`, pathFn.v1)
  check('v2 = legal/{store}/{yyyy}/{mm}/{tipo}/{folio}.v{n}-{sha8}.xml',
    pathFn.v2 === `legal/${STORE1}/2026/03/39/123.v2-${'a'.repeat(8)}.xml`, pathFn.v2)

  const SHA1 = sha('dte-39-123-v1')
  const p1 = await one(client, PREPARE, [STORE1, '39', 123, 'XML', '2026-12-01', SHA1, 1000, 'application/xml'])
  check('prepare ⇒ SUBIR', p1.accion === 'SUBIR', p1.accion)
  check('prepare: ruta canónica', p1.storage_path === `legal/${STORE1}/2026/12/39/123.xml`, p1.storage_path)
  check('prepare: versión 1', p1.version === 1, String(p1.version))

  const p1b = await one(client, PREPARE, [STORE1, '39', 123, 'XML', '2026-12-01', SHA1, 1000, 'application/xml'])
  check('reintento con los mismos bytes reutiliza la reserva', p1b.accion === 'SUBIR' && p1b.outbox_id === p1.outbox_id)

  const sinObjeto = await errorOf(client, CONFIRM, [p1.outbox_id, SHA1, 1000])
  check('confirm sin objeto en el bucket ⇒ 23503 (R-16 fail-closed)',
    sinObjeto?.code === '23503', sinObjeto?.code ?? 'sin error')

  await run(client, `insert into storage.objects (bucket_id, name, metadata)
                     values ('legal-archive', $1, $2::jsonb)`,
    [p1.storage_path, JSON.stringify({ size: 1000, mimetype: 'application/xml' })], 'subir objeto v1')

  const c1 = await one(client, CONFIRM, [p1.outbox_id, SHA1, 1000])
  check('confirm registra la evidencia', c1.document_id !== undefined && c1.version === 1)

  const doc1 = await one(client, `
    select d.store_id, d.sha256, d.retencion_hasta, d.size_bytes, d.document_id,
           (select count(*)::int from public.legal_archive_events e
             where e.document_id = d.id and e.event_type = 'ARCHIVE_COMMITTED') as ev
      from public.legal_documents d where d.id = $1`, [c1.document_id])
  check('fila con store/sha/size', doc1.store_id === STORE1 && doc1.sha256 === SHA1 && Number(doc1.size_bytes) === 1000)
  check('retención = 31-dic del año + 7 (2033-12-31)',
    doc1.retencion_hasta instanceof Date
      ? doc1.retencion_hasta.toISOString().slice(0, 10) === '2033-12-31'
      : String(doc1.retencion_hasta) === '2033-12-31',
    String(doc1.retencion_hasta))
  check('evento ARCHIVE_COMMITTED', doc1.ev === 1)

  const c1b = await one(client, CONFIRM, [p1.outbox_id, SHA1, 1000])
  check('confirm idempotente (mismo document_id)', c1b.document_id === c1.document_id)

  const p1c = await one(client, PREPARE, [STORE1, '39', 123, 'XML', '2026-12-01', SHA1, 1000, 'application/xml'])
  check('prepare del sha ya archivado ⇒ YA_EXISTE', p1c.accion === 'YA_EXISTE' && p1c.document_id === c1.document_id)

  console.log('\n== 4. versionado: nunca sobrescribir ==')
  const SHA2 = sha('dte-39-123-v2-distinto')
  const p2 = await one(client, PREPARE, [STORE1, '39', 123, 'XML', '2026-12-01', SHA2, 1200, 'application/xml'])
  check('bytes distintos ⇒ versión 2', p2.version === 2, String(p2.version))
  check('ruta v2 con sha8', p2.storage_path === `legal/${STORE1}/2026/12/39/123.v2-${SHA2.slice(0, 8)}.xml`,
    p2.storage_path)

  const mismatch = await errorOf(client, CONFIRM, [p2.outbox_id, SHA1, 1200])
  check('confirm con sha ajeno a la reserva ⇒ 22000', mismatch?.code === '22000', mismatch?.code ?? 'sin error')

  await run(client, `insert into storage.objects (bucket_id, name, metadata)
                     values ('legal-archive', $1, $2::jsonb)`,
    [p2.storage_path, JSON.stringify({ size: 1200 })], 'subir objeto v2')

  const tamano = await errorOf(client, CONFIRM, [p2.outbox_id, SHA2, 1201])
  check('size que no coincide con la reserva ⇒ 22000', tamano?.code === '22000', tamano?.code ?? 'sin error')

  const c2 = await one(client, CONFIRM, [p2.outbox_id, SHA2, 1200])
  const versiones = await one(client, `
    select count(*)::int as n,
           count(distinct version)::int as vs,
           max(version)::int as ultima
      from public.legal_documents where store_id=$1 and tipo='39' and folio=123 and formato='XML'`, [STORE1])
  check('2 versiones coexisten (v1 intacta)', versiones.n === 2 && versiones.vs === 2 && versiones.ultima === 2,
    JSON.stringify(versiones))

  const vigente = await one(client, `
    select id, version from public.legal_documents_current
     where store_id=$1 and tipo='39' and folio=123 and formato='XML'`, [STORE1])
  check('vista current apunta a la última versión', vigente.id === c2.document_id && vigente.version === 2)

  const eventoVersion = await one(client, `
    select count(*)::int as n from public.legal_archive_events
     where document_id=$1 and event_type='VERSION_APPENDED'`, [c2.document_id])
  check('evento VERSION_APPENDED', eventoVersion.n === 1)

  console.log('\n== 5. inmutabilidad y purga autorizada ==')
  const upd = await errorOf(client, `update public.legal_documents set sha256 = repeat('0',64)`)
  check('UPDATE prohibido (0A000)', upd?.code === '0A000', upd?.code ?? 'sin error')

  const del = await errorOf(client, `delete from public.legal_documents`)
  check('DELETE sin ticket (0A000)', del?.code === '0A000', del?.code ?? 'sin error')

  const trunc = await errorOf(client, `truncate public.legal_documents`)
  check('TRUNCATE sin ticket (0A000)', trunc?.code === '0A000', trunc?.code ?? 'sin error')

  const delEv = await errorOf(client, `delete from public.legal_archive_events`)
  check('DELETE de auditoría sin ticket (0A000)', delEv?.code === '0A000', delEv?.code ?? 'sin error')

  const updEv = await errorOf(client, `update public.legal_archive_events set detalle='{}'::jsonb`)
  check('UPDATE de auditoría prohibido (0A000)', updEv?.code === '0A000', updEv?.code ?? 'sin error')

  // Fila de prueba para el borrado autorizado (folio 999, no toca la evidencia v1/v2).
  const SHA999 = sha('dte-39-999')
  const p999 = await one(client, PREPARE, [STORE1, '39', 999, 'XML', '2026-12-01', SHA999, 500, 'application/xml'])
  await run(client, `insert into storage.objects (bucket_id, name, metadata)
                     values ('legal-archive', $1, $2::jsonb)`,
    [p999.storage_path, JSON.stringify({ size: 500 })], 'subir objeto 999')
  const c999 = await one(client, CONFIRM, [p999.outbox_id, SHA999, 500])

  await run(client, 'begin', 'begin (purga autorizada)')
  await run(client, `set local legal.purge_ticket = 'TICKET-LAB-051'`, 'set local legal.purge_ticket')
  const purge = await run(client, `delete from public.legal_documents where id = $1`, [c999.document_id], 'DELETE con ticket')
  await run(client, 'commit', 'commit')
  check('DELETE con ticket autorizado', purge.rowCount === 1, `filas=${purge.rowCount}`)

  const evPurge = await one(client, `
    select detalle->>'purge_ticket' as ticket, detalle->>'tabla' as tabla
      from public.legal_archive_events
     where event_type='DELETE_AUTORIZADO' and document_id=$1
     order by id desc limit 1`, [c999.document_id])
  check('la purga deja evento con ticket', evPurge?.ticket === 'TICKET-LAB-051' && evPurge?.tabla === 'legal_documents',
    JSON.stringify(evPurge))

  console.log('\n== 6. constraints del registro (fail-closed) ==')
  const baseInsert = `
    insert into public.legal_documents
      (store_id, tipo, folio, formato, version, storage_path, sha256, size_bytes,
       content_type, fecha_emision, retencion_hasta)
    values ($1,$2,$3,$4,1,$5,$6,$7,$8,$9::date,$10::date)`
  const rowOk = (over = {}) => {
    const v = {
      tipo: '39', folio: 998, formato: 'XML',
      path: `legal/${STORE1}/2026/12/39/998.xml`,
      sha256: sha('constraint-998'), size: 100, ct: 'application/xml',
      fecha: '2026-12-01', ret: '2033-12-31', ...over,
    }
    return [STORE1, v.tipo, v.folio, v.formato, v.path, v.sha256, v.size, v.ct, v.fecha, v.ret]
  }
  const casos = [
    ['path que no corresponde al folio', rowOk({ path: `legal/${STORE1}/2026/12/39/997.xml` })],
    ['retención menor al piso', rowOk({ ret: '2032-12-31' })],
    ['sha no hex minúsculas', rowOk({ sha256: 'A'.repeat(64) })],
    ['tipo desconocido', rowOk({ tipo: 'XX' })],
    ['PDF con MIME de XML', rowOk({ formato: 'PDF', ct: 'application/xml', path: `legal/${STORE1}/2026/12/39/998.pdf` })],
    ['tamaño sobre el límite del bucket', rowOk({ size: 16777217 })],
    ['folio 0', rowOk({ folio: 0, path: `legal/${STORE1}/2026/12/39/0.xml` })],
  ]
  for (const [nombre, params] of casos) {
    const e = await asRoleError(client, 'service_role', baseInsert, params)
    check(`${nombre} ⇒ 23514`, e?.code === '23514', e?.code ?? 'sin error')
  }
  const okInsert = await asRole(client, 'service_role', baseInsert + ' returning id', rowOk())
  check('fila válida insertada', okInsert.rowCount === 1)

  console.log('\n== 7. privacidad del IP y auditoría de acceso ==')
  const ipPlain = await asRoleError(client, 'service_role', `
    insert into public.legal_archive_events (store_id, event_type, actor_user_id, ip_hash)
    values ($1,'READ_URL_ISSUED',gen_random_uuid(),'203.0.113.9')`, [STORE1])
  check('IP en claro rechazado por CHECK (23514)', ipPlain?.code === '23514', ipPlain?.code ?? 'sin error')

  const cols = await one(client, `
    select count(*)::int as n from information_schema.columns
     where table_schema='public' and table_name='legal_archive_events' and column_name='ip'`)
  check('no existe columna ip en claro', cols.n === 0)

  const logPlain = await asRoleError(client, 'service_role',
    `select public.legal_archive_log_access($1,$2,'READ_URL_ISSUED',gen_random_uuid(),'owner','203.0.113.9')`,
    [STORE1, c1.document_id])
  check('log_access exige ip_hash (22023)', logPlain?.code === '22023', logPlain?.code ?? 'sin error')

  const logAjeno = await asRoleError(client, 'service_role',
    `select public.legal_archive_log_access($1,$2,'READ_URL_ISSUED',gen_random_uuid(),'owner',repeat('a',64))`,
    [STORE2, c1.document_id])
  check('log_access de otra tienda ⇒ 23503', logAjeno?.code === '23503', logAjeno?.code ?? 'sin error')

  const logForge = await asRoleError(client, 'service_role',
    `select public.legal_archive_log_access($1,$2,'ARCHIVE_COMMITTED',gen_random_uuid(),'owner',repeat('a',64))`,
    [STORE1, c1.document_id])
  check('log_access no permite forjar eventos de archivo (22023)', logForge?.code === '22023', logForge?.code ?? 'sin error')

  const logOk = await asRole(client, 'service_role',
    `select public.legal_archive_log_access($1,$2,'READ_URL_ISSUED',gen_random_uuid(),'owner',repeat('a',64),'req-1') as id`,
    [STORE1, c1.document_id])
  check('log_access válido devuelve id', logOk.rows[0]?.id !== undefined)

  console.log('\n== 8. roles: anon/authenticated no ven ni escriben ==')
  for (const tabla of ['legal_documents', 'legal_archive_outbox', 'legal_archive_events']) {
    for (const rol of ['anon', 'authenticated']) {
      const s = await asRoleError(client, rol, `select count(*) from public.${tabla}`)
      const i = await asRoleError(client, rol,
        `insert into public.${tabla} default values`)
      check(`${rol} sin SELECT/INSERT en ${tabla} (42501)`,
        s?.code === '42501' && i?.code === '42501', `${s?.code}/${i?.code}`)
    }
  }
  const anonPrep = await asRoleError(client, 'anon', PREPARE,
    [STORE1, '39', 5, 'XML', '2026-12-01', sha('anon'), 10, 'application/xml'])
  check('anon sin EXECUTE en prepare (42501)', anonPrep?.code === '42501', anonPrep?.code ?? 'sin error')
  const authConf = await asRoleError(client, 'authenticated', CONFIRM, [p1.outbox_id, SHA1, 1000])
  check('authenticated sin EXECUTE en confirm (42501)', authConf?.code === '42501', authConf?.code ?? 'sin error')

  const storageAuth = await asRoleError(client, 'authenticated',
    `insert into storage.objects (bucket_id, name, metadata) values ('legal-archive','legal/x/y.xml','{}'::jsonb)`)
  check('authenticated no puede escribir en legal-archive (RLS 42501)', storageAuth?.code === '42501',
    storageAuth?.code ?? 'sin error')

  console.log('\n== 9. concurrencia: 6 reservas simultáneas del mismo folio ==')
  const extra = await Promise.all(Array.from({ length: 6 }, async () => {
    const c2 = pg.getPgClient()
    await c2.connect()
    return c2
  }))
  const shas = Array.from({ length: 6 }, (_, i) => sha(`concurrente-${i}`))
  const resultados = await Promise.all(extra.map(async (c2, i) => {
    try {
      const r = await c2.query(PREPARE, [STORE1, '33', 5000, 'XML', '2026-12-01', shas[i], 200 + i, 'application/xml'])
      return r.rows[0]
    } catch (e) {
      return { error: e.code || e.message }
    }
  }))
  await Promise.all(extra.map((c2) => c2.end()))
  const versionesConcurrentes = resultados.filter((r) => r && !r.error).map((r) => r.version)
  check('6 reservas sin error', versionesConcurrentes.length === 6,
    JSON.stringify(resultados.map((r) => r?.error ?? r?.version)))
  check('6 versiones distintas (sin colisión de ruta)', new Set(versionesConcurrentes).size === 6,
    JSON.stringify(versionesConcurrentes.sort((a, b) => a - b)))

  console.log('\n== 10. rollback 051 ==')
  await run(client, down051, 'rollback 051')
  const down = await one(client, `
    select to_regclass('public.legal_documents') as t,
           to_regclass('public.legal_archive_outbox') as o,
           to_regclass('public.legal_archive_events') as e,
           to_regclass('public.legal_documents_current') as v,
           to_regprocedure('public.legal_archive_prepare(uuid,text,integer,text,date,text,bigint,text,text,text,uuid)') as f,
           (select count(*)::int from storage.buckets where id='legal-archive') as bucket`)
  check('rollback: tablas, vista y RPC eliminadas',
    down.t === null && down.o === null && down.e === null && down.v === null && down.f === null)
  check('rollback: NO borra el bucket con objetos', down.bucket === 1, `bucket=${down.bucket}`)

  await run(client, `delete from storage.objects where bucket_id='legal-archive'`, 'limpieza de objetos del lab')
  await run(client, down051, 'rollback 051 de nuevo (idempotente)')
  const down2 = await one(client, `select count(*)::int as n from storage.buckets where id='legal-archive'`)
  check('rollback idempotente: bucket vacío eliminado', down2.n === 0)

  console.log('\n== 11. re-aplicar 051 (idempotencia) ==')
  await run(client, mig051, '051 de nuevo')
  await run(client, mig051, '051 una tercera vez')
  const up = await one(client, `
    select c.relrowsecurity as rls,
           has_table_privilege('anon','public.legal_documents','select') as anon_s,
           has_table_privilege('service_role','public.legal_documents','insert') as svc_i,
           has_table_privilege('service_role','public.legal_documents','delete') as svc_d,
           (select public = false from storage.buckets where id='legal-archive') as privado,
           (select count(*)::int from pg_trigger where not tgisinternal
             and tgname='legal_documents_append_only') as trg
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname='public' and c.relname='legal_documents'`)
  check('re-aplicar: RLS/grants/bucket/trigger intactos',
    up?.rls === true && up.anon_s === false && up.svc_i === true && up.svc_d === false
      && up.privado === true && up.trg === 1, JSON.stringify(up))

  const flujo = await one(client, PREPARE, [STORE1, '39', 1, 'XML', '2026-12-01', sha('post-reapply'), 10, 'application/xml'])
  check('re-aplicar: el flujo sigue funcionando', flujo.accion === 'SUBIR' && flujo.version === 1)

  console.log(`\n──────── ${failures === 0 ? 'TODO OK' : failures + ' FAIL'} ────────`)
} catch (err) {
  failures++
  console.error('\n[ABORT]', err instanceof Error ? err.message : err)
  if (err && typeof err === 'object' && err.position && currentSql) {
    const pos = Number(err.position)
    const lines = currentSql.slice(0, pos).split('\n')
    const line = lines.length
    console.error(`[ABORT] en la línea ${line} del SQL actual:`)
    console.error(currentSql.split('\n').slice(Math.max(0, line - 3), line + 2).map((l, i) => `${Math.max(1, line - 2) + i}| ${l}`).join('\n'))
  }
} finally {
  await withTimeout(client?.end() ?? Promise.resolve(), 5000, 'client.end')
  await withTimeout(pg.stop(), 15000, 'pg.stop')
  process.exit(failures === 0 ? 0 : 1)
}
