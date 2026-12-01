#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres) de
 * `supabase/migrations/000_baseline.sql`: ¿el repo reconstruye el esquema de la DB viva
 * desde cero, y 001..051 aplican encima sin errores y de forma idempotente?
 *
 * Uso:
 *   node supabase/verify/000/run_local.mjs
 *
 * Qué mide (todo contra un clúster efímero, nunca contra la DB viva):
 *   0. El PRE de plataforma (`00_platform.sql`) aplica: roles, auth.*, storage.*,
 *      extensiones, publicación y default privileges de Supabase.
 *   1. `000_baseline.sql` aplica sobre base vacía → 39 tablas.
 *   2. `000 + 001..051` aplican en orden, sin un solo error, igual que
 *      `scripts/db-migrate.mjs` (una transacción por archivo).
 *   3. PARIDAD: el esquema reconstruido vs el snapshot del OpenAPI de la DB viva
 *      (tablas, columnas, tipos, NOT NULL). Cualquier diferencia se imprime.
 *   4. DOBLE PASADA: 000 + 001..051 otra vez → 0 errores y delta de esquema = 0.
 *   5. 000 re-aplicado por separado es no-op (delta 0: es la propiedad que lo hace
 *      seguro en la DB viva, donde ya existe todo).
 *   6. Estático: `000_baseline.sql` no tiene DDL destructivo ni DML.
 *   7. `gen_baseline_000.mjs --check`: el archivo versionado coincide con el generador
 *      (si alguien lo edita a mano sin regenerar, el lab falla).
 *
 * Requiere `embedded-postgres` + `pg` (ya en node_modules del repo). Clúster efímero:
 * se borra al terminar. Nada de esto toca la DB viva.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const read = (...p) => readFileSync(resolve(...p), 'utf8');

const PLATFORM = read(here, '00_platform.sql');
const BASELINE_PATH = resolve(repo, 'supabase/migrations/000_baseline.sql');
const BASELINE = readFileSync(BASELINE_PATH, 'utf8');
const SNAPSHOT = JSON.parse(read(here, 'live-schema.snapshot.json'));

