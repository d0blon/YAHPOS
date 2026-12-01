#!/usr/bin/env node
/**
 * run_local.mjs — ensayo LOCAL en PostgreSQL real (embedded-postgres) de
 * `044_storage_buckets_and_policies.sql`.
 *
 * Qué valida (sin tocar producción):
 *   1. Estado previo = repo limpio + 038 §7 (sólo `store-logos` existe y
 *      `public_read_store_logos` está viva) ⇒ el agujero es real y medible:
 *      anon LEE un objeto de store-logos.
 *   2. 044 crea los 4 buckets que sólo existían en vivo (site-assets,
 *      sii-xml-archive, invoice-files, sii_files) y converge flags/límites/MIME
 *      al estado vivo verificado el 2026-11-26.
 *   3. 044 retira public_read_store_logos y las policies de site-assets de 038
 *      que nunca podían matchear (`hero/...` vs folder[1]=store_id).
 *   4. Aislamiento por store_id en el path, caso positivo y negativo:
 *        store-logos       folder[1]            (upload propio OK / ajeno 42501)
 *        sii-xml-archive   folder[1]            (upload propio OK / ajeno 42501)
 *        sii_files         folder[1]            (upload propio OK / ajeno 42501)
 *        invoice-files     folder[2] = store_id (storage/{store}/invoices/...):
 *                          propio OK, ajeno 42501 y profundidad equivocada 42501
 *        site-assets       sin store_id ⇒ sólo is_platform_role(): owner 42501,
 *                          developer OK
 *      y DELETE cross-tenant afecta 0 filas (no borra).
 *   5. 0 policies de escritura con predicado literal `true` en el catálogo
 *      (y 0 en el texto del archivo) — criterio de aceptación.
 *   6. Idempotencia: correr 044 dos veces no falla; además corrige drift
 *      (invoice-files puesto public=true + policy borrada a mano se restauran).
 *   7. Rollback 044 deja el estado post-038 y re-aplicar 044 vuelve a limpiar.
 *
 * Uso: node supabase/verify/044/run_local.mjs
 * Requiere `embedded-postgres` (node_modules del repo). Base efímera.
 */
import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const read = (...p) => readFileSync(resolve(repo, ...p), 'utf8')

const baseline047 = read('supabase/verify/047/00_baseline.sql')
const mig044 = read('supabase/migrations/044_storage_buckets_and_policies.sql')
const down044 = read('supabase/rollbacks/044_storage_buckets_and_policies.down.sql')

const STORE1 = '11111111-0000-4000-8000-000000000001'
const STORE2 = '11111111-0000-4000-8000-000000000002'
const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001'
const STAFF1 = 'aaaaaaaa-0000-4000-8000-000000000002'
const DEV = 'aaaaaaaa-0000-4000-8000-000000000003'
const MANAGER2 = 'aaaaaaaa-0000-4000-8000-000000000004'

const EXPECTED_BUCKETS = {
  'store-logos': { public: true, limit: null, mime: null },
  'site-assets': { public: true, limit: null, mime: null },
  'sii-xml-archive': { public: false, limit: null, mime: null },
  'invoice-files': {
    public: false,
    limit: 5242880,
    mime: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
  },
  sii_files: { public: false, limit: null, mime: null },
}

// ── Storage shim: forma real de Supabase Storage (storage-api) ───────────────
const storageShim = `
create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  owner uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  public boolean not null default false,
  avif_autodetection boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text
);
alter table storage.buckets enable row level security;

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text,
  owner uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_accessed_at timestamptz not null default now(),
  metadata jsonb,
  path_tokens text[] generated always as (string_to_array(name, '/')) stored,
  version text,
  owner_id text,
  user_metadata jsonb
);
alter table storage.objects enable row level security;

-- Grants como Supabase: la ÚNICA barrera es RLS (por eso USING(true) es grave).
grant all on storage.buckets to anon, authenticated, service_role;
grant all on storage.objects to anon, authenticated, service_role;

create or replace function storage.foldername(name text) returns text[]
language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end $$;

create or replace function storage.filename(name text) returns text
language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[array_length(_parts, 1)];
end $$;

grant execute on function storage.foldername(text) to anon, authenticated, service_role;
grant execute on function storage.filename(text) to anon, authenticated, service_role;
`

