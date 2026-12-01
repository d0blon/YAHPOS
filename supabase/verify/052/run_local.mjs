#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `052_dinero_clp_consolidada.sql` y de su rollback.
 *
 * Qué valida (sin tocar el proyecto vivo):
 *   1. H-14: `numeric(12,0)` y `bigint` REDONDEAN en asignación (1.5 -> 2).
 *      Es la evidencia de por qué la 052 usa `numeric` sin escala + CHECK.
 *   2. BD con la forma del vivo: la 052 aplica, deja las 15 columnas en
 *      `numeric` y los 15 CHECK VALIDADOS con la fórmula trunc + tope.
 *   3. Frontera fail-closed (SQLSTATE 23514): centavos, negativos, fuera de tope
 *      y NaN en las 15 columnas; acepta 1990.00, NULL y montos > int4 en el DTE.
 *   4. Controles negativos: `ai_usage_logs.cost_usd` (USD) sigue aceptando 0.5 y
 *      `subscription_tiers.price` (deprecada) no recibe CHECK.
 *   5. Idempotencia: aplicar la 052 dos veces no falla ni duplica.
 *   6. Typmod: `numeric(p,0)` se convierte a `numeric` sin typmod (si no, el
 *      CHECK sería inerte); una DTE `numeric(p,s>0)` aborta.
 *   7. Drift: centavos en las 9 de la 050-B abortan sin opt-in, redondean
 *      half-up con opt-in; centavos en sii_documents/admin_finances/
 *      master_catalog_products abortan SIEMPRE; negativos y sobre-tope también.
 *   8. Catálogo inesperado: columna ausente o tipo no soportado aborta con nombre.
 *   9. Vistas y columnas generadas: bloquean si la columna se ALTERA; sólo warning
 *      si la columna queda en numeric (un CHECK no las rompe).
 *  10. Rollback: guarda > int4 / decimales, dropea los 15 CHECK, vuelve el DTE a
 *      integer, borra el tracking 052 y es idempotente / re-aplicable.
 *
 * Uso: node supabase/verify/052/run_local.mjs
 * Requiere `embedded-postgres` + `pg` (ya en node_modules del repo).
 * Windows: initdb con --encoding=UTF8 --locale=C (sin eso, el SQL con acentos falla).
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

const baseline = read('supabase/verify/052/00_baseline.sql')
const seed = read('supabase/verify/052/10_seed.sql')
const mig = read('supabase/migrations/052_dinero_clp_consolidada.sql')
const down = read('supabase/rollbacks/052_dinero_clp_consolidada.down.sql')

// Opt-in del dueño: descomentar la línea dentro de la MISMA transacción.
const migOptIn = mig.replace(
  "-- select set_config('yahpos.dinero_normalizar', 'on', true);",
  "select set_config('yahpos.dinero_normalizar', 'on', true);")
if (migOptIn === mig) throw new Error('no se encontró la línea de opt-in comentada en la migración')

const COLS = [
  ['products', 'price'],
  ['order_items', 'price'],
  ['orders', 'total'],
  ['orders', 'discount'],
  ['orders', 'shipping_cost'],
  ['orders', 'service_fee'],
  ['orders', 'picker_incentive'],
  ['payments', 'amount'],
  ['cash_movements', 'amount'],
  ['admin_finances', 'amount'],
  ['master_catalog_products', 'reference_price'],
  ['sii_documents', 'monto_total'],
  ['sii_documents', 'mnt_neto'],
  ['sii_documents', 'mnt_exe'],
  ['sii_documents', 'mnt_iva'],
]
const CHECKS = COLS.map(([t, c]) => `chk_${t}_${c}_clp`)
const DTE = ['monto_total', 'mnt_neto', 'mnt_exe', 'mnt_iva']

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
  async constraints() {
    return (await this.q(
      `select conname, convalidated, pg_get_constraintdef(oid) as def
         from pg_constraint
        where conname = any($1::text[]) and connamespace = 'public'::regnamespace
        order by 1`, [CHECKS])).rows
  }
  async allTypes() {
    return (await this.q(
      `select c.relname as tabla, a.attname as columna,
              format_type(a.atttypid, a.atttypmod) as tipo
         from pg_attribute a
         join pg_class c on c.oid = a.attrelid
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and (c.relname, a.attname) in (${COLS.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(',')})
          and a.attnum > 0 and not a.attisdropped`,
      COLS.flat())).rows
  }
  async cents(tabla, col) {
    return num((await this.one(
      `select count(*) as n from public.${tabla} where ${col} is not null and ${col} <> trunc(${col})`)).n)
  }
  async allCents() {
    const out = []
    for (const [t, c] of COLS) out.push(await this.cents(t, c))
    return out
  }
  async tracking() {
    return num((await this.one(
      `select count(*) as n from supabase_migrations.schema_migrations where version = '052'`)).n)
  }
}

