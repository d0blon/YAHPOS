#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `050_cookie_consents.sql`.
 *
 * Qué valida (sin tocar producción):
 *   1. 050 se aplica sobre una base con forma Supabase (roles anon/authenticated/
 *      service_role, stores para la FK) y sus post-condiciones fail-closed pasan.
 *   2. RLS habilitada + FORZADA, SIN policies, y grants: anon/authenticated no
 *      pueden SELECT/INSERT/UPDATE/DELETE; service_role puede SELECT/INSERT/DELETE
 *      pero NO UPDATE (append-only).
 *   3. Ningún texto libre de IP/UA: la columna solo admite HMAC hex de 64; un
 *      intento de guardar `203.0.113.9` falla con 23514. No existe columna `ip`.
 *   4. `categories` validado por trigger (22023): claves exactas, booleanas y
 *      `necessary=true`; faltantes, extra, array y no-booleanas fallan.
 *   5. `domain` y `consent_version` validados por CHECK (23514).
 *   6. Retención: `purge_expired_cookie_consents(730)` borra solo lo viejo y
 *      devuelve la cuenta; piso de 30 días (22023); anon/authenticated sin EXECUTE.
 *   7. `anon` y `authenticated` reciben 42501 en todo acceso directo.
 *   8. Rollback 050 deja la base sin tabla/función; re-aplicar es idempotente.
 *
 * Uso:
 *   node supabase/verify/050/run_local.mjs
 *
 * Requiere `embedded-postgres` (ya en node_modules del repo). Base efímera:
 * se borra al terminar.
 *
 * PRE autocontenido: `supabase/verify/050/00_baseline.sql` (roles Supabase, auth.uid(),
 * public.stores, pgcrypto en `extensions` y los DEFAULT PRIVILEGES de Supabase que
 * conceden ALL a anon/authenticated/service_role sobre cada tabla nueva). No depende
 * de ningún baseline de otro lab: antes leía `supabase/verify/047/00_baseline.sql`,
 * que no existe en la rama y rompía el harness en un clon limpio.
 */
import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const read = (...p) => readFileSync(resolve(...p), 'utf8')

const baseline = read(repo, 'supabase/verify/050/00_baseline.sql')
const mig050 = read(repo, 'supabase/migrations/050_cookie_consents.sql')
const down050 = read(repo, 'supabase/rollbacks/050_cookie_consents.down.sql')

const STORE1 = '11111111-0000-4000-8000-000000000001'

const seed = `
insert into public.stores (id, name, slug, tier, config) values
  ('${STORE1}', 'Lab Austral', 'lab-austral', 'basico', '{}'::jsonb);
`

const IP = '203.0.113.9'
const UA = 'Mozilla/5.0 (lab)'
const HASH = (c) => c.repeat(64)

const CATEGORIES = { necessary: true, preferences: true, analytics: false, marketing: false }
// `pg` serializa el texto tal cual; el cast a jsonb lo hace la columna/trigger.
const CATS = JSON.stringify(CATEGORIES)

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

const dataDir = resolve(os.tmpdir(), `yahpos-lab-050-${Date.now()}`)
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

