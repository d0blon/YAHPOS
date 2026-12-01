#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `054_dinero_dte_numeric.sql` y de su rollback.
 *
 * Qué valida (sin tocar el proyecto vivo):
 *   A. El bug, reproducido antes de la migración: `monto_total = 3_000_000_000`
 *      (y 2_147_483_648) revientan con 22003 en la columna int32.
 *   B. Después de 054: las 4 columnas quedan en `numeric` sin escala, con 4 CHECK
 *      `convalidated`, los datos intactos, NOT NULL intacto y el tope
 *      9.999.999.999 vigente: 3_000_000_000 / 2_147_483_648 / 9_999_999_999 entran.
 *   C. La frontera rechaza con 23514: 10_000_000_000, negativo, NaN y —el caso que
 *      justifica el tipo— `1490.5` y `mnt_neto = 0.5` (con bigint se guardaban 1491/1).
 *      Control negativo: una columna `bigint` de verdad guarda 0.5 como 1 sin error.
 *   D. Idempotencia: aplicar 054 dos veces no falla ni duplica CHECK (4, no 8).
 *   E. Rollback: ABORTA si hay filas > 2_147_483_647; ABORTA si hay decimales
 *      (el cast numeric -> int4 redondearía en silencio); sin esas filas revierte a
 *      integer y dropea los CHECK, y la base vuelve a fallar con 22003 (el bug vuelve).
 *      Ciclo rollback -> re-aplicación probado.
 *   F. Catálogo inesperado: columna ausente -> aborta nombrando la columna.
 *   G. Dependientes: vista y columna generada -> aborta nombrando el objeto
 *      (un ALTER COLUMN TYPE las rompe; acá el reporte es bloqueante, a diferencia de 053).
 *   H. Tolerancia a una 054-bigint previa: `bigint -> numeric` (exacto) y el CHECK
 *      vuelve a rechazar el centavo.
 *
 * Uso: node supabase/verify/054/run_local.mjs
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

const baseline = read('supabase/verify/054/00_baseline.sql')
const seed = read('supabase/verify/054/10_seed.sql')
const mig = read('supabase/migrations/054_dinero_dte_numeric.sql')
const down = read('supabase/rollbacks/054_dinero_dte_numeric.down.sql')

const STORE = '11111111-0000-4000-8000-000000000001'
const COLS = ['monto_total', 'mnt_neto', 'mnt_exe', 'mnt_iva']
const CHECKS = COLS.map((c) => `chk_sii_documents_${c}_clp`)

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
  async types() {
    const r = await this.q(
      `select attname, format_type(atttypid, atttypmod) as tipo
         from pg_attribute
        where attrelid = 'public.sii_documents'::regclass
          and attname = any($1::text[]) and attnum > 0 and not attisdropped
        order by 1`, [COLS])
    return Object.fromEntries(r.rows.map((x) => [x.attname, x.tipo]))
  }
  async constraints() {
    const r = await this.q(
      `select conname, convalidated from pg_constraint
        where conname = any($1::text[]) and connamespace = 'public'::regnamespace
        order by 1`, [CHECKS])
    return r.rows
  }
  async countAllChecks() {
    return num((await this.one(
      `select count(*) as n from pg_constraint
        where conrelid = 'public.sii_documents'::regclass
          and conname like 'chk\\_sii\\_documents\\_%\\_clp'`)).n)
  }
  async allNumeric() { return Object.values(await this.types()).every((t) => t === 'numeric') }
  async allInteger() { return Object.values(await this.types()).every((t) => t === 'integer') }
  async allInt8() { return Object.values(await this.types()).every((t) => t === 'bigint') }
  /** Inserta un documento con monto_total y (opcional) desglose; devuelve el error. */
  async insertDoc(montoTotal, extraCols = '', extraVals = '') {
    const cols = extraCols ? `, ${extraCols}` : ''
    const vals = extraCols ? `, ${extraVals}` : ''
    const { err } = await this.try(
      `insert into public.sii_documents (store_id, folio, tipo_dte, monto_total, xml_content, metadata${cols})
       values ('${STORE}', 900, 39, ${montoTotal}, '<DTE/>', '{"test": true}'::jsonb${vals})`)
    return err
  }
}