// ── Estado previo: 038 §7 verbatim (storage) — sólo store-logos existe ───────
const preState038 = `
insert into storage.buckets (id, name, public) values ('store-logos', 'store-logos', true)
  on conflict (id) do nothing;

create policy "public_read_store_logos" on storage.objects
  for select using (bucket_id = 'store-logos');

create policy "tenant_upload_store_logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'store-logos'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_delete_store_logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'store-logos'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_upload_site_assets" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-assets'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_delete_site_assets" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-assets'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_manage_sii_xml" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii-xml-archive'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii-xml-archive'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_manage_sii_files" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii_files'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii_files'
              and (storage.foldername(name))[1] = public.get_store_id()::text);
`

const seed = `
insert into public.stores (id, name, slug, tier, config) values
  ('${STORE1}', 'Lab Austral', 'lab-austral', 'basico', '{}'::jsonb),
  ('${STORE2}', 'Lab Vecino',  'lab-vecino',  'basico', '{}'::jsonb);
insert into public.profiles (id, store_id, role, email) values
  ('${OWNER}',    '${STORE1}', 'owner',     'owner@lab.test'),
  ('${STAFF1}',   '${STORE1}', 'cashier',   'staff@lab.test'),
  ('${DEV}',      '${STORE1}', 'developer', 'dev@lab.test'),
  ('${MANAGER2}', '${STORE2}', 'manager',   'manager2@lab.test');
`

