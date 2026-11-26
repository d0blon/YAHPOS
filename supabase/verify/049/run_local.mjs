#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `049_store_supervisor_pin_lockout.sql` sobre el estado post-048.
 *
 * Qué valida (sin tocar producción):
 *   1. 043 (con hotfix t_2f0116c2) + 048 + 049 se aplican sobre una base con
 *      forma Supabase (roles anon/authenticated/service_role, auth.uid(),
 *      pgcrypto en schema extensions) y las post-condiciones de 049 pasan.
 *   2. PIN correcto -> true; PIN incorrecto -> false.
 *   3. 5 fallos en la ventana de 15 min -> lockout: el 6º intento (incluso con
 *      el PIN correcto) lanza PT429, sin filtrar si el PIN existe.
 *   4. Expiración del lockout: cumplido el plazo, el PIN correcto vuelve a
 *      validar y resetea el contador.
 *   5. Expiración de la ventana: fallos viejos (> 15 min) no cuentan para el
 *      umbral.
 *   6. Backoff: el 2º lockout consecutivo dura 30 min; con lockout_count alto
 *      el tope es 24 h. El decay de 24 h sin intentos resetea el escalamiento.
 *   7. Auditoría en `security_audit_log` (quién/cuántos/lockout) sin PIN.
 *   8. Negativos: `customer` -> 42501; `anon` sin EXECUTE; `authenticated` sin
 *      acceso directo a la tabla de intentos.
 *   9. Rollback 049 -> RPC sin lockout y tabla eliminada; re-aplicar 049 es
 *      idempotente.
 *  10. Concurrencia: 8 intentos simultáneos no superan el umbral (row lock).
 *
 * Uso:
 *   node supabase/verify/049/run_local.mjs
 *
 * Requiere `embedded-postgres` (ya en node_modules del repo). Base efímera:
 * se borra al terminar.
 */
import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const read = (...p) => readFileSync(resolve(...p), 'utf8')

const baseline047 = read(repo, 'supabase/verify/047/00_baseline.sql')
const mig043 = read(repo, 'supabase/migrations/043_rls_role_scoped_policies.sql')
const mig048 = read(repo, 'supabase/migrations/048_stores_supervisor_pin_hash.sql')
const mig049 = read(repo, 'supabase/migrations/049_store_supervisor_pin_lockout.sql')
const down049 = read(repo, 'supabase/rollbacks/049_store_supervisor_pin_lockout.down.sql')

const STORE1 = '11111111-0000-4000-8000-000000000001'
const STORE2 = '11111111-0000-4000-8000-000000000002'
const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001'
const CASHIER = 'aaaaaaaa-0000-4000-8000-000000000002'
const CUSTOMER = 'aaaaaaaa-0000-4000-8000-000000000003'
const MANAGER2 = 'aaaaaaaa-0000-4000-8000-000000000004'
const PIN = '1234'
const WRONG = '0000'

// Baseline 047 (forma viva) + pgcrypto en `extensions` como Supabase.
let baseline = baseline047.replace(
  'create extension if not exists pgcrypto;',
  'create schema if not exists extensions;\ncreate extension if not exists pgcrypto with schema extensions;'
)

// Tablas/columnas que 043/048 tocan y el baseline 047 no trae (mismo shim que
// supabase/verify/043_048/run_local.mjs) + `security_audit_log` de 035, que es
// el destino de la auditoría de 049.
baseline += `
create table if not exists public.user_stores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid, store_id uuid,
  role text default 'customer',
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid, status text default 'active',
  current_period_end timestamptz
);
alter table public.orders add column if not exists user_id text;
alter table public.orders add column if not exists metadata jsonb default '{}'::jsonb;
alter table public.order_items add column if not exists order_id bigint;

-- 035_audit_triggers.sql (sólo la tabla; el trigger no hace falta acá).
CREATE TABLE IF NOT EXISTS public.security_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor uuid,
  actor_email text,
  table_name text NOT NULL,
  operation text NOT NULL,
  record_id text,
  store_id uuid,
  changed_columns text[] NOT NULL,
  old_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  new_values jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.security_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_log FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_audit_log FROM anon, authenticated;
GRANT SELECT, INSERT ON public.security_audit_log TO service_role;
`

