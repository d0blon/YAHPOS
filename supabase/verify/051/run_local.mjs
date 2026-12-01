#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `051_legal_archive.sql`.
 *
 * Qué valida (sin tocar producción):
 *   0. El PRE reproduce el modelo de DEFAULT PRIVILEGES de Supabase: una tabla
 *      nueva de public nace con SELECT/INSERT/UPDATE/DELETE/TRUNCATE para anon,
 *      authenticated y service_role (control: `lab_acl_probe`).
 *   1. 051 se aplica completa sobre ese PRE y sus post-condiciones §10 pasan
 *      (antes abortaba siempre: nunca revocaba `service_role`).
 *   2. ACL: anon/authenticated sin ningún privilegio; service_role sólo
 *      SELECT/INSERT en legal_documents y legal_archive_events (append-only), y
 *      SELECT/INSERT/UPDATE/DELETE en legal_archive_outbox (la cola muta a
 *      propósito). TRUNCATE revocado en las tres.
 *   3. Negativos por rol: anon/authenticated reciben 42501 en SELECT/INSERT.
 *   4. Inmutabilidad: UPDATE/DELETE/TRUNCATE sin ticket de purga abortan con 0A000
 *      (triggers), y service_role no tiene el privilegio (42501).
 *   5. Bucket `legal-archive` privado, 16 MiB, mime types del contrato.
 *   6. R-17 cerrado: la policy `tenant_manage_sii_xml` de storage.objects ya no
 *      existe (la que 044 §3.3 dejaba abierta).
 *   7. Re-aplicar 051 es idempotente (segunda pasada sin error, ACL estable).
 *   8. Control CAUSAL del bug: el bloque ACL pre-fix (sin `service_role`) deja
 *      UPDATE+DELETE en service_role ⇒ la post-condición habría abortado; el
 *      bloque corregido los deja en false.
 *
 * Uso:
 *   node supabase/verify/051/run_local.mjs
 *
 * Requiere `embedded-postgres` (ya en node_modules del repo). Base efímera: se
 * borra al terminar. PRE autocontenido en `supabase/verify/051/00_baseline.sql`.
 */
import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const read = (...p) => readFileSync(resolve(...p), 'utf8')

const baseline = read(repo, 'supabase/verify/051/00_baseline.sql')
const mig051 = read(repo, 'supabase/migrations/051_legal_archive.sql')

const STORE1 = '11111111-0000-4000-8000-000000000001'
const SHA = 'a'.repeat(64)