let failures = 0
let passes = 0
function check(name, cond, detail = '') {
  if (cond) passes++
  else failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`)
}

async function q(client, sql) {
  return client.query(sql)
}
async function one(client, sql, params) {
  const r = await client.query(sql, params)
  return r.rows[0]
}
async function as(client, role, userId, sql, params) {
  await client.query('reset role')
  await client.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ''])
  await client.query(`set role ${role}`)
  try {
    return await client.query(sql, params)
  } finally {
    await client.query('reset role')
  }
}
async function asError(client, role, userId, sql, params) {
  try {
    await as(client, role, userId, sql, params)
    return null
  } catch (e) {
    return e
  }
}
const insObj = (bucket, name, owner = null) =>
  clientGlobal.query(`insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)`, [bucket, name, owner])

let clientGlobal = null

const dataDir = resolve(os.tmpdir(), `yahpos-lab-044-${Date.now()}`)
const port = 55000 + Math.floor(Math.random() * 3000)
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

let client
try {
  console.log(`\n=== lab local PostgreSQL · puerto ${port} ===`)
  await pg.initialise()
  await pg.start()
  client = pg.getPgClient()
  clientGlobal = client
  await client.connect()

  console.log('\n== 0. baseline 047 + shim de Storage + seed ==')
  await q(client, baseline047.replace(
    'create extension if not exists pgcrypto;',
    'create schema if not exists extensions;\ncreate extension if not exists pgcrypto with schema extensions;'
  ), 'baseline 047')
  await q(client, storageShim, 'storage schema (buckets/objects/foldername)')
  await q(client, seed, 'seed (2 tiendas, owner/cashier/developer/manager2)')

  console.log('\n== 1. estado previo (038 §7: sólo store-logos) ==')
  await q(client, preState038, '038 §7 verbatim')
  const pre = await one(client, `select count(*)::int as n from storage.buckets`)
  check('antes de 044 sólo existe 1 bucket (store-logos)', pre.n === 1, `buckets=${pre.n}`)
  await insObj('store-logos', `${STORE1}/logo-viejo.png`)
  const anonPre = await as(client, 'anon', '', `select count(*)::int as n from storage.objects where bucket_id='store-logos'`)
  check('ANTES: anon lee objetos de store-logos (agujero de 038 real)', anonPre.rows[0].n === 1, `n=${anonPre.rows[0].n}`)

  console.log('\n== 2. aplicar 044 (primera vez) ==')
  await q(client, mig044, '044_storage_buckets_and_policies.sql')

  console.log('\n== 3. buckets convergidos ==')
  const buckets = await q(client, `select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id`)
  check('hay exactamente 5 buckets', buckets.rows.length === 5, buckets.rows.map((b) => b.id).join(','))
  for (const [id, exp] of Object.entries(EXPECTED_BUCKETS)) {
    const b = buckets.rows.find((x) => x.id === id)
    const mimeOk = exp.mime === null
      ? b?.allowed_mime_types === null
      : JSON.stringify(b?.allowed_mime_types) === JSON.stringify(exp.mime)
    const limitOk = exp.limit === null
      ? b?.file_size_limit === null
      : Number(b?.file_size_limit) === exp.limit
    check(`bucket ${id}: public=${exp.public}, limit=${exp.limit}, mime=${exp.mime ? 'allowlist' : 'null'}`,
      !!b && b.public === exp.public && limitOk && mimeOk,
      b ? `public=${b.public} limit=${b.file_size_limit} mime=${JSON.stringify(b.allowed_mime_types)}` : 'no existe')
  }

  console.log('\n== 4. policies heredadas retiradas ==')
  const legacy = await one(client, `
    select
      (select count(*)::int from pg_policies where schemaname='storage' and policyname='public_read_store_logos') as pub_read,
      (select count(*)::int from pg_policies where schemaname='storage' and policyname in ('tenant_upload_site_assets','tenant_delete_site_assets')) as site038`)
  check('public_read_store_logos no existe', legacy.pub_read === 0, `n=${legacy.pub_read}`)
  check('policies de site-assets de 038 retiradas', legacy.site038 === 0, `n=${legacy.site038}`)

  const anonPost = await as(client, 'anon', '', `select count(*)::int as n from storage.objects where bucket_id='store-logos'`)
  check('DESPUÉS: anon ya NO ve objetos de store-logos', anonPost.rows[0].n === 0, `n=${anonPost.rows[0].n}`)

  console.log('\n== 5. escrituras de anon (todas deben fallar) ==')
  for (const [bucket, name] of [
    ['store-logos', `${STORE1}/x.png`],
    ['invoice-files', `stores/${STORE1}/invoices/x.pdf`],
    ['site-assets', 'hero/x.png'],
    ['sii-xml-archive', `${STORE1}/2026/11/x.xml`],
  ]) {
    const err = await asError(client, 'anon', '', `insert into storage.objects (bucket_id, name) values ($1,$2)`, [bucket, name])
    check(`anon INSERT ${bucket} -> denegado`, err?.code === '42501', err?.code ?? 'permitido (MAL)')
  }

  console.log('\n== 6. aislamiento por store_id (authenticated) ==')
  const ownLogo = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('store-logos', $1)`, [`${STORE1}/nuevo.png`])
  check('owner INSERT store-logos en SU prefijo -> OK', ownLogo === null, ownLogo?.code ?? 'ok')

  const otherLogo = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('store-logos', $1)`, [`${STORE2}/ajeno.png`])
  check('owner INSERT store-logos en OTRA tienda -> 42501', otherLogo?.code === '42501', otherLogo?.code ?? 'permitido (MAL)')

  const ownXml = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('sii-xml-archive', $1)`, [`${STORE1}/2026/11/dte.xml`])
  check('owner INSERT sii-xml-archive SU prefijo -> OK', ownXml === null, ownXml?.code ?? 'ok')

  const otherXml = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('sii-xml-archive', $1)`, [`${STORE2}/2026/11/dte.xml`])
  check('owner INSERT sii-xml-archive OTRA tienda -> 42501', otherXml?.code === '42501', otherXml?.code ?? 'permitido (MAL)')

  const ownInvoice = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('invoice-files', $1)`, [`stores/${STORE1}/invoices/f.pdf`])
  check('owner INSERT invoice-files stores/{SU tienda}/invoices -> OK (folder[2])', ownInvoice === null, ownInvoice?.code ?? 'ok')

  const otherInvoice = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('invoice-files', $1)`, [`stores/${STORE2}/invoices/f.pdf`])
  check('owner INSERT invoice-files stores/{OTRA tienda}/invoices -> 42501', otherInvoice?.code === '42501', otherInvoice?.code ?? 'permitido (MAL)')

  const wrongDepth = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('invoice-files', $1)`, [`${STORE1}/invoices/f.pdf`])
  check('owner INSERT invoice-files con profundidad equivocada (folder[1]) -> 42501', wrongDepth?.code === '42501', wrongDepth?.code ?? 'permitido (MAL)')

  const ownSiiFiles = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('sii_files', $1)`, [`${STORE1}/a.xml`])
  check('owner INSERT sii_files SU prefijo -> OK', ownSiiFiles === null, ownSiiFiles?.code ?? 'ok')

  const otherSiiFiles = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('sii_files', $1)`, [`${STORE2}/a.xml`])
  check('owner INSERT sii_files OTRA tienda -> 42501', otherSiiFiles?.code === '42501', otherSiiFiles?.code ?? 'permitido (MAL)')

  console.log('\n== 7. site-assets: sin store_id en el path ⇒ sólo plataforma ==')
  const ownerSite = await asError(client, 'authenticated', OWNER,
    `insert into storage.objects (bucket_id, name) values ('site-assets', 'hero/x.png')`)
  check('owner INSERT site-assets hero/... -> 42501 (no es plataforma)', ownerSite?.code === '42501', ownerSite?.code ?? 'permitido (MAL)')

  const devSite = await asError(client, 'authenticated', DEV,
    `insert into storage.objects (bucket_id, name) values ('site-assets', 'hero/y.png')`)
  check('developer INSERT site-assets hero/... -> OK', devSite === null, devSite?.code ?? 'ok')

  console.log('\n== 8. DELETE/UPDATE cross-tenant afectan 0 filas ==')
  await insObj('sii-xml-archive', `${STORE2}/2026/11/ajeno.xml`)
  const del = await as(client, 'authenticated', OWNER, `delete from storage.objects where bucket_id='sii-xml-archive' and name=$1`, [`${STORE2}/2026/11/ajeno.xml`])
  check('owner DELETE objeto de otra tienda -> 0 filas', del.rowCount === 0, `rowCount=${del.rowCount}`)
  const still = await one(client, `select count(*)::int as n from storage.objects where name=$1`, [`${STORE2}/2026/11/ajeno.xml`])
  check('el objeto de la otra tienda sigue existiendo', still.n === 1, `n=${still.n}`)

  await insObj('store-logos', `${STORE2}/logo2.png`)

  // SELECT acotado por tienda: OWNER ve los 2 objetos de SU tienda
  // (logo-viejo.png del pre-estado + nuevo.png) y ninguno de STORE2.
  const selOwn = await as(client, 'authenticated', OWNER, `select count(*)::int as n from storage.objects where bucket_id='store-logos'`)
  check('owner SELECT store-logos ve sólo su tienda (2, no 3)', selOwn.rows[0].n === 2, `n=${selOwn.rows[0].n}`)

  const delOwn = await as(client, 'authenticated', OWNER, `delete from storage.objects where bucket_id='store-logos' and name=$1`, [`${STORE2}/logo2.png`])
  check('owner DELETE logo de otra tienda -> 0 filas', delOwn.rowCount === 0, `rowCount=${delOwn.rowCount}`)
  const delOk = await as(client, 'authenticated', OWNER, `delete from storage.objects where bucket_id='store-logos' and name=$1`, [`${STORE1}/nuevo.png`])
  check('owner DELETE su propio logo -> 1 fila (policy SELECT habilita el DELETE)', delOk.rowCount === 1, `rowCount=${delOk.rowCount}`)

  console.log('\n== 9. criterio: 0 escrituras con predicado true ==')
  const trueWrites = await one(client, `
    select count(*)::int as n from pg_policies
     where schemaname='storage' and tablename='objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and (btrim(coalesce(with_check,'')) in ('true','(true)') or btrim(coalesce(qual,'')) in ('true','(true)'))`)
  check('catálogo: 0 policies de escritura con predicado true', trueWrites.n === 0, `n=${trueWrites.n}`)

  const sqlText = mig044.replace(/--[^\n]*/g, '')
  const literalTrue = /(using|with\s+check)\s*\(\s*true\s*\)/i.test(sqlText)
  check('texto de 044: 0 USING(true)/WITH CHECK(true)', literalTrue === false)

  const policyCount = await one(client, `
    select count(*)::int as n from pg_policies
     where schemaname='storage' and tablename='objects'
       and policyname in ('tenant_select_store_logos','tenant_insert_store_logos','tenant_delete_store_logos',
                          'platform_manage_site_assets','tenant_manage_sii_xml','tenant_manage_invoice_files',
                          'tenant_manage_sii_files')`)
  check('7 policies de 044 presentes', policyCount.n === 7, `n=${policyCount.n}`)

  console.log('\n== 10. idempotencia + convergencia de drift ==')
  await q(client, `update storage.buckets set public = true, file_size_limit = null where id = 'invoice-files'`)
  await q(client, `drop policy "tenant_manage_invoice_files" on storage.objects`)
  await q(client, mig044, '044 segunda corrida sobre drift')
  const drift = await one(client, `select public, file_size_limit from storage.buckets where id='invoice-files'`)
  check('drift corregido: invoice-files vuelve a private + 5MB', drift.public === false && Number(drift.file_size_limit) === 5242880,
    `public=${drift.public} limit=${drift.file_size_limit}`)
  const restored = await one(client, `select count(*)::int as n from pg_policies where schemaname='storage' and policyname='tenant_manage_invoice_files'`)
  check('policy borrada a mano restaurada por la 2ª corrida', restored.n === 1, `n=${restored.n}`)
  const bucketsAfter = await one(client, `select count(*)::int as n from storage.buckets`)
  check('2ª corrida no duplica buckets', bucketsAfter.n === 5, `n=${bucketsAfter.n}`)

  console.log('\n== 11. rollback 044 -> estado post-038 ==')
  await q(client, down044, '044.down.sql')
  const down = await one(client, `
    select
      (select count(*)::int from pg_policies where schemaname='storage' and policyname='public_read_store_logos') as pub_read,
      (select count(*)::int from pg_policies where schemaname='storage' and policyname='tenant_upload_site_assets') as site_up,
      (select count(*)::int from pg_policies where schemaname='storage' and policyname='platform_manage_site_assets') as platform,
      (select count(*)::int from pg_policies where schemaname='storage' and policyname='tenant_manage_invoice_files') as inv`)
  check('rollback restaura public_read_store_logos', down.pub_read === 1)
  check('rollback restaura tenant_upload_site_assets', down.site_up === 1)
  check('rollback retira platform_manage_site_assets', down.platform === 0)
  check('rollback retira tenant_manage_invoice_files', down.inv === 0)

  console.log('\n== 12. re-aplicar 044 tras rollback ==')
  await q(client, mig044, '044 tercera corrida')
  const re = await one(client, `
    select
      (select count(*)::int from pg_policies where schemaname='storage' and policyname='public_read_store_logos') as pub_read,
      (select count(*)::int as n from storage.buckets) as buckets,
      (select count(*)::int from pg_policies where schemaname='storage' and tablename='objects') as total_policies`)
  check('re-aplicar 044: public_read_store_logos fuera', re.pub_read === 0)
  check('re-aplicar 044: 5 buckets', re.buckets === 5)
  check('re-aplicar 044: catálogo de policies limpio (7)', re.total_policies === 7, `n=${re.total_policies}`)
} catch (e) {
  failures++
  console.error('\nEXCEPCIÓN NO ESPERADA:', e.message)
  console.error(e.stack?.split('\n').slice(0, 6).join('\n'))
} finally {
  console.log(`\n=== RESULTADO: ${passes} PASS / ${failures} FAIL ===`)
  try { client?.end?.() } catch {}
  try { await pg.stop() } catch {}
  process.exit(failures === 0 && passes > 0 ? 0 : 1)
}
