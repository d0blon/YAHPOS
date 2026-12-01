#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `055_dinero_columnas_sin_contrato.sql` y de su rollback.
 *
 * Qué valida (sin tocar el proyecto vivo):
 *   A. El bug existe antes de 055: `admin_finances.amount = 0.5` y
 *      `reference_price = 1990.5` se ACEPTAN. Y un `bigint` guarda 1990.5 como
 *      1991 sin error: es la evidencia de por qué 055 usa CHECK y no cambio de tipo.
 *   B. BD sin drift (forma de la real): 055 aplica, deja 2 CHECK VALIDADAS, la
 *      fórmula es la de 053 (trunc + tope), no crea CHECK de más, no toca datos y
 *      el NOT NULL de `amount` sobrevive.
 *   C. La frontera rechaza con 23514: centavos, negativos, fuera de tope y NaN en
 *      las 2 columnas. Acepta 0, 9.999.999.999, 1000.00 y NULL.
 *   D. Controles negativos del ADR-012: `ai_usage_logs.cost_usd` (USD) y
 *      `subscription_tiers.price` (deprecada) siguen aceptando 0.5.
 *   E. Aplicar dos veces: sin error ni duplicados.
 *   F. Rollback: 0 CHECK, la base vuelve a aceptar centavos; re-aplicar cierra el ciclo.
 *   G. Drift con centavos: ABORTA (P0001) sin normalizar y sin dejar CHECK.
 *   H. Negativos y fuera de tope: ABORTAN siempre, nombrando la columna.
 *   I. Columna ausente: aborta nombrando la columna exacta.
 *   J. Tipo inesperado: sobre `bigint` y sobre `numeric(12,0)` el CHECK sería inerte,
 *      así que el preflight ABORTA nombrando la columna y su tipo.
 *   K. Vistas y columnas generadas que leen las columnas: warning, NO bloquean.
 *
 * Uso: node supabase/verify/055/run_local.mjs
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

const baseline = read('supabase/verify/055/00_baseline.sql')
const seed = read('supabase/verify/055/10_seed.sql')
const mig = read('supabase/migrations/055_dinero_columnas_sin_contrato.sql')
const down = read('supabase/rollbacks/055_dinero_columnas_sin_contrato.down.sql')

const CHK_AMOUNT = 'chk_admin_finances_amount_clp'
const CHK_REF = 'chk_master_catalog_products_reference_price_clp'
const COLS = [CHK_AMOUNT, CHK_REF]
const OBJ = [['admin_finances', 'amount'], ['master_catalog_products', 'reference_price']]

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
  /** Los 2 CHECK de 055. */
  async constraints() {
    const r = await this.q(
      `select conname, convalidated, pg_get_constraintdef(oid) as def
         from pg_constraint
        where conname = any($1::text[]) and connamespace = 'public'::regnamespace
        order by 1`, [COLS])
    return r.rows
  }
  /** TODOS los CHECK `chk_*_clp` de public: prueba que 055 no creó de más. */
  async allClp() {
    const r = await this.q(
      `select conname from pg_constraint
        where conname like 'chk\\_%\\_clp' and connamespace = 'public'::regnamespace
        order by 1`)
    return r.rows.map((x) => x.conname)
  }
  async cents(tabla, col) {
    return num((await this.one(`select count(*) as n from public.${tabla} where ${col} is not null and ${col} <> trunc(${col})`)).n)
  }
  async allCents() {
    const out = []
    for (const [t, c] of OBJ) out.push(await this.cents(t, c))
    return out
  }
  /** Forma de los datos: filas + suma, para probar que el DDL no los tocó. */
  async shape() {
    const a = await this.one('select count(*) as n from public.admin_finances')
    const m = await this.one('select count(*) as n, sum(reference_price) as s from public.master_catalog_products')
    return { admin: num(a.n), ref: num(m.n), suma: num(m.s) }
  }
  async typeOf(tabla, col) {
    return (await this.one(
      `select data_type, numeric_precision, numeric_scale
         from information_schema.columns
        where table_schema='public' and table_name=$1 and column_name=$2`, [tabla, col]))
  }
}