const seed = `
insert into public.stores (id, name, slug, tier, config) values
  ('${STORE1}', 'Lab Austral', 'lab-austral', 'basico',
   '{"supervisorPin":"${PIN}","sii":{"modelo":"boleta"}}'::jsonb),
  ('${STORE2}', 'Lab Sin Pin', 'lab-sin-pin', 'basico', '{}'::jsonb);
insert into public.profiles (id, store_id, role, email) values
  ('${OWNER}',    '${STORE1}', 'owner',    'owner@lab.test'),
  ('${CASHIER}',  '${STORE1}', 'cashier',  'cashier@lab.test'),
  ('${CUSTOMER}', '${STORE1}', 'customer', 'customer@lab.test'),
  ('${MANAGER2}', '${STORE2}', 'manager',  'manager2@lab.test');
insert into public.user_stores (user_id, store_id, role, is_active) values
  ('${OWNER}',    '${STORE1}', 'owner',    true),
  ('${CASHIER}',  '${STORE1}', 'cashier',  true),
  ('${CUSTOMER}', '${STORE1}', 'customer', true),
  ('${MANAGER2}', '${STORE2}', 'manager',  true);
`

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

/** Ejecuta SQL como un usuario de sesión `authenticated` (JWT simulado). */
async function asUser(client, userId, sql, params) {
  await client.query('reset role')
  await client.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId])
  await client.query('set role authenticated')
  try {
    return await client.query(sql, params)
  } finally {
    await client.query('reset role')
  }
}

/** Espera un error con SQLSTATE concreto y devuelve el error. */
async function asUserError(client, userId, sql, params) {
  try {
    await asUser(client, userId, sql, params)
    return null
  } catch (e) {
    return e
  }
}

async function asRoleError(client, role, userId, sql, params) {
  await client.query('reset role')
  await client.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? ''])
  await client.query(`set role ${role}`)
  try {
    await client.query(sql, params)
    return null
  } catch (e) {
    return e
  } finally {
    await client.query('reset role')
  }
}

async function counter(client) {
  return one(
    client,
    `select failed_count, lockout_count, locked_until, window_started_at, last_attempt_at,
            (locked_until is not null and locked_until > now()) as locked
       from public.store_supervisor_pin_attempts
      where store_id = $1 and user_id = $2`,
    [STORE1, CASHIER]
  )
}

async function verifyAs(client, userId, pin) {
  const r = await asUser(client, userId, 'select public.verify_store_supervisor_pin($1) as ok', [pin])
  return r.rows[0].ok
}

async function hardReset(client) {
  await client.query('reset role')
  await client.query('delete from public.store_supervisor_pin_attempts')
}

