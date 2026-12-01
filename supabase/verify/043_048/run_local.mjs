#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) del
 * bundle APPLY_043_048_sql_editor.sql y del rollback de 048.
 *
 * Qué valida (sin tocar producción):
 *   1. El bundle completo corre en una base con forma Supabase (roles anon/
 *      authenticated/service_role, auth.uid(), pgcrypto en schema extensions).
 *   2. 043 + 048 quedan registradas en supabase_migrations.schema_migrations.
 *   3. 048: columna supervisor_pin_hash, backfill bcrypt desde config y limpieza
 *      de config->>'supervisorPin', trigger que prohíbe re-introducirlo, RPCs y
 *      column grants (authenticated NO puede leer el hash).
 *   4. El rollback 048 deja el estado pre-048 (RPCs/trigger fuera, grants de
 *      tabla restaurados) SIN perder los hashes.
 *   5. Re-aplicar 048 es idempotente y conserva los hashes.
 *
 * Uso:
 *   node supabase/verify/043_048/run_local.mjs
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

const bundle = read(here, 'APPLY_043_048_sql_editor.sql')
const rollback048 = read(repo, 'supabase/rollbacks/048_stores_supervisor_pin_hash.down.sql')
const mig048 = read(repo, 'supabase/migrations/048_stores_supervisor_pin_hash.sql')

const STORE = 'aaaaaaaa-0000-4000-8000-000000000001'
const OWNER = 'bbbbbbbb-0000-4000-8000-000000000001'
const CUSTOMER = 'cccccccc-0000-4000-8000-000000000001'

// Baseline 047 (forma viva) + pgcrypto en `extensions` como Supabase.
let baseline = read(repo, 'supabase/verify/047/00_baseline.sql').replace(
  'create extension if not exists pgcrypto;',
  'create schema if not exists extensions;\ncreate extension if not exists pgcrypto with schema extensions;'
)
baseline += `
-- Lab t_2f0116c2: tablas/columnas que 043 y 048 tocan y el baseline 047 no trae.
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
`

const seed = `
insert into public.stores (id, name, slug, tier, config)
values ('${STORE}', 'Lab Austral', 'lab-austral', 'basico',
        '{"supervisorPin":"1234","sii":{"modelo":"boleta"},"loyalty":{"enabled":true}}'::jsonb);
insert into public.profiles (id, store_id, role, email) values
  ('${OWNER}',    '${STORE}', 'owner',    'owner@lab.test'),
  ('${CUSTOMER}', '${STORE}', 'customer', 'customer@lab.test');
insert into public.user_stores (user_id, store_id, role, is_active) values
  ('${OWNER}',    '${STORE}', 'owner',    true),
  ('${CUSTOMER}', '${STORE}', 'customer', true);
`

