#!/usr/bin/env node
/**
 * Verificación local de la migración 055 (guard de membresía en get_next_folio)
 * contra PostgreSQL real (embedded-postgres), sin Supabase ni credenciales.
 *
 * Qué prueba, en orden:
 *   1. Estado PRE-055: la única barrera es el GRANT (EXECUTE para PUBLIC/authenticated).
 *   2. Tras 055: has_function_privilege('anon'|'authenticated', ..., 'EXECUTE') = false
 *      y service_role conserva EXECUTE (es la aserción que el CI debe mantener verde).
 *   3. Contrato intacto: misma firma, mismas 4 columnas de retorno, SECURITY DEFINER
 *      y search_path fijo.
 *   4. service_role (motor DTE, sin auth.uid()) sigue emitiendo: tienda A y tienda B,
 *      y con las dos variantes de GUC que usa PostgREST (`request.jwt.claim` /
 *      `request.jwt.claims`).
 *   5. Negativo clave: aun concediendo EXECUTE a `authenticated` (simula un GRANT
 *      futuro / restore parcial), una sesión de la tienda A que pide la tienda B
 *      recibe 42501 del guard, no folios ni caf_xml de B.
 *   6. `authenticated` con su propia tienda sigue funcionando; sin tienda falla cerrado;
 *      `anon` con EXECUTE concedido también falla cerrado.
 *   7. El flujo offline (`reserve_folios`, 029) no se toca: propia tienda OK,
 *      tienda ajena 42501.
 *   8. Rollback 055 restaura el cuerpo de 007 manteniendo el mínimo privilegio, y
 *      055 se puede reaplicar dos veces (idempotencia).
 *
 * Uso:
 *   npm install --no-save embedded-postgres pg
 *   node supabase/verify/055/run.mjs
 *
 * Salida: PASS/FAIL por check, exit code 1 si algo falla.
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const MIG = path.join(REPO, 'supabase/migrations/055_get_next_folio_membership_guard.sql');
const DOWN = path.join(REPO, 'supabase/rollbacks/055_get_next_folio_membership_guard.down.sql');
const LAB = process.env.PGLAB_DIR || path.join(os.tmpdir(), 'yahpos-pglab-055');
const PORT = 55433;

const results = [];
let failures = 0;
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  → ${extra}` : ''}`);
}
function sql(file) {
  return fs.readFileSync(file, 'utf8');
}
/** Extrae el mensaje y el SQLSTATE de un error de Postgres. */
function describe(err) {
  return err ? `${err.code ?? '?'} ${String(err.message ?? err).split('\n')[0]}` : 'sin error';
}

const STORE_A = '11111111-1111-1111-1111-111111111111';
const STORE_B = '22222222-2222-2222-2222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const USER_SIN_TIENDA = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const FOLIO = 'public.get_next_folio(uuid,integer)';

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
    try {
      fs.rmSync(LAB, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
      return;
    } catch (e) {
      if (i === 5) console.error('[lab] no se pudo borrar', LAB, e.code);
    }
  }
}
rmLab();

await pgServer.initialise();
await pgServer.start();
const client = pgServer.getPgClient();
await client.connect();

async function one(text, params) {
  const r = await client.query(text, params);
  return r.rows[0];
}
async function hasExecute(role) {
  const r = await one(`select has_function_privilege($1, $2, 'EXECUTE') as ok`, [role, FOLIO]);
  return r.ok;
}

/**
 * Corre `fn` dentro de una transacción con el rol y los claims de JWT indicados
 * (equivalente a lo que hace PostgREST: `set local role` + `request.jwt.*`).
 */