const MIG_DIR = resolve(repo, 'supabase/migrations');
/** Mismo orden que scripts/db-migrate.mjs (localeCompare 'en' con numeric). */
const ALL_MIGRATIONS = readdirSync(MIG_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
if (ALL_MIGRATIONS[0] !== '000_baseline.sql') {
  console.error(`[ABORT] 000_baseline.sql no es la primera migración: ${ALL_MIGRATIONS.slice(0, 3).join(', ')}`);
  process.exit(1);
}
const AFTER_BASELINE = ALL_MIGRATIONS.filter((f) => f !== '000_baseline.sql');

/** Tablas que crea 051 y que HOY no existen en vivo: se esperan "de más" en la paridad. */
const EXPECTED_EXTRA_TABLES = new Set(['legal_documents', 'legal_archive_events', 'legal_archive_outbox']);

let failures = 0;
let currentFile = '';
const notices = [];
function check(name, cond, detail = '') {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`);
}
async function one(client, sql, params) {
  const r = await client.query(sql, params);
  return r.rows[0];
}

async function applyFile(client, absPath, label) {
  currentFile = label;
  const sql = readFileSync(absPath, 'utf8');
  const started = Date.now();
  await client.query('begin');
  try {
    await client.query(sql);
    await client.query('commit');
    return { file: label, ok: true, ms: Date.now() - started };
  } catch (e) {
    try { await client.query('rollback'); } catch { /* el COMMIT/ROLLBACK del archivo ya cerró la tx */ }
    return { file: label, ok: false, ms: Date.now() - started, code: e.code, message: e.message, where: e.where };
  }
}
const applyMigration = (client, f) => applyFile(client, resolve(MIG_DIR, f), f);

async function snapshot(client) {
  const q = async (sql) => (await client.query(sql)).rows[0];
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
    ) s`);
  const constraints = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select c.relname || '.' || con.conname || ':' || con.contype::text || ':' ||
             coalesce(pg_get_constraintdef(con.oid), '') as x
        from pg_constraint con join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'auth', 'storage')
    ) s`);
  const policies = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select schemaname || '.' || tablename || '.' || policyname || ':' || cmd || ':' ||
             coalesce(roles::text, '') || ':' || coalesce(qual, '') || ':' || coalesce(with_check, '') as x
        from pg_policies where schemaname in ('public', 'storage')
    ) s`);
  const fns = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
             p.prosecdef::text || ':' || coalesce(p.proconfig::text, '') as x
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'auth', 'storage')
    ) s`);
  const triggers = await q(`
    select md5(coalesce(string_agg(x, '|' order by x), '')) as h from (
      select c.relname || '.' || t.tgname || ':' || t.tgenabled::text as x
        from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where not t.tgisinternal
    ) s`);
  const rls = await q(`
    select coalesce(array_agg(x order by x), '{}') as "list" from (
      select c.relname || ':' || c.relrowsecurity::text || ':' || c.relforcerowsecurity::text as x
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
    ) s`);
  const pub = await q(`
    select coalesce(string_agg(schemaname || '.' || tablename, '|' order by tablename), '') as t
      from pg_publication_tables where pubname = 'supabase_realtime'`);
  const counts = await q(`
    select
      (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r') as tables,
      (select count(*)::int from pg_policies where schemaname = 'public') as policies,
      (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public') as funcs,
      (select count(*)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and n.nspname='public') as triggers`);
  return {
    schema: schema.h, constraints: constraints.h, policies: policies.h, fns: fns.h,
    triggers: triggers.h, rls: rls.list, pub: pub.t, counts,
  };
}

function diffSnapshot(a, b) {
  const keys = ['schema', 'constraints', 'policies', 'fns', 'triggers', 'rls', 'pub', 'counts'];
  const out = [];
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    if (Array.isArray(x) && Array.isArray(y)) {
      const added = y.filter((v) => !x.includes(v));
      const removed = x.filter((v) => !y.includes(v));
      out.push(`${k}: +[${added.join(', ')}] -[${removed.join(', ')}]`);
    } else {
      out.push(`${k}: ${JSON.stringify(x)} → ${JSON.stringify(y)}`);
    }
  }
  return out;
}

/** Mapea el snapshot (OpenAPI) al texto que devuelve format_type(), para comparar. */
function snapshotType(col) {
  const f = col.format || col.type || '';
  if (f.endsWith('[]')) return `${snapshotType({ format: f.slice(0, -2), type: null })}[]`;
  switch (f) {
    case 'uuid': return 'uuid';
    case 'text': case 'string': return 'text';
    case 'character varying': return col.maxLength ? `character varying(${col.maxLength})` : 'character varying';
    case 'character': return col.maxLength ? `character(${col.maxLength})` : 'character';
    case 'integer': case 'int32': case 'int4': return 'integer';
    case 'int64': case 'int8': return 'bigint';
    case 'int2': return 'smallint';
    case 'numeric': return 'numeric';
    case 'boolean': return 'boolean';
    case 'jsonb': return 'jsonb';
    case 'json': return 'json';
    case 'timestamp with time zone': return 'timestamp with time zone';
    case 'timestamp without time zone': return 'timestamp without time zone';
    case 'date': return 'date';
    case 'time without time zone': return 'time without time zone';
    case 'bytea': return 'bytea';
    case 'text[]': return 'text[]';
    default: return `?${f}?`;
  }
}

async function parity(client) {
  const rows = (await client.query(`
    select c.relname as table_name, a.attname as column_name,
           format_type(a.atttypid, a.atttypmod) as type,
           a.attnotnull as not_null
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where n.nspname = 'public' and c.relkind = 'r'
     order by c.relname, a.attnum`)).rows;
  const db = new Map();
  for (const r of rows) {
    if (!db.has(r.table_name)) db.set(r.table_name, new Map());
    db.get(r.table_name).set(r.column_name, r);
  }
  const missingTables = [];
  const extraTables = [];
  const missingCols = [];
  const extraCols = [];
  const typeDiffs = [];
  const nullDiffs = [];
  for (const [t, def] of Object.entries(SNAPSHOT.tables)) {
    if (!db.has(t)) { missingTables.push(t); continue; }
    for (const [c, col] of Object.entries(def.columns)) {
      const got = db.get(t).get(c);
      if (!got) { missingCols.push(`${t}.${c}`); continue; }
      const want = snapshotType(col);
      if (got.type !== want) typeDiffs.push(`${t}.${c}: vivo=${want} recon=${got.type}`);
      if (col.required && !got.not_null) nullDiffs.push(`${t}.${c}: vivo NOT NULL, recon nullable`);
      if (!col.required && got.not_null) nullDiffs.push(`${t}.${c}: vivo nullable, recon NOT NULL`);
    }
    for (const c of db.get(t).keys()) {
      if (!def.columns[c]) extraCols.push(`${t}.${c}`);
    }
  }
  for (const t of db.keys()) {
    if (!SNAPSHOT.tables[t] && !EXPECTED_EXTRA_TABLES.has(t)) extraTables.push(t);
  }
  return { missingTables, extraTables, missingCols, extraCols, typeDiffs, nullDiffs };
}

/** Estático: 000 no puede tener DDL destructivo ni DML (decisión 2 de la tarjeta). */
function staticGuards() {
  const noComments = BASELINE
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ');
  const forbidden = [
    [/\bdrop\s+table\b/i, 'drop table'],
    [/\bdrop\s+column\b/i, 'drop column'],
    [/\btruncate\b/i, 'truncate'],
    [/\balter\s+column\s+\w+\s+(set\s+data\s+)?type\b/i, 'alter column type'],
    [/\bdelete\s+from\b/i, 'delete from'],
    [/\binsert\s+into\b/i, 'insert into'],
    [/\bupdate\s+[a-z_"]+\s+set\b/i, 'update … set'],
    [/\bdrop\s+schema\b/i, 'drop schema'],
    [/\bdrop\s+constraint\b/i, 'drop constraint'],
  ];
  const hits = forbidden.filter(([re]) => re.test(noComments)).map(([, n]) => n);
  check('estático: 000_baseline.sql sin DDL destructivo ni DML', hits.length === 0, hits.join(', ') || 'ninguno');
  const hasIfNotExists = (noComments.match(/create\s+table\s+if\s+not\s+exists/gi) || []).length;
  const createTable = (noComments.match(/create\s+table\s/gi) || []).length;
  check('estático: todos los create table son `if not exists`', hasIfNotExists === createTable,
    `${hasIfNotExists}/${createTable}`);
}

const dataDir = resolve(os.tmpdir(), `yahpos-lab-000-${Date.now()}`);
const port = 59000 + Math.floor(Math.random() * 3000);
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  port,
  user: 'postgres',
  password: 'postgres',
  persistent: false,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: (m) => { if (/\b(ERROR|FATAL|PANIC)\b/.test(m)) console.error('[pg]', m); },
  onError: (e) => console.error('[pg:err]', e),
});

function withTimeout(p, ms, label) {
  return Promise.race([
    Promise.resolve(p),
    new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timeout`)), ms)),
  ]).catch((e) => console.error('[cleanup]', e.message));
}

