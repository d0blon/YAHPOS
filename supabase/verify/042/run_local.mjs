#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `042_stores_domain_verified.sql` y de su rollback nuevo
 * `supabase/rollbacks/042_stores_domain_verified.down.sql` (t_3d7b93c0).
 *
 * Qué valida (sin tocar el proyecto vivo):
 *   A. Antes de 042 la columna NO existe y el UPDATE del panel de developer
 *      falla con 42703 (el bug D-002 que 042 arregla).
 *   B. 042 aplica: columna boolean NOT NULL default false, comentario puesto,
 *      las 3 filas en false, y no toca `domain_pending` (control negativo).
 *   C. 042 es idempotente: segunda aplicación sin error.
 *   D. Rollback: dropea la columna, deja `public.stores` y sus filas intactas,
 *      no toca `domain_pending`, y BORRA la fila de tracking version='042'.
 *   E. Rollback idempotente: segunda corrida sin error (guarda `if exists`).
 *   F. Rollback sin `public.stores`: no falla (guarda `alter table if exists`).
 *   G. Rollback sin `supabase_migrations.schema_migrations`: no falla
 *      (guarda `to_regclass(...) is not null`).
 *   H. Ciclo completo: rollback + re-aplicar 042 deja la columna otra vez
 *      (y las filas en false: el estado de verificación NO se recupera).
 *
 * Uso: node supabase/verify/042/run_local.mjs
 * Requiere `embedded-postgres` + `pg` (ya en node_modules del repo).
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

const baseline = read('supabase/verify/042/00_baseline.sql')
const seed = read('supabase/verify/042/10_seed.sql')
const mig = read('supabase/migrations/042_stores_domain_verified.sql')
const down = read('supabase/rollbacks/042_stores_domain_verified.down.sql')

let failures = 0
let checks = 0
function check(name, cond, detail = '') {
  checks++
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -> ${detail}` : ''}`)
}
const num = (v) => (v === null || v === undefined ? null : Number(v))

class Db {
  constructor(client) { this.c = client; this.notices = []; client.on('notice', (n) => this.notices.push(n.message)) }
  takeNotices() { const n = this.notices; this.notices = []; return n }
  async q(sql, params) { return this.c.query(sql, params) }
  async one(sql, params) { return (await this.c.query(sql, params)).rows[0] }
  async try(sql, params) {
    this.takeNotices()
    try {
      const r = await this.c.query(sql, params)
      return { err: null, rows: r.rows, notices: this.takeNotices() }
    } catch (e) {
      const notices = this.takeNotices()
      try { await this.c.query('rollback') } catch { /* ya estaba limpia */ }
      return { err: e, rows: [], notices }
    }
  }
  async apply(sql, label) {
    const { err, rows, notices } = await this.try(sql)
    if (err) throw new Error(`${label}: ${err.code} ${err.message}`)
    return { rows, notices }
  }
  /** Atributo de la columna (o null si no existe). */
  async column() {
    const r = await this.q(
      `select a.attname, format_type(a.atttypid, a.atttypmod) as tipo, a.attnotnull,
              pg_get_expr(d.adbin, d.adrelid) as default_expr,
              col_description(a.attrelid, a.attnum) as comentario
         from pg_attribute a
         left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = 'public.stores'::regclass
          and a.attname = 'domain_verified'
          and a.attnum > 0
          and not a.attisdropped`)
    return r.rows[0] ?? null
  }
  async tracking(version) {
    const reg = await this.one(`select to_regclass('supabase_migrations.schema_migrations') is not null as hay`)
    if (!reg.hay) return null
    return num((await this.one(`select count(*) as n from supabase_migrations.schema_migrations where version=$1`, [version])).n)
  }
  async snapshot() {
    return (await this.q('select id, name, subdomain, custom_domain, is_active, domain_pending from public.stores order by id')).rows
  }
}

const dataDir = resolve(tmpdir(), `yahpos-lab-042-${Date.now()}`)
const port = 59100 + Math.floor(Math.random() * 3000)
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

const TRACKING_BOOTSTRAP = `
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (
    version text primary key,
    statements text[],
    name text,
    inserted_at timestamptz not null default now()
  );`

