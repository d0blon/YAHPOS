#!/usr/bin/env node
/**
 * Verificación de la migración 047 contra PostgreSQL real (embedded-postgres).
 *
 * Levanta un cluster efímero, aplica un baseline que imita el esquema VIVO de
 * Supabase al 2026-11-23 (roles anon/authenticated/service_role, auth.uid(),
 * get_store_id() con EXECUTE revocado a PUBLIC/anon, 23 store_isolation_policy
 * FOR ALL sin `TO`, FORCE RLS, grants tipo Supabase), reproduce el bug real
 * (anon → 42501 permission denied for function get_store_id) y comprueba que
 * después de 047:
 *   - anon deja de abortar por la función y queda fail-closed explícito en
 *     products/categories;
 *   - las otras 21 tablas devuelven 0 filas sin error;
 *   - authenticated conserva exactamente la misma semántica (aislamiento A/B,
 *     escritura propia sí / ajena no);
 *   - 047 es idempotente, no toca las policies de 038/041 y
 *     get_store_id() sigue sin EXECUTE para anon;
 *   - el rollback restaura el estado previo (bug incluido) y 047 se puede
 *     re-aplicar.
 *
 * Uso:
 *   node supabase/verify/047/run.mjs
 *
 * No usa la base de Supabase: no requiere SUPABASE_DB_URL ni credenciales.
 * Salida: PASS/FAIL por check; exit code 1 si algo falla.
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const MIG = path.join(REPO, 'supabase/migrations/047_anon_catalog_fail_closed.sql');
const DOWN = path.join(REPO, 'supabase/rollbacks/047_anon_catalog_fail_closed.down.sql');
const LAB = process.env.PGLAB_DIR || path.join(process.env.TMPDIR || os.tmpdir(), 'yahpos-pglab-047');
const PORT = Number(process.env.PGLAB_PORT || 55433);

const results = [];
let failures = 0;
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  → ${extra}` : ''}`);
}
const sql = (file) => fs.readFileSync(file, 'utf8');

const STORE_A = '45be9c55-5a5b-47c2-b06c-d1b6a487b388';
const STORE_B = 'c828f16e-4572-4700-97e6-66b6180d6a9d';
const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USER_NOSTORE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const pgServer = new EmbeddedPostgres({
  databaseDir: LAB,
  user: 'postgres',
  password: 'postgres',
  port: PORT,
  persistent: false,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
  onError: (m) => console.error('[pg]', String(m).slice(0, 300)),
});

function rmLab() {
  for (let i = 0; i < 6; i++) {
    try { fs.rmSync(LAB, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); return; }
    catch (e) { if (i === 5) console.error('[lab] no se pudo borrar', LAB, e.code); }
  }
}
rmLab();

await pgServer.initialise();
await pgServer.start();
const client = pgServer.getPgClient();
await client.connect();

const one = async (text, params) => (await client.query(text, params)).rows[0];
const many = async (text, params) => (await client.query(text, params)).rows;

/** Corre `fn` como un rol de PostgREST (anon/authenticated/service_role) con el sub del JWT. */
async function asRole(role, sub, fn, { commit = false } = {}) {
  await client.query('begin');
  try {
    await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [sub || '']);
    const out = await fn();
    await client.query(commit ? 'commit' : 'rollback');
    return out;
  } catch (err) {
    try { await client.query('rollback'); } catch {}
    throw err;
  }
}
/** Igual, pero devuelve el error en vez de lanzarlo (y siempre hace rollback). */
async function asRoleErr(role, sub, fn) {
  try { await asRole(role, sub, fn); return null; }
  catch (err) { return err; }
}

const snapshot = () => many(`
  select tablename, policyname, permissive, roles::text as roles, cmd,
         coalesce(qual, '') as qual, coalesce(with_check, '') as with_check
    from pg_policies
   where schemaname = 'public'
   order by tablename, policyname`);

const getStoreIdPolicies = () => many(`
  select tablename, policyname, roles::text as roles
    from pg_policies
   where schemaname = 'public'
     and roles && array['public','anon']::name[]
     and (qual ilike '%get_store_id%' or with_check ilike '%get_store_id%')
   order by tablename, policyname`);

const OTHER_TABLES = [
  'orders', 'order_items', 'payments', 'profiles', 'settings', 'inventory', 'branches',
  'cash_sessions', 'cash_movements', 'shifts', 'terminals', 'pos_drafts', 'ai_usage_logs',
  'pending_inventory_adjustments', 'supplier_product_mappings', 'sii_config', 'sii_documents',
  'sii_folios', 'sii_logs', 'sii_certification_cases', 'store_api_keys',
];