async function run({ role = 'postgres', userId = null, claimsRole = null, gucs = 'both', commit = false, fn }) {
  await client.query('begin');
  try {
    if (role !== 'postgres') {
      await client.query(`set local role ${role}`);
      const claims = { role: claimsRole ?? role };
      if (userId) claims.sub = userId;
      const json = JSON.stringify(claims);
      if (gucs === 'both' || gucs === 'claim') {
        await client.query(`select set_config('request.jwt.claim', $1, true)`, [json]);
      }
      if (gucs === 'both' || gucs === 'claims') {
        await client.query(`select set_config('request.jwt.claims', $1, true)`, [json]);
      }
      if (userId) {
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      }
      if (gucs === 'both') {
        await client.query(`select set_config('request.jwt.claim.role', $1, true)`, [claims.role]);
      }
    }
    const out = await fn();
    await client.query(commit ? 'commit' : 'rollback');
    return { ok: true, out };
  } catch (err) {
    try {
      await client.query('rollback');
    } catch {}
    return { ok: false, err };
  }
}

/** Llama la RPC como el rol/claims dados y devuelve {ok, row|err}. */
function callNextFolio({ role = 'postgres', userId = null, gucs = 'both', commit = false, storeId, tipoDte = 39 }) {
  return run({
    role,
    userId,
    gucs,
    commit,
    fn: () => one(`select * from public.get_next_folio($1, $2)`, [storeId, tipoDte]),
  });
}

