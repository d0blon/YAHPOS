#!/usr/bin/env node
/**
 * Verificación local de la migración 041 contra PostgreSQL real (embedded-postgres).
 *
 * Levanta un cluster efímero, aplica un baseline que imita el esquema vivo de Supabase
 * (roles anon/authenticated/service_role, auth.uid(), get_store_id(), sii_*),
 * aplica 041, prueba RLS/unicidad/idempotencia/eventos, ejecuta el rollback y
 * vuelve a aplicar la migración.
 *
 * Uso:
 *   npm install --no-save embedded-postgres pg
 *   node supabase/verify/041/run.mjs
 *
 * No usa la base de Supabase: no requiere SUPABASE_DB_URL ni credenciales.
 * Salida: PASS/FAIL por check, exit code 1 si algo falla.
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const MIG = path.join(REPO, 'supabase/migrations/041_dte_documents_lifecycle.sql');
const DOWN = path.join(REPO, 'supabase/rollbacks/041_dte_documents_lifecycle.down.sql');
const LAB = process.env.PGLAB_DIR || path.join(os.tmpdir(), 'yahpos-pglab-041');
const PORT = 55432;

const results = [];
let failures = 0;
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  → ${extra}` : ''}`);
}
function sql(file) { return fs.readFileSync(file, 'utf8'); }

const STORE_A = '11111111-1111-1111-1111-111111111111';
const STORE_B = '22222222-2222-2222-2222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const DOC_A = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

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

async function one(text, params) {
  const r = await client.query(text, params);
  return r.rows[0];
}
async function expectError(text, params) {
  await client.query('begin');
  try {
    await client.query(text, params);
    await client.query('rollback');
    return null;
  } catch (err) {
    await client.query('rollback');
    return err;
  }
}
/** Corre `fn` como el rol authenticated con el JWT sub del usuario indicado. */
async function asTenant(userId, fn, { commit = false } = {}) {
  await client.query('begin');
  try {
    await client.query('set local role authenticated');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    const out = await fn();
    await client.query(commit ? 'commit' : 'rollback');
    return out;
  } catch (err) {
    try { await client.query('rollback'); } catch {}
    throw err;
  }
}

const docInsert = `
  insert into public.sii_documents
    (store_id, folio, tipo_dte, monto_total, xml_content, rut_emisor, rut_receptor,
     razon_social_receptor, fecha_emision, mnt_neto, mnt_exe, mnt_iva, ted_xml,
     ambiente, idempotency_key, estado, estado_sii, metadata)
  values ($1,$2,$3,$4,'<DTE><Documento/></DTE>',$5,$6,'Receptor SpA',current_date,
          $7,0,$8,'<TED/>','certification',$9,'FIRMADO','PENDIENTE',$10::jsonb)
  returning id`;

