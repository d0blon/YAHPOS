#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `057_store_floor_plans.sql`, de su rollback y de las políticas RLS.
 *
 * Qué valida (sin tocar el proyecto vivo):
 *   1. Preflight fail-closed: sin helpers de 025/043 la migración aborta y no
 *      deja nada a medias.
 *   2. Estructura: 13 columnas, 7 constraints validadas, FK compuesta
 *      (branch_id, store_id), índices (PK, branch_idx, único parcial,
 *      name_unique), trigger habilitado y RLS ENABLE+FORCE.
 *   3. DEFAULT del layout = plano válido 10x10 m (C-04) y CHECKs del contrato:
 *      sin room, version != 1, published sin published_at, draft con
 *      published_at, nombre vacío, version 0, status inválido, 301 fixtures,
 *      > 1 MiB.
 *   4. FK compuesta: sucursal de otra tienda -> 23503.
 *   5. RLS (spec §4.7): owner A lee y escribe; manager y cashier A leen y NO
 *      escriben (D-02);
 *      customer A no ve; owner B no ve ni escribe en A y sí en B; anon no lee
 *      ni escribe (42501).
 *   6. Trigger: UPDATE sube `version` exactamente en +1 y `updated_at` avanza.
 *   7. Índice único parcial: segundo `published` en la misma sucursal -> 23505;
 *      en otra sucursal se permite.
 *   8. RPC publish_store_floor_plan: publica y desmarca el anterior (<= 1
 *      official), respeta expected_version (P0002), rechaza cashier (42501),
 *      no publica filas de otra tienda (P0002) y anon no puede ejecutarla.
 *   9. Idempotencia: re-aplicar el up completo no falla ni duplica policies.
 *  10. Estructura drift: una tabla pre-existente con otra forma aborta con
 *      mensaje propio y revierte la constraint agregada a branches.
 *  11. Rollback: dropea tabla/funciones/constraint/tracking, es idempotente,
 *      re-aplicable y aborta (2BP01) si hay una vista dependiente (sin CASCADE).
 *
 * Uso: node supabase/verify/057/run_local.mjs
 * Requiere `embedded-postgres` + `pg` (ya en node_modules del repo).
 * Windows: initdb con --encoding=UTF8 --locale=C.
 */
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const read = (...p) => readFileSync(resolve(repo, ...p), 'utf8')

const baseline = read('supabase/verify/057/00_baseline.sql')
const seed = read('supabase/verify/057/10_seed.sql')
const mig = read('supabase/migrations/057_store_floor_plans.sql')
const down = read('supabase/rollbacks/057_store_floor_plans.down.sql')

// Identidades del seed (10_seed.sql)
const STORE_A = 'aaaaaaaa-0000-4000-8000-00000000000a'
const STORE_B = 'bbbbbbbb-0000-4000-8000-00000000000b'
const BRANCH_A1 = 'a1a1a1a1-0000-4000-8000-0000000000a1'
const BRANCH_A2 = 'a2a2a2a2-0000-4000-8000-0000000000a2'
const BRANCH_B1 = 'b1b1b1b1-0000-4000-8000-0000000000b1'
const OWNER_A = '11111111-1111-4111-8111-111111111111'
const MANAGER_A = '66666666-6666-4666-8666-666666666666'
const CASHIER_A = '22222222-2222-4222-8222-222222222222'
const CUSTOMER_A = '33333333-3333-4333-8333-333333333333'
const OWNER_B = '44444444-4444-4444-8444-444444444444'
const DEVELOPER = '55555555-5555-4555-8555-555555555555'

let failures = 0
let checks = 0
function check(name, cond, detail = '') {
  checks++
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -> ${detail}` : ''}`)
}

class Db {
  constructor(client) {
    this.c = client
    this.notices = []
    client.on('notice', (n) => this.notices.push(n.message))
  }
  takeNotices() { const n = this.notices; this.notices = []; return n }
  async q(sql, params) { return this.c.query(sql, params) }
  async one(sql, params) { return (await this.c.query(sql, params)).rows[0] }
  async try(sql, params) {
    this.takeNotices()
    try {
      const r = await this.c.query(sql, params)
      return { err: null, rows: r.rows, rowCount: r.rowCount, notices: this.takeNotices() }
    } catch (e) {
      const notices = this.takeNotices()
      try { await this.c.query('rollback') } catch { /* sesión ya limpia */ }
      return { err: e, rows: [], rowCount: 0, notices }
    }
  }
  async apply(sql, label) {
    const { err, rows, notices } = await this.try(sql)
    if (err) throw new Error(`${label}: ${err.code} ${err.message}`)
    return { rows, notices }
  }
}

