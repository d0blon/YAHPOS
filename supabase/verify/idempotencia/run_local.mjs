#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de la
 * idempotencia de las migraciones que la repro de QA marcó como no re-ejecutables:
 *
 *   003 (policy "Developers see all stores")
 *   011 (policy "Admins can manage finances")
 *   012 (policies de subscription_tiers / subscriptions)
 *   013 (RAISE EXCEPTION con subconsulta escalar >1 fila)
 *   017 (policies de user_stores)
 *   023 (ALTER PUBLICATION ... ADD TABLE sin guarda)
 *   024 (policy master_catalog_read_all)
 *
 * y, en el mismo pase, de `040_lints_hardening.sql` (`'{}'::oidvector` → 22P02 en PG18).
 *
 * Qué valida (sin tocar producción):
 *   1. Pasada 1: las 8 migraciones aplican sin error sobre el PRE del lab.
 *   2. Efectos reales de 040: anon pierde EXECUTE en is_platform_role() y
 *      protect_profile_insert(), y audit_sensitive_changes() queda con
 *      search_path=public,pg_temp. Se exigen los NOTICE de §2/§6, no un "skip":
 *      eso prueba que los predicados con `''::oidvector` encontraron las funciones.
 *   3. Pasada 2 sobre el mismo esquema: 0 errores (el criterio de aceptación).
 *   4. Delta de esquema entre pasadas = 0 (hash de columnas/tipos/defaults,
 *      policies, funciones, triggers + conteos de filas + miembros de la publicación).
 *   5. 013 después de 015: con el vocabulario nuevo (austral/archipielago/patagonia)
 *      vuelve a pasar; con tiers inválidos aborta con P0001 describiéndolos (antes:
 *      21000 "more than one row returned by a subquery used as an expression").
 *   6. 023 re-ejecutada es no-op y products queda UNA sola vez en la publicación.
 *
 * Uso:
 *   node supabase/verify/idempotencia/run_local.mjs
 *
 * Requiere `embedded-postgres` (ya en node_modules del repo). Base efímera: se
 * borra al terminar. PRE autocontenido en `supabase/verify/idempotencia/00_baseline.sql`.
 *
 * Alcance: este lab NO es un replay desde cero de las 50 migraciones (eso requiere
 * el baseline 000 versionado, tarjeta P0 aparte). Su PRE aporta las preexistencias
 * de estas 8; lo que se mide acá es que aplicar dos veces no rompe.
 */
import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const read = (...p) => readFileSync(resolve(...p), 'utf8')

const baseline = read(repo, 'supabase/verify/idempotencia/00_baseline.sql')

const FILES = [
  '003_hierarchy_and_plans.sql',
  '011_admin_enhancements.sql',
  '012_fix_subscription_schema.sql',
  '013_migrate_tier_names.sql',
  '017_domain_management.sql',
  '023_enable_realtime_products.sql',
  '024_master_catalog.sql',
  '040_lints_hardening.sql',
]

let failures = 0
let currentFile = ''
const notices = []