let failures = 0
let currentSql = ''
async function run(client, sql, label) {
  currentSql = sql
  console.log(`   → ${label}`)
  return client.query(sql)
}
function check(name, cond, detail = '') {
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`)
}
async function one(client, sql, params) {
  const r = await client.query(sql, params)
  return r.rows[0]
}

/** Ejecuta SQL como un rol de sesión (anon/authenticated/service_role). */
async function asRole(client, role, sql, params) {
  await client.query('reset role')
  await client.query(`set role ${role}`)
  try {
    return await client.query(sql, params)
  } finally {
    await client.query('reset role')
  }
}

/** Igual que asRole pero devuelve el error (o null si no hubo). */
async function asRoleError(client, role, sql, params) {
  try {
    await asRole(client, role, sql, params)
    return null
  } catch (e) {
    return e
  }
}

/** Matriz `role_priv → boolean` para una tabla de public. */
async function aclMatrix(client, table) {
  const roles = ['anon', 'authenticated', 'service_role']
  const privs = ['select', 'insert', 'update', 'delete', 'truncate']
  const cols = []
  for (const r of roles) {
    for (const p of privs) {
      cols.push(`has_table_privilege('${r}', 'public.${table}', '${p}') as ${r}_${p}`)
    }
  }
  return one(client, `select ${cols.join(',\n       ')}`)
}

const ROLE_PRIVS = ['select', 'insert', 'update', 'delete', 'truncate']
const allFalse = (row, role) => ROLE_PRIVS.every((p) => row[`${role}_${p}`] === false)
const allTrue = (row, role, privs = ROLE_PRIVS) => privs.every((p) => row[`${role}_${p}`] === true)

const dataDir = resolve(os.tmpdir(), `yahpos-lab-051-${Date.now()}`)
const port = 57000 + Math.floor(Math.random() * 2000)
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

let client
try {
  console.log(`\n=== lab local PostgreSQL 18 · puerto ${port} ===`)
  await pg.initialise()
  await pg.start()
  client = pg.getPgClient()
  await client.connect()

  console.log('\n== 0. baseline con forma Supabase (default privileges incluidos) ==')
  await run(client, baseline, 'baseline 051 (roles, auth, stores, storage, default privileges)')

  // Control: el modelo de privilegios que rompía 051.
  await run(client, `create table public.lab_acl_probe (id uuid primary key default gen_random_uuid())`,
    'probe: tabla nueva con default privileges')
  const probe = await one(
    client,
    `select has_table_privilege('anon','public.lab_acl_probe','update') as anon_u,
            has_table_privilege('authenticated','public.lab_acl_probe','update') as auth_u,
            has_table_privilege('service_role','public.lab_acl_probe','update') as svc_u,
            has_table_privilege('service_role','public.lab_acl_probe','delete') as svc_d,
            has_table_privilege('service_role','public.lab_acl_probe','truncate') as svc_t`
  )
  check(
    'default privileges de Supabase reproducidos (service_role nace con UPDATE/DELETE/TRUNCATE)',
    probe.anon_u === true && probe.auth_u === true && probe.svc_u === true && probe.svc_d === true && probe.svc_t === true,
    JSON.stringify(probe)
  )

  console.log('\n== 1. aplicar 051 (post-condiciones §10 incluidas) ==')
  await run(client, mig051, '051 legal_archive')

  const tables = await one(
    client,
    `select
       to_regclass('public.legal_documents') is not null as docs,
       to_regclass('public.legal_archive_outbox') is not null as outbox,
       to_regclass('public.legal_archive_events') is not null as events,
       to_regclass('public.legal_documents_current') is not null as v_current`
  )
  check('las 3 tablas existen', tables.docs && tables.outbox && tables.events)
  check('vista legal_documents_current existe', tables.v_current)

  const rls = await one(
    client,
    `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname='public'
        and c.relname in ('legal_documents','legal_archive_outbox','legal_archive_events')
        and c.relrowsecurity and c.relforcerowsecurity`
  )
  check('RLS habilitada y FORZADA en las 3 tablas', rls.n === 3, `tablas=${rls.n}`)

  console.log('\n== 2. ACL por tabla (la post-condición §10.2/§10.3) ==')
  const aclDocs = await aclMatrix(client, 'legal_documents')
  check('legal_documents: anon sin privilegios', allFalse(aclDocs, 'anon'))
  check('legal_documents: authenticated sin privilegios', allFalse(aclDocs, 'authenticated'))
  check('legal_documents: service_role SELECT+INSERT', allTrue(aclDocs, 'service_role', ['select', 'insert']))
  check('legal_documents: service_role SIN UPDATE/DELETE/TRUNCATE',
    aclDocs.service_role_update === false && aclDocs.service_role_delete === false && aclDocs.service_role_truncate === false)

  const aclEvents = await aclMatrix(client, 'legal_archive_events')
  check('legal_archive_events: anon/authenticated sin privilegios',
    allFalse(aclEvents, 'anon') && allFalse(aclEvents, 'authenticated'))
  check('legal_archive_events: service_role SELECT+INSERT', allTrue(aclEvents, 'service_role', ['select', 'insert']))
  check('legal_archive_events: service_role SIN UPDATE/DELETE/TRUNCATE (append-only)',
    aclEvents.service_role_update === false && aclEvents.service_role_delete === false && aclEvents.service_role_truncate === false)

  const aclOutbox = await aclMatrix(client, 'legal_archive_outbox')
  check('legal_archive_outbox: anon/authenticated sin privilegios',
    allFalse(aclOutbox, 'anon') && allFalse(aclOutbox, 'authenticated'))
  check('legal_archive_outbox: service_role SELECT/INSERT/UPDATE/DELETE (la cola muta)',
    allTrue(aclOutbox, 'service_role', ['select', 'insert', 'update', 'delete']))
  check('legal_archive_outbox: service_role SIN TRUNCATE', aclOutbox.service_role_truncate === false)

  console.log('\n== 3. negativos por rol (42501) ==')
  const anonRead = await asRoleError(client, 'anon', `select count(*) from public.legal_documents`)
  check('anon SELECT legal_documents -> 42501', anonRead?.code === '42501', anonRead?.code ?? 'sin error')
  const authRead = await asRoleError(client, 'authenticated', `select count(*) from public.legal_archive_events`)
  check('authenticated SELECT legal_archive_events -> 42501', authRead?.code === '42501', authRead?.code ?? 'sin error')
  const authWrite = await asRoleError(client, 'authenticated',
    `insert into public.legal_archive_events (store_id, event_type) values ($1, 'ARCHIVE_PREPARED')`, [STORE1])
  check('authenticated INSERT legal_archive_events -> 42501', authWrite?.code === '42501', authWrite?.code ?? 'sin error')

  console.log('\n== 4. inmutabilidad (append-only) ==')
  const path = await one(
    client,
    `select public.legal_archive_object_path($1::uuid, date '2026-03-07', '39', 123, 'XML', 1, $2) as p`,
    [STORE1, SHA]
  )
  const inserted = await one(
    client,
    `insert into public.legal_documents
       (store_id, tipo, folio, formato, version, storage_path, sha256, size_bytes,
        content_type, fecha_emision, retencion_hasta, ambiente)
     values ($1::uuid, '39', 123, 'XML', 1, $2, $3, 1024, 'application/xml', date '2026-03-07',
             public.legal_archive_retention_until(date '2026-03-07'), 'production')
     returning id`,
    [STORE1, path.p, SHA]
  )
  check('insert válido como owner (contrato de path/retención/CHECKs)', inserted?.id !== undefined, String(inserted?.id))

  const updOwner = await (async () => {
    try { await client.query(`update public.legal_documents set version = 2 where id = $1`, [inserted.id]); return null }
    catch (e) { return e }
  })()
  check('UPDATE sin ticket -> 0A000 (trigger append-only)', updOwner?.code === '0A000', updOwner?.code ?? 'sin error')

  const delOwner = await (async () => {
    try { await client.query(`delete from public.legal_documents where id = $1`, [inserted.id]); return null }
    catch (e) { return e }
  })()
  check('DELETE sin ticket -> 0A000', delOwner?.code === '0A000', delOwner?.code ?? 'sin error')

  const truncOwner = await (async () => {
    try { await client.query(`truncate public.legal_documents`); return null }
    catch (e) { return e }
  })()
  check('TRUNCATE sin ticket -> 0A000', truncOwner?.code === '0A000', truncOwner?.code ?? 'sin error')

  const updSvc = await asRoleError(client, 'service_role',
    `update public.legal_documents set version = 2 where id = $1`, [inserted.id])
  check('UPDATE desde service_role -> 42501 (sin privilegio)', updSvc?.code === '42501', updSvc?.code ?? 'sin error')
  const delSvc = await asRoleError(client, 'service_role',
    `delete from public.legal_documents where id = $1`, [inserted.id])
  check('DELETE desde service_role -> 42501 (sin privilegio)', delSvc?.code === '42501', delSvc?.code ?? 'sin error')

  console.log('\n== 5. bucket legal-archive ==')
  const bucket = await one(
    client,
    `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'legal-archive'`
  )
  check('bucket privado (public=false)', bucket?.public === false)
  check('file_size_limit = 16777216', Number(bucket?.file_size_limit) === 16777216, String(bucket?.file_size_limit))
  check('allowed_mime_types del contrato',
    JSON.stringify(bucket?.allowed_mime_types) === JSON.stringify(['application/xml', 'text/xml', 'application/pdf']),
    JSON.stringify(bucket?.allowed_mime_types))

  console.log('\n== 6. R-17 cerrado (policy de 044 sobre el XML legal) ==')
  const r17 = await one(
    client,
    `select count(*)::int as n from pg_policies
      where schemaname='storage' and tablename='objects' and policyname='tenant_manage_sii_xml'`
  )
  check('tenant_manage_sii_xml ya no existe', r17.n === 0, `policies=${r17.n}`)

  console.log('\n== 7. re-aplicar 051 (idempotencia) ==')
  await run(client, mig051, '051 de nuevo')
  const aclDocs2 = await aclMatrix(client, 'legal_documents')
  check('2a pasada: ACL de legal_documents estable',
    allTrue(aclDocs2, 'service_role', ['select', 'insert']) &&
    aclDocs2.service_role_update === false && aclDocs2.service_role_delete === false)
  const stillRows = await one(client, `select count(*)::int as n from public.legal_documents`)
  check('2a pasada: la fila insertada sobrevive (idempotente, no recrea)', stillRows.n === 1, `filas=${stillRows.n}`)

  console.log('\n== 8. control causal del bug (ACL pre-fix vs corregido) ==')
  await run(client, `create table public.lab_prefix_probe (id uuid primary key default gen_random_uuid())`,
    'probe: tabla nueva con default privileges')
  await run(client,
    `revoke all on table public.lab_prefix_probe from public, anon, authenticated;
     grant select, insert on table public.lab_prefix_probe to service_role;`,
    'bloque ACL PRE-FIX de 051 (sin service_role)')
  const preFix = await one(
    client,
    `select has_table_privilege('service_role','public.lab_prefix_probe','update') as u,
            has_table_privilege('service_role','public.lab_prefix_probe','delete') as d`
  )
  check('pre-fix: service_role conserva UPDATE+DELETE (la §10.3 abortaría)',
    preFix.u === true && preFix.d === true, JSON.stringify(preFix))

  await run(client,
    `revoke all on table public.lab_prefix_probe from public, anon, authenticated, service_role;
     grant select, insert on table public.lab_prefix_probe to service_role;`,
    'bloque ACL CORREGIDO (revoke ALL incluye service_role)')
  const postFix = await one(
    client,
    `select has_table_privilege('service_role','public.lab_prefix_probe','update') as u,
            has_table_privilege('service_role','public.lab_prefix_probe','delete') as d,
            has_table_privilege('service_role','public.lab_prefix_probe','select') as s,
            has_table_privilege('service_role','public.lab_prefix_probe','insert') as i`
  )
  check('corregido: service_role sin UPDATE/DELETE y con SELECT/INSERT (la §10.3 pasa)',
    postFix.u === false && postFix.d === false && postFix.s === true && postFix.i === true, JSON.stringify(postFix))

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