const dataDir = resolve(os.tmpdir(), `yahpos-lab-049-${Date.now()}`)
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
  await run(client, baseline, 'baseline 047 + shims (user_stores, audit log)')
  await run(client, seed, 'seed (2 tiendas, owner/cashier/customer/manager)')

  console.log('\n== 1. migraciones 043 + 048 + 049 ==')
  await run(client, mig043, '043 (RLS por rol, con hotfix)')
  await run(client, mig048, '048 (PIN hasheado + RPCs)')
  await run(client, mig049, '049 (lockout) — post-condiciones fail-closed')

  const tbl = await one(client, `select c.relrowsecurity,
      has_table_privilege('authenticated','public.store_supervisor_pin_attempts','select') as auth_select,
      has_table_privilege('anon','public.store_supervisor_pin_attempts','select') as anon_select,
      has_table_privilege('service_role','public.store_supervisor_pin_attempts','select') as svc_select
     from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='store_supervisor_pin_attempts'`)
  check('tabla de intentos existe con RLS', tbl?.relrowsecurity === true)
  check('authenticated sin SELECT directo', tbl?.auth_select === false)
  check('anon sin SELECT directo', tbl?.anon_select === false)
  check('service_role puede leer (ops)', tbl?.svc_select === true)

  const fn = await one(client, `select p.prosecdef,
      has_function_privilege('authenticated','public.verify_store_supervisor_pin(text)','execute') as auth_exec,
      has_function_privilege('anon','public.verify_store_supervisor_pin(text)','execute') as anon_exec,
      position('store_supervisor_pin_attempts' in pg_get_functiondef(p.oid)) > 0 as has_lockout,
      position('PT429' in pg_get_functiondef(p.oid)) > 0 as has_429
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='verify_store_supervisor_pin'`)
  check('RPC es SECURITY DEFINER', fn?.prosecdef === true)
  check('authenticated puede ejecutar la RPC', fn?.auth_exec === true)
  check('anon NO puede ejecutar la RPC', fn?.anon_exec === false)
  check('la RPC quedó con lockout (tabla + PT429)', fn?.has_lockout === true && fn?.has_429 === true)

  const pinCol = await one(client, `select count(*)::int as n from information_schema.columns
     where table_schema='public' and table_name='store_supervisor_pin_attempts'
       and (column_name ilike '%pin%' or column_name ilike '%hash%')`)
  check('la tabla de intentos no guarda PIN/hash', pinCol.n === 0)

  console.log('\n== 2. comportamiento básico (cashier) ==')
  check('PIN correcto -> true', (await verifyAs(client, CASHIER, PIN)) === true)
  check('PIN incorrecto -> false', (await verifyAs(client, CASHIER, WRONG)) === false)
  let c = await counter(client)
  check('fallo registrado (failed_count=1)', c?.failed_count === 1, `failed_count=${c?.failed_count}`)

  console.log('\n== 3. lockout a los 5 fallos (ventana 15 min) ==')
  await hardReset(client)
  const results = []
  for (let i = 1; i <= 5; i++) results.push(await verifyAs(client, CASHIER, WRONG))
  check('5 fallos devuelven false (sin error hasta el umbral)',
    results.every((r) => r === false), JSON.stringify(results))
  c = await counter(client)
  check('5º fallo activa lockout', c?.locked === true, `locked_until=${c?.locked_until?.toISOString?.() ?? c?.locked_until}`)
  check('lockout_count=1 y contador reiniciado', c?.lockout_count === 1 && c?.failed_count === 0,
    `lockout_count=${c?.lockout_count} failed=${c?.failed_count}`)

  const lockedErr = await asUserError(client, CASHIER, 'select public.verify_store_supervisor_pin($1) as ok', [PIN])
  check('PIN correcto durante el lockout -> PT429 (no hay bypass)', lockedErr?.code === 'PT429', lockedErr?.code ?? 'sin error')
  check('PT429 trae detalle de reintento', /reintentar en \d+ segundos/.test(lockedErr?.detail ?? ''), lockedErr?.detail ?? '—')
  const stillLocked = await counter(client)
  check('el intento bloqueado no altera el contador', stillLocked?.lockout_count === 1 && stillLocked?.locked === true)

  console.log('\n== 4. expiración del lockout ==')
  await client.query(
    `update public.store_supervisor_pin_attempts set locked_until = now() - interval '1 second'
      where store_id=$1 and user_id=$2`, [STORE1, CASHIER])
  check('cumplido el lockout, el PIN correcto valida', (await verifyAs(client, CASHIER, PIN)) === true)
  c = await counter(client)
  check('el éxito borra la fila del contador', c === undefined, c ? JSON.stringify(c) : 'fila eliminada')

  console.log('\n== 5. expiración de la ventana (15 min) ==')
  await hardReset(client)
  for (let i = 0; i < 3; i++) await verifyAs(client, CASHIER, WRONG)
  c = await counter(client)
  check('3 fallos acumulados en la ventana', c?.failed_count === 3)
  await client.query(
    `update public.store_supervisor_pin_attempts
        set window_started_at = now() - interval '20 minutes',
            last_attempt_at   = now() - interval '20 minutes'
      where store_id=$1 and user_id=$2`, [STORE1, CASHIER])
  for (let i = 0; i < 3; i++) await verifyAs(client, CASHIER, WRONG)
  c = await counter(client)
  check('fallos viejos no cuentan: 3 nuevos siguen sin lockout',
    c?.failed_count === 3 && c?.locked !== true, `failed_count=${c?.failed_count} locked=${c?.locked}`)

  console.log('\n== 6. backoff: 2º lockout = 30 min; tope 24 h; decay ==')
  await hardReset(client)
  for (let i = 0; i < 5; i++) await verifyAs(client, CASHIER, WRONG)
  await client.query(
    `update public.store_supervisor_pin_attempts set locked_until = now() - interval '1 second'
      where store_id=$1 and user_id=$2`, [STORE1, CASHIER])
  for (let i = 0; i < 5; i++) await verifyAs(client, CASHIER, WRONG)
  let secondsLeft = await one(client,
    `select extract(epoch from (locked_until - now()))::numeric as s, lockout_count
       from public.store_supervisor_pin_attempts where store_id=$1 and user_id=$2`,
    [STORE1, CASHIER])
  check('2º lockout dura ~30 min (backoff x2)',
    Number(secondsLeft.s) > 29 * 60 && Number(secondsLeft.s) <= 30 * 60 && secondsLeft.lockout_count === 2,
    `${Math.round(Number(secondsLeft.s) / 60)} min, lockout_count=${secondsLeft.lockout_count}`)

  await client.query(
    `update public.store_supervisor_pin_attempts
        set locked_until = now() - interval '1 second', lockout_count = 10
      where store_id=$1 and user_id=$2`, [STORE1, CASHIER])
  for (let i = 0; i < 5; i++) await verifyAs(client, CASHIER, WRONG)
  secondsLeft = await one(client,
    `select extract(epoch from (locked_until - now()))::numeric as s
       from public.store_supervisor_pin_attempts where store_id=$1 and user_id=$2`,
    [STORE1, CASHIER])
  check('tope de backoff = 24 h', Number(secondsLeft.s) > 23 * 3600 && Number(secondsLeft.s) <= 24 * 3600,
    `${Math.round(Number(secondsLeft.s) / 3600)} h`)

  await client.query(
    `update public.store_supervisor_pin_attempts
        set locked_until = null, lockout_count = 10, failed_count = 4,
            window_started_at = now() - interval '25 hours',
            last_attempt_at   = now() - interval '25 hours'
      where store_id=$1 and user_id=$2`, [STORE1, CASHIER])
  await verifyAs(client, CASHIER, WRONG)
  c = await counter(client)
  check('decay 24 h sin intentos resetea escalamiento',
    c?.lockout_count === 0 && c?.failed_count === 1, `lockout_count=${c?.lockout_count} failed=${c?.failed_count}`)

  console.log('\n== 7. auditoría sin PIN ==')
  const audit = await one(client,
    `select count(*)::int as n,
            count(*) filter (where operation = 'pin_lockout')::int as lockouts
       from public.security_audit_log where table_name = 'store_supervisor_pin_attempts'`)
  check('se auditaron los fallos', audit.n > 0, `${audit.n} filas`)
  check('se auditó el lockout', audit.lockouts > 0, `${audit.lockouts} lockouts`)
  const leak = await one(client,
    `select count(*)::int as n from public.security_audit_log
      where table_name = 'store_supervisor_pin_attempts'
        and (old_values::text like '%${PIN}%' or new_values::text like '%${PIN}%'
             or old_values::text like '%${WRONG}%' or new_values::text like '%${WRONG}%'
             or old_values::text like '%p_pin%' or new_values::text like '%p_pin%')`)
  check('la auditoría no contiene el PIN ni el campo p_pin', leak.n === 0, `${leak.n} filas con fuga`)

  console.log('\n== 8. negativos por rol y acceso directo ==')
  const customerErr = await asUserError(client, CUSTOMER, 'select public.verify_store_supervisor_pin($1)', [PIN])
  check('customer -> 42501 prohibido', customerErr?.code === '42501', customerErr?.code ?? 'sin error')

  check('manager de tienda sin PIN -> false (no hay que adivinar)',
    (await verifyAs(client, MANAGER2, PIN)) === false)

  const directErr = await asUserError(client, CASHIER, 'select count(*) from public.store_supervisor_pin_attempts')
  check('cashier no puede leer la tabla de intentos (42501)', directErr?.code === '42501', directErr?.code ?? 'sin error')

  const anonErr = await asRoleError(client, 'anon', OWNER, 'select public.verify_store_supervisor_pin($1)', [PIN])
  check('anon no puede ejecutar la RPC (42501)', anonErr?.code === '42501', anonErr?.code ?? 'sin error')

  console.log('\n== 9. concurrencia: 8 intentos simultáneos ==')
  await hardReset(client)
  const extra = await Promise.all(Array.from({ length: 8 }, async () => {
    const c2 = pg.getPgClient()
    await c2.connect()
    return c2
  }))
  const outcomes = await Promise.all(extra.map(async (c2) => {
    await c2.query(`select set_config('request.jwt.claim.sub', $1, false)`, [CASHIER])
    await c2.query('set role authenticated')
    try {
      const r = await c2.query('select public.verify_store_supervisor_pin($1) as ok', [WRONG])
      return r.rows[0].ok === false ? 'false' : 'otro'
    } catch (e) {
      return e.code
    } finally {
      await c2.end()
    }
  }))
  const nFalse = outcomes.filter((o) => o === 'false').length
  const n429 = outcomes.filter((o) => o === 'PT429').length
  c = await counter(client)
  check('ningún intento concurrente se pierde ni salta el umbral',
    nFalse + n429 === 8 && nFalse <= 5 && c?.locked === true,
    `false=${nFalse} PT429=${n429} locked=${c?.locked}`)

  console.log('\n== 10. rollback 049 ==')
  await hardReset(client)
  await run(client, down049, 'rollback 049')
  const tblDown = await one(client, `select to_regclass('public.store_supervisor_pin_attempts') as t`)
  check('rollback: tabla eliminada', tblDown.t === null)
  const fnDown = await one(client, `select position('store_supervisor_pin_attempts' in pg_get_functiondef(p.oid)) as pos
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='verify_store_supervisor_pin'`)
  check('rollback: RPC sin lockout', (fnDown?.pos ?? 0) === 0, `pos=${fnDown?.pos}`)
  check('rollback: PIN correcto sigue validando', (await verifyAs(client, CASHIER, PIN)) === true)
  check('rollback: PIN incorrecto sigue devolviendo false', (await verifyAs(client, CASHIER, WRONG)) === false)
  let noLock = true
  for (let i = 0; i < 6; i++) {
    const e = await asUserError(client, CASHIER, 'select public.verify_store_supervisor_pin($1)', [WRONG])
    if (e) noLock = false
  }
  check('rollback: 6 fallos ya no bloquean (estado 048)', noLock)

  console.log('\n== 11. re-aplicar 049 (idempotencia) ==')
  await run(client, mig049, '049 de nuevo')
  const fnUp = await one(client, `select position('PT429' in pg_get_functiondef(p.oid)) > 0 as has_429,
      has_table_privilege('authenticated','public.store_supervisor_pin_attempts','select') as auth_select
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='verify_store_supervisor_pin'`)
  check('re-aplicar: lockout de vuelta y grants siguen revocados',
    fnUp?.has_429 === true && fnUp?.auth_select === false)
  await hardReset(client)
  for (let i = 0; i < 5; i++) await verifyAs(client, CASHIER, WRONG)
  const relock = await asUserError(client, CASHIER, 'select public.verify_store_supervisor_pin($1)', [PIN])
  check('re-aplicar: lockout funciona de nuevo', relock?.code === 'PT429', relock?.code ?? 'sin error')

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