try {
  console.log('\n== Baseline (esquema vivo simulado, PRE-055) ==');
  await client.query(sql(path.join(HERE, '00_baseline.sql')));
  await client.query(sql(path.join(HERE, '10_seed.sql')));
  const argsPre = (await one(`select pg_get_function_arguments($1::regprocedure) as a`, [FOLIO])).a;
  check('pre-055: get_next_folio sin guard, con la firma de 007', argsPre === 'p_store_id uuid, p_tipo_dte integer', argsPre);
  check('pre-055: authenticated ejecuta sólo por GRANT (EXECUTE para PUBLIC)', (await hasExecute('authenticated')) === true);
  const preCross = await callNextFolio({ role: 'authenticated', userId: USER_A, storeId: STORE_B });
  check('pre-055: authenticated de A consume folios de B (hueco que cierra 055)',
    preCross.ok && preCross.out?.v_folio_actual === 7 && preCross.out?.v_caf_xml === '02:caf-b-39',
    preCross.ok ? `folio=${preCross.out?.v_folio_actual}` : describe(preCross.err));

  console.log('\n== Aplicar 055 ==');
  await client.query(sql(MIG));
  check('migración 055 aplicada sin error', true);

  console.log('\n== Aserción de grants (la que debe quedar en CI) ==');
  check(`has_function_privilege('anon', '${FOLIO}', 'EXECUTE') = false`, (await hasExecute('anon')) === false);
  check(`has_function_privilege('authenticated', '${FOLIO}', 'EXECUTE') = false`, (await hasExecute('authenticated')) === false);
  check(`has_function_privilege('service_role', '${FOLIO}', 'EXECUTE') = true`, (await hasExecute('service_role')) === true);
  const directRole = await one(`select coalesce(current_setting('role', true), '<null>') as r`);
  check('fuera de PostgREST el rol efectivo no es service_role (el respaldo falla cerrado)',
    directRole.r !== 'service_role', `current_setting('role')=${directRole.r}`);

  console.log('\n== Contrato de la función (no cambia) ==');
  const meta = await one(
    `select pg_get_function_arguments($1::regprocedure) as args,
            pg_get_function_result($1::regprocedure)    as ret,
            p.prosecdef                                 as secdef,
            array_to_string(p.proconfig, ',')           as cfg,
            pg_get_functiondef(p.oid)                   as def
       from pg_proc p where p.oid = $1::regprocedure`,
    [FOLIO],
  );
  check('firma intacta (uuid, integer)', meta.args === 'p_store_id uuid, p_tipo_dte integer', meta.args);
  check('retorno TABLE de 4 columnas intacto',
    ['v_id uuid', 'v_folio_actual integer', 'v_folio_hasta integer', 'v_caf_xml text'].every((c) => meta.ret.includes(c)),
    meta.ret);
  check('sigue siendo SECURITY DEFINER', meta.secdef === true);
  check('search_path fijo (lint function_search_path_mutable)', (meta.cfg || '').includes('search_path=public, pg_temp'), meta.cfg);
  check('el guard está en el cuerpo (membresía + bypass sólo service_role)',
    meta.def.includes('No autorizado para esta tienda') && meta.def.includes("v_role is distinct from 'service_role'"));
  check('el cuerpo conserva el UPDATE de folio_actual de 007',
    meta.def.includes('folio_actual = folio_actual + 1') && meta.def.includes('for update'));

  console.log('\n== service_role: el motor DTE sigue emitiendo (sin auth.uid) ==');
  const svcA = await callNextFolio({ role: 'service_role', storeId: STORE_A, commit: true });
  check('service_role emite para tienda A', svcA.ok && svcA.out?.v_caf_xml === '02:caf-a-39',
    svcA.ok ? `folio=${svcA.out?.v_folio_actual}` : describe(svcA.err));
  const svcB = await callNextFolio({ role: 'service_role', storeId: STORE_B, tipoDte: 61 });
  check('service_role emite para tienda B (mismo request, otra tienda)', svcB.ok && svcB.out?.v_caf_xml === '02:caf-b-61',
    svcB.ok ? `folio=${svcB.out?.v_folio_actual}` : describe(svcB.err));
  const svcOnlyClaims = await callNextFolio({ role: 'service_role', storeId: STORE_A, tipoDte: 61, gucs: 'claims' });
  check('service_role con sólo request.jwt.claims (variante PostgREST) sigue emitiendo',
    svcOnlyClaims.ok && svcOnlyClaims.out?.v_caf_xml === '02:caf-a-61',
    svcOnlyClaims.ok ? `folio=${svcOnlyClaims.out?.v_folio_actual}` : describe(svcOnlyClaims.err));
  const svcOnlyClaim = await callNextFolio({ role: 'service_role', storeId: STORE_A, gucs: 'claim' });
  check('service_role con sólo request.jwt.claim (variante legacy) sigue emitiendo', svcOnlyClaim.ok,
    svcOnlyClaim.ok ? `folio=${svcOnlyClaim.out?.v_folio_actual}` : describe(svcOnlyClaim.err));
  const svcNoClaims = await callNextFolio({ role: 'service_role', storeId: STORE_B, tipoDte: 61, gucs: 'none' });
  check('service_role sin ningún claim (sólo SET ROLE; respaldo current_setting(role)) sigue emitiendo',
    svcNoClaims.ok && svcNoClaims.out?.v_caf_xml === '02:caf-b-61',
    svcNoClaims.ok ? `folio=${svcNoClaims.out?.v_folio_actual}` : describe(svcNoClaims.err));

  console.log('\n== Negativo 1: authenticated sin EXECUTE (barrera de GRANT vigente) ==');
  const crossRevoked = await callNextFolio({ role: 'authenticated', userId: USER_A, storeId: STORE_B });
  check('authenticated A → tienda B: permission denied (42501)',
    !crossRevoked.ok && crossRevoked.err?.code === '42501', describe(crossRevoked.err));

  console.log('\n== Negativo 2: se concede EXECUTE a authenticated (GRANT futuro / restore) ==');
  await client.query(`grant execute on function ${FOLIO} to authenticated`);
  check('el GRANT simulado deja EXECUTE en authenticated', (await hasExecute('authenticated')) === true);

  const crossGuarded = await callNextFolio({ role: 'authenticated', userId: USER_A, storeId: STORE_B });
  check('authenticated A → tienda B: 42501 del GUARD, no folios de B',
    !crossGuarded.ok && crossGuarded.err?.code === '42501' && /No autorizado para esta tienda/.test(crossGuarded.err.message),
    describe(crossGuarded.err));

  const ownGuarded = await callNextFolio({ role: 'authenticated', userId: USER_A, storeId: STORE_A });
  check('authenticated A → su propia tienda: emite igual',
    ownGuarded.ok && ownGuarded.out?.v_caf_xml === '02:caf-a-39',
    ownGuarded.ok ? `folio=${ownGuarded.out?.v_folio_actual}` : describe(ownGuarded.err));

  const ownB = await callNextFolio({ role: 'authenticated', userId: USER_B, storeId: STORE_B, tipoDte: 61 });
  check('authenticated B → su propia tienda: emite igual',
    ownB.ok && ownB.out?.v_caf_xml === '02:caf-b-61',
    ownB.ok ? `folio=${ownB.out?.v_folio_actual}` : describe(ownB.err));

  const noStore = await callNextFolio({ role: 'authenticated', userId: USER_SIN_TIENDA, storeId: STORE_A });
  check('authenticated sin tienda en el perfil: 42501 (fail-closed)',
    !noStore.ok && noStore.err?.code === '42501' && /no tiene tienda asignada/.test(noStore.err.message),
    describe(noStore.err));

  await client.query(`grant execute on function ${FOLIO} to anon`);
  const anonCall = await callNextFolio({ role: 'anon', storeId: STORE_A });
  check('anon con EXECUTE concedido: 42501 (el bypass no aplica a anon)',
    !anonCall.ok && anonCall.err?.code === '42501', describe(anonCall.err));

  console.log('\n== No regresión del flujo offline (reserve_folios, 029) ==');
  const offlineOwn = await run({
    role: 'authenticated',
    userId: USER_A,
    fn: () => one(`select * from public.reserve_folios($1, $2, $3)`, [STORE_A, 39, 5]),
  });
  check('authenticated A reserva lote para su tienda', offlineOwn.ok && offlineOwn.out?.v_start != null,
    offlineOwn.ok ? `${offlineOwn.out?.v_start}-${offlineOwn.out?.v_end}` : describe(offlineOwn.err));
  const offlineCross = await run({
    role: 'authenticated',
    userId: USER_A,
    fn: () => one(`select * from public.reserve_folios($1, $2, $3)`, [STORE_B, 39, 5]),
  });
  check('authenticated A no reserva lote para tienda B (guarda de 029)',
    !offlineCross.ok && /No autorizado para esta tienda/.test(offlineCross.err.message), describe(offlineCross.err));

  console.log('\n== Rollback 055 ==');
  await client.query(sql(DOWN));
  check('rollback aplicado sin error', true);
  check('rollback mantiene EXECUTE revocado para authenticated', (await hasExecute('authenticated')) === false);
  await client.query(`grant execute on function ${FOLIO} to authenticated`);
  const afterDown = await callNextFolio({ role: 'authenticated', userId: USER_A, storeId: STORE_B });
  check('rollback deja el cuerpo de 007 (A vuelve a leer B: riesgo documentado)', afterDown.ok,
    afterDown.ok ? `folio=${afterDown.out?.v_folio_actual}` : describe(afterDown.err));

  console.log('\n== Reaplicar 055 dos veces (idempotencia) ==');
  await client.query(sql(MIG));
  await client.query(sql(MIG));
  check('migración reaplicable dos veces', true);
  check('tras reaplicar, authenticated no ejecuta', (await hasExecute('authenticated')) === false);
  const finalCross = await callNextFolio({ role: 'authenticated', userId: USER_A, storeId: STORE_B });
  check('tras reaplicar, A → B vuelve a fallar', !finalCross.ok && finalCross.err?.code === '42501', describe(finalCross.err));
} catch (err) {
  console.error('\nERROR FATAL:', err);
  failures++;
} finally {
  try {
    await client.end();
  } catch {}
  try {
    await pgServer.stop();
  } catch {}
  rmLab();
}

console.log(`\n${failures === 0 ? 'TODO OK' : `${failures} FALLAS`} — ${results.filter((r) => r.ok).length}/${results.length} checks`);
process.exit(failures === 0 ? 0 : 1);