const dataDir = resolve(tmpdir(), `yahpos-lab-054-${Date.now()}`)
const port = 55170 + Math.floor(Math.random() * 3000)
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
  const names = ['lab_main', 'lab_rb_big', 'lab_rb_frac', 'lab_rb_ok', 'lab_missing', 'lab_view', 'lab_gen', 'lab_bigint', 'lab_typmod']
  for (const name of names) {
    await root.q(`drop database if exists ${name}`)
    await root.q(`create database ${name}`)
  }
  const fresh = async (name) => {
    const db = await openDb(name); dbs.push(db)
    await db.apply(baseline, `${name}: baseline`)
    await db.apply(seed, `${name}: seed`)
    return db
  }

  // ============================================================ A. el bug
  console.log('\n== A. antes de 054: el DTE > 2,1 mil millones revienta (22003) ==')
  const main = await fresh('lab_main')
  {
    const e1 = await main.insertDoc('3000000000')
    check('monto_total=3_000_000_000 en int32 -> 22003 (el bug)', e1?.code === '22003', e1 ? `${e1.code} ${e1.message.slice(0, 60)}` : 'NO FALLÓ')
    const e2 = await main.insertDoc('2147483647')
    check('monto_total=2_147_483_647 (máx int32) todavía entra', e2 === null, e2?.code ?? 'ok')
    const e3 = await main.insertDoc('2147483648')
    check('monto_total=2_147_483_648 -> 22003 (el primer valor del contrato que no cabe)', e3?.code === '22003', e3?.code ?? 'NO FALLÓ')
  }
  // limpiar la fila 2_147_483_647 para los tests de rollback del final
  await main.apply(`delete from public.sii_documents where folio = 900`, 'limpiar')

  // ==================================================== B/C/D. migración
  console.log('\n== B. 054 aplica: 4 columnas en numeric + 4 CHECK validadas ==')
  {
    const { notices } = await main.apply(mig, '054')
    const t = await main.types()
    check('las 4 columnas quedan en numeric', await main.allNumeric(), JSON.stringify(t))
    check('aviso del catálogo (information_schema) impreso', notices.some((n) => /054 preflight information_schema/.test(n)), notices.find((n) => /information_schema/.test(n))?.slice(0, 120) ?? '—')
    check('el catálogo PRE dice data_type=integer, precision 32 y monto_total is_nullable=NO', notices.some((n) => /monto_total: data_type=integer numeric_precision=32 numeric_scale=0 is_nullable=NO/.test(n)), notices.find((n) => /monto_total: data_type/.test(n))?.slice(0, 140) ?? '—')
    check('preflight OK (4 columnas, sin dependientes)', notices.some((n) => /054 preflight OK/.test(n)), notices.find((n) => /preflight OK/.test(n)) ?? '—')
    check('4 NOTICE de conversión integer -> numeric', notices.filter((n) => /integer -> numeric/.test(n)).length === 4, `${notices.filter((n) => /integer -> numeric/.test(n)).length}`)
    const cs = await main.constraints()
    check('4 CHECK creadas y VALIDADAS', cs.length === 4 && cs.every((c) => c.convalidated), `${cs.length} convalidated=${cs.filter((c) => c.convalidated).length}`)
    check('POST OK de la migración', notices.some((n) => /POST OK: 4 columnas en numeric/.test(n)), notices.find((n) => /POST OK/.test(n)) ?? '—')
    const iso = await main.one(
      `select is_nullable, data_type from information_schema.columns
        where table_schema='public' and table_name='sii_documents' and column_name='monto_total'`)
    check('NOT NULL de monto_total preservado', iso.is_nullable === 'NO', `is_nullable=${iso.is_nullable}`)
    check('information_schema reporta data_type=numeric', iso.data_type === 'numeric', iso.data_type)
    const rows = await main.q(`select folio, monto_total::text as m, mnt_neto::text as n from public.sii_documents order by folio`)
    check('datos intactos: 1190 / 5230 / 0 con su desglose', rows.rows.map((r) => r.m).join(',') === '1190,5230,0' && rows.rows[0].n === '1000', rows.rows.map((r) => r.m).join(','))
    const idx = await main.one(`select count(*) as n from pg_indexes where schemaname='public' and tablename='sii_documents' and indexname='sii_documents_store_folio_key'`)
    check('el índice único parcial de 030 sobrevivió al ALTER TYPE', num(idx.n) === 1, `índices=${idx.n}`)
    const dup = await main.try(
      `insert into public.sii_documents (store_id, folio, tipo_dte, monto_total, xml_content)
       values ('${STORE}', 1, 39, 10, '<DTE dup/>')`)
    check('el índice único sigue aplicando (duplicado -> 23505)', dup.err?.code === '23505', dup.err?.code ?? 'NO FALLÓ')
  }

  console.log('\n== C. la frontera nueva: acepta hasta 9.999.999.999, rechaza el resto con 23514 ==')
  {
    const okCases = [
      ['3000000000', 'monto_total=3_000_000_000 (el caso del bug) ENTRA'],
      ['2147483648', 'monto_total=2_147_483_648 (fuera del rango int32) entra'],
      ['9999999999', 'monto_total=9_999_999_999 (tope del contrato) entra'],
      ['0', 'monto_total=0 entra'],
    ]
    for (const [v, label] of okCases) {
      const err = await main.insertDoc(v)
      check(label, err === null, err ? `${err.code} ${err.message.slice(0, 50)}` : 'ok')
    }
    const rejects = [
      ['10000000000', '', '', '23514', 'monto_total=10_000_000_000 -> 23514 (sobre el tope)'],
      ['-1', '', '', '23514', 'monto_total=-1 -> 23514 (negativo)'],
      ['1490.5', '', '', '23514', 'monto_total=1490.5 -> 23514 (EL caso que descarta bigint)'],
      ['0.5', '', '', '23514', 'monto_total=0.5 -> 23514'],
      [`'NaN'::numeric`, '', '', '23514', 'monto_total=NaN -> 23514'],
      ['1190', 'mnt_neto', '0.5', '23514', 'mnt_neto=0.5 -> 23514'],
      ['1190', 'mnt_iva', '190.5', '23514', 'mnt_iva=190.5 -> 23514'],
      ['1190', 'mnt_exe', '-1', '23514', 'mnt_exe=-1 -> 23514'],
      ['1190', 'mnt_exe', '10000000000', '23514', 'mnt_exe=10_000_000_000 -> 23514'],
    ]
    for (const [v, cols, vals, code, label] of rejects) {
      const err = await main.insertDoc(v, cols, vals)
      check(label, err?.code === code, err ? err.code : 'NO FALLÓ')
    }
    const errNull = await main.insertDoc('1190', 'mnt_neto', 'null')
    check('mnt_neto NULL se acepta (desglose opcional)', errNull === null, errNull?.code ?? 'ok')
    const errNoTotal = await main.try(
      `insert into public.sii_documents (store_id, folio, tipo_dte, xml_content) values ('${STORE}', 901, 39, '<DTE/>')`)
    check('NOT NULL de monto_total sigue aplicando -> 23502', errNoTotal.err?.code === '23502', errNoTotal.err?.code ?? 'NO FALLÓ')
    const e = await main.one(`select monto_total::text as m, mnt_neto::text as n from public.sii_documents where folio=900 and monto_total=3000000000 limit 1`)
    check('el monto de 3.000 millones quedó guardado exacto (sin redondeo)', e?.m === '3000000000', `valor=${e?.m}`)

    // Control negativo del tipo: una columna bigint real NO puede rechazar 0.5.
    const noErr = await main.try(`insert into public.demo_tipo_entero (v_bigint) values (0.5)`)
    const got = await main.one(`select v_bigint from public.demo_tipo_entero order by v_bigint desc limit 1`)
    check('control: una columna bigint guarda 0.5 como 1 SIN error (por eso NO se usa bigint)', noErr.err === null && num(got.v_bigint) === 1, `err=${noErr.err?.code ?? 'ninguno'} valor=${got?.v_bigint}`)
    const noErr2 = await main.try(`insert into public.demo_tipo_entero (v_bigint) values (1490.5)`)
    const got2 = await main.one(`select max(v_bigint) as v from public.demo_tipo_entero`)
    check('control: bigint guarda 1490.5 como 1491 SIN error', noErr2.err === null && num(got2.v) === 1491, `valor=${got2?.v}`)
  }

  console.log('\n== D. idempotencia: aplicar 054 dos veces ==')
  {
    const { notices } = await main.apply(mig, '054 de nuevo')
    check('segunda aplicación no falla', true)
    check('4 NOTICE "ya es numeric (no-op)"', notices.filter((n) => /ya es numeric \(no-op\)/.test(n)).length === 4, `${notices.filter((n) => /ya es numeric \(no-op\)/.test(n)).length}`)
    check('no duplica CHECK (siguen 4, no 8)', (await main.countAllChecks()) === 4, `${await main.countAllChecks()}`)
    const cs = await main.constraints()
    check('las 4 siguen convalidadas', cs.length === 4 && cs.every((c) => c.convalidated), `${cs.length}`)
    check('las 4 siguen en numeric', await main.allNumeric())
    const p = await main.one(`select format_type(atttypid, atttypmod) as t from pg_attribute where attrelid='public.products'::regclass and attname='price'`)
    const pp = await main.one(`select format_type(atttypid, atttypmod) as t from pg_attribute where attrelid='public.products'::regclass and attname='price_per_kg'`)
    check('054 NO tocó products.price / price_per_kg', p.t === 'numeric' && pp.t === 'integer', `price=${p.t} price_per_kg=${pp.t}`)
  }

  // ================================================ E. rollback que aborta
  console.log('\n== E. rollback ABORTA con filas > 2_147_483_647 ==')
  {
    const db = await fresh('lab_rb_big')
    await db.apply(mig, '054')
    await db.apply(`insert into public.sii_documents (store_id, folio, tipo_dte, monto_total, xml_content) values ('${STORE}', 910, 39, 3000000000, '<DTE/>')`, 'fila de 3.000 millones')
    const { err } = await db.try(down)
    check('rollback aborta (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra la columna y el tope int32', /monto_total=1/.test(err?.message ?? '') && /2147483647/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 130))
    check('no se tocó nada: las 4 siguen en numeric', await db.allNumeric(), JSON.stringify(await db.types()))
    check('no se dropearon los CHECK (4 validadas)', (await db.constraints()).filter((c) => c.convalidated).length === 4)
    check('la fila de 3.000 millones sigue intacta', num((await db.one(`select monto_total::text as m from public.sii_documents where folio=910`)).m) === 3000000000)
  }

  console.log('\n== E2. rollback ABORTA con decimales (numeric -> int4 redondearía en silencio) ==')
  {
    const db = await fresh('lab_rb_frac')
    await db.apply(mig, '054')
    await db.apply(`alter table public.sii_documents drop constraint chk_sii_documents_mnt_neto_clp`, 'quitar el CHECK para poder sembrar el decimal')
    await db.apply(`update public.sii_documents set mnt_neto = 1000.5 where folio = 1`, 'decimal 1000.5')
    const { err } = await db.try(down)
    check('rollback aborta (P0001)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra mnt_neto', /mnt_neto=1/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 130))
    check('no convirtió ninguna columna (siguen en numeric)', await db.allNumeric())
    check('el decimal sigue intacto (no se redondeó a 1001)', num((await db.one(`select mnt_neto::text as n from public.sii_documents where folio=1`)).n) === 1000.5)
  }

  console.log('\n== E3. rollback limpio: vuelve a integer, dropea CHECK y el bug vuelve ==')
  {
    const db = await fresh('lab_rb_ok')
    await db.apply(mig, '054')
    const { notices } = await db.apply(down, 'rollback 054')
    check('las 4 vuelven a integer', await db.allInteger(), JSON.stringify(await db.types()))
    check('0 CHECK chk_sii_documents_*_clp', (await db.countAllChecks()) === 0)
    check('aviso del rollback OK', notices.some((n) => /rollback 054 OK: 4 columnas en integer/.test(n)), notices.find((n) => /rollback 054 OK/.test(n)) ?? '—')
    check('los datos siguen intactos (1190/5230/0)', (await db.q(`select monto_total::text as m from public.sii_documents order by folio`)).rows.map((r) => r.m).join(',') === '1190,5230,0')
    const err = await db.insertDoc('3000000000')
    check('revertido, 3_000_000_000 vuelve a fallar con 22003 (el bug vuelve)', err?.code === '22003', err?.code ?? 'NO FALLÓ')
    await db.apply(mig, 're-aplicar 054')
    check('re-aplicar tras el rollback deja las 4 en numeric', await db.allNumeric())
    check('re-aplicar deja las 4 CHECK validadas', (await db.constraints()).filter((c) => c.convalidated).length === 4)
    const err2 = await db.insertDoc('3000000000')
    check('y 3_000_000_000 vuelve a entrar (ciclo cerrado)', err2 === null, err2?.code ?? 'ok')
  }

  // ================================================= F. catálogo inesperado
  console.log('\n== F. catálogo inesperado: falta una columna ==')
  {
    const db = await fresh('lab_missing')
    await db.apply(`alter table public.sii_documents drop column mnt_exe`, 'simular 041 a medias')
    const { err } = await db.try(mig)
    check('aborta nombrando la columna ausente', err?.code === 'P0001' && /mnt_exe/.test(err.message), err?.code ?? 'NO FALLÓ')
    check('el mensaje dice que hay que aplicar 041', /041_dte_documents_lifecycle/.test(err?.message ?? ''))
    check('no tocó monto_total (sigue integer)', (await db.types()).monto_total === 'integer')
    check('no creó CHECK a medias', (await db.countAllChecks()) === 0)
  }

  // ====================================================== G. dependientes
  console.log('\n== G. vistas y columnas generadas: ABORTA nombrando el objeto ==')
  {
    const db = await fresh('lab_view')
    await db.apply(`create view public.v_dte_totales as select id, store_id, monto_total from public.sii_documents`, 'vista')
    const { err } = await db.try(mig)
    check('vista dependiente -> aborta', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra la vista', /vista\/matview public\.v_dte_totales/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 120))
    check('no convirtió nada (siguen en integer)', await db.allInteger())
    check('la vista sigue funcionando', num((await db.one('select count(*) as n from public.v_dte_totales')).n) === 3)
  }
  {
    const db = await fresh('lab_gen')
    await db.apply(`alter table public.sii_documents add column monto_con_iva numeric generated always as (monto_total * 1.19) stored`, 'columna generada')
    const { err } = await db.try(mig)
    check('columna generada dependiente -> aborta', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra la columna generada', /columna generada public\.sii_documents\.monto_con_iva/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 130))
    check('no convirtió nada (siguen en integer)', await db.allInteger())
  }

  // ======================================== H. tolerancia a una 054-bigint
  console.log('\n== H. si ya se aplicó una 054-bigint: int8 -> numeric y el CHECK vuelve ==')
  {
    const db = await fresh('lab_bigint')
    await db.apply(`alter table public.sii_documents alter column mnt_neto type bigint`, 'simular 054-bigint')
    const { notices } = await db.apply(mig, '054 sobre bigint')
    check('mnt_neto bigint -> numeric', (await db.types()).mnt_neto === 'numeric', JSON.stringify(await db.types()))
    check('avisa bigint -> numeric', notices.some((n) => /mnt_neto bigint -> numeric/.test(n)), notices.find((n) => /mnt_neto bigint/.test(n)) ?? '—')
    check('las 4 quedan en numeric', await db.allNumeric())
    const err = await db.insertDoc('1190', 'mnt_neto', '0.5')
    check('el centavo vuelve a rechazarse (23514) tras reparar el tipo', err?.code === '23514', err?.code ?? 'NO FALLÓ')
  }

  // ================================ I. tipo inesperado: numeric(12,0) aborta
  console.log('\n== I. tipo inesperado (numeric(12,0)): aborta, no redondea ==')
  {
    const db = await fresh('lab_typmod')
    await db.apply(`alter table public.sii_documents alter column mnt_exe type numeric(12, 0)`, 'simular columna con escala 0')
    const { err } = await db.try(mig)
    check('numeric(12,0) -> aborta (volvería a redondear)', err?.code === 'P0001', err?.code ?? 'NO FALLÓ')
    check('el mensaje nombra la columna y el tipo', /mnt_exe=numeric\(12,0\)/.test(err?.message ?? ''), (err?.message ?? '').slice(0, 130))
    check('no convirtió nada (las otras 3 siguen en integer)', (await db.types()).monto_total === 'integer')
    check('no creó CHECK a medias', (await db.countAllChecks()) === 0)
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