let client
try {
  console.log(`\n=== lab local PostgreSQL 18 · puerto ${port} ===`)
  await pg.initialise()
  await pg.start()
  client = pg.getPgClient()
  await client.connect()

  console.log('\n== 0. baseline con forma Supabase + seed ==')
  await run(client, baseline, 'baseline 050 (roles, auth.uid, stores, default privileges)')
  await run(client, seed, 'seed (1 tienda para la FK)')

  console.log('\n== 1. aplicar 050 (post-condiciones incluidas) ==')
  await run(client, mig050, '050 cookie_consents')

  const shape = await one(
    client,
    `select c.relrowsecurity, c.relforcerowsecurity
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'cookie_consents'`
  )
  check('tabla cookie_consents con RLS', shape?.relrowsecurity === true)
  check('RLS FORZADA (owner tampoco escapa)', shape?.relforcerowsecurity === true)

  const policies = await one(
    client,
    `select count(*)::int as n from pg_policies where schemaname='public' and tablename='cookie_consents'`
  )
  check('sin policies (fail-closed)', policies.n === 0, `policies=${policies.n}`)

  const grants = await one(
    client,
    `select
       has_table_privilege('anon','public.cookie_consents','select') as anon_s,
       has_table_privilege('anon','public.cookie_consents','insert') as anon_i,
       has_table_privilege('anon','public.cookie_consents','update') as anon_u,
       has_table_privilege('anon','public.cookie_consents','delete') as anon_d,
       has_table_privilege('authenticated','public.cookie_consents','select') as auth_s,
       has_table_privilege('authenticated','public.cookie_consents','insert') as auth_i,
       has_table_privilege('authenticated','public.cookie_consents','update') as auth_u,
       has_table_privilege('authenticated','public.cookie_consents','delete') as auth_d,
       has_table_privilege('service_role','public.cookie_consents','select') as svc_s,
       has_table_privilege('service_role','public.cookie_consents','insert') as svc_i,
       has_table_privilege('service_role','public.cookie_consents','update') as svc_u,
       has_table_privilege('service_role','public.cookie_consents','delete') as svc_d`
  )
  check('anon sin privilegios', !grants.anon_s && !grants.anon_i && !grants.anon_u && !grants.anon_d)
  check('authenticated sin privilegios', !grants.auth_s && !grants.auth_i && !grants.auth_u && !grants.auth_d)
  check('service_role SELECT/INSERT/DELETE', grants.svc_s && grants.svc_i && grants.svc_d)
  check('service_role SIN UPDATE (append-only)', grants.svc_u === false)

  const idx = await one(
    client,
    `select count(*)::int as n from pg_indexes
      where schemaname='public' and tablename='cookie_consents'
        and indexname in ('cookie_consents_accepted_at_idx','cookie_consents_store_accepted_at_idx')`
  )
  check('índices de retención/consulta presentes', idx.n === 2, `idx=${idx.n}`)

  const cols = await one(
    client,
    `select array_agg(column_name::text order by ordinal_position) as cols
       from information_schema.columns
      where table_schema='public' and table_name='cookie_consents'`
  )
  const expected = ['id', 'store_id', 'domain', 'consent_version', 'categories', 'accepted_at', 'ip_hash', 'user_agent_hash']
  check('columnas exactas (no hay columna ip/ua en claro)',
    JSON.stringify(cols.cols) === JSON.stringify(expected), JSON.stringify(cols.cols))

  const trg = await one(
    client,
    `select count(*)::int as n from pg_trigger
      where tgrelid='public.cookie_consents'::regclass
        and tgname='cookie_consents_validate_categories' and not tgisinternal`
  )
  check('trigger de validación de categories', trg.n === 1)

  console.log('\n== 2. escritura válida como service_role ==')
  const inserted = await asRole(client, 'service_role',
    `insert into public.cookie_consents
       (store_id, domain, consent_version, categories, ip_hash, user_agent_hash)
     values ($1,'tienda.yahpos.cl','2026-12-01',$2,$3,$4)
     returning id, accepted_at, store_id, domain`,
    [STORE1, CATS, HASH('a'), HASH('b')]
  )
  const row = inserted.rows[0]
  check('insert válido devuelve uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.id), row.id)
  check('accepted_at lo pone la base', row.accepted_at instanceof Date, String(row.accepted_at))
  check('store_id/domain guardados', row.store_id === STORE1 && row.domain === 'tienda.yahpos.cl')

  const consentNullStore = await asRole(client, 'service_role',
    `insert into public.cookie_consents
       (store_id, domain, consent_version, categories, ip_hash, user_agent_hash)
     values (null,'app.yahpos.cl','2026-12-01',$1,$2,$3) returning id`,
    [CATS, HASH('c'), HASH('d')]
  )
  check('store_id NULL permitido (host raíz)', consentNullStore.rows[0].id !== undefined)

  console.log('\n== 3. la IP/UA en claro son imposibles (constraints) ==')
  const rawIp = await asRoleError(client, 'service_role',
    `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
     values ('tienda.yahpos.cl','2026-12-01',$1,$2,$3)`,
    [CATS, IP, HASH('b')]
  )
  check('ip en claro rechazada por CHECK (23514)', rawIp?.code === '23514', rawIp?.code ?? 'sin error')
  const rawUa = await asRoleError(client, 'service_role',
    `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
     values ('tienda.yahpos.cl','2026-12-01',$1,$2,$3)`,
    [CATS, HASH('a'), UA]
  )
  check('user-agent en claro rechazado por CHECK (23514)', rawUa?.code === '23514', rawUa?.code ?? 'sin error')
  const shortHash = await asRoleError(client, 'service_role',
    `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
     values ('tienda.yahpos.cl','2026-12-01',$1,$2,$3)`,
    [CATS, 'deadbeef', HASH('b')]
  )
  check('hash truncado rechazado (23514)', shortHash?.code === '23514', shortHash?.code ?? 'sin error')

  console.log('\n== 4. domain y consent_version (CHECK) ==')
  const badDomains = ['Tienda.YAHPOS.cl', 'tienda.yahpos.cl:3000', 'evil.com/path', 'a b.com', '..', '']
  for (const domain of badDomains) {
    const err = await asRoleError(client, 'service_role',
      `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
       values ($1,'2026-12-01',$2,$3,$4)`,
      [domain, CATS, HASH('a'), HASH('b')]
    )
    check(`domain inválido rechazado: ${JSON.stringify(domain)}`, err?.code === '23514', err?.code ?? 'sin error')
  }
  const badVersion = await asRoleError(client, 'service_role',
    `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
     values ('tienda.yahpos.cl','x' || repeat('y', 40),$1,$2,$3)`,
    [CATS, HASH('a'), HASH('b')]
  )
  check('consent_version > 32 chars rechazada (23514)', badVersion?.code === '23514', badVersion?.code ?? 'sin error')

  console.log('\n== 5. categories validado por trigger (22023) ==')
  const badCategories = [
    ['falta marketing', JSON.stringify({ necessary: true, preferences: true, analytics: false })],
    ['falta necessary', JSON.stringify({ preferences: true, analytics: false, marketing: false })],
    ['necessary=false', JSON.stringify({ necessary: false, preferences: false, analytics: false, marketing: false })],
    ['clave desconocida', JSON.stringify({ necessary: true, preferences: false, analytics: false, marketing: false, ads: true })],
    ['valor no booleano', JSON.stringify({ necessary: true, preferences: 'si', analytics: false, marketing: false })],
    ['array en vez de objeto', '[]'],
    ['objeto anidado', JSON.stringify({ necessary: true, preferences: false, analytics: false, marketing: { on: true } })],
  ]
  for (const [label, cats] of badCategories) {
    const err = await asRoleError(client, 'service_role',
      `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
       values ('tienda.yahpos.cl','2026-12-01',$1,$2,$3)`,
      [cats, HASH('a'), HASH('b')]
    )
    check(`categories inválido: ${label}`, err?.code === '22023', err?.code ?? 'sin error')
  }

  console.log('\n== 6. negativos por rol (42501) ==')
  const anonRead = await asRoleError(client, 'anon', `select count(*) from public.cookie_consents`)
  check('anon SELECT -> 42501', anonRead?.code === '42501', anonRead?.code ?? 'sin error')
  const anonWrite = await asRoleError(client, 'anon',
    `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
     values ('tienda.yahpos.cl','2026-12-01',$1,$2,$3)`,
    [CATS, HASH('a'), HASH('b')]
  )
  check('anon INSERT -> 42501', anonWrite?.code === '42501', anonWrite?.code ?? 'sin error')
  const authRead = await asRoleError(client, 'authenticated', `select count(*) from public.cookie_consents`)
  check('authenticated SELECT -> 42501', authRead?.code === '42501', authRead?.code ?? 'sin error')
  const authWrite = await asRoleError(client, 'authenticated',
    `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
     values ('tienda.yahpos.cl','2026-12-01',$1,$2,$3)`,
    [CATS, HASH('a'), HASH('b')]
  )
  check('authenticated INSERT -> 42501', authWrite?.code === '42501', authWrite?.code ?? 'sin error')
  const svcUpdate = await asRoleError(client, 'service_role',
    `update public.cookie_consents set domain = 'otro.cl' where id = $1`, [row.id]
  )
  check('service_role UPDATE -> 42501 (append-only)', svcUpdate?.code === '42501', svcUpdate?.code ?? 'sin error')

  console.log('\n== 7. retención / borrado por política ==')
  const purgePriv = await one(
    client,
    `select has_function_privilege('service_role','public.purge_expired_cookie_consents(integer)','execute') as svc,
            has_function_privilege('anon','public.purge_expired_cookie_consents(integer)','execute') as anon,
            has_function_privilege('authenticated','public.purge_expired_cookie_consents(integer)','execute') as auth,
            p.prosecdef
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname='public' and p.proname='purge_expired_cookie_consents'`
  )
  check('purge es SECURITY DEFINER', purgePriv?.prosecdef === true)
  check('purge: service_role EXECUTE', purgePriv?.svc === true)
  check('purge: anon/authenticated sin EXECUTE', purgePriv?.anon === false && purgePriv?.auth === false)

  const oldRow = await asRole(client, 'service_role',
    `insert into public.cookie_consents
       (domain, consent_version, categories, accepted_at, ip_hash, user_agent_hash)
     values ('viejo.yahpos.cl','2025-01-01',$1, now() - interval '800 days', $2, $3)
     returning id`,
    [CATS, HASH('e'), HASH('f')]
  )
  const purge1 = await asRole(client, 'service_role',
    `select public.purge_expired_cookie_consents(730) as deleted`
  )
  check('purge(730) borra 1 viejo y devuelve la cuenta', purge1.rows[0].deleted === 1, `deleted=${purge1.rows[0].deleted}`)
  const oldGone = await one(client, `select count(*)::int as n from public.cookie_consents where id = $1`, [oldRow.rows[0].id])
  check('el registro fuera de retención ya no existe', oldGone.n === 0)
  const freshKept = await one(client, `select count(*)::int as n from public.cookie_consents where id = $1`, [row.id])
  check('el registro vigente se conserva', freshKept.n === 1)

  const floor = await asRoleError(client, 'service_role', `select public.purge_expired_cookie_consents(1)`)
  check('retención < 30 días rechazada (22023)', floor?.code === '22023', floor?.code ?? 'sin error')
  const nullDays = await asRoleError(client, 'service_role', `select public.purge_expired_cookie_consents(null)`)
  check('retención NULL rechazada (22023)', nullDays?.code === '22023', nullDays?.code ?? 'sin error')
  const anonPurge = await asRoleError(client, 'anon', `select public.purge_expired_cookie_consents(730)`)
  check('anon no puede purgar (42501)', anonPurge?.code === '42501', anonPurge?.code ?? 'sin error')
  const authPurge = await asRoleError(client, 'authenticated', `select public.purge_expired_cookie_consents(730)`)
  check('authenticated no puede purgar (42501)', authPurge?.code === '42501', authPurge?.code ?? 'sin error')

  console.log('\n== 8. rollback 050 ==')
  await run(client, down050, 'rollback 050')
  const downTable = await one(client, `select to_regclass('public.cookie_consents') as t,
      to_regprocedure('public.purge_expired_cookie_consents(integer)') as f`)
  check('rollback: tabla eliminada', downTable.t === null)
  check('rollback: función eliminada', downTable.f === null)
  await asRole(client, 'service_role', `select 1`)

  console.log('\n== 9. re-aplicar 050 (idempotencia) ==')
  await run(client, mig050, '050 de nuevo')
  const up = await one(
    client,
    `select c.relrowsecurity as rls,
            has_table_privilege('anon','public.cookie_consents','select') as anon_s,
            has_table_privilege('service_role','public.cookie_consents','insert') as svc_i,
            to_regprocedure('public.purge_expired_cookie_consents(integer)') is not null as fn
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname='public' and c.relname='cookie_consents'`
  )
  check('re-aplicar: RLS de vuelta y grants correctos', up?.rls === true && up?.anon_s === false && up?.svc_i === true && up?.fn === true)
  await asRole(client, 'service_role',
    `insert into public.cookie_consents (domain, consent_version, categories, ip_hash, user_agent_hash)
     values ('tienda.yahpos.cl','2026-12-01',$1,$2,$3)`,
    [CATS, HASH('a'), HASH('b')]
  )
  const afterReapply = await one(client, `select count(*)::int as n from public.cookie_consents`)
  check('re-aplicar: vuelve a aceptar escrituras', afterReapply.n === 1, `filas=${afterReapply.n}`)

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