const dbs = []
try {
  console.log(`\n=== lab PostgreSQL 18 · puerto ${port} · data ${dataDir} ===`)
  await epg.initialise()
  await epg.start()

  const root = await openDb('postgres')
  dbs.push(root)
  const NAMES = ['lab_bug', 'lab_ciclo', 'lab_sin_stores', 'lab_sin_tracking']
  for (const name of NAMES) {
    await root.q(`drop database if exists ${name}`)
    await root.q(`create database ${name}`)
  }

  // --------------------------------------------------------------- A. el bug
  console.log('\n== A. antes de 042 la columna no existe y el UPDATE del panel falla con 42703 ==')
  const bug = await openDb('lab_bug'); dbs.push(bug)
  await bug.apply(baseline, 'baseline'); await bug.apply(seed, 'seed')
  {
    check('antes de 042: public.stores.domain_verified NO existe', (await bug.column()) === null)
    const r = await bug.try(
      `update public.stores set domain_verified = true where subdomain = 'verificada'`)
    check('el UPDATE del panel de developer falla con 42703 (el bug D-002)', r.err?.code === '42703', r.err?.code ?? 'NO FALLÓ')
  }

  // ------------------------------------------------------- B/C. aplicar 042
  console.log('\n== B. 042 aplica: boolean NOT NULL default false + comentario ==')
  const ciclo = await openDb('lab_ciclo'); dbs.push(ciclo)
  await ciclo.apply(baseline, 'baseline'); await ciclo.apply(seed, 'seed')
  const pre = await ciclo.snapshot()
  {
    const { err } = await ciclo.try(mig)
    check('042 aplica sin error', err === null, err ? `${err.code} ${err.message.slice(0, 120)}` : 'ok')

    const col = await ciclo.column()
    check('la columna existe', col !== null)
    check('tipo boolean', col?.tipo === 'boolean', col?.tipo ?? '—')
    check('NOT NULL', col?.attnotnull === true, String(col?.attnotnull))
    check('default false', col?.default_expr === 'false', col?.default_expr ?? '—')
    check('COMMENT ON COLUMN puesto', /verificación DNS del custom_domain/.test(col?.comentario ?? ''), (col?.comentario ?? '').slice(0, 60))

    const n = num((await ciclo.one('select count(*) as n from public.stores where domain_verified = false')).n)
    check('las 3 filas quedan en domain_verified = false', n === 3, `${n}/3`)
    check('no toca domain_pending (control negativo)',
      (await ciclo.snapshot()).every((r, i) => r.domain_pending === pre[i].domain_pending))

    const r = await ciclo.try(`update public.stores set domain_verified = true where subdomain = 'verificada'`)
    check('ahora el UPDATE del panel SÍ funciona', r.err === null, r.err?.code ?? 'ok')
    const n2 = num((await ciclo.one(`select count(*) as n from public.stores where domain_verified = true`)).n)
    check('la fila quedó marcada (1 en true)', n2 === 1, `${n2}`)

    console.log('\n== C. 042 es idempotente ==')
    const r2 = await ciclo.try(mig)
    check('segunda aplicación sin error', r2.err === null, r2.err ? `${r2.err.code}` : 'ok')
    check('sigue habiendo 1 sola columna domain_verified', (await ciclo.column()) !== null)
    check('los datos no se resetean (la fila sigue en true)',
      num((await ciclo.one(`select count(*) as n from public.stores where domain_verified = true`)).n) === 1)
  }

  // ------------------------------------------------------------- D. rollback
  console.log('\n== D. rollback: dropea la columna y borra el tracking 042 ==')
  {
    await ciclo.apply(TRACKING_BOOTSTRAP, 'tracking bootstrap')
    await ciclo.apply(
      `insert into supabase_migrations.schema_migrations (version, name)
       values ('042', '042_stores_domain_verified.sql') on conflict do nothing`,
      'tracking 042')
    check('tracking 042 presente antes del rollback', (await ciclo.tracking('042')) === 1)

    const antes = await ciclo.snapshot()
    const { err, notices } = await ciclo.try(down)
    check('rollback aplica sin error', err === null, err ? `${err.code} ${err.message.slice(0, 120)}` : 'ok')
    check('la columna domain_verified ya no existe', (await ciclo.column()) === null)
    check('public.stores sigue existiendo con las 3 filas', (await ciclo.snapshot()).length === 3)
    check('las filas quedan idénticas (no toca datos)',
      JSON.stringify(await ciclo.snapshot()) === JSON.stringify(antes))
    check('no toca domain_pending (control negativo)',
      (await ciclo.snapshot()).every((r, i) => r.domain_pending === antes[i].domain_pending))
    check('borra la fila de tracking version=042', (await ciclo.tracking('042')) === 0, String(await ciclo.tracking('042')))
    check('el notice del POST lo confirma',
      notices.some((n) => /rollback 042 OK/.test(n)), notices.find((n) => /rollback 042/.test(n)) ?? '—')

    console.log('\n== E. rollback idempotente ==')
    const r2 = await ciclo.try(down)
    check('segunda corrida del rollback sin error', r2.err === null, r2.err ? `${r2.err.code}` : 'ok')
    check('sigue sin columna', (await ciclo.column()) === null)
  }

  // -------------------------------------------------- F. sin public.stores
  console.log('\n== F. rollback sin public.stores: no falla ==')
  const sinStores = await openDb('lab_sin_stores'); dbs.push(sinStores)
  {
    check('no hay public.stores', (await sinStores.one(`select to_regclass('public.stores') is null as x`)).x === true)
    const { err } = await sinStores.try(down)
    check('rollback no falla con `alter table if exists`', err === null, err ? `${err.code} ${err.message.slice(0, 100)}` : 'ok')
  }

  // ------------------------------------------------ G. sin tabla de tracking
  console.log('\n== G. rollback sin supabase_migrations.schema_migrations: no falla ==')
  const sinTracking = await openDb('lab_sin_tracking'); dbs.push(sinTracking)
  await sinTracking.apply(baseline, 'baseline')
  {
    check('no hay tabla de tracking', (await sinTracking.tracking('042')) === null)
    const { err } = await sinTracking.try(down)
    check('rollback no falla con la guarda to_regclass', err === null, err ? `${err.code} ${err.message.slice(0, 100)}` : 'ok')
  }

  // ---------------------------------------------------------- H. ciclo completo
  console.log('\n== H. ciclo completo: rollback + re-aplicar 042 ==')
  {
    await ciclo.apply(mig, '042 re-aplicar')
    const col = await ciclo.column()
    check('la columna vuelve a existir', col !== null && col.tipo === 'boolean')
    check('vuelve con default false', col?.default_expr === 'false', col?.default_expr ?? '—')
    const n = num((await ciclo.one('select count(*) as n from public.stores where domain_verified = false')).n)
    check('el estado de verificación NO se recupera (3 en false)', n === 3, `${n}/3`)
    const r = await ciclo.try(`update public.stores set domain_verified = true where subdomain = 'verificada'`)
    check('el panel vuelve a poder escribir el flag', r.err === null, r.err?.code ?? 'ok')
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