function check(name, cond, detail = '') {
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`)
}
async function one(client, sql, params) {
  const r = await client.query(sql, params)
  return r.rows[0]
}

/**
 * Aplica un archivo como lo hace `scripts/db-migrate.mjs`: una transacción por
 * archivo (psql --single-transaction). Un error revierte ese archivo completo y
 * queda registrado, sin abortar el resto de la corrida.
 */
async function applyFile(client, file) {
  currentFile = file
  const sql = read(repo, 'supabase/migrations', file)
  const started = Date.now()
  await client.query('begin')
  try {
    await client.query(sql)
    await client.query('commit')
    return { file, ok: true, ms: Date.now() - started }
  } catch (e) {
    try { await client.query('rollback') } catch { /* el COMMIT del archivo ya cerró la tx */ }
    return { file, ok: false, ms: Date.now() - started, code: e.code, message: e.message, where: e.where }
  }
}

/** Hash del esquema + policies + funciones + triggers, y conteos de filas. */
async function snapshot(client) {
  const q = async (sql) => (await client.query(sql)).rows[0]
  const schema = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select n.nspname || '.' || c.relname || ':' || c.relkind::text ||
             ':' || coalesce(a.attname, '') || ':' || coalesce(format_type(a.atttypid, a.atttypmod), '') ||
             ':' || coalesce(a.attnotnull::text, '') || ':' || coalesce(a.attidentity::text, '') ||
             ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') as x
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
       where n.nspname in ('public', 'auth', 'storage')
    ) s`)
  const policies = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select schemaname || '.' || tablename || '.' || policyname || ':' || cmd || ':' ||
             coalesce(roles::text, '') || ':' || coalesce(qual, '') || ':' || coalesce(with_check, '') as x
        from pg_policies where schemaname in ('public', 'storage')
    ) s`)
  const fns = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
             p.prosecdef::text || ':' || coalesce(p.proconfig::text, '') as x
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'auth', 'storage')
    ) s`)
  const triggers = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select c.relname || '.' || t.tgname || ':' || t.tgenabled::text as x
        from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where not t.tgisinternal
    ) s`)
  const counts = await q(`
    select
      (select count(*)::int from public.stores) as stores,
      (select count(*)::int from public.subscription_tiers) as tiers,
      (select count(*)::int from public.subscriptions) as subs,
      (select count(*)::int from public.user_stores) as user_stores,
      (select count(*)::int from public.profiles) as profiles`)
  const pub = await q(`
    select coalesce(string_agg(tablename, '|' order by tablename), '') as t
      from pg_publication_tables where pubname = 'supabase_realtime'`)
  return {
    schema: schema.h,
    policies: policies.h,
    fns: fns.h,
    triggers: triggers.h,
    counts,
    pub: pub.t,
  }
}

function diffSnapshot(a, b) {
  const keys = ['schema', 'policies', 'fns', 'triggers', 'pub', 'counts']
  const out = []
  for (const k of keys) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
      out.push(`${k}: ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`)
    }
  }
  return out
}

const dataDir = resolve(os.tmpdir(), `yahpos-lab-idem-${Date.now()}`)
const port = 59000 + Math.floor(Math.random() * 2000)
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
  client.on('notice', (n) => notices.push(n.message))
  await client.connect()

  console.log('\n== 0. baseline (preexistencias de las 8 migraciones) ==')
  await client.query(baseline)
  console.log('   → baseline aplicado')

  console.log('\n== 1. pasada 1 ==')
  notices.length = 0
  const pass1 = []
  for (const f of FILES) {
    const r = await applyFile(client, f)
    pass1.push(r)
    if (r.ok) console.log(`   OK   ${f}  (${r.ms} ms)`)
    else console.log(`   FAIL ${f}  (${r.ms} ms) → ${r.code} ${r.message}`)
  }
  check('pasada 1: las 8 migraciones aplican sin error',
    pass1.every((r) => r.ok),
    pass1.filter((r) => !r.ok).map((r) => `${r.file}:${r.code}`).join(', ') || 'sin errores')

  console.log('\n== 2. efectos de 040 (prueba de que el predicado oidvector encontró las funciones) ==')
  const n040 = notices.filter((m) => m.startsWith('040 §'))
  const n040s2 = n040.filter((m) => m.startsWith('040 §2:') && m.includes('REVOKE ALL FROM PUBLIC, anon aplicado y verificado'))
  check('040 §2 ejecutó el REVOKE real en las 2 funciones (no un skip)',
    n040s2.length === 2, `${n040s2.length}/2 → ${n040s2.join(' // ').slice(0, 240)}`)
  check('040 §6 fijó search_path en audit_sensitive_changes() (no un skip)',
    n040.some((m) => m.includes('040 §6: search_path fijado y verificado')),
    n040.find((m) => m.startsWith('040 §6:')) ?? '(sin notice §6)')

  const fns = await one(
    client,
    `select
       has_function_privilege('anon', 'public.is_platform_role()', 'EXECUTE') as anon_platform,
       has_function_privilege('anon', 'public.protect_profile_insert()', 'EXECUTE') as anon_insert,
       has_function_privilege('authenticated', 'public.is_platform_role()', 'EXECUTE') as auth_platform,
       has_function_privilege('service_role', 'public.is_platform_role()', 'EXECUTE') as svc_platform,
       (select proconfig::text from pg_proc where oid = 'public.audit_sensitive_changes()'::regprocedure) as cfg`
  )
  check('anon SIN EXECUTE en is_platform_role()/protect_profile_insert()',
    fns.anon_platform === false && fns.anon_insert === false)
  check('authenticated/service_role conservan EXECUTE en is_platform_role()',
    fns.auth_platform === true && fns.svc_platform === true)
  check('audit_sensitive_changes() con search_path=public, pg_temp',
    String(fns.cfg) === '{"search_path=public, pg_temp"}', String(fns.cfg))

  console.log('\n== 3. estado post-pasada 1 ==')
  const shape = await one(
    client,
    `select
       (select count(*)::int from pg_policies where schemaname='public' and tablename='stores'
          and policyname='Developers see all stores') as p003,
       (select count(*)::int from pg_policies where schemaname='public' and tablename='admin_finances'
          and policyname='Admins can manage finances') as p011,
       (select count(*)::int from pg_policies where schemaname='public' and tablename='subscription_tiers'
          and policyname='Allow public read on subscription tiers') as p012a,
       (select count(*)::int from pg_policies where schemaname='public' and tablename='subscriptions'
          and policyname='Stores can see their own subscription') as p012b,
       (select count(*)::int from pg_policies where schemaname='public' and tablename='user_stores') as p017,
       (select count(*)::int from pg_policies where schemaname='public' and tablename='master_catalog_products'
          and policyname='master_catalog_read_all') as p024,
       (select count(*)::int from information_schema.columns
         where table_schema='public' and table_name='stores' and column_name='merchant_id') as merchant_id,
       (select count(*)::int from information_schema.columns
         where table_schema='public' and table_name='stores' and column_name='owner_id') as owner_id,
       (select coalesce(string_agg(tablename, '|' order by tablename), '') from pg_publication_tables
         where pubname='supabase_realtime') as pub`
  )
  check('003: policy "Developers see all stores" creada', shape.p003 === 1)
  check('003: stores.owner_id renombrada a merchant_id (guarda del RENAME)', shape.merchant_id === 1 && shape.owner_id === 0)
  check('011: policy "Admins can manage finances" creada', shape.p011 === 1)
  check('012: ambas policies creadas', shape.p012a === 1 && shape.p012b === 1)
  check('017: 2 policies en user_stores', shape.p017 === 2, `policies=${shape.p017}`)
  check('024: policy master_catalog_read_all creada', shape.p024 === 1)
  check('023: public.products en supabase_realtime (una vez)', shape.pub === 'products', shape.pub)

  const snap1 = await snapshot(client)

  console.log('\n== 4. pasada 2 (idempotencia) ==')
  const pass2 = []
  for (const f of FILES) {
    const r = await applyFile(client, f)
    pass2.push(r)
    if (r.ok) console.log(`   OK   ${f}  (${r.ms} ms)`)
    else console.log(`   FAIL ${f}  (${r.ms} ms) → ${r.code} ${r.message}`)
  }
  const failed2 = pass2.filter((r) => !r.ok)
  check('pasada 2: las 8 migraciones re-aplican sin error', failed2.length === 0,
    failed2.map((r) => `${r.file} → ${r.code} ${r.message}`).join(' | ') || 'sin errores')

  const snap2 = await snapshot(client)
  const delta = diffSnapshot(snap1, snap2)
  check('delta de esquema/datos entre pasadas = 0', delta.length === 0, delta.join(' ; ') || 'sin diferencias')

  console.log('\n== 5. 013 con el vocabulario de 015 y fail-closed real ==')
  await client.query(`
    update public.subscription_tiers set slug = 'austral'      where slug = 'basico';
    update public.subscription_tiers set slug = 'archipielago' where name = 'plus';
    update public.subscription_tiers set slug = 'patagonia'    where name = 'elite';
    update public.stores set tier = 'patagonia';`)
  const r013a = await applyFile(client, '013_migrate_tier_names.sql')
  check('013 re-ejecutada con slugs de 015 (austral/archipielago/patagonia) no falla', r013a.ok,
    r013a.ok ? '' : `${r013a.code} ${r013a.message}`)

  await client.query(`
    insert into public.subscription_tiers (name, slug, price_clp) values
      ('Basura', 'basura', 1), ('Basofia', 'basofia', 1)
    on conflict (name) do nothing;`)
  const r013b = await applyFile(client, '013_migrate_tier_names.sql')
  check('013 con 2 slugs inválidos aborta con P0001 (no 21000)',
    r013b.ok === false && r013b.code === 'P0001', `${r013b.code ?? 'sin error'} ${r013b.message ?? ''}`)
  check('013: el mensaje enumera los slugs inválidos (diagnóstico, no "more than one row")',
    /basofia/.test(r013b.message ?? '') && /basura/.test(r013b.message ?? ''),
    String(r013b.message ?? '').slice(0, 200))

  await client.query(`delete from public.subscription_tiers where slug in ('basura', 'basofia');`)
  const r013c = await applyFile(client, '013_migrate_tier_names.sql')
  check('013 vuelve a pasar tras corregir los slugs', r013c.ok, r013c.ok ? '' : `${r013c.code} ${r013c.message}`)

  // Ojo: stores está vacía en el baseline; hay que sembrar la fila para que el CHECK la vea.
  await client.query(`insert into public.stores (name, slug, tier) values ('Lab Membrillo', 'lab-membrillo', 'membrillo');`)
  const r013d = await applyFile(client, '013_migrate_tier_names.sql')
  check('013 detecta tier inválido en stores (P0001, mensaje con el valor)',
    r013d.ok === false && r013d.code === 'P0001' && /membrillo/.test(r013d.message ?? ''),
    `${r013d.code ?? 'sin error'} ${String(r013d.message ?? '').slice(0, 160)}`)
  await client.query(`delete from public.stores where slug = 'lab-membrillo';`)

  console.log('\n== 6. 023 re-ejecutada es no-op ==')
  notices.length = 0
  const r023 = await applyFile(client, '023_enable_realtime_products.sql')
  check('023 re-aplicada sin error', r023.ok, r023.ok ? '' : `${r023.code} ${r023.message}`)
  check('023 avisa que products ya es miembro (no duplica)',
    notices.some((m) => m.includes('ya es miembro de supabase_realtime')), notices.join(' // ').slice(0, 200))
  const pubCount = await one(
    client,
    `select count(*)::int as n from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename='products'`
  )
  check('products aparece UNA sola vez en la publicación', pubCount.n === 1, `n=${pubCount.n}`)

  console.log(`\n──────── ${failures === 0 ? 'TODO OK' : failures + ' FAIL'} ────────`)
} catch (err) {
  failures++
  console.error('\n[ABORT]', err instanceof Error ? err.message : err, currentFile ? `(archivo: ${currentFile})` : '')
  if (err && typeof err === 'object' && err.where) console.error('[ABORT] where:', err.where)
} finally {
  await withTimeout(client?.end() ?? Promise.resolve(), 5000, 'client.end')
  await withTimeout(pg.stop(), 15000, 'pg.stop')
  process.exit(failures === 0 ? 0 : 1)
}