try {
  // =========================================================================
  console.log('\n== 1. Baseline (esquema vivo simulado) ==');
  await client.query(sql(path.join(HERE, '00_baseline.sql')));
  await client.query(sql(path.join(HERE, '10_seed.sql')));

  const preSnapshot = await snapshot();
  const preAnonPolicies = await getStoreIdPolicies();
  check('baseline: 23 store_isolation_policy en tablas de tienda',
    preSnapshot.filter((r) => r.policyname === 'store_isolation_policy' && r.tablename !== 'sii_document_events').length === 23,
    String(preSnapshot.filter((r) => r.policyname === 'store_isolation_policy').length));
  check('baseline: 26 policies con get_store_id() visibles para PUBLIC/anon',
    preAnonPolicies.length === 26, `${preAnonPolicies.length}: ${preAnonPolicies.map((r) => r.tablename + '.' + r.policyname).join(', ')}`);
  check('baseline: sii_document_events YA está en authenticated (041), no debe contarse',
    !preAnonPolicies.some((r) => r.tablename === 'sii_document_events'));

  console.log('\n== 2. Reproducir el bug real (anon) ==');
  const bugProducts = await asRoleErr('anon', '', () => one('select count(*)::int n from public.products'));
  check('anon products → 42501 permission denied for function get_store_id (bug reproducido)',
    bugProducts?.code === '42501' && /get_store_id/i.test(bugProducts.message),
    `${bugProducts?.code} ${bugProducts?.message}`);
  const bugSettings = await asRoleErr('anon', '', () => one('select count(*)::int n from public.settings'));
  check('anon settings → mismo 42501 (bug sistémico, no sólo products)',
    bugSettings?.code === '42501' && /get_store_id/i.test(bugSettings.message),
    `${bugSettings?.code} ${bugSettings?.message}`);

  const authBefore = await asRole('authenticated', USER_A, () => one(
    `select count(*)::int total, count(*) filter (where store_id = $1)::int de_b from public.products`, [STORE_B]));
  check('baseline authenticated: A ve 3 productos propios y 0 de B',
    authBefore.total === 3 && authBefore.de_b === 0, `total=${authBefore.total} de_b=${authBefore.de_b}`);

  // =========================================================================
  console.log('\n== 3. Aplicar 047 ==');
  await client.query(sql(MIG));
  check('migración 047 aplicada sin error', true);

  console.log('\n== 4. anon tras 047: fail-closed explícito en el catálogo ==');
  const postAnonPolicies = await getStoreIdPolicies();
  check('0 policies con get_store_id() visibles para PUBLIC/anon', postAnonPolicies.length === 0,
    postAnonPolicies.map((r) => r.tablename + '.' + r.policyname).join(', '));

  const anonProducts = await asRoleErr('anon', '', () => one('select count(*)::int n from public.products'));
  check('anon products → 42501 permission denied for TABLE products (no por función)',
    anonProducts?.code === '42501' && /permission denied for table products/i.test(anonProducts.message),
    `${anonProducts?.code} ${anonProducts?.message}`);
  const anonCategories = await asRoleErr('anon', '', () => one('select count(*)::int n from public.categories'));
  check('anon categories → 42501 permission denied for TABLE categories',
    anonCategories?.code === '42501' && /permission denied for table categories/i.test(anonCategories.message),
    `${anonCategories?.code} ${anonCategories?.message}`);
  const anonFiltered = await asRoleErr('anon', '', () => one(
    `select count(*)::int n from public.products where store_id = $1`, [STORE_A]));
  check('anon con filtro ?store_id=eq.<A> tampoco obtiene filas (ni error de función)',
    anonFiltered?.code === '42501' && !/function get_store_id/i.test(anonFiltered.message),
    `${anonFiltered?.code} ${anonFiltered?.message}`);

  const anonInsert = await asRoleErr('anon', '', () => one(
    `insert into public.products (store_id, name, price) values ($1, 'hack', 1) returning id`, [STORE_A]));
  check('anon no puede INSERTAR productos', anonInsert?.code === '42501', `${anonInsert?.code} ${anonInsert?.message}`);

  const anonRpc = await asRoleErr('anon', '', () => one('select public.get_store_id() as id'));
  check('anon sigue sin EXECUTE en get_store_id() (039/040 intactos)',
    anonRpc?.code === '42501' && /function get_store_id/i.test(anonRpc.message),
    `${anonRpc?.code} ${anonRpc?.message}`);

  check('anon sin privilegio de tabla en products', (await one(
    `select has_table_privilege('anon','public.products','select') as p`)).p === false);
  check('anon sin privilegio de tabla en categories', (await one(
    `select has_table_privilege('anon','public.categories','select') as p`)).p === false);

  console.log('\n== 5. anon en el resto de tablas: 0 filas, sin abortar ==');
  const otherResults = [];
  for (const t of OTHER_TABLES) {
    const err = await asRoleErr('anon', '', async () => {
      const r = await one(`select count(*)::int n from public.${t}`);
      return r.n;
    });
    otherResults.push({ t, err });
  }
  const broken = otherResults.filter((r) => r.err !== null);
  check(`anon select en las ${OTHER_TABLES.length} tablas restantes: sin error 42501-for-function`,
    broken.length === 0,
    broken.map((r) => `${r.t} → ${r.err.code} ${r.err.message}`).join(' | '));
  const nonZero = [];
  for (const t of OTHER_TABLES) {
    const n = await asRole('anon', '', () => one(`select count(*)::int n from public.${t}`));
    if (n.n !== 0) nonZero.push(`${t}=${n.n}`);
    // si la tabla tiene grant para anon (no la revocamos) el resultado es [] — lo que sea, no debe haber filas
  }
  check('anon no obtiene ninguna fila de tablas de tienda (RLS filtra)', nonZero.length === 0, nonZero.join(', '));

  console.log('\n== 6. Semántica de authenticated intacta ==');
  const authA = await asRole('authenticated', USER_A, () => one(
    `select count(*)::int total, count(*) filter (where store_id = $1)::int de_b from public.products`, [STORE_B]));
  check('authenticated A: 3 productos, 0 de B', authA.total === 3 && authA.de_b === 0,
    `total=${authA.total} de_b=${authA.de_b}`);
  const authB = await asRole('authenticated', USER_B, () => one(
    `select count(*)::int total, count(*) filter (where store_id = $1)::int de_a from public.products`, [STORE_A]));
  check('authenticated B: 2 productos, 0 de A', authB.total === 2 && authB.de_a === 0,
    `total=${authB.total} de_a=${authB.de_a}`);
  const authNoStore = await asRole('authenticated', USER_NOSTORE, () => one(
    `select count(*)::int n from public.products`));
  check('authenticated sin tienda: 0 filas', authNoStore.n === 0, String(authNoStore.n));

  const ownInsert = await asRole('authenticated', USER_A, () => one(
    `insert into public.products (store_id, name, price) values ($1, 'Producto propio A', 500) returning id`, [STORE_A]),
  { commit: true });
  check('authenticated A puede INSERTAR en su tienda', !!ownInsert?.id);

  const crossInsert = await asRoleErr('authenticated', USER_A, () => one(
    `insert into public.products (store_id, name, price) values ($1, 'Producto ajeno', 500) returning id`, [STORE_B]));
  check('authenticated A NO puede INSERTAR en tienda B (42501)', crossInsert?.code === '42501',
    `${crossInsert?.code} ${crossInsert?.message}`);

  const crossUpdate = await asRole('authenticated', USER_A, () => one(
    `with u as (update public.products set name = 'hack' where store_id = $1 returning 1)
     select count(*)::int n from u`, [STORE_B]));
  check('authenticated A no puede UPDATE filas de B (0 afectadas)', crossUpdate.n === 0, String(crossUpdate.n));

  const ownUpdate = await asRole('authenticated', USER_A, () => one(
    `with u as (update public.products set stock = stock where store_id = $1 returning 1)
     select count(*)::int n from u`, [STORE_A]));
  check('authenticated A sigue pudiendo UPDATE en su tienda', ownUpdate.n === 4, String(ownUpdate.n));

  const siiInsert = await asRole('authenticated', USER_A, () => one(
    `insert into public.sii_logs (store_id, operacion) values ($1, 'emision') returning id`, [STORE_A]),
  { commit: true });
  check('authenticated A conserva "System can insert logs" (policy de 034 reescrita)', !!siiInsert?.id);

  const svc = await asRole('service_role', '', () => one(`select count(*)::int n from public.products`));
  check('service_role (BYPASSRLS) ve las 6 filas del catálogo', svc.n === 6, String(svc.n));

  console.log('\n== 7. Definiciones preservadas (mismo cmd/qual/with_check) ==');
  const postSnapshot = await snapshot();
  const preMap = new Map(preSnapshot.map((r) => [`${r.tablename}.${r.policyname}`, r]));
  const rewritten = preAnonPolicies.map((r) => `${r.tablename}.${r.policyname}`);
  const lostDefs = rewritten.filter((k) => {
    const pre = preMap.get(k);
    const post = postSnapshot.find((r) => `${r.tablename}.${r.policyname}` === k);
    return !post || post.cmd !== pre.cmd || post.qual !== pre.qual || post.with_check !== pre.with_check;
  });
  check(`${rewritten.length} policies reescritas conservan cmd/qual/with_check exactos`, lostDefs.length === 0,
    lostDefs.join(', '));
  const notAuthenticated = rewritten.filter((k) => {
    const post = postSnapshot.find((r) => `${r.tablename}.${r.policyname}` === k);
    return !post || post.roles !== '{authenticated}';
  });
  check('las 26 quedaron con roles={authenticated}', notAuthenticated.length === 0, notAuthenticated.join(', '));

  const untouched = ['products.tenant_select_products', 'categories.tenant_select_categories',
    'profiles.tenant_select_own_profile', 'stores.tenant_select_own_store', 'pos_drafts.tenant_own_drafts',
    'sii_document_events.store_isolation_policy'];
  const changed = untouched.filter((k) => {
    const pre = preMap.get(k);
    const post = postSnapshot.find((r) => `${r.tablename}.${r.policyname}` === k);
    return !pre || !post || pre.cmd !== post.cmd || pre.qual !== post.qual || pre.with_check !== post.with_check || pre.roles !== post.roles;
  });
  check('policies de 038/041 intactas', changed.length === 0, changed.join(', '));

  console.log('\n== 8. Idempotencia ==');
  const countBefore = postSnapshot.length;
  await client.query(sql(MIG));
  const countAfter = (await snapshot()).length;
  check('re-aplicar 047 no cambia el catálogo de policies', countBefore === countAfter, `${countBefore} → ${countAfter}`);
  check('re-aplicar 047 deja 0 policies con get_store_id() para PUBLIC/anon', (await getStoreIdPolicies()).length === 0);

  console.log('\n== 9. Rollback ==');
  await client.query(sql(DOWN));
  const downAnonPolicies = await getStoreIdPolicies();
  check('rollback: products.store_isolation_policy vuelve a ser visible para PUBLIC/anon',
    downAnonPolicies.some((r) => r.tablename === 'products' && r.policyname === 'store_isolation_policy'),
    downAnonPolicies.map((r) => r.tablename + '.' + r.policyname).join(', '));
  check('rollback: anon recupera privilegios de tabla en products', (await one(
    `select has_table_privilege('anon','public.products','select') as p`)).p === true);
  const bugBack = await asRoleErr('anon', '', () => one('select count(*)::int n from public.products'));
  check('rollback: el bug del 42501 por get_store_id vuelve (estado pre-047)', 
    bugBack?.code === '42501' && /function get_store_id/i.test(bugBack.message),
    `${bugBack?.code} ${bugBack?.message}`);
  check('rollback: sii_document_events NO se re-expone a anon (041)', (await one(
    `select has_table_privilege('anon','public.sii_document_events','select') as p`)).p === false);

  console.log('\n== 10. Re-aplicar 047 tras el rollback ==');
  await client.query(sql(MIG));
  check('047 se puede re-aplicar después del rollback', true);
  check('tras re-aplicar: 0 policies con get_store_id() para PUBLIC/anon', (await getStoreIdPolicies()).length === 0);
  const finalAnon = await asRoleErr('anon', '', () => one('select count(*)::int n from public.products'));
  check('tras re-aplicar: anon sigue fail-closed en products',
    finalAnon?.code === '42501' && /permission denied for table products/i.test(finalAnon.message),
    `${finalAnon?.code} ${finalAnon?.message}`);
} catch (err) {
  console.error('\n[run] ERROR NO ESPERADO:', err?.code || '', err?.message || err);
  console.error(err?.stack?.split('\n').slice(0, 6).join('\n'));
  failures++;
} finally {
  const total = results.length;
  console.log(`\n──────── ${total - failures}/${total} checks OK, ${failures} FAIL ────────`);
  try { await client.end(); } catch {}
  try { await pgServer.stop(); } catch {}
}

process.exitCode = failures === 0 ? 0 : 1;
