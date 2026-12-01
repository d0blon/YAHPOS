#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `053_dinero_clp_escala.sql` y del bundle `APPLY_053_sql_editor.sql`.
 *
 * Qué valida (sin tocar el proyecto vivo):
 *   1. H-14: `numeric(12,0)` y `bigint` REDONDEAN en asignación (1.5 -> 2).
 *      Es la evidencia de por qué 053 usa CHECK y no cambio de tipo.
 *   2. BD sin drift (forma de la real: 1764 products / 50 orders enteros):
 *      053 aplica, deja 9 CHECK VALIDADAS y 0 filas con centavos.
 *   3. La frontera rechaza después de 053 (SQLSTATE 23514): centavos, negativo,
 *      fuera de tope (10.000.000.000) y NaN. Acepta 1990.00 (escala 0) y NULL.
 *   4. Control negativo: `ai_usage_logs.cost_usd` (USD) sigue aceptando 0.5.
 *   5. BD con drift: sin autorización 053 ABORTA y no deja NADA (0 CHECK, datos
 *      intactos); con `yahpos.dinero_normalizar=on` redondea half-up y valida.
 *   6. Negativos y fuera de tope: abortan SIEMPRE, incluso con autorización.
 *   7. Catálogo inesperado (columna ausente): aborta con el nombre exacto.
 *   8. Vistas / columnas generadas que leen las columnas: warning, NO bloquean.
 *   9. Rollback: dropea los 9 CHECK y la base vuelve a aceptar centavos;
 *      re-aplicar 053 es idempotente.
 *  10. Bundle del SQL Editor: transaccional (falla -> no queda ni el registro ni
 *      el DDL), tracking de la versión, y re-aplicación idempotente.
 *
 * Uso: node supabase/verify/053/run_local.mjs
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

const baseline = read('supabase/verify/053/00_baseline.sql')
const seed = read('supabase/verify/053/10_seed.sql')
const mig = read('supabase/migrations/053_dinero_clp_escala.sql')
const down = read('supabase/rollbacks/053_dinero_clp_escala.down.sql')
const bundle = read('supabase/verify/053/APPLY_053_sql_editor.sql')

const COLS = [
  'chk_products_price_clp', 'chk_order_items_price_clp', 'chk_orders_total_clp',
  'chk_orders_discount_clp', 'chk_orders_shipping_cost_clp', 'chk_orders_service_fee_clp',
  'chk_orders_picker_incentive_clp', 'chk_payments_amount_clp', 'chk_cash_movements_amount_clp',
]
const COLS9 = [
  ['products', 'price'], ['order_items', 'price'], ['orders', 'total'],
  ['orders', 'discount'], ['orders', 'shipping_cost'], ['orders', 'service_fee'],
  ['orders', 'picker_incentive'], ['payments', 'amount'], ['cash_movements', 'amount'],
]

const STORE = '11111111-0000-4000-8000-000000000001'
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
  /** Ejecuta y devuelve el error (o null) + notices. Limpia la transacción si quedó abortada. */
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
    const r = await this.q(
      `select conname, convalidated from pg_constraint
        where conname = any($1::text[]) and connamespace = 'public'::regnamespace
        order by 1`, [COLS])
    return r.rows
  }
  async cents(tabla, col) {
    return num((await this.one(`select count(*) as n from public.${tabla} where ${col} is not null and ${col} <> trunc(${col})`)).n)
  }
  /** Centavos de las 9 columnas, secuencial (un solo client no admite concurrencia). */
  async allCents() {
    const out = []
    for (const [t, c] of COLS9) out.push(await this.cents(t, c))
    return out
  }
}

