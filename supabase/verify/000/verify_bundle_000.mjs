#!/usr/bin/env node
/**
 * verify_bundle_000.mjs — valida los bundles del SQL Editor en PostgreSQL 18 real.
 *
 *   node supabase/verify/000/verify_bundle_000.mjs
 *
 * Qué mide:
 *   1. `bundle_000_fresh.sql` se manda **entero como un solo query** (igual que el SQL
 *      Editor) sobre un proyecto vacío con el PRE de plataforma → aplica sin error.
 *   2. Quedan 52 versiones en `supabase_migrations.schema_migrations` y las 42 tablas
 *      esperadas (39 del baseline + 3 de 051).
 *   3. El preflight del bundle fresh es fail-closed: re-ejecutarlo sobre una base NO
 *      vacía aborta con P0001 (no "aplica dos veces" por accidente).
 *   4. `bundle_000_live.sql` sobre esa misma base es no-op: 0 errores y delta de esquema 0.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(resolve(...p), 'utf8');
const PLATFORM = read(here, '00_platform.sql');
const FRESH = read(here, 'bundle_000_fresh.sql');
const LIVE = read(here, 'bundle_000_live.sql');

let failures = 0;
function check(name, cond, detail = '') {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`);
}
async function one(c, sql) { return (await c.query(sql)).rows[0]; }

async function shape(client) {
  return one(client, `
    select (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
              where n.nspname='public' and c.relkind='r') as tables,
           (select count(*)::int from supabase_migrations.schema_migrations) as versions,
           md5(coalesce((select string_agg(c.relname || ':' || a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by c.relname, a.attnum)
                           from pg_class c join pg_namespace n on n.oid=c.relnamespace
                           join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
                          where n.nspname='public' and c.relkind='r'), '')) as schema_hash`);
}

const dataDir = resolve(os.tmpdir(), `yahpos-bundle-000-${Date.now()}`);
const port = 59000 + Math.floor(Math.random() * 3000);
const pg = new EmbeddedPostgres({
  databaseDir: dataDir, port, user: 'postgres', password: 'postgres', persistent: false,
  autoRehydrateSymlinks: true, initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: (m) => { if (/\b(ERROR|FATAL|PANIC)\b/.test(m)) console.error('[pg]', m); },
  onError: (e) => console.error('[pg:err]', e),
});
const withTimeout = (p, ms, label) => Promise.race([
  Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timeout`)), ms)),
]).catch((e) => console.error('[cleanup]', e.message));

let client;
try {
  console.log(`\n=== verificación de bundles · PostgreSQL 18 real (embedded) · puerto ${port} ===`);
  await pg.initialise(); await pg.start();
  client = pg.getPgClient(); await client.connect();
  await client.query(PLATFORM);
  console.log('   → PRE de plataforma aplicado');

  console.log('\n== 1. bundle_000_fresh.sql entero (como el SQL Editor) ==');
  let err = null;
  const t0 = Date.now();
  try { await client.query(FRESH); } catch (e) { err = e; }
  check('bundle fresh aplica sin error', err === null,
    err ? `${err.code} ${String(err.message).slice(0, 200)}` : `${Date.now() - t0} ms`);
  const s1 = await shape(client);
  const expectedVersions = readdirSync(resolve(here, '../../migrations')).filter((f) => f.endsWith('.sql')).length;
  check('quedan 42 tablas (39 del baseline + 3 de 051)', s1.tables === 42, `tablas=${s1.tables}`);
  check(`quedan las ${expectedVersions} versiones trackeadas (000 + 001..051, sin 016)`,
    s1.versions === expectedVersions, `versiones=${s1.versions}`);

  console.log('\n== 2. preflight fail-closed del bundle fresh ==');
  let err2 = null;
  try { await client.query(FRESH); } catch (e) { err2 = e; }
  check('re-ejecutarlo sobre base no vacía aborta con P0001 (no re-aplica)',
    err2 !== null && err2.code === 'P0001', err2 ? `${err2.code} ${String(err2.message).slice(0, 160)}` : 'no abortó');

  console.log('\n== 3. bundle_000_live.sql (no-op sobre el esquema ya construido) ==');
  const before = await shape(client);
  let err3 = null;
  try { await client.query(LIVE); } catch (e) { err3 = e; }
  check('bundle live aplica sin error', err3 === null, err3 ? `${err3.code} ${String(err3.message).slice(0, 200)}` : '');
  const after = await shape(client);
  check('bundle live: delta de esquema = 0', before.schema_hash === after.schema_hash,
    before.schema_hash === after.schema_hash ? 'sin diferencias' : `${before.schema_hash} → ${after.schema_hash}`);
  check('bundle live no duplica la versión 000', after.versions === before.versions, `versiones=${after.versions}`);

  console.log(`\n──────── ${failures === 0 ? 'TODO OK' : failures + ' FAIL'} ────────`);
} catch (e) {
  failures++;
  console.error('[ABORT]', e instanceof Error ? e.message : e);
} finally {
  await withTimeout(client?.end() ?? Promise.resolve(), 5000, 'client.end');
  await withTimeout(pg.stop(), 20000, 'pg.stop');
  process.exit(failures === 0 ? 0 : 1);
}