try {
  console.log('\n== Baseline (esquema vivo simulado) ==');
  await client.query(sql(path.join(HERE, '00_baseline.sql')));
  await client.query(sql(path.join(HERE, '10_seed.sql')));
  const pre = await one(`select count(*)::int as n from information_schema.columns
                          where table_schema='public' and table_name='sii_documents' and column_name='rut_emisor'`);
  check('baseline sin rut_emisor (pre-migración)', pre.n === 0);

  console.log('\n== Aplicar 041 ==');
  await client.query(sql(MIG));
  check('migración 041 aplicada sin error', true);

  console.log('\n== Esquema ==');
  const cols = await client.query(`select column_name from information_schema.columns
                                    where table_schema='public' and table_name='sii_documents'`);
  const colSet = new Set(cols.rows.map((r) => r.column_name));
  const expected = ['rut_emisor', 'rut_receptor', 'razon_social_receptor', 'fecha_emision',
    'mnt_neto', 'mnt_exe', 'mnt_iva', 'ted_xml', 'ambiente', 'idempotency_key',
    'intentos_envio', 'enviado_at', 'aceptado_at', 'sii_glosa'];
  check('columnas nuevas en sii_documents', expected.every((c) => colSet.has(c)),
    expected.filter((c) => !colSet.has(c)).join(',') || 'todas');
  check('columnas previas intactas', ['metadata', 'storage_path', 'xml_content', 'estado_sii', 'track_id'].every((c) => colSet.has(c)));
  check('columnas previas tienen datos', (await one(`select metadata is not null as m from public.sii_documents where id=$1`, [DOC_A])).m === true);

  const idx = await client.query(`select indexname from pg_indexes where schemaname='public' and tablename in ('sii_documents','sii_logs','sii_document_events')`);
  const idxSet = new Set(idx.rows.map((r) => r.indexname));
  const expectedIdx = ['sii_documents_rut_tipo_folio_key', 'sii_documents_idempotency_key',
    'idx_sii_documents_tipo_folio', 'idx_sii_documents_rut_receptor',
    'idx_sii_documents_store_estado', 'idx_sii_documents_store_fecha',
    'idx_sii_document_events_document', 'idx_sii_document_events_store_tipo',
    'idx_sii_document_events_store_fecha', 'idx_sii_logs_document',
    'idx_sii_logs_store_operacion', 'idx_sii_logs_resultado'];
  check('índices creados', expectedIdx.every((i) => idxSet.has(i)),
    expectedIdx.filter((i) => !idxSet.has(i)).join(',') || 'todos');
  check('tabla sii_document_events existe',
    (await one(`select count(*)::int n from information_schema.tables where table_schema='public' and table_name='sii_document_events'`)).n === 1);

  console.log('\n== Backfill ==');
  const legacy = await one(`select rut_emisor, mnt_neto, mnt_iva, fecha_emision, estado_sii
                              from public.sii_documents where id=$1`, [DOC_A]);
  check('backfill rut_emisor desde sii_config', legacy.rut_emisor === '76123456-7', String(legacy.rut_emisor));
  check('backfill desglose desde metadata', legacy.mnt_neto === 1000 && legacy.mnt_iva === 190,
    `neto=${legacy.mnt_neto} iva=${legacy.mnt_iva}`);
  check('backfill fecha_emision', legacy.fecha_emision !== null);
  check('estado_sii normalizado a PENDIENTE', legacy.estado_sii === 'PENDIENTE', String(legacy.estado_sii));

  console.log('\n== RLS ==');
  const rls = await client.query(`select relname, relrowsecurity, relforcerowsecurity
                                    from pg_class where relname in ('sii_documents','sii_document_events','sii_logs')
                                      and relnamespace = 'public'::regnamespace`);
  for (const row of rls.rows) {
    check(`RLS+FORCE en ${row.relname}`, row.relrowsecurity && row.relforcerowsecurity);
  }
  const pol = await client.query(`select tablename, cmd, qual, with_check from pg_policies
                                   where schemaname='public' and policyname='store_isolation_policy'
                                     and tablename in ('sii_documents','sii_document_events','sii_logs')`);
  check('política por tienda con WITH CHECK en 3 tablas', pol.rows.length === 3 && pol.rows.every((r) => (r.with_check || '').includes('get_store_id')),
    `${pol.rows.length} policies`);

  // Lectura cruzada: A sólo ve lo suyo.
  const inserted = await asTenant(USER_A, () => one(docInsert,
    [STORE_A, 101, 39, 1190, '76123456-7', '66666666-6', 1000, 190, 'key-a-101', '{}']), { commit: true });
  check('tenant A inserta documento propio', !!inserted?.id);

  const seenA = await asTenant(USER_A, () => one(
    `select count(*)::int as total,
            count(*) filter (where store_id = $1)::int as de_b
       from public.sii_documents`, [STORE_B]));
  check('consulta cruzada: tenant A ve 0 filas de tienda B', seenA.de_b === 0, `de_b=${seenA.de_b}`);
  check('tenant A ve sólo sus documentos', seenA.total === 2, `total=${seenA.total}`);

  const seenB = await asTenant(USER_B, () => one(
    `select count(*)::int as total from public.sii_documents where store_id = $1`, [STORE_A]));
  check('tenant B no ve documentos de A', seenB.total === 0, `total=${seenB.total}`);

  const rlsErr = await (async () => {
    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [USER_A]);
    try {
      await client.query(docInsert, [STORE_B, 104, 39, 1190, '76123456-7', '66666666-6', 1000, 190, 'x', '{}']);
      return null;
    } catch (e) {
      return e;
    } finally {
      await client.query('rollback');
    }
  })();
  check('tenant A no puede insertar en tienda B (RLS 42501)', rlsErr?.code === '42501', `${rlsErr?.code} ${rlsErr?.message}`);

  const evA = await asTenant(USER_A, () => one(`select count(*)::int n from public.sii_document_events where store_id=$1`, [STORE_B]));
  check('tenant A no ve eventos de B', evA.n === 0);
  const logA = await asTenant(USER_A, () => one(`select count(*)::int n from public.sii_logs where store_id=$1`, [STORE_B]));
  check('tenant A no ve logs de B', logA.n === 0);

  const evCross = await (async () => {
    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [USER_A]);
    try {
      await client.query(`insert into public.sii_document_events (store_id, document_id, tipo_evento)
                          values ($1,$2,'EMISION')`, [STORE_B, DOC_A]);
      return null;
    } catch (e) { return e; } finally { await client.query('rollback'); }
  })();
  check('tenant A no puede insertar evento en tienda B', evCross?.code === '42501', String(evCross?.code));

  console.log('\n== Unicidad e idempotencia ==');
  const dupSameStore = await expectError(docInsert,
    [STORE_A, 101, 39, 1190, '76123456-7', '66666666-6', 1000, 190, 'k-dup-same', '{}']);
  check('folio duplicado en la misma tienda rechazado (23505)', dupSameStore?.code === '23505', `${dupSameStore?.code}`);

  const dupRut = await expectError(docInsert,
    [STORE_B, 100, 39, 1190, '76123456-7', '66666666-6', 1000, 190, 'k-dup-rut', '{}']);
  check('(rut_emisor, tipo, folio) duplicado entre tiendas rechazado (23505)', dupRut?.code === '23505',
    `${dupRut?.code} ${dupRut?.constraint ?? ''}`);

  const testDoc = await expectError(docInsert,
    [STORE_A, 100, 39, 1190, '76123456-7', '66666666-6', 1000, 190, 'k-test', '{"test":true}']);
  check('documento de certificación puede repetir folio (metadata.test)', testDoc === null);

  const idem1 = await asTenant(USER_A, () => one(docInsert,
    [STORE_A, 105, 39, 1190, '76123456-7', '66666666-6', 1000, 190, 'idem-1', '{}']), { commit: true });
  const idem2 = await expectError(docInsert,
    [STORE_A, 106, 39, 1190, '76123456-7', '66666666-6', 1000, 190, 'idem-1', '{}']);
  check('primera emisión con idempotency_key OK', !!idem1?.id);
  check('reintento con misma idempotency_key rechazado (23505, no gasta folio)', idem2?.code === '23505', String(idem2?.code));

  console.log('\n== Eventos y auditoría ==');
  const before = await one(`select updated_at from public.sii_documents where folio=101 and store_id=$1`, [STORE_A]);
  const upd = await (async () => {
    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [USER_A]);
    try {
      const r = await client.query(`update public.sii_documents
                                       set estado='ENVIADO', estado_sii='ENVIADO', track_id='999888777'
                                     where folio=101 and store_id=$1
                                     returning updated_at`, [STORE_A]);
      await client.query('commit');
      return r.rows[0];
    } catch (e) { await client.query('rollback'); throw e; }
  })();
  check('tenant A actualiza su documento', !!upd);
  check('updated_at se refresca por trigger', new Date(upd.updated_at) >= new Date(before.updated_at));

  const ev = await one(`select tipo_evento, estado_anterior, estado_nuevo, track_id, origen
                          from public.sii_document_events
                         where document_id=(select id from public.sii_documents where folio=101 and store_id=$1)
                         order by created_at desc limit 1`, [STORE_A]);
  check('transición de estado registrada como evento', ev?.tipo_evento === 'TRANSICION_ESTADO');
  check('evento guarda estado anterior/nuevo y track', ev?.estado_anterior === 'PENDIENTE' && ev?.estado_nuevo === 'ENVIADO' && ev?.track_id === '999888777',
    `${ev?.estado_anterior}→${ev?.estado_nuevo}`);

  const auditOk = await expectError(`insert into public.sii_logs
      (store_id, document_id, tipo_dte, folio, event_type, operacion, endpoint,
       request_resumen, response_resumen, resultado, http_status, duracion_ms, ambiente)
      values ($1,(select id from public.sii_documents where folio=101 and store_id=$1),39,101,'SII_CALL',
              'ENVIO_DTE','DTEUpload','envio 39 F101 (5 KB)','STATUS=0 TRACKID=999888777','OK',200,842,'certification')`,
    [STORE_A]);
  check('log de llamada al SII con columnas nuevas', auditOk === null);

  const auditBad = await expectError(`insert into public.sii_logs
      (store_id, event_type, operacion, resultado) values ($1,'SII_CALL','ENVIO_DTE','WAT')`, [STORE_A]);
  check('resultado inválido rechazado por CHECK (23514)', auditBad?.code === '23514', String(auditBad?.code));

  const estadoBad = await expectError(`update public.sii_documents set estado='PERDIDO' where folio=101`, []);
  check('estado inválido rechazado por CHECK (23514)', estadoBad?.code === '23514', String(estadoBad?.code));

  console.log('\n== Rollback ==');
  const totalBefore = (await one(`select count(*)::int n from public.sii_documents`)).n;
  await client.query(sql(DOWN));
  check('rollback aplicado sin error', true);
  check('tabla sii_document_events eliminada',
    (await one(`select count(*)::int n from information_schema.tables where table_schema='public' and table_name='sii_document_events'`)).n === 0);
  const colsAfter = await client.query(`select column_name from information_schema.columns
                                         where table_schema='public' and table_name='sii_documents'`);
  const afterSet = new Set(colsAfter.rows.map((r) => r.column_name));
  check('columnas de 041 eliminadas', expected.every((c) => !afterSet.has(c)));
  check('columnas previas conservadas', ['metadata', 'storage_path', 'xml_content', 'estado_sii', 'track_id'].every((c) => afterSet.has(c)));
  check('data preexistente conservada', (await one(`select count(*)::int n from public.sii_documents`)).n === totalBefore,
    `antes=${totalBefore}`);
  const polAfter = await one(`select qual from pg_policies where schemaname='public' and tablename='sii_documents' and policyname='store_isolation_policy'`);
  check('política previa restaurada', (polAfter?.qual || '').includes('get_store_id'), String(polAfter?.qual));
  const logCols = await one(`select count(*)::int n from information_schema.columns
                              where table_schema='public' and table_name='sii_logs' and column_name='resultado'`);
  check('columnas de auditoría eliminadas', logCols.n === 0);

  console.log('\n== Reaplicar 041 (idempotencia) ==');
  await client.query(sql(MIG));
  await client.query(sql(MIG)); // segunda vez: todo es IF NOT EXISTS / DROP+CREATE
  check('migración reaplicable dos veces', true);
  const reCols = await one(`select count(*)::int n from information_schema.columns
                             where table_schema='public' and table_name='sii_documents' and column_name='rut_emisor'`);
  check('rut_emisor vuelve a existir', reCols.n === 1);
} catch (err) {
  console.error('\nERROR FATAL:', err);
  failures++;
} finally {
  try { await client.end(); } catch {}
  try { await pgServer.stop(); } catch {}
  rmLab();
}

console.log(`\n${failures === 0 ? 'TODO OK' : `${failures} FALLAS`} — ${results.filter((r) => r.ok).length}/${results.length} checks`);
process.exit(failures === 0 ? 0 : 1);