let failures = 0
let currentSql = ''
async function run(sql, label) {
  currentSql = sql
  console.log(`   → ${label}`)
  return client.query(sql)
}
function check(name, cond, detail = '') {
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`)
}
async function one(client, sql) {
  const r = await client.query(sql)
  return r.rows[0]
}

const dataDir = resolve(os.tmpdir(), `yahpos-lab-043048-${Date.now()}`)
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

  console.log('\n== 0. baseline con forma Supabase ==')
  await run(baseline, 'baseline 047 + extensiones del lab')
  await run(seed, 'seed')

  console.log('\n== 1. bundle APPLY_043_048_sql_editor.sql ==')
  await run(bundle, 'bundle 043+048+tracking')
  const tracked = await one(client, `select count(*)::int as n from supabase_migrations.schema_migrations where version in ('043','048')`)
  check('schema_migrations registra 043 y 048', tracked.n === 2, `${tracked.n}/2`)

  const col = await one(client, `select count(*)::int as n from information_schema.columns
     where table_schema='public' and table_name='stores' and column_name='supervisor_pin_hash'`)
  check('stores.supervisor_pin_hash existe', col.n === 1)

  const st = await one(client, `select config, supervisor_pin_hash from public.stores where id='${STORE}'`)
  check('backfill: hash bcrypt no nulo', typeof st.supervisor_pin_hash === 'string' && st.supervisor_pin_hash.startsWith('$2'),
    st.supervisor_pin_hash ? st.supervisor_pin_hash.slice(0, 7) + '…' : 'null')
  check('backfill: supervisorPin eliminado de config', !Object.prototype.hasOwnProperty.call(st.config, 'supervisorPin'))
  check('backfill: resto de config intacto', st.config?.sii?.modelo === 'boleta' && st.config?.loyalty?.enabled === true)

  const rpcs = await one(client, `select count(*)::int as n from pg_proc p
     join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname in
       ('set_store_supervisor_pin','verify_store_supervisor_pin','store_has_supervisor_pin')`)
  check('RPCs de PIN creadas (3)', rpcs.n === 3, `${rpcs.n}/3`)

  const trg = await one(client, `select count(*)::int as n from pg_trigger where tgname='strip_store_supervisor_pin'`)
  check('trigger strip_store_supervisor_pin existe', trg.n === 1)

  const pol = await one(client, `select count(*)::int as n from pg_policies where schemaname='public' and policyname like 'rls043\\_%'`)
  check('policies rls043_* creadas', pol.n > 0, `${pol.n}`)

  const priv = await one(client, `select
      has_table_privilege('authenticated','public.stores','select') as tab,
      has_column_privilege('authenticated','public.stores','config','select') as cfg,
      has_column_privilege('authenticated','public.stores','supervisor_pin_hash','select') as hash`)
  check('authenticated: SIN grant de tabla en stores', priv.tab === false)
  check('authenticated: SÍ puede leer stores.config', priv.cfg === true)
  check('authenticated: NO puede leer supervisor_pin_hash', priv.hash === false)

  await client.query(`update public.stores
     set config = config || '{"supervisorPin":"9999"}'::jsonb
   where id='${STORE}'`)
  const afterTrigger = await one(client, `select config from public.stores where id='${STORE}'`)
  check('trigger: re-introducir supervisorPin en config se descarta',
    !Object.prototype.hasOwnProperty.call(afterTrigger.config, 'supervisorPin'))

  const hashAntes = st.supervisor_pin_hash

  console.log('\n== 2. rollback 048 ==')
  await run(rollback048, 'rollback 048')
  const rpcsDown = await one(client, `select count(*)::int as n from pg_proc p
     join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname in
       ('set_store_supervisor_pin','verify_store_supervisor_pin','store_has_supervisor_pin')`)
  check('rollback: RPCs de PIN eliminadas', rpcsDown.n === 0, `${rpcsDown.n}`)
  const trgDown = await one(client, `select count(*)::int as n from pg_trigger where tgname='strip_store_supervisor_pin'`)
  check('rollback: trigger eliminado', trgDown.n === 0)
  const privDown = await one(client, `select has_table_privilege('authenticated','public.stores','select') as tab`)
  check('rollback: grant de tabla restaurado para authenticated', privDown.tab === true)
  const stDown = await one(client, `select supervisor_pin_hash from public.stores where id='${STORE}'`)
  check('rollback: columna y hash conservados (sin pérdida de PIN)', stDown.supervisor_pin_hash === hashAntes)

  console.log('\n== 3. re-aplicar 048 (idempotencia) ==')
  await run(mig048, '048 de nuevo')
  const rpcsUp = await one(client, `select count(*)::int as n from pg_proc p
     join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname in
       ('set_store_supervisor_pin','verify_store_supervisor_pin','store_has_supervisor_pin')`)
  check('re-aplicar: RPCs de vuelta (3)', rpcsUp.n === 3, `${rpcsUp.n}/3`)
  const stUp = await one(client, `select supervisor_pin_hash from public.stores where id='${STORE}'`)
  check('re-aplicar: hash preservado (el backfill no pisa hashes existentes)', stUp.supervisor_pin_hash === hashAntes)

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