const dataDir = resolve(tmpdir(), `yahpos-lab-055-${Date.now()}`)
const port = 56100 + Math.floor(Math.random() * 3000)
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
  const NAMES = ['lab_bug', 'lab_clean', 'lab_drift', 'lab_neg', 'lab_tope', 'lab_missing',
                 'lab_tipo_entero', 'lab_tipo_escala', 'lab_deps']
  for (const name of NAMES) {
    await root.q(`drop database if exists ${name}`)
    await root.q(`create database ${name}`)
  }

  // ------------------------------------------------------------------- A. bug
  console.log('\n== A. antes de 055 el centavo ENTRA (el bug) — y un tipo entero lo redondea ==')
  const bug = await openDb('lab_bug'); dbs.push(bug)
  await bug.apply(baseline, 'baseline'); await bug.apply(seed, 'seed')
  {
    let r = await bug.try(`insert into public.admin_finances (amount, type) values (0.5, 'expense')`)
    check('antes de 055: admin_finances.amount = 0.5 se ACEPTA', r.err === null, r.err ? r.err.code : 'ok (sin CHECK)')
    r = await bug.try(`update public.master_catalog_products set reference_price = 1990.5 where sku = '7804454001506'`)
    check('antes de 055: reference_price = 1990.5 se ACEPTA', r.err === null, r.err ? r.err.code : 'ok (sin CHECK)')
    check('antes de 055: 0 CHECK chk_*_clp en public', (await bug.allClp()).length === 0)

    await bug.apply(`insert into public.demo_tipo_entero (v_bigint) values (1990.5)`, 'demo bigint')
    const d = await bug.one('select v_bigint from public.demo_tipo_entero')
    check('un bigint guarda 1990.5 como 1991 SIN error (por eso NO se cambia el tipo)', num(d.v_bigint) === 1991, `valor=${d.v_bigint}`)
  }

  // ----------------------------------------------------------------- limpia
  console.log('\n== B. BD sin drift (forma de la real): 055 aplica y deja 2 CHECK validadas ==')
  const clean = await openDb('lab_clean'); dbs.push(clean)
  await clean.apply(baseline, 'baseline'); await clean.apply(seed, 'seed')
  const preShape = await clean.shape()
  {
    const { err, notices } = await clean.try(mig)
    check('055 aplica sin error', err === null, err ? `${err.code} ${err.message.slice(0, 120)}` : 'ok')
    check('preflight OK con el information_schema de las 2 columnas',
      notices.some((n) => /preflight OK: 2 columnas presentes/.test(n)),
      notices.find((n) => /preflight OK/.test(n)) ?? '—')
    check('el preflight registra type=numeric scale=sin escala nullable=NO/YES',
      notices.some((n) => /scale=sin escala/.test(n)), notices.find((n) => /scale=/.test(n)) ?? '—')
    check('aviso de drift vacío ("0 filas con centavos")',
      notices.some((n) => /drift: 0 filas con centavos/.test(n)), notices.find((n) => /drift/.test(n)) ?? '—')
    check('POST OK de la migración ("2 CHECK CLP validados")',
      notices.some((n) => /POST OK: 2 CHECK CLP validados/.test(n)), notices.find((n) => /POST OK/.test(n)) ?? '—')

    const cs = await clean.constraints()
    check('2 CHECK creadas y VALIDADAS', cs.length === 2 && cs.every((c) => c.convalidated),
      `${cs.length} convalidated=${cs.filter((c) => c.convalidated).length}`)
    check('la fórmula es la de 053 (trunc + tope) en las 2',
      cs.every((c) => /trunc\(/.test(c.def) && /9999999999/.test(c.def)),
      cs.map((c) => c.def.replace(/\s+/g, ' ')).join(' || ').slice(0, 200))
    check('no creó CHECK de más: sólo 2 chk_*_clp en public', (await clean.allClp()).length === 2,
      (await clean.allClp()).join(', '))
    check('POST: 0 filas con centavos en las 2 columnas', (await clean.allCents()).every((n) => n === 0))

    const postShape = await clean.shape()
    check('datos intactos: mismas filas y misma suma',
      postShape.admin === preShape.admin && postShape.ref === preShape.ref && postShape.suma === preShape.suma,
      JSON.stringify(postShape))

    const t1 = await clean.typeOf('admin_finances', 'amount')
    const t2 = await clean.typeOf('master_catalog_products', 'reference_price')
    check('030: los tipos siguen siendo numeric sin escala',
      t1.data_type === 'numeric' && t1.numeric_scale === null && t2.data_type === 'numeric' && t2.numeric_scale === null,
      `amount=${t1.data_type}/${t1.numeric_scale} ref=${t2.data_type}/${t2.numeric_scale}`)

    const n1 = await clean.try(`insert into public.admin_finances (amount) values (null)`)
    check('NOT NULL de admin_finances.amount sobrevive (null -> 23502)', n1.err?.code === '23502', n1.err?.code ?? 'NO FALLÓ')
  }

  console.log('\n== C. la frontera: 23514 en centavos, negativos, tope y NaN ==')
  {
    const rejects = [
      [`insert into public.admin_finances (amount, type) values (0.5, 'expense')`, 'amount = 0.5'],
      [`insert into public.admin_finances (amount, type) values (-1, 'expense')`, 'amount = -1'],
      [`insert into public.admin_finances (amount, type) values (10000000000, 'income')`, 'amount = 10^10'],
      [`insert into public.admin_finances (amount, type) values ('NaN'::numeric, 'income')`, 'amount = NaN'],
      [`update public.master_catalog_products set reference_price = 1990.5 where sku = '7804454001506'`, 'reference_price = 1990.5 (UPDATE)'],
      [`insert into public.master_catalog_products (sku, name, reference_price) values ('X1', 'x', 1.5)`, 'reference_price = 1.5 (INSERT)'],
      [`insert into public.master_catalog_products (sku, name, reference_price) values ('X2', 'x', -1)`, 'reference_price = -1'],
      [`insert into public.master_catalog_products (sku, name, reference_price) values ('X3', 'x', 10000000000)`, 'reference_price = 10^10'],
      [`insert into public.master_catalog_products (sku, name, reference_price) values ('X4', 'x', 'NaN'::numeric)`, 'reference_price = NaN'],
    ]
    for (const [sql, label] of rejects) {
      const { err } = await clean.try(sql)
      check(`${label} -> 23514`, err?.code === '23514', err ? err.code : 'NO FALLÓ')
    }
    const okCases = [
      [`insert into public.admin_finances (amount, type) values (0, 'income')`, 'amount = 0 se acepta'],
      [`insert into public.admin_finances (amount, type) values (9999999999, 'income')`, 'amount = 9.999.999.999 (tope) se acepta'],
      [`insert into public.admin_finances (amount, type) values (1000.00, 'income')`, 'amount = 1000.00 (escala 0) se acepta'],
      [`insert into public.master_catalog_products (sku, name, reference_price) values ('X5', 'x', null)`, 'reference_price = NULL se acepta (hay 25 nulos en vivo)'],
      [`insert into public.master_catalog_products (sku, name, reference_price) values ('X6', 'x', 0)`, 'reference_price = 0 se acepta'],
      [`insert into public.master_catalog_products (sku, name, reference_price) values ('X7', 'x', 9999999999)`, 'reference_price = 9.999.999.999 (tope) se acepta'],
    ]
    for (const [sql, label] of okCases) {
      const { err } = await clean.try(sql)
      check(label, err === null, err ? `${err.code} ${err.message.slice(0, 70)}` : 'ok')
    }
    check('después de la frontera sigue sin haber centavos', (await clean.allCents()).every((n) => n === 0))
  }

  console.log('\n== D. controles negativos: USD y subscription_tiers.price intactos ==')
  {
    const { err } = await clean.try(`insert into public.ai_usage_logs (cost_usd) values (0.5)`)
    check('ai_usage_logs.cost_usd (USD) sigue aceptando 0.5', err === null, err ? err.code : 'ok')
    const { err: e2 } = await clean.try(`update public.subscription_tiers set price = 0.5 where name = 'Pro'`)
    check('subscription_tiers.price (deprecada) sigue aceptando 0.5 — 055 no le puso CHECK', e2 === null, e2 ? e2.code : 'ok')
    check('ningún CHECK menciona subscription_tiers',
      (await clean.allClp()).every((n) => !/subscription_tiers/.test(n)), (await clean.allClp()).join(', '))
    check('ningún CHECK menciona cost_usd',
      (await clean.allClp()).every((n) => !/cost_usd/.test(n)))
  }

  console.log('\n== E. aplicar dos veces: sin error ni duplicados ==')
  {
    const { err, notices } = await clean.try(mig)
    check('la segunda aplicación no falla', err === null, err ? `${err.code} ${err.message.slice(0, 100)}` : 'ok')
    check('la segunda aplicación repite el preflight OK', notices.some((n) => /preflight OK: 2 columnas/.test(n)))
    const cs = await clean.constraints()
    check('siguen siendo 2 CHECK (no 4) y las 2 validadas', cs.length === 2 && cs.every((c) => c.convalidated), `${cs.length}`)
    check('siguen sin centavos', (await clean.allCents()).every((n) => n === 0))
  }

  console.log('\n== F. rollback: 0 CHECK y la base vuelve a aceptar centavos ==')
  {
    await clean.apply(down, 'rollback 055')
    check('rollback: 0 CHECK chk_*_clp en public', (await clean.allClp()).length === 0)
    const { err } = await clean.try(`insert into public.admin_finances (amount, type) values (0.5, 'expense')`)
    check('rollback: admin_finances.amount vuelve a aceptar centavos', err === null, err?.code ?? 'ok')
    const { err: e2 } = await clean.try(`update public.master_catalog_products set reference_price = 1990.5 where sku = '7804454001506'`)
    check('rollback: reference_price vuelve a aceptar centavos', e2 === null, e2?.code ?? 'ok')
    await clean.apply(`delete from public.admin_finances where amount = 0.5`, 'limpiar la fila con centavos')
    await clean.apply(`update public.master_catalog_products set reference_price = 990 where sku = '7804454001506'`, 'restaurar entero')
    await clean.apply(`delete from public.admin_finances where amount in (0, 9999999999, 1000)`, 'limpiar frontera')
    await clean.apply(`delete from public.master_catalog_products where sku like 'X%'`, 'limpiar frontera')

    await clean.apply(down, 'rollback 055 otra vez')
    check('rollback dos veces: no falla y sigue en 0 CHECK', (await clean.allClp()).length === 0)

    const { notices } = await clean.apply(mig, '055 de nuevo')
    const cs = await clean.constraints()
    check('re-aplicar: 2 CHECK validadas otra vez', cs.length === 2 && cs.every((c) => c.convalidated), `${cs.length}`)
    check('re-aplicar: preflight OK (idempotente)', notices.some((n) => /preflight OK/.test(n)))
    check('re-aplicar: 0 filas con centavos', (await clean.allCents()).every((n) => n === 0))
  }

  // ------------------------------------------------------------------ G. drift
  console.log('\n== G. drift con centavos: ABORTA sin normalizar y sin dejar CHECK ==')
  const drift = await openDb('lab_drift'); dbs.push(drift)
  await drift.apply(baseline, 'baseline'); await drift.apply(seed, 'seed')
  await drift.apply(`
    insert into public.admin_finances (amount, type) values (1234.5, 'expense');
    update public.master_catalog_products set reference_price = 1990.5 where sku = '7804454001506';
    update public.master_catalog_products set reference_price = 700.25 where sku = '7804454001520';
  `, 'seed con centavos')
  {
    const before = await drift.shape()
    const { err } = await drift.try(mig)
    check('con una fila con centavos ABORTA (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje lista admin_finances.amount=1', /admin_finances\.amount=1/.test(err?.message ?? ''),
      (err?.message ?? '').slice(0, 140))
    check('el mensaje lista master_catalog_products.reference_price=2', /master_catalog_products\.reference_price=2/.test(err?.message ?? ''))
    check('el mensaje dice que NO normaliza', /NO normaliza/.test(err?.message ?? ''))
    check('abortar no deja CHECK (transacción revertida)', (await drift.allClp()).length === 0)
    const after = await drift.shape()
    check('abortar no toca datos (misma forma)', JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after))
    const v = await drift.one(`select amount from public.admin_finances limit 1`)
    check('el centavo sigue ahí, sin redondear: 1234.5', num(v.amount) === 1234.5, `${v.amount}`)
    const v2 = await drift.one(`select reference_price from public.master_catalog_products where sku='7804454001520'`)
    check('700.25 sigue siendo 700.25 (no se redondeó)', num(v2.reference_price) === 700.25, `${v2.reference_price}`)
  }

  // -------------------------------------------------------------- H. negativos
  console.log('\n== H. negativos y fuera de tope: ABORTAN siempre, nombrando la columna ==')
  const neg = await openDb('lab_neg'); dbs.push(neg)
  await neg.apply(baseline, 'baseline'); await neg.apply(seed, 'seed')
  await neg.apply(`insert into public.admin_finances (amount, type) values (-100, 'expense')`, 'seed negativo')
  {
    const { err } = await neg.try(mig)
    check('negativo ABORTA (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra admin_finances.amount', /admin_finances\.amount=1/.test(err?.message ?? ''))
    check('el mensaje dice que es CLP >= 0', /CLP entero >= 0/.test(err?.message ?? ''))
    check('no dejó CHECK', (await neg.allClp()).length === 0)
    check('el negativo sigue intacto', num((await neg.one('select amount from public.admin_finances limit 1')).amount) === -100)
  }
  const tope = await openDb('lab_tope'); dbs.push(tope)
  await tope.apply(baseline, 'baseline'); await tope.apply(seed, 'seed')
  await tope.apply(`update public.master_catalog_products set reference_price = 10000000000 where sku = '7804454001506'`, 'seed sobre tope')
  {
    const { err } = await tope.try(mig)
    check('fuera de tope ABORTA (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra reference_price y el tope', /reference_price=1/.test(err?.message ?? '') && /9\.999\.999\.999/.test(err?.message ?? ''))
    check('no dejó CHECK', (await tope.allClp()).length === 0)
  }

  // ------------------------------------------------------------- I. ausente
  console.log('\n== I. columna ausente: aborta nombrando la columna ==')
  const missing = await openDb('lab_missing'); dbs.push(missing)
  await missing.apply(baseline, 'baseline'); await missing.apply(seed, 'seed')
  await missing.apply(`alter table public.master_catalog_products drop column reference_price`, 'simular drift de esquema')
  {
    const { err } = await missing.try(mig)
    check('columna ausente aborta con el nombre exacto', err?.code === 'P0001' && /master_catalog_products\.reference_price/.test(err.message),
      err?.code ?? 'NO FALLÓ')
    check('no crea CHECK a medias (tampoco el de admin_finances)', (await missing.allClp()).length === 0)
    check('no crea el CHECK de la columna que sí existía', (await missing.constraints()).length === 0)
  }

  // ------------------------------------------------------- J. tipo inesperado
  console.log('\n== J. tipo inesperado (bigint / numeric(12,0)): aborta, el CHECK sería inerte ==')
  const te = await openDb('lab_tipo_entero'); dbs.push(te)
  await te.apply(baseline, 'baseline'); await te.apply(seed, 'seed')
  await te.apply(`
    drop table public.admin_finances;
    create table public.admin_finances (
      id bigint generated always as identity primary key,
      store_id uuid,
      amount bigint not null,
      type varchar(10),
      description text
    );
    insert into public.admin_finances (amount, type) values (1990.5, 'expense');
  `, 'amount bigint')
  {
    const { err } = await te.try(mig)
    check('amount bigint aborta (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra admin_finances.amount (bigint)',
      /admin_finances\.amount \(bigint\)/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 140))
    check('el mensaje explica que el CHECK sería inerte', /INERTE/.test(err?.message ?? ''))
    check('el centavo ya se guardó redondeado: 1991 (lo que 055 evita)',
      num((await te.one('select amount from public.admin_finances limit 1')).amount) === 1991)
    check('no dejó CHECK', (await te.allClp()).length === 0)
  }
  const ts = await openDb('lab_tipo_escala'); dbs.push(ts)
  await ts.apply(baseline, 'baseline'); await ts.apply(seed, 'seed')
  await ts.apply(`
    drop table public.master_catalog_products;
    create table public.master_catalog_products (
      id bigint generated always as identity primary key,
      sku varchar not null unique,
      name varchar not null,
      reference_price numeric(12,0)
    );
    insert into public.master_catalog_products (sku, name, reference_price) values ('7804454001506', 'Arroz 1kg', 990);
  `, 'reference_price numeric(12,0)')
  {
    const { err } = await ts.try(mig)
    check('reference_price numeric(12,0) aborta (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje lo nombra con su tipo',
      /master_catalog_products\.reference_price \(numeric\)/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 140))
    check('no dejó CHECK (ni el de admin_finances)', (await ts.allClp()).length === 0)
  }

  // ------------------------------------------------------ K. vistas / generadas
  console.log('\n== K. vistas y columnas generadas: warning, no bloquean ==')
  const deps = await openDb('lab_deps'); dbs.push(deps)
  await deps.apply(baseline, 'baseline'); await deps.apply(seed, 'seed')
  await deps.apply(`
    create view public.v_catalogo_ref as select sku, reference_price from public.master_catalog_products;
    alter table public.admin_finances
      add column amount_con_iva numeric generated always as (round(amount * 1.19)) stored;
  `, 'vista + columna generada')
  {
    const { err, notices } = await deps.try(mig)
    check('055 aplica igual con dependientes presentes', err === null, err ? `${err.code} ${err.message.slice(0, 100)}` : 'ok')
    check('el warning nombra la vista v_catalogo_ref',
      notices.some((n) => /v_catalogo_ref/.test(n)), notices.find((n) => /v_catalogo_ref/.test(n)) ?? '—')
    check('el warning nombra la columna generada amount_con_iva',
      notices.some((n) => /columna generada public\.admin_finances\.amount_con_iva/.test(n)),
      notices.find((n) => /amount_con_iva/.test(n)) ?? '—')
    check('2 CHECK validadas con dependientes presentes',
      (await deps.constraints()).filter((c) => c.convalidated).length === 2)
    await deps.apply(`insert into public.admin_finances (amount, type) values (1000, 'income')`, 'fila para la generada')
    const g = await deps.one(`select amount_con_iva from public.admin_finances where amount = 1000`)
    check('la columna generada sigue calculando (1000 -> 1190)', num(g.amount_con_iva) === 1190, `${g.amount_con_iva}`)
    const v = await deps.one(`select count(*) as n from public.v_catalogo_ref`)
    check('la vista sigue leyendo', num(v.n) === 14, `${v.n} filas`)
    const { err: e2 } = await deps.try(`insert into public.admin_finances (amount, type) values (0.5, 'income')`)
    check('y el CHECK sigue rechazando el centavo con la generada presente (23514)', e2?.code === '23514', e2?.code ?? 'NO FALLÓ')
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