const dataDir = resolve(tmpdir(), `yahpos-lab-052-${Date.now()}`)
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

try {
  console.log(`\n=== lab PostgreSQL 18 · puerto ${port} · data ${dataDir} ===`)
  await epg.initialise()
  await epg.start()
  const root = await openDb('postgres')
  dbs.push(root)

  // ---------------------------------------------------------------- A. H-14
  console.log('\n== A. H-14: numeric(p,0) y bigint REDONDEAN en asignación ==')
  {
    const db = await fresh(root, 'lab_demo')
    await db.apply(`insert into public.demo_escala (v_numeric_12_0, v_bigint) values (1.5, 1.5)`, 'insert 1.5')
    let r = await db.one('select v_numeric_12_0, v_bigint from public.demo_escala')
    check('numeric(12,0) convierte 1.5 en 2 SIN error', num(r.v_numeric_12_0) === 2, `valor=${r.v_numeric_12_0}`)
    check('bigint convierte 1.5 en 2 SIN error', num(r.v_bigint) === 2, `valor=${r.v_bigint}`)
    await db.apply(`insert into public.demo_escala (v_numeric_12_0, v_bigint) values (1990.4, 1990.5)`, 'insert 1990.4/1990.5')
    r = await db.one('select v_numeric_12_0, v_bigint from public.demo_escala order by v_numeric_12_0 desc limit 1')
    check('1990.4 se guarda como 1990 (drift escondido)', num(r.v_numeric_12_0) === 1990, `valor=${r.v_numeric_12_0}`)
    check('1990.5 se guarda como 1991 en bigint', num(r.v_bigint) === 1991, `valor=${r.v_bigint}`)
  }

  // -------------------------------------------------------------- B. limpia
  console.log('\n== B. BD sin drift (forma del vivo): 052 aplica, valida y es idempotente ==')
  const clean = await fresh(root, 'lab_clean')
  {
    const { notices } = await clean.apply(mig, '052')
    const cs = await clean.constraints()
    check('15 CHECK creadas y VALIDADAS', cs.length === 15 && cs.every((c) => c.convalidated),
      `${cs.length} convalidated=${cs.filter((c) => c.convalidated).length}`)
    check('15 CHECK con fórmula trunc + tope', cs.every((c) => /trunc/.test(c.def) && /9999999999/.test(c.def)))
    const tipos = await clean.allTypes()
    check('15 columnas quedan en numeric sin typmod', tipos.length === 15 && tipos.every((t) => t.tipo === 'numeric'),
      tipos.filter((t) => t.tipo !== 'numeric').map((t) => `${t.tabla}.${t.columna}=${t.tipo}`).join(', ') || 'todas numeric')
    check('POST OK de la migración', notices.some((n) => /POST OK: 15 columnas/.test(n)),
      notices.find((n) => /POST OK/.test(n)) ?? '—')
    check('ALTER TYPE en las 4 DTE', notices.filter((n) => /052: public\.sii_documents\..* -> numeric/.test(n)).length === 4,
      `${notices.filter((n) => /052: public\.sii_documents\..* -> numeric/.test(n)).length} columnas`)
    check('0 filas con centavos en las 15', (await clean.allCents()).every((n) => n === 0))
    check('no crea CHECK en ai_usage_logs.cost_usd (USD)',
      num((await clean.one(`select count(*) as n from pg_constraint where conrelid = 'public.ai_usage_logs'::regclass and contype='c'`)).n) === 0)
    check('no crea CHECK en subscription_tiers.price (deprecada)',
      num((await clean.one(`select count(*) as n from pg_constraint where conrelid = 'public.subscription_tiers'::regclass and contype='c'`)).n) === 0)

    const { notices: n2 } = await clean.apply(mig, '052 de nuevo')
    const cs2 = await clean.constraints()
    check('re-aplicar: 15 CHECK validadas otra vez', cs2.length === 15 && cs2.every((c) => c.convalidated), `${cs2.length}`)
    check('re-aplicar: no hay ALTER TYPE (todas numeric)', n2.some((n) => /las 15 columnas ya son numeric/.test(n)),
      n2.find((n) => /numeric/.test(n)) ?? '—')
  }

  console.log('\n== C. frontera fail-closed (23514) y controles negativos ==')
  {
    const rejects = [
      [`update products set price = 1990.5 where id = 1`, 'centavos en products.price'],
      [`insert into products (store_id, price) values ('11111111-0000-4000-8000-000000000001', 1.5)`, 'centavos en INSERT de products.price'],
      [`insert into products (store_id, price) values ('11111111-0000-4000-8000-000000000001', -1)`, 'negativo en products.price'],
      [`insert into products (store_id, price) values ('11111111-0000-4000-8000-000000000001', 10000000000)`, 'fuera de tope (10^10)'],
      [`insert into products (store_id, price) values ('11111111-0000-4000-8000-000000000001', 'NaN'::numeric)`, 'NaN'],
      [`insert into orders (total) values (1000.25)`, 'centavos en orders.total'],
      [`insert into payments (order_id, amount) values (1, 500.5)`, 'centavos en payments.amount'],
      [`insert into cash_movements (store_id, amount) values ('11111111-0000-4000-8000-000000000001', 250.5)`, 'centavos en cash_movements.amount'],
      [`insert into admin_finances (store_id, amount) values ('11111111-0000-4000-8000-000000000001', 8990.5)`, 'centavos en admin_finances.amount'],
      [`update master_catalog_products set reference_price = 1990.5 where id = 1`, 'centavos en reference_price'],
      [`insert into sii_documents (monto_total) values (5.5)`, 'centavos en sii_documents.monto_total'],
      [`update sii_documents set mnt_neto = 0.5 where id = 1`, 'centavos en mnt_neto'],
    ]
    for (const [sql, label] of rejects) {
      const { err } = await clean.try(sql)
      check(`${label} -> 23514`, err?.code === '23514', err ? err.code : 'NO FALLÓ')
    }
    const okCases = [
      [`update products set price = 1990.00 where id = 1`, '1990.00 (escala 0) se acepta'],
      [`insert into orders (total, shipping_cost) values (1000, null)`, 'NULL en orders.shipping_cost se acepta'],
      [`update master_catalog_products set reference_price = null where id = 1`, 'NULL en reference_price se acepta'],
      [`update sii_documents set mnt_neto = null where id = 1`, 'NULL en mnt_neto se acepta'],
      [`insert into ai_usage_logs (cost_usd) values (0.25)`, 'cost_usd (USD) acepta 0.25 — control negativo'],
      [`update subscription_tiers set price = 0.5 where id = 1`, 'subscription_tiers.price acepta 0.5 — deprecada, sin CHECK'],
      [`insert into sii_documents (monto_total) values (3000000000)`, 'DTE 3.000.000.000 se acepta (antes no cabía en int4)'],
    ]
    for (const [sql, label] of okCases) {
      const { err } = await clean.try(sql)
      check(label, err === null, err ? `${err.code} ${err.message.slice(0, 80)}` : 'ok')
    }
  }

  // -------------------------------------------------------------- D. typmod
  console.log('\n== D. typmod: numeric(p,0) se quita; DTE numeric(p,s>0) aborta ==')
  {
    const db = await fresh(root, 'lab_typmod')
    await db.apply(`alter table public.products alter column price type numeric(12,0)`, 'products.price -> numeric(12,0)')
    await db.apply(`alter table public.admin_finances alter column amount type numeric(14,2)`, 'admin_finances.amount -> numeric(14,2)')
    await db.apply(`alter table public.sii_documents alter column monto_total type numeric(14,0)`, 'monto_total -> numeric(14,0)')
    // Antes de la 052 el typmod redondea en silencio:
    const { err: preErr } = await db.try(`update products set price = 1990.5 where id = 1`)
    const pre = await db.one('select price from products where id = 1')
    check('numeric(12,0) pre-052 guarda 1990.5 como 1991 SIN error', preErr === null && num(pre.price) === 1991,
      preErr ? `${preErr.code}` : `valor=${pre.price}`)

    const { notices } = await db.apply(mig, '052 con typmods')
    const tipos = await db.allTypes()
    check('052 quita el typmod de products.price', tipos.find((t) => t.tabla === 'products' && t.columna === 'price')?.tipo === 'numeric')
    check('052 quita el typmod de admin_finances.amount', tipos.find((t) => t.tabla === 'admin_finances' && t.columna === 'amount')?.tipo === 'numeric')
    check('052 quita el typmod de sii_documents.monto_total', tipos.find((t) => t.tabla === 'sii_documents' && t.columna === 'monto_total')?.tipo === 'numeric')
    check('avisa el typmod removido', notices.some((n) => /typmod removido/.test(n)), notices.find((n) => /typmod/.test(n)) ?? '—')
    const { err } = await db.try(`update products set price = 1990.5 where id = 1`)
    check('post-052 el centavo ya se rechaza (23514)', err?.code === '23514', err?.code ?? 'NO FALLÓ')
  }
  {
    const db = await fresh(root, 'lab_badscale')
    await db.apply(`alter table public.sii_documents alter column monto_total type numeric(14,2)`, 'monto_total -> numeric(14,2)')
    const { err } = await db.try(mig)
    check('DTE numeric(p,2) aborta (el typmod perdería el centavo)', err?.code === 'P0001' && /numeric_scale|scale|tipos inesperados/.test(err.message),
      err?.code ?? 'NO FALLÓ')
    check('badscale: no deja CHECK', (await db.constraints()).length === 0)
  }

  // ---------------------------------------------------------------- E. drift
  console.log('\n== E. drift: centavos en 050-B abortan sin opt-in y redondean con opt-in ==')
  {
    const db = await fresh(root, 'lab_drift')
    await db.apply(`
      update products set price = 1990.5 where id = 1;
      update orders set total = 1000.5 where id = 1;
      insert into cash_movements (store_id, type, amount) values ('11111111-0000-4000-8000-000000000001', 'ingreso', 500.5);
    `, 'seed con centavos')
    const { err } = await db.try(mig)
    check('sin opt-in ABORTA (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje lista las columnas con drift', /products\.price=1/.test(err?.message ?? '') && /orders\.total=1/.test(err?.message ?? '') && /cash_movements\.amount=1/.test(err?.message ?? ''))
    check('el mensaje dice cómo autorizar', /yahpos\.dinero_normalizar/.test(err?.message ?? ''))
    check('abortar no deja CHECK', (await db.constraints()).length === 0)
    check('abortar no toca datos', num((await db.one('select price from products where id=1')).price) === 1990.5)

    const { notices } = await db.apply(migOptIn, '052 con opt-in')
    const cs = await db.constraints()
    check('con opt-in aplica y deja 15 CHECK validadas', cs.length === 15 && cs.every((c) => c.convalidated), `${cs.length}`)
    check('avisa el drift autorizado', notices.some((n) => /drift autorizado/.test(n)), notices.find((n) => /drift autorizado/.test(n)) ?? '—')
    const v = await db.one(`select
        (select price from products where id=1) as p,
        (select total from orders where id=1) as t1,
        (select amount from cash_movements order by id desc limit 1) as cm`)
    check('round half-up: 1990.5 -> 1991', num(v.p) === 1991, `${v.p}`)
    check('round half-up: 1000.5 -> 1001', num(v.t1) === 1001, `${v.t1}`)
    check('round half-up: 500.5 -> 501', num(v.cm) === 501, `${v.cm}`)
    check('tras normalizar, 0 centavos en las 15', (await db.allCents()).every((n) => n === 0))
  }

  // ------------------------------------------------------- F. negativos/tope
  console.log('\n== F. negativos, sobre-tope y centavos no normalizables abortan SIEMPRE ==')
  {
    const db = await fresh(root, 'lab_neg')
    await db.apply(`insert into cash_movements (store_id, type, amount) values ('11111111-0000-4000-8000-000000000001', 'egreso', -100)`, 'seed negativo')
    let { err } = await db.try(migOptIn)
    check('negativo aborta aun con opt-in', err?.code === 'P0001' && /montos negativos/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra cash_movements.amount', /cash_movements\.amount/.test(err?.message ?? ''))
    await db.apply(`update cash_movements set amount = 100`, 'corregir negativo')

    await db.apply(`update products set price = 10000000000 where id = 1`, 'seed fuera de tope')
    ;({ err } = await db.try(migOptIn))
    check('sobre-tope aborta aun con opt-in', err?.code === 'P0001' && /9\.999\.999\.999/.test(err.message), err?.code ?? 'NO FALLÓ')
    await db.apply(`update products set price = 1990`, 'corregir tope')

    await db.apply(`update admin_finances set amount = 8990.5 where id = 1`, 'seed centavos en admin_finances')
    ;({ err } = await db.try(migOptIn))
    check('centavos en admin_finances abortan aun con opt-in (no normalizable)', err?.code === 'P0001' && /sin normalización automática/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('no deja CHECK tras los abortos', (await db.constraints()).length === 0)
    await db.apply(`update admin_finances set amount = 8990 where id = 1`, 'corregir centavos')
    const { err: okErr } = await db.try(migOptIn)
    check('corregido el dato, aplica', okErr === null, okErr ? `${okErr.code} ${okErr.message.slice(0, 80)}` : 'ok')
  }

  // ------------------------------------------------------ G. catálogo raro
  console.log('\n== G. catálogo inesperado: columna ausente o tipo no soportado ==')
  {
    const db = await fresh(root, 'lab_missing')
    await db.apply(`alter table public.cash_movements drop column amount`, 'simular columna ausente')
    const { err } = await db.try(mig)
    check('columna ausente aborta con nombre exacto', err?.code === 'P0001' && /cash_movements\.amount/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('no crea CHECK a medias', (await db.constraints()).length === 0)
  }
  {
    const db = await fresh(root, 'lab_type')
    await db.apply(`alter table public.admin_finances alter column amount type text using amount::text`, 'amount -> text')
    const { err } = await db.try(mig)
    check('tipo no soportado aborta (admin_finances.amount text)', err?.code === 'P0001' && /admin_finances\.amount/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('tipo raro: no deja CHECK', (await db.constraints()).length === 0)
  }

  // ------------------------------------------ H. vistas / columnas generadas
  console.log('\n== H. dependientes: bloquean si la columna se ALTERA; warning si queda numeric ==')
  {
    const db = await fresh(root, 'lab_deps')
    await db.apply(`create view public.v_dte as select id, monto_total from public.sii_documents`, 'vista sobre monto_total')
    const { err } = await db.try(mig)
    check('vista sobre columna a ALTERAR aborta nombrando el objeto', err?.code === 'P0001' && /v_dte/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('deps: no deja CHECK', (await db.constraints()).length === 0)
    await db.apply(`drop view public.v_dte`, 'dropear vista')
    const { err: okErr } = await db.try(mig)
    check('sin la vista, aplica', okErr === null, okErr ? `${okErr.code} ${okErr.message.slice(0, 80)}` : 'ok')
  }
  {
    const db = await fresh(root, 'lab_gen')
    await db.apply(`alter table public.products add column precio_con_iva numeric generated always as (round(price * 1.19)) stored`, 'columna generada sobre products.price')
    const { err, notices } = await db.try(mig)
    check('columna generada sobre columna estable: aplica', err === null, err ? `${err.code} ${err.message.slice(0, 100)}` : 'ok')
    check('warning nombra la columna generada', notices.some((n) => /columna generada public\.products\.precio_con_iva/.test(n)),
      notices.find((n) => /precio_con_iva/.test(n)) ?? '—')
    check('la columna generada sigue calculando', num((await db.one('select precio_con_iva from public.products where id=1')).precio_con_iva) === Math.round(1990 * 1.19))
  }

  // ------------------------------------------------------------- I. rollback
  console.log('\n== I. rollback: guarda, dropeo de CHECK, DTE a integer, tracking y re-aplicación ==')
  {
    const db = await fresh(root, 'lab_rollback')
    await db.apply(mig, '052')
    await db.apply(`insert into supabase_migrations.schema_migrations (version, name) values ('052', '052_dinero_clp_consolidada.sql')`, 'tracking 052')
    await db.apply(`insert into public.sii_documents (monto_total) values (3000000000)`, 'DTE > int4')
    {
      const { err } = await db.try(down)
      check('rollback aborta con DTE > 2147483647 (P0001)', err?.code === 'P0001' && /2147483647|no caben exactas/.test(err.message), err?.code ?? 'NO FALLÓ')
      check('rollback abortado conserva los 15 CHECK', (await db.constraints()).length === 15)
      check('rollback abortado conserva el tracking 052', (await db.tracking()) === 1)
      check('rollback abortado no cambia el tipo DTE', (await db.allTypes()).find((t) => t.columna === 'monto_total')?.tipo === 'numeric')
    }
    await db.apply(`update public.sii_documents set monto_total = 2000000000 where monto_total = 3000000000`, 'bajar DTE a int4')
    {
      const { err } = await db.try(down)
      check('rollback con datos que caben: OK', err === null, err ? `${err.code} ${err.message.slice(0, 100)}` : 'ok')
    }
    check('rollback: 0 CHECK de la 052', (await db.constraints()).length === 0)
    const tipos = await db.allTypes()
    check('rollback: las 4 DTE vuelven a integer', DTE.every((c) => tipos.find((t) => t.tabla === 'sii_documents' && t.columna === c)?.tipo === 'integer'))
    check('rollback: borra el tracking 052', (await db.tracking()) === 0)
    {
      const { err } = await db.try(`update products set price = 1990.5 where id = 1`)
      check('rollback: products.price vuelve a aceptar centavos', err === null, err?.code ?? 'ok')
      await db.apply(`update products set price = 1990 where id = 1`, 'restaurar entero')
    }
    {
      const { err } = await db.try(down)
      check('rollback idempotente: correrlo de nuevo no falla', err === null, err ? `${err.code} ${err.message.slice(0, 80)}` : 'ok')
    }
    {
      const { err } = await db.try(mig)
      check('re-aplicar 052 después del rollback: OK', err === null, err ? `${err.code} ${err.message.slice(0, 120)}` : 'ok')
      const cs = await db.constraints()
      check('re-aplicar: 15 CHECK validadas', cs.length === 15 && cs.every((c) => c.convalidated), `${cs.length}`)
      const tiposRe = await db.allTypes()
      check('re-aplicar: 4 DTE en numeric', DTE.every((c) => tiposRe.find((t) => t.tabla === 'sii_documents' && t.columna === c)?.tipo === 'numeric'))
    }
  }
  {
    const db = await fresh(root, 'lab_down_guard')
    await db.apply(mig, '052')
    await db.apply(`alter table public.sii_documents drop constraint chk_sii_documents_mnt_neto_clp`, 'simular CHECK ausente')
    await db.apply(`update public.sii_documents set mnt_neto = 5.5 where id = 1`, 'decimal en mnt_neto sin CHECK')
    const { err } = await db.try(down)
    check('rollback aborta con decimales en mnt_neto', err?.code === 'P0001' && /mnt_neto/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('rollback abortado no cambia el tipo de monto_total', (await db.one(`select format_type(a.atttypid,a.atttypmod) as t from pg_attribute a where a.attrelid='public.sii_documents'::regclass and a.attname='monto_total'`)).t === 'numeric')
    await db.apply(`update public.sii_documents set mnt_neto = 5 where id = 1`, 'corregir decimal')
    const { err: okErr } = await db.try(down)
    check('corregido el decimal, rollback aplica', okErr === null, okErr ? `${okErr.code} ${okErr.message.slice(0, 80)}` : 'ok')
  }
  {
    const db = await fresh(root, 'lab_down_fresh')
    const { err } = await db.try(down)
    check('rollback sobre base sin 052 aplicada: no falla', err === null, err ? `${err.code} ${err.message.slice(0, 80)}` : 'ok')
    check('rollback sobre base sin 052: 0 CHECK', (await db.constraints()).length === 0)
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