const dataDir = resolve(tmpdir(), `yahpos-lab-053-${Date.now()}`)
const port = 55100 + Math.floor(Math.random() * 3000)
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
try {
  console.log(`\n=== lab PostgreSQL 18 · puerto ${port} · data ${dataDir} ===`)
  await epg.initialise()
  await epg.start()

  const root = await openDb('postgres')
  dbs.push(root)
  for (const name of ['lab_demo', 'lab_clean', 'lab_drift', 'lab_deps', 'lab_neg', 'lab_missing', 'lab_bundle']) {
    await root.q(`drop database if exists ${name}`)
    await root.q(`create database ${name}`)
  }

  // ---------------------------------------------------------------- A. H-14
  console.log('\n== A. H-14: numeric(p,0) y bigint REDONDEAN en asignación ==')
  {
    const db = await openDb('lab_demo'); dbs.push(db)
    await db.apply(baseline, 'baseline')
    await db.apply(`insert into public.demo_escala (v_numeric_12_0, v_bigint) values (1.5, 1.5)`, 'insert 1.5')
    let r = await db.one('select v_numeric_12_0, v_bigint from public.demo_escala')
    check('numeric(12,0) convierte 1.5 en 2 SIN error', num(r.v_numeric_12_0) === 2, `valor=${r.v_numeric_12_0}`)
    check('bigint convierte 1.5 en 2 SIN error', num(r.v_bigint) === 2, `valor=${r.v_bigint}`)
    await db.apply(`insert into public.demo_escala (v_numeric_12_0, v_bigint) values (1990.4, 1990.5)`, 'insert 1990.4/1990.5')
    r = await db.one(`select v_numeric_12_0, v_bigint from public.demo_escala order by v_numeric_12_0 desc limit 1`)
    check('1990.4 se guarda como 1990 (drift escondido, no rechazado)', num(r.v_numeric_12_0) === 1990, `valor=${r.v_numeric_12_0}`)
    check('1990.5 se guarda como 1991 en bigint', num(r.v_bigint) === 1991, `valor=${r.v_bigint}`)
  }

  // -------------------------------------------------------------- B. limpia
  console.log('\n== B. BD sin drift (forma de la real): 053 aplica y valida ==')
  const clean = await openDb('lab_clean'); dbs.push(clean)
  await clean.apply(baseline, 'baseline'); await clean.apply(seed, 'seed')
  {
    const { notices } = await clean.apply(mig, '053')
    const cs = await clean.constraints()
    check('9 CHECK creadas y VALIDADAS', cs.length === 9 && cs.every((c) => c.convalidated), `${cs.length} convalidated=${cs.filter((c) => c.convalidated).length}`)
    check('aviso de drift vacío ("0 filas con centavos")', notices.some((n) => /drift: 0 filas con centavos/.test(n)), notices.find((n) => /drift/.test(n)) ?? '—')
    check('POST OK de la migración', notices.some((n) => /POST OK: 9 CHECK CLP validados/.test(n)), notices.find((n) => /POST OK/.test(n)) ?? '—')
    check('POST: 0 filas con centavos en las 9 columnas', (await clean.allCents()).every((n) => n === 0))
  }

  console.log('\n== C. la frontera rechaza centavos (23514) — y sólo eso ==')
  {
    const rejects = [
      ['update products set price = 1990.5 where id = 1', 'centavos en UPDATE'],
      [`insert into products (store_id, price) values ('${STORE}', 1.5)`, 'centavos en INSERT'],
      [`insert into products (store_id, price) values ('${STORE}', -1)`, 'negativo'],
      [`insert into products (store_id, price) values ('${STORE}', 10000000000)`, 'fuera de tope (10^10)'],
      [`insert into products (store_id, price) values ('${STORE}', 'NaN'::numeric)`, 'NaN'],
      [`insert into orders (total) values (1000.25)`, 'centavos en orders.total'],
      [`insert into payments (order_id, amount) values (1, 500.5)`, 'centavos en payments.amount'],
      [`insert into cash_movements (store_id, amount) values ('${STORE}', 250.5)`, 'centavos en cash_movements.amount'],
      [`update order_items set price = 1990.01 where id = 1`, 'centavos en order_items.price'],
      [`update orders set service_fee = 0.5 where id = 1`, 'centavos en orders.service_fee'],
      [`update orders set picker_incentive = 1.5 where id = 1`, 'centavos en orders.picker_incentive'],
    ]
    for (const [sql, label] of rejects) {
      const { err } = await clean.try(sql)
      check(`${label} -> 23514`, err?.code === '23514', err ? err.code : 'NO FALLÓ')
    }
    const okCases = [
      [`update products set price = 1990.00 where id = 1`, '1990.00 (escala 0) se acepta'],
      [`insert into order_items (order_id, product_id, quantity, price) values (1, 1, 1, null)`, 'NULL en order_items.price se acepta'],
      [`insert into ai_usage_logs (cost_usd) values (0.5)`, 'cost_usd (USD) sigue aceptando 0.5 — control negativo'],
      [`update orders set picker_incentive = 0 where id = 1`, 'picker_incentive = 0 entero se acepta'],
    ]
    for (const [sql, label] of okCases) {
      const { err } = await clean.try(sql)
      check(label, err === null, err ? `${err.code} ${err.message.slice(0, 60)}` : 'ok')
    }
  }

  console.log('\n== D. rollback 053 + re-aplicación idempotente ==')
  {
    await clean.apply(down, 'rollback 053')
    check('rollback: 0 CHECK chk_*_clp', (await clean.constraints()).length === 0)
    const { err } = await clean.try(`update products set price = 1990.5 where id = 1`)
    check('rollback: la base vuelve a aceptar centavos', err === null, err?.code ?? 'ok')
    await clean.apply(`update products set price = 1990 where id = 1`, 'restaurar entero')
    const { notices } = await clean.apply(mig, '053 de nuevo')
    const cs = await clean.constraints()
    check('re-aplicar: 9 CHECK validadas otra vez', cs.length === 9 && cs.every((c) => c.convalidated), `${cs.length}`)
    check('re-aplicar no duplica ni falla (idempotente)', notices.some((n) => /preflight OK/.test(n)))
  }

  // ---------------------------------------------------------------- E. drift
  console.log('\n== E. BD con drift: aborta sin autorización, redondea con opt-in ==')
  const drift = await openDb('lab_drift'); dbs.push(drift)
  await drift.apply(baseline, 'baseline'); await drift.apply(seed, 'seed')
  await drift.apply(`
    update products set price = 1990.5 where id = 1;
    update orders set total = 1000.5 where id = 1;
    update orders set total = 700.4  where id = 2;
    update order_items set price = 1250.49 where id = 2;
    update payments set amount = 1000.5 where id = 1;
    insert into cash_movements (store_id, type, amount) values ('${STORE}', 'ingreso', 500.5);
  `, 'seed con centavos')
  {
    const { err } = await drift.try(mig)
    check('sin autorización ABORTA (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje lista las columnas con drift', /products\.price=1/.test(err?.message ?? '') && /orders\.total=2/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 90))
    check('el mensaje dice cómo autorizar', /yahpos\.dinero_normalizar/.test(err?.message ?? ''))
    check('abortar no deja CHECK (transacción revertida)', (await drift.constraints()).length === 0)
    check('abortar no toca datos', num((await drift.one('select price from products where id=1')).price) === 1990.5)
  }
  {
    await drift.apply(`select set_config('yahpos.dinero_normalizar', 'on', false)`, 'opt-in del dueño')
    const { notices } = await drift.apply(mig, '053 con opt-in')
    const cs = await drift.constraints()
    check('con opt-in aplica y deja 9 CHECK validadas', cs.length === 9 && cs.every((c) => c.convalidated), `${cs.length}`)
    check('avisa el drift autorizado', notices.some((n) => /drift autorizado/.test(n)), notices.find((n) => /drift/.test(n)) ?? '—')
    check('normaliza las 5 columnas con drift', notices.filter((n) => /normalizado public\./.test(n)).length === 5, `${notices.filter((n) => /normalizado public\./.test(n)).length} columnas`)
    const v = await drift.one(`select
        (select price from products where id=1) as p,
        (select total from orders where id=1) as t1,
        (select total from orders where id=2) as t2,
        (select price from order_items where id=2) as oi,
        (select amount from payments where id=1) as pay,
        (select amount from cash_movements order by id limit 1) as cm`)
    check('round half-up: 1990.5 -> 1991', num(v.p) === 1991, `${v.p}`)
    check('round half-up: 1000.5 -> 1001', num(v.t1) === 1001, `${v.t1}`)
    check('round: 700.4 -> 700', num(v.t2) === 700, `${v.t2}`)
    check('round half-up: 1250.49 -> 1250', num(v.oi) === 1250, `${v.oi}`)
    check('round: payments 1000.5 -> 1001', num(v.pay) === 1001, `${v.pay}`)
    check('round: cash_movements 500.5 -> 501', num(v.cm) === 501, `${v.cm}`)
    check('tras normalizar, 0 filas con centavos en las 9', (await drift.allCents()).every((n) => n === 0))
    const { err } = await drift.try(`update products set price = 1990.5 where id = 1`)
    check('después de normalizar, el centavo vuelve rechazado (23514)', err?.code === '23514', err?.code ?? 'NO FALLÓ')
    await drift.apply(`select set_config('yahpos.dinero_normalizar', '', false)`, 'reset opt-in')
  }

  // ------------------------------------------------- F. negativos / tope
  console.log('\n== F. negativos y fuera de tope abortan SIEMPRE ==')
  const neg = await openDb('lab_neg'); dbs.push(neg)
  await neg.apply(baseline, 'baseline'); await neg.apply(seed, 'seed')
  await neg.apply(`insert into cash_movements (store_id, type, amount) values ('${STORE}', 'egreso', -100)`, 'seed negativo')
  {
    await neg.apply(`select set_config('yahpos.dinero_normalizar', 'on', false)`, 'opt-in')
    const { err } = await neg.try(mig)
    check('negativo aborta aun con opt-in', err?.code === 'P0001' && /montos negativos/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra la columna', /cash_movements\.amount/.test(err?.message ?? ''))
    await neg.apply(`update cash_movements set amount = 100`, 'corregir negativo')
    await neg.apply(`update products set price = 10000000000 where id = 1`, 'seed fuera de tope')
    const { err: err2 } = await neg.try(mig)
    check('fuera de tope aborta aun con opt-in', err2?.code === 'P0001' && /9\.999\.999\.999/.test(err2.message), err2?.code ?? 'NO FALLÓ')
    check('neg: no quedó ningún CHECK', (await neg.constraints()).length === 0)
    await neg.apply(`select set_config('yahpos.dinero_normalizar', '', false)`, 'reset opt-in')
  }

  // ------------------------------------------------------ G. catálogo raro
  console.log('\n== G. catálogo inesperado: columna ausente ==')
  const missing = await openDb('lab_missing'); dbs.push(missing)
  await missing.apply(baseline, 'baseline'); await missing.apply(seed, 'seed')
  await missing.apply(`alter table public.cash_movements drop column amount`, 'simular drift de esquema')
  {
    const { err } = await missing.try(mig)
    check('columna ausente aborta con nombre exacto', err?.code === 'P0001' && /cash_movements\.amount/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('no crea CHECK a medias', (await missing.constraints()).length === 0)
  }

  // ------------------------------------------ H. vistas / columnas generadas
  console.log('\n== H. vistas y columnas generadas: warning, no bloquean ==')
  const deps = await openDb('lab_deps'); dbs.push(deps)
  await deps.apply(baseline, 'baseline'); await deps.apply(seed, 'seed')
  await deps.apply(`
    create view public.v_totales as select id, total from public.orders;
    alter table public.products
      add column precio_con_iva numeric generated always as (round(price * 1.19)) stored;
  `, 'vista + columna generada')
  {
    const { err, notices } = await deps.try(mig)
    check('053 aplica igual', err === null, err ? `${err.code} ${err.message.slice(0, 80)}` : 'ok')
    check('warning nombra la vista', notices.some((n) => /v_totales/.test(n)), notices.find((n) => /v_totales/.test(n)) ?? '—')
    check('warning nombra la columna generada', notices.some((n) => /columna generada public\.products\.precio_con_iva/.test(n)), notices.find((n) => /precio_con_iva/.test(n)) ?? '—')
    check('9 CHECK validadas con dependientes presentes', (await deps.constraints()).filter((c) => c.convalidated).length === 9)
    const g = await deps.one('select precio_con_iva from public.products where id = 1')
    check('la columna generada sigue calculando', num(g.precio_con_iva) === Math.round(1990 * 1.19), `${g.precio_con_iva}`)
  }

  // ------------------------------------------------------------- I. bundle
  console.log('\n== I. bundle del SQL Editor: transaccional + tracking ==')
  const bun = await openDb('lab_bundle'); dbs.push(bun)
  await bun.apply(baseline, 'baseline'); await bun.apply(seed, 'seed')
  await bun.apply(`update products set price = 1990.5 where id = 1; update orders set total = 1000.5 where id = 1;`, 'seed con centavos')
  {
    const { err } = await bun.try(bundle)
    check('bundle sin opt-in aborta por drift', err?.code === 'P0001' && /drift con centavos/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('bundle abortado NO deja CHECK', (await bun.constraints()).length === 0)
    const sinTabla = await bun.one(`select to_regclass('supabase_migrations.schema_migrations') is null as missing`)
    check('bundle abortado NO registra la versión 053', sinTabla.missing === true, 'la tabla de tracking ni siquiera existe (rollback total)')
    check('bundle abortado no toca datos', num((await bun.one('select price from products where id=1')).price) === 1990.5)

    const bundleOptIn = bundle.replace(
      "-- select set_config('yahpos.dinero_normalizar', 'on', true);",
      "select set_config('yahpos.dinero_normalizar', 'on', true);")
    check('el bundle trae la línea de opt-in comentada (editable)', bundleOptIn !== bundle)
    const { err: e2, notices } = await bun.try(bundleOptIn)
    check('bundle con opt-in aplica en una transacción', e2 === null, e2 ? `${e2.code} ${e2.message.slice(0, 120)}` : 'ok')
    const cs = await bun.constraints()
    check('9 CHECK validadas', cs.length === 9 && cs.every((c) => c.convalidated), `${cs.length}`)
    check('registra la versión 053', num((await bun.one(`select count(*) as n from supabase_migrations.schema_migrations where version='053'`)).n) === 1)
    check('el opt-in quedó leído (drift autorizado)', notices.some((n) => /drift autorizado/.test(n)), notices.find((n) => /drift|normalizado/.test(n)) ?? '—')
    check('redondeó products.price 1990.5 -> 1991', num((await bun.one('select price from products where id=1')).price) === 1991)

    await bun.apply(down, 'rollback 053')
    check('rollback deja 0 CHECK', (await bun.constraints()).length === 0)
    const before = num((await bun.one(`select count(*) as n from supabase_migrations.schema_migrations where version='053'`)).n)
    const { err: e3 } = await bun.try(bundle)
    check('re-aplicar bundle sin drift no re-registra (idempotente)', e3 === null, e3 ? `${e3.code}` : 'ok')
    const after = num((await bun.one(`select count(*) as n from supabase_migrations.schema_migrations where version='053'`)).n)
    check('el rollback borró el tracking (0) y el re-aplicar lo dejó en 1', before === 0 && after === 1, `antes=${before} después=${after}`)
    check('re-aplicado: 9 CHECK validadas', (await bun.constraints()).filter((c) => c.convalidated).length === 9)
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