let client;
try {
  console.log(`\n=== lab 000 · PostgreSQL 18 real (embedded) · puerto ${port} ===`);
  console.log(`migraciones a aplicar tras el baseline: ${AFTER_BASELINE.length}`);

  staticGuards();

  // 7. el archivo versionado tiene que ser el que produce el generador
  const gen = spawnSync(process.execPath, [resolve(here, 'gen_baseline_000.mjs'), '--check'], { encoding: 'utf8' });
  check('000_baseline.sql coincide con gen_baseline_000.mjs (no editado a mano)',
    gen.status === 0, (gen.stderr || gen.stdout || '').trim().split('\n')[0]);

  await pg.initialise();
  await pg.start();
  client = pg.getPgClient();
  client.on('notice', (n) => notices.push(n.message));
  await client.connect();

  console.log('\n== 0. PRE de plataforma (roles, auth, storage, extensions, default privileges) ==');
  await client.query(PLATFORM);
  console.log('   → 00_platform.sql aplicado');

  console.log('\n== 1. 000_baseline.sql sobre base vacía ==');
  const r000 = await applyFile(client, BASELINE_PATH, '000_baseline.sql');
  if (r000.ok) console.log(`   OK   000_baseline.sql  (${r000.ms} ms)`);
  else console.log(`   FAIL 000_baseline.sql  (${r000.ms} ms) → ${r000.code} ${r000.message}`);
  check('000_baseline.sql aplica sobre base vacía', r000.ok, r000.ok ? '' : `${r000.code} ${r000.message}`);
  const t000 = await one(client,
    `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname='public' and c.relkind='r'`);
  check(`000 crea las ${Object.keys(SNAPSHOT.tables).length} tablas vivas`, t000.n === Object.keys(SNAPSHOT.tables).length, `tablas=${t000.n}`);
  check('000 emite su NOTICE de post-condición',
    notices.some((m) => m.includes('000 POST:')), notices.find((m) => m.includes('000 POST:')) ?? '(sin notice)');

  console.log(`\n== 2. 001..051 sobre el baseline (${AFTER_BASELINE.length} archivos) ==`);
  notices.length = 0;
  const pass1 = [];
  for (const f of AFTER_BASELINE) {
    const r = await applyMigration(client, f);
    pass1.push(r);
    if (r.ok) console.log(`   OK   ${f}  (${r.ms} ms)`);
    else console.log(`   FAIL ${f}  (${r.ms} ms) → ${r.code} ${r.message}`);
  }
  const failed1 = pass1.filter((r) => !r.ok);
  check('pasada 1: 001..051 aplican sin un solo error', failed1.length === 0,
    failed1.map((r) => `${r.file} → ${r.code} ${String(r.message).slice(0, 120)}`).join(' | ') || 'sin errores');

  console.log('\n== 3. paridad con el esquema vivo (snapshot del OpenAPI) ==');
  const par = await parity(client);
  check('no falta ninguna tabla viva', par.missingTables.length === 0, par.missingTables.join(', ') || 'ninguna');
  check('no falta ninguna columna viva', par.missingCols.length === 0,
    par.missingCols.length ? `${par.missingCols.length}: ${par.missingCols.slice(0, 12).join(', ')}${par.missingCols.length > 12 ? ' …' : ''}` : 'ninguna');
  check('sin tablas de más (aparte de las 3 de 051, que no están en vivo)', par.extraTables.length === 0, par.extraTables.join(', ') || 'ninguna');
  check('sin columnas de más', par.extraCols.length === 0,
    par.extraCols.length ? `${par.extraCols.length}: ${par.extraCols.slice(0, 12).join(', ')}${par.extraCols.length > 12 ? ' …' : ''}` : 'ninguna');
  check('tipos idénticos al esquema vivo', par.typeDiffs.length === 0,
    par.typeDiffs.length ? `${par.typeDiffs.length}: ${par.typeDiffs.join(' ; ')}` : 'todos iguales');
  check('nullability idéntica al esquema vivo', par.nullDiffs.length === 0,
    par.nullDiffs.length ? `${par.nullDiffs.length}: ${par.nullDiffs.join(' ; ')}` : 'igual');

  const shape1 = await one(client, `
    select (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
              where n.nspname='public' and c.relkind='r') as tables,
           (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
              where n.nspname='public' and c.relkind='r' and not c.relrowsecurity) as rls_off,
           (select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
              from pg_class c join pg_namespace n on n.oid=c.relnamespace
             where n.nspname='public' and c.relkind='r' and not c.relrowsecurity) as rls_off_list,
           (select count(*)::int from pg_policies where schemaname='public') as policies`);
  console.log(`   tablas=${shape1.tables}  con RLS apagado=${shape1.rls_off} (${shape1.rls_off_list || '-'})  policies=${shape1.policies}`);

  // INFO (no es PASS/FAIL): lo que el repo NO reconstruye y conviene mirar antes de aplicar en vivo.
  const info = (await client.query(`
    select c.relname as tabla,
           c.relrowsecurity as rls,
           (select count(*)::int from pg_policies p where p.schemaname='public' and p.tablename=c.relname) as policies,
           has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
           has_table_privilege('authenticated', c.oid, 'SELECT') as auth_select
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind='r'
     order by c.relname`)).rows;
  const rlsOff = info.filter((r) => !r.rls);
  const noPolicy = info.filter((r) => r.rls && r.policies === 0);
  const anonReadable = info.filter((r) => r.anon_select);
  console.log('\n== INFO: estado de RLS/grants reconstruido (no verificable contra la DB viva) ==');
  console.log(`   RLS apagado (${rlsOff.length}): ${rlsOff.map((r) => r.tabla).join(', ') || 'ninguna'}`);
  console.log(`   RLS on sin policies (${noPolicy.length}): ${noPolicy.map((r) => r.tabla).join(', ') || 'ninguna'}`);
  console.log(`   anon con SELECT (${anonReadable.length}): ${anonReadable.map((r) => r.tabla).join(', ') || 'ninguna'}`);

  const snap1 = await snapshot(client);

  console.log('\n== 4. doble pasada: 000 + 001..051 otra vez ==');
  const r000b = await applyFile(client, BASELINE_PATH, '000_baseline.sql (2ª)');
  check('000 re-aplicado sobre el esquema ya construido es no-op (sin error)', r000b.ok,
    r000b.ok ? '' : `${r000b.code} ${r000b.message}`);
  const snapAfter000b = await snapshot(client);
  const deltaNoop = diffSnapshot(snap1, snapAfter000b);
  check('000 re-aplicado: delta de esquema = 0', deltaNoop.length === 0, deltaNoop.join(' ; ') || 'sin diferencias');

  const pass2 = [];
  for (const f of AFTER_BASELINE) {
    const r = await applyMigration(client, f);
    pass2.push(r);
    if (r.ok) console.log(`   OK   ${f}  (${r.ms} ms)`);
    else console.log(`   FAIL ${f}  (${r.ms} ms) → ${r.code} ${String(r.message).slice(0, 160)}`);
  }
  const failed2 = pass2.filter((r) => !r.ok);
  check('pasada 2: 001..051 re-aplican sin error', failed2.length === 0,
    failed2.map((r) => `${r.file} → ${r.code} ${String(r.message).slice(0, 120)}`).join(' | ') || 'sin errores');

  const snap2 = await snapshot(client);
  const delta = diffSnapshot(snap1, snap2);
  check('delta de esquema entre pasadas = 0', delta.length === 0, delta.join(' ; ') || 'sin diferencias');

  console.log(`\n──────── ${failures === 0 ? 'TODO OK' : failures + ' FAIL'} ────────`);
} catch (err) {
  failures++;
  console.error('\n[ABORT]', err instanceof Error ? err.message : err, currentFile ? `(archivo: ${currentFile})` : '');
  if (err && typeof err === 'object' && err.where) console.error('[ABORT] where:', err.where);
} finally {
  await withTimeout(client?.end() ?? Promise.resolve(), 5000, 'client.end');
  await withTimeout(pg.stop(), 20000, 'pg.stop');
  process.exit(failures === 0 ? 0 : 1);
}