const dataDir = resolve(tmpdir(), `yahpos-lab-057-${Date.now()}`)
const port = 55400 + Math.floor(Math.random() * 3000)
const epg = new EmbeddedPostgres({
  databaseDir: dataDir,
  port,
  user: 'postgres',
  password: 'postgres',
  persistent: false,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: (m) => { if (/\b(FATAL|PANIC)\b/.test(m)) console.error('[pg]', m) },
  onError: (e) => console.error('[pg:err]', e),
})

const conn = (database) => ({ host: 'localhost', port, user: 'postgres', password: 'postgres', database })
async function openDb(database) {
  const c = new pg.Client(conn(database))
  await c.connect()
  return new Db(c)
}
function withTimeout(p, ms, label) {
  return Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timeout`)), ms))])
    .catch((e) => console.error('[cleanup]', e.message))
}

const dbs = []
async function fresh(root, name) {
  await root.q(`drop database if exists ${name}`)
  await root.q(`create database ${name}`)
  const db = await openDb(name)
  dbs.push(db)
  await db.apply(baseline, `${name}: baseline`)
  await db.apply(seed, `${name}: seed`)
  return db
}

/** Ejecuta fn con `set role <role>` y el claim `sub` (auth.uid()) seteado. */
async function asRole(db, role, sub, fn) {
  await db.q(`select set_config('request.jwt.claim.sub', $1, false)`, [sub ?? ''])
  await db.q(`set role ${role}`)
  try {
    return await fn()
  } finally {
    await db.q('reset role')
    await db.q(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}

const asUser = (db, userId, fn) => asRole(db, 'authenticated', userId, fn)
const count = async (db, sql, params) => (await db.one(sql, params)).n

try {
  console.log(`\n=== lab PostgreSQL 18 · puerto ${port} · data ${dataDir} ===`)
  await epg.initialise()
  await epg.start()
  const root = await openDb('postgres')
  dbs.push(root)

  // =========================================================== A. preflight
  console.log('\n== A. Preflight fail-closed ==')
  {
    const db = await fresh(root, 'lab_pre')
    await db.apply('drop function public.has_store_role(text[])', 'quitar has_store_role')
    const { err } = await db.try(mig)
    check('sin has_store_role aborta con P0001/PREFLIGHT',
      err?.code === 'P0001' && /PREFLIGHT/.test(err.message), err ? `${err.code} ${err.message.slice(0, 90)}` : 'NO FALLÓ')
    const t = await db.one(`select to_regclass('public.store_floor_plans') as t`)
    check('preflight: no crea la tabla', t.t === null, String(t.t))
    const uk = await count(db, `select count(*)::int as n from pg_constraint where conrelid='public.branches'::regclass and conname='branches_id_store_id_key'`)
    check('preflight: no deja la constraint de branches a medias', uk === 0, `n=${uk}`)
  }

  // ========================================================== B. estructura
  console.log('\n== B. Estructura, DEFAULT, CHECKs, FK compuesta e índices ==')
  const db = await fresh(root, 'lab_main')
  await db.apply(mig, '057')

  {
    const cols = (await db.q(
      `select column_name, data_type, is_nullable
         from information_schema.columns
        where table_schema='public' and table_name='store_floor_plans'
        order by ordinal_position`)).rows
    check('13 columnas', cols.length === 13, `${cols.length}`)
    const byName = Object.fromEntries(cols.map((c) => [c.column_name, c]))
    check('layout jsonb NOT NULL', byName.layout?.data_type === 'jsonb' && byName.layout?.is_nullable === 'NO')
    check('status text NOT NULL', byName.status?.data_type === 'text' && byName.status?.is_nullable === 'NO')
    check('version integer NOT NULL', byName.version?.data_type === 'integer' && byName.version?.is_nullable === 'NO')
    check('published_at nullable', byName.published_at?.data_type === 'timestamp with time zone' && byName.published_at?.is_nullable === 'YES')

    const cons = (await db.q(
      `select conname, contype, convalidated, pg_get_constraintdef(oid) as def
         from pg_constraint
        where conrelid='public.store_floor_plans'::regclass and contype in ('c','f','u')
        order by conname`)).rows
    const expectedCons = [
      ['store_floor_plans_branch_fk', 'f'],
      ['store_floor_plans_name_len', 'c'],
      ['store_floor_plans_status_chk', 'c'],
      ['store_floor_plans_version_chk', 'c'],
      ['store_floor_plans_publish_consistency', 'c'],
      ['store_floor_plans_layout_shape', 'c'],
      ['store_floor_plans_name_unique', 'u'],
    ]
    check('las 7 constraints del spec presentes y validadas',
      expectedCons.every(([n, t]) => cons.some((c) => c.conname === n && c.contype === t && c.convalidated)),
      cons.map((c) => `${c.conname}[${c.contype}]${c.convalidated ? '' : '!'}`).join(', '))
    // 7 nombradas + 4 FK inline (store_id -> stores, created_by/updated_by/published_by -> auth.users)
    check('11 constraints totales (7 del spec + 4 FK inline)', cons.length === 11, `${cons.length}`)
    const fk = cons.find((c) => c.conname === 'store_floor_plans_branch_fk')
    check('FK compuesta (branch_id, store_id) -> branches', fk?.contype === 'f' && /branch_id/.test(fk.def) && /store_id/.test(fk.def) && /branches/.test(fk.def),
      fk ? fk.def.slice(0, 100) : 'falta')
    const conkey = await db.one(`select conkey from pg_constraint where conrelid='public.store_floor_plans'::regclass and conname='store_floor_plans_branch_fk'`)
    check('FK con 2 columnas', conkey.conkey.length === 2, `conkey=${JSON.stringify(conkey.conkey)}`)

    const idx = (await db.q(`select indexname, indexdef from pg_indexes where schemaname='public' and tablename='store_floor_plans' order by 1`)).rows
    const idxNames = idx.map((i) => i.indexname)
    const expectedIdx = ['store_floor_plans_branch_idx', 'store_floor_plans_name_unique', 'store_floor_plans_one_published_per_branch', 'store_floor_plans_pkey']
    check('PK + branch_idx + one_published + name_unique', expectedIdx.every((n) => idxNames.includes(n)),
      idxNames.join(', '))
    const partial = idx.find((i) => i.indexname === 'store_floor_plans_one_published_per_branch')
    check('el único parcial filtra status = published', /WHERE .*status.*published/i.test(partial?.indexdef ?? ''), partial?.indexdef?.slice(-80))

    const trg = await db.one(`select tgenabled from pg_trigger where tgrelid='public.store_floor_plans'::regclass and tgname='trg_touch_store_floor_plan'`)
    check('trigger trg_touch_store_floor_plan habilitado', trg?.tgenabled === 'O', String(trg?.tgenabled))

    const rls = await db.one(`select relrowsecurity, relforcerowsecurity from pg_class where oid='public.store_floor_plans'::regclass`)
    check('RLS ENABLE + FORCE', rls.relrowsecurity === true && rls.relforcerowsecurity === true, JSON.stringify(rls))

    const pol = (await db.q(`select policyname, cmd, roles::text[] as roles from pg_policies where schemaname='public' and tablename='store_floor_plans' order by 1`)).rows
    check('exactamente 2 policies', pol.length === 2, pol.map((p) => p.policyname).join(', '))
    check('ninguna policy para anon', pol.every((p) => !p.roles.includes('anon')), JSON.stringify(pol.map((p) => p.roles)))
    check('policies solo para authenticated', pol.every((p) => p.roles.length === 1 && p.roles[0] === 'authenticated'))
    check('SELECT staff + ALL management', pol.some((p) => p.cmd === 'SELECT') && pol.some((p) => p.cmd === 'ALL'))

    const grants = await db.one(`select
        has_table_privilege('anon','public.store_floor_plans','SELECT')  as anon_sel,
        has_table_privilege('anon','public.store_floor_plans','INSERT')  as anon_ins,
        has_table_privilege('anon','public.store_floor_plans','UPDATE')  as anon_upd,
        has_table_privilege('anon','public.store_floor_plans','DELETE')  as anon_del,
        has_table_privilege('authenticated','public.store_floor_plans','SELECT') as auth_sel,
        has_table_privilege('authenticated','public.store_floor_plans','INSERT') as auth_ins,
        has_table_privilege('authenticated','public.store_floor_plans','UPDATE') as auth_upd,
        has_table_privilege('authenticated','public.store_floor_plans','DELETE') as auth_del`)
    check('anon sin SELECT/INSERT/UPDATE/DELETE', !grants.anon_sel && !grants.anon_ins && !grants.anon_upd && !grants.anon_del, JSON.stringify(grants))
    check('authenticated con DML', grants.auth_sel && grants.auth_ins && grants.auth_upd && grants.auth_del)

    const rpc = await db.one(`select prosecdef, proconfig from pg_proc where pronamespace='public'::regnamespace and proname='publish_store_floor_plan'`)
    check('RPC es SECURITY INVOKER', rpc?.prosecdef === false, `prosecdef=${rpc?.prosecdef}`)
    check('RPC con search_path fijo', (rpc?.proconfig ?? []).some((c) => /^search_path=/.test(c)), JSON.stringify(rpc?.proconfig))
    const rpcGrants = await db.one(`select
        has_function_privilege('anon','public.publish_store_floor_plan(uuid, integer)','EXECUTE') as anon_exec,
        has_function_privilege('authenticated','public.publish_store_floor_plan(uuid, integer)','EXECUTE') as auth_exec`)
    check('anon sin EXECUTE de la RPC', rpcGrants.anon_exec === false)
    check('authenticated con EXECUTE de la RPC', rpcGrants.auth_exec === true)

    const def = await db.one(`select pg_get_expr(d.adbin, d.adrelid) as def
                                from pg_attrdef d join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum
                               where d.adrelid='public.store_floor_plans'::regclass and a.attname='layout'`)
    check('DEFAULT del layout incluye room (C-04)', /"room"/.test(def?.def ?? '') && /1000/.test(def?.def ?? ''), def?.def)
  }

  // ------------------------------------------------ DEFAULT row + CHECKs
  console.log('\n-- DEFAULT row y CHECKs del contrato --')
  const p1 = await db.one(
    `insert into public.store_floor_plans (store_id, branch_id)
     values ($1, $2)
     returning id, name, status, version, layout, created_at, updated_at`, [STORE_A, BRANCH_A1])
  check('DEFAULT: name = Plano principal', p1.name === 'Plano principal')
  check('DEFAULT: status = draft', p1.status === 'draft')
  check('DEFAULT: version = 1', p1.version === 1)
  check('DEFAULT: layout 10x10 m válido',
    p1.layout?.version === 1 && p1.layout?.room?.ancho_cm === 1000 && p1.layout?.room?.alto_cm === 1000 &&
    Array.isArray(p1.layout?.fixtures) && p1.layout.fixtures.length === 0, JSON.stringify(p1.layout))

  {
    const rejects = [
      [`insert into public.store_floor_plans (store_id, branch_id, name, layout) values ($1,$2,'r-sin-room','{"version":1,"fixtures":[]}'::jsonb)`, [STORE_A, BRANCH_A1], '23514', 'layout sin room'],
      [`insert into public.store_floor_plans (store_id, branch_id, name, layout) values ($1,$2,'r-v2','{"version":2,"room":{"ancho_cm":1000,"alto_cm":1000},"fixtures":[]}'::jsonb)`, [STORE_A, BRANCH_A1], '23514', 'layout version 2'],
      [`insert into public.store_floor_plans (store_id, branch_id, name, status) values ($1,$2,'r-pub-sin-fecha','published')`, [STORE_A, BRANCH_A1], '23514', 'published sin published_at'],
      [`insert into public.store_floor_plans (store_id, branch_id, name, status, published_at) values ($1,$2,'r-draft-con-fecha','draft', now())`, [STORE_A, BRANCH_A1], '23514', 'draft con published_at'],
      [`insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'')`, [STORE_A, BRANCH_A1], '23514', 'nombre vacío'],
      [`insert into public.store_floor_plans (store_id, branch_id, name, version) values ($1,$2,'r-v0',0)`, [STORE_A, BRANCH_A1], '23514', 'version 0'],
      [`insert into public.store_floor_plans (store_id, branch_id, name, status) values ($1,$2,'r-arch','archived')`, [STORE_A, BRANCH_A1], '23514', 'status archived'],
      [`insert into public.store_floor_plans (store_id, branch_id, name, layout) values ($1,$2,'r-301', jsonb_build_object('version',1,'room',jsonb_build_object('ancho_cm',1000,'alto_cm',1000),'fixtures',(select jsonb_agg(jsonb_build_object('id',g)) from generate_series(1,301) g)))`, [STORE_A, BRANCH_A1], '23514', '301 fixtures'],
      [`insert into public.store_floor_plans (store_id, branch_id, name, layout) values ($1,$2,'r-1mib', jsonb_build_object('version',1,'room',jsonb_build_object('ancho_cm',1000,'alto_cm',1000),'fixtures',jsonb_build_array(),'padding',repeat('x',1048577)))`, [STORE_A, BRANCH_A1], '23514', 'layout > 1 MiB'],
      [`insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'Plano principal')`, [STORE_A, BRANCH_A1], '23505', 'nombre duplicado en la misma sucursal'],
    ]
    for (const [sql, params, code, label] of rejects) {
      const { err } = await db.try(sql, params)
      check(`${label} -> ${code}`, err?.code === code, err ? err.code : 'NO FALLÓ')
    }
    const fk = await db.try(`insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'cruce')`, [STORE_B, BRANCH_A1])
    check('branch_id de B con store_id de A -> 23503 (FK compuesta)', fk.err?.code === '23503', fk.err?.code ?? 'NO FALLÓ')
  }

  // ================================================================ C. RLS
  console.log('\n== C. RLS: lectura/escritura por rol y tienda ==')
  let plan2
  {
    const n = await asUser(db, OWNER_A, () => count(db, `select count(*)::int as n from public.store_floor_plans`))
    check('owner A lee sus planos (1)', n === 1, `n=${n}`)

    const ins = await asUser(db, OWNER_A, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'Plano A2') returning id, version`,
      [STORE_A, BRANCH_A2]))
    plan2 = ins.rows[0]
    check('owner A escribe (INSERT ok, version 1)', ins.err === null && plan2?.version === 1, ins.err?.message)

    const cashierSel = await asUser(db, CASHIER_A, () => count(db, `select count(*)::int as n from public.store_floor_plans`))
    check('cashier A lee (2)', cashierSel === 2, `n=${cashierSel}`)
    const cashierIns = await asUser(db, CASHIER_A, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'Plano cashier')`, [STORE_A, BRANCH_A1]))
    check('cashier A NO escribe (42501)', cashierIns.err?.code === '42501', cashierIns.err?.code ?? 'NO FALLÓ')

    const managerSel = await asUser(db, MANAGER_A, () => count(db, `select count(*)::int as n from public.store_floor_plans`))
    check('manager A lee (2)', managerSel === 2, `n=${managerSel}`)
    const managerIns = await asUser(db, MANAGER_A, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'Plano manager')`, [STORE_A, BRANCH_A1]))
    check('manager A NO escribe (42501, D-02)', managerIns.err?.code === '42501', managerIns.err?.code ?? 'NO FALLÓ')

    const customerSel = await asUser(db, CUSTOMER_A, () => count(db, `select count(*)::int as n from public.store_floor_plans`))
    check('customer A no ve planos (0 filas)', customerSel === 0, `n=${customerSel}`)

    const bSel = await asUser(db, OWNER_B, () => count(db, `select count(*)::int as n from public.store_floor_plans`))
    check('owner B no ve planos de A (0 filas)', bSel === 0, `n=${bSel}`)
    const bInsA = await asUser(db, OWNER_B, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'Plano intruso')`, [STORE_A, BRANCH_A1]))
    check('owner B no escribe en A (42501)', bInsA.err?.code === '42501', bInsA.err?.code ?? 'NO FALLÓ')
    const bInsB = await asUser(db, OWNER_B, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'Plano B') returning id`, [STORE_B, BRANCH_B1]))
    check('owner B escribe en su propia tienda', bInsB.err === null, bInsB.err?.message)
    const bUpd = await asUser(db, OWNER_B, () => db.try(
      `update public.store_floor_plans set name='hack' where id=$1`, [p1.id]))
    check('owner B no actualiza filas de A (0 filas)', bUpd.err === null && bUpd.rowCount === 0, `rowCount=${bUpd.rowCount} err=${bUpd.err?.code}`)
    const bDel = await asUser(db, OWNER_B, () => db.try(
      `delete from public.store_floor_plans where id=$1`, [p1.id]))
    check('owner B no borra filas de A (0 filas)', bDel.err === null && bDel.rowCount === 0, `rowCount=${bDel.rowCount} err=${bDel.err?.code}`)

    const anonSel = await asRole(db, 'anon', null, () => db.try(`select count(*)::int as n from public.store_floor_plans`))
    check('anon no lee (42501)', anonSel.err?.code === '42501', anonSel.err?.code ?? 'NO FALLÓ')
    const anonIns = await asRole(db, 'anon', null, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name) values ($1,$2,'Plano anon')`, [STORE_A, BRANCH_A1]))
    check('anon no escribe (42501)', anonIns.err?.code === '42501', anonIns.err?.code ?? 'NO FALLÓ')

    const devSel = await asUser(db, DEVELOPER, () => count(db, `select count(*)::int as n from public.store_floor_plans`))
    check('developer lee la tienda activa (2)', devSel === 2, `n=${devSel}`)
  }

  // ===================================================== D. trigger/version
  console.log('\n== D. Trigger: version +1 y updated_at ==')
  {
    const before = await db.one(`select version, updated_at from public.store_floor_plans where id=$1`, [p1.id])
    const upd = await asUser(db, OWNER_A, () => db.try(
      `update public.store_floor_plans set name='Plano principal (editado)' where id=$1 returning version, updated_at`, [p1.id]))
    check('UPDATE del owner devuelve version+1', upd.err === null && upd.rows[0]?.version === before.version + 1,
      `antes=${before.version} despues=${upd.rows[0]?.version}`)
    check('updated_at avanza', new Date(upd.rows[0].updated_at).getTime() > new Date(before.updated_at).getTime(),
      `${before.updated_at} -> ${upd.rows[0].updated_at}`)
  }

  // ============================================ E. un solo published/sucursal
  console.log('\n== E. Índice único parcial: un solo published por sucursal ==')
  let plan3
  {
    const ok = await asUser(db, OWNER_A, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name, status, published_at)
       values ($1,$2,'Oficial 1','published', now()) returning id, version`, [STORE_A, BRANCH_A1]))
    plan3 = ok.rows[0]
    check('primer published de la sucursal A1 OK', ok.err === null, ok.err?.message)

    const dup = await asUser(db, OWNER_A, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name, status, published_at)
       values ($1,$2,'Oficial 2','published', now())`, [STORE_A, BRANCH_A1]))
    check('segundo published en la misma sucursal -> 23505', dup.err?.code === '23505', dup.err?.code ?? 'NO FALLÓ')

    const other = await asUser(db, OWNER_A, () => db.try(
      `insert into public.store_floor_plans (store_id, branch_id, name, status, published_at)
       values ($1,$2,'Oficial A2','published', now()) returning id`, [STORE_A, BRANCH_A2]))
    check('published en OTRA sucursal se permite', other.err === null, other.err?.message)
    if (other.rows[0]) {
      await asUser(db, OWNER_A, () => db.try(
        `update public.store_floor_plans set status='draft', published_at=null where id=$1`, [other.rows[0].id]))
    }
  }

  // ================================================================ F. RPC
  console.log('\n== F. RPC publish_store_floor_plan ==')
  {
    const rpc = await asUser(db, OWNER_A, () => db.try(
      `select * from public.publish_store_floor_plan($1, $2)`, [p1.id, 2]))
    check('owner A publica plan1 (expected_version 2)', rpc.err === null && rpc.rows[0]?.status === 'published',
      rpc.err?.message ?? `version=${rpc.rows[0]?.version}`)
    check('la RPC devuelve version nueva (3)', rpc.rows[0]?.version === 3, `version=${rpc.rows[0]?.version}`)
    check('la RPC registra published_by = auth.uid()', rpc.rows[0]?.published_by === OWNER_A, String(rpc.rows[0]?.published_by))

    const prev = await db.one(`select status, published_at from public.store_floor_plans where id=$1`, [plan3.id])
    check('el publicado anterior quedó draft y sin published_at', prev.status === 'draft' && prev.published_at === null,
      `${prev.status}/${prev.published_at}`)
    const official = await count(db,
      `select count(*)::int as n from public.store_floor_plans where store_id=$1 and branch_id=$2 and status='published'`,
      [STORE_A, BRANCH_A1])
    check('queda exactamente 1 published por sucursal', official === 1, `n=${official}`)

    const badVer = await asUser(db, OWNER_A, () => db.try(
      `select * from public.publish_store_floor_plan($1, $2)`, [plan2.id, 99]))
    check('expected_version incorrecta -> P0002', badVer.err?.code === 'P0002', badVer.err?.code ?? 'NO FALLÓ')
    const stillDraft = await db.one(`select status from public.store_floor_plans where id=$1`, [plan2.id])
    check('la RPC no publicó con versión incorrecta', stillDraft.status === 'draft', stillDraft.status)

    const cashierRpc = await asUser(db, CASHIER_A, () => db.try(
      `select * from public.publish_store_floor_plan($1)`, [plan2.id]))
    check('cashier NO publica (42501)', cashierRpc.err?.code === '42501', cashierRpc.err?.code ?? 'NO FALLÓ')

    const managerRpc = await asUser(db, MANAGER_A, () => db.try(
      `select * from public.publish_store_floor_plan($1)`, [plan2.id]))
    check('manager NO publica (42501, D-02)', managerRpc.err?.code === '42501', managerRpc.err?.code ?? 'NO FALLÓ')

    const bRpc = await asUser(db, OWNER_B, () => db.try(
      `select * from public.publish_store_floor_plan($1)`, [p1.id]))
    check('owner B NO publica un plan de A (P0002)', bRpc.err?.code === 'P0002', bRpc.err?.code ?? 'NO FALLÓ')

    const anonRpc = await asRole(db, 'anon', null, () => db.try(
      `select * from public.publish_store_floor_plan($1)`, [p1.id]))
    check('anon NO ejecuta la RPC (42501)', anonRpc.err?.code === '42501', anonRpc.err?.code ?? 'NO FALLÓ')

    const rpc2 = await asUser(db, OWNER_A, () => db.try(
      `select * from public.publish_store_floor_plan($1, $2)`, [plan2.id, 1]))
    check('owner A publica plan2 (v1, sucursal A2)', rpc2.err === null && rpc2.rows[0]?.status === 'published', rpc2.err?.message)
    const p1Now = await db.one(`select status from public.store_floor_plans where id=$1`, [p1.id])
    check('plan1 (otra sucursal) sigue publicado: 1 official por sucursal', p1Now.status === 'published', p1Now.status)
    const officialA1 = await count(db,
      `select count(*)::int as n from public.store_floor_plans where store_id=$1 and branch_id=$2 and status='published'`,
      [STORE_A, BRANCH_A1])
    const officialA2 = await count(db,
      `select count(*)::int as n from public.store_floor_plans where store_id=$1 and branch_id=$2 and status='published'`,
      [STORE_A, BRANCH_A2])
    check('cada sucursal con exactamente 1 published', officialA1 === 1 && officialA2 === 1, `A1=${officialA1} A2=${officialA2}`)
  }

  // ========================================================== G. idempotencia
  console.log('\n== G. Idempotencia del up ==')
  {
    const totalBefore = await count(db, `select count(*)::int as n from public.store_floor_plans`)
    const { err } = await db.try(mig)
    check('re-aplicar la migración completa no falla', err === null, err ? `${err.code} ${err.message.slice(0, 120)}` : 'ok')
    const pol = await count(db, `select count(*)::int as n from pg_policies where schemaname='public' and tablename='store_floor_plans'`)
    check('re-aplicar: siguen exactamente 2 policies', pol === 2, `n=${pol}`)
    const cons = await count(db, `select count(*)::int as n from pg_constraint where conrelid='public.store_floor_plans'::regclass and contype in ('c','f','u')`)
    check('re-aplicar: siguen 11 constraints (7 del spec + 4 FK inline)', cons === 11, `n=${cons}`)
    const uk = await count(db, `select count(*)::int as n from pg_constraint where conrelid='public.branches'::regclass and conname='branches_id_store_id_key'`)
    check('re-aplicar: la constraint de branches no se duplica', uk === 1, `n=${uk}`)
    const totalAfter = await count(db, `select count(*)::int as n from public.store_floor_plans`)
    check('re-aplicar: no toca datos', totalAfter === totalBefore, `${totalBefore} -> ${totalAfter}`)
  }

  // ======================================================= H. estructura drift
  console.log('\n== H. Tabla pre-existente con otra forma: aborta sin tocar branches ==')
  {
    const dbShape = await fresh(root, 'lab_shape')
    await dbShape.apply(`create table public.store_floor_plans (id uuid primary key)`, 'tabla drift')
    const { err } = await dbShape.try(mig)
    check('tabla con otra forma aborta (P0001/POST estructura)',
      err?.code === 'P0001' && /POST estructura/.test(err.message), err ? `${err.code} ${err.message.slice(0, 90)}` : 'NO FALLÓ')
    const uk = await count(dbShape, `select count(*)::int as n from pg_constraint where conrelid='public.branches'::regclass and conname='branches_id_store_id_key'`)
    check('el abort revierte la constraint agregada a branches', uk === 0, `n=${uk}`)
    const idx = await dbShape.one(`select to_regclass('public.store_floor_plans_branch_idx') as i`)
    check('el abort no deja índices nuevos', idx.i === null)
  }

  // ============================================================= I. rollback
  console.log('\n== I. Rollback: drop, idempotencia, re-aplicación y dependientes ==')
  {
    const dbDown = await fresh(root, 'lab_down')
    await dbDown.apply(mig, '057 en lab_down')
    await dbDown.q(`insert into public.store_floor_plans (store_id, branch_id) values ($1,$2)`, [STORE_A, BRANCH_A1])
    await dbDown.apply(`insert into supabase_migrations.schema_migrations (version, name) values ('057','057_store_floor_plans.sql')`, 'tracking 057')

    await dbDown.apply(down, 'down 057')
    check('rollback: tabla dropeada', (await dbDown.one(`select to_regclass('public.store_floor_plans') as t`)).t === null)
    check('rollback: RPC dropeada', (await dbDown.one(`select to_regprocedure('public.publish_store_floor_plan(uuid, integer)') as f`)).f === null)
    check('rollback: función del trigger dropeada', (await dbDown.one(`select to_regprocedure('public.touch_store_floor_plan()') as f`)).f === null)
    const uk = await count(dbDown, `select count(*)::int as n from pg_constraint where conrelid='public.branches'::regclass and conname='branches_id_store_id_key'`)
    check('rollback: constraint de branches dropeada', uk === 0, `n=${uk}`)
    check('rollback: tracking 057 borrado', (await count(dbDown, `select count(*)::int as n from supabase_migrations.schema_migrations where version='057'`)) === 0)
    check('rollback: branches sigue existiendo', (await dbDown.one(`select to_regclass('public.branches') as t`)).t !== null)

    const d2 = await dbDown.try(down)
    check('rollback idempotente (segunda corrida no falla)', d2.err === null, d2.err ? `${d2.err.code}` : 'ok')

    const re = await dbDown.try(mig)
    check('re-aplicar el up después del rollback', re.err === null, re.err ? `${re.err.code} ${re.err.message.slice(0, 100)}` : 'ok')
    const ukRe = await count(dbDown, `select count(*)::int as n from pg_constraint where conrelid='public.branches'::regclass and conname='branches_id_store_id_key'`)
    check('re-aplicar: vuelve la constraint de branches', ukRe === 1, `n=${ukRe}`)

    await dbDown.apply(`create view public.v_floor_plans as select id, name from public.store_floor_plans`, 'vista dependiente')
    const dep = await dbDown.try(down)
    check('rollback con vista dependiente aborta (2BP01, sin CASCADE)', dep.err?.code === '2BP01', dep.err?.code ?? 'NO FALLÓ')
    check('rollback abortado conserva la tabla', (await dbDown.one(`select to_regclass('public.store_floor_plans') as t`)).t !== null)
    await dbDown.apply(`drop view public.v_floor_plans`, 'dropear vista')
    const d3 = await dbDown.try(down)
    check('sin la vista, rollback OK', d3.err === null, d3.err ? `${d3.err.code}` : 'ok')
  }

  console.log(`\n──────── ${failures === 0 ? 'TODO OK' : failures + ' FAIL'} · ${checks} checks ────────`)
} catch (err) {
  failures++
  console.error('\n[ABORT]', err instanceof Error ? err.message : err)
} finally {
  for (const d of dbs) await withTimeout(d.c.end(), 5000, 'client.end')
  await withTimeout(epg.stop(), 20000, 'epg.stop')
  process.exit(failures === 0 ? 0 : 1)
}
