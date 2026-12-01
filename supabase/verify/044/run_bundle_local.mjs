#!/usr/bin/env node
/**
 * run_bundle_local.mjs — ensayo LOCAL en PostgreSQL 18 real (embedded-postgres)
 * del BUNDLE `APPLY_044_sql_editor.sql` (el artefacto que se pega en el SQL
 * Editor), sobre un estado previo FIEL AL VIVO (no al repo limpio):
 *
 *   * 5 buckets ya existen con sus flags/límites/MIME actuales
 *     (invoice-files 5242880 + allowlist), verificados en vivo 2026-11-26.
 *   * `public_read_store_logos` VIVA (038 §7) + resto de policies de 038.
 *   * 1 objeto real en store-logos y otro en sii-xml-archive.
 *   * `supabase_migrations.schema_migrations` con 001..043 ya registradas.
 *
 * Qué valida:
 *   1. PRE: anon LEE y LISTA un objeto de store-logos (el agujero real).
 *   2. El bundle completo corre como una sola pasada (como el SQL Editor) y:
 *        - deja los 5 buckets convergidos,
 *        - retira public_read_store_logos y las policies de site-assets de 038,
 *        - deja exactamente las 7 policies de 044, 0 con predicado true y
 *          0 escrituras visibles a anon/public, todas con bucket_id,
 *        - registra la versión 044 en schema_migrations.
 *   3. POST: anon ya no lee ni lista store-logos; anon no escribe (42501);
 *      aislamiento por tienda OK (incl. invoice-files folder[2]).
 *   4. El preflight EXTRA del bundle ABORTA y no aplica nada cuando existe una
 *      policy de escritura amplia SIN bucket_id (chequeo pedido en la revisión
 *      de t_aadbf4ee, que 044 §4.3 no detecta).
 *   5. Idempotencia: segunda pasada del bundle no falla ni duplica.
 *   6. Rollback 044.down.sql -> estado post-038; re-aplicar el bundle lo cierra
 *      de nuevo.
 *
 * Uso: node supabase/verify/044/run_bundle_local.mjs
 * No toca producción. Base efímera en TMPDIR.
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
const bundle = read('supabase/verify/044/APPLY_044_sql_editor.sql')
const down044 = read('supabase/rollbacks/044_storage_buckets_and_policies.down.sql')

const STORE1 = '11111111-0000-4000-8000-000000000001'
const STORE2 = '11111111-0000-4000-8000-000000000002'
const OWNER = 'aaaaaaaa-0000-4000-8000-000000000001'
const DEV = 'aaaaaaaa-0000-4000-8000-000000000003'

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
const POLICIES_044 = [
  'tenant_select_store_logos',
  'tenant_insert_store_logos',
  'tenant_delete_store_logos',
  'platform_manage_site_assets',
  'tenant_manage_sii_xml',
  'tenant_manage_invoice_files',
  'tenant_manage_sii_files',
]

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

// ── Estado previo FIEL AL VIVO (2026-11-26), derivado de 038 §7 ─────────────
const liveBefore = `
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('store-logos',     'store-logos',     true,  null,    null::text[]),
  ('site-assets',     'site-assets',     true,  null,    null::text[]),
  ('sii-xml-archive', 'sii-xml-archive', false, null,    null::text[]),
  ('invoice-files',   'invoice-files',   false, 5242880, array['application/pdf','image/png','image/jpeg','image/webp']::text[]),
  ('sii_files',       'sii_files',       false, null,    null::text[])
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
  ('${OWNER}', '${STORE1}', 'owner',     'owner@lab.test'),
  ('${DEV}',   '${STORE1}', 'developer', 'dev@lab.test');

-- historial de migraciones del CLI con 001..042 (044 debe agregar la fila)
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text,
  inserted_at timestamptz not null default now()
);
insert into supabase_migrations.schema_migrations (version, name)
select lpad(n::text, 3, '0'), 'prev_' || n
  from generate_series(1, 42) as n;
`

let failures = 0
let passes = 0
function check(name, cond, detail = '') {
  if (cond) passes++
  else failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`)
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

const dataDir = resolve(os.tmpdir(), `yahpos-lab-044-bundle-${Date.now()}`)
const port = 55400 + Math.floor(Math.random() * 3000)
const pg = new EmbeddedPostgres({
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

let client
const printTable = (title, rows) => {
  console.log(`\n${title}`)
  for (const r of rows) console.log(`  ${JSON.stringify(r)}`)
}

try {
  console.log(`\n=== lab bundle 044 · PostgreSQL 18 efímero · puerto ${port} ===`)
  await pg.initialise()
  await pg.start()
  client = pg.getPgClient()
  await client.connect()

  console.log('\n== 0. baseline 047 + shim de Storage + seed (2 tiendas, owner/developer) ==')
  await client.query(baseline047.replace(
    'create extension if not exists pgcrypto;',
    'create schema if not exists extensions;\ncreate extension if not exists pgcrypto with schema extensions;'
  ))
  await client.query(storageShim)
  await client.query(seed)

  console.log('\n== 1. estado previo FIEL AL VIVO ==')
  await client.query(liveBefore)
  await client.query(`insert into storage.objects (bucket_id, name) values
    ('store-logos', $1), ('sii-xml-archive', $2), ('sii-xml-archive', $3)`,
    [`${STORE1}/1740000000000-logo.webp`, `${STORE1}/2026/11/dte-1.xml`, `${STORE1}/2026/11/dte-2.xml`])

  const preBuckets = await client.query(`select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id`)
  check('PRE: 5 buckets (como en vivo)', preBuckets.rows.length === 5, preBuckets.rows.map((b) => b.id).join(','))
  const preAnonSel = await as(client, 'anon', '', `select count(*)::int n from storage.objects where bucket_id = 'store-logos'`)
  check('PRE: anon SELECT store-logos ve el logo (agujero de 038 real)', preAnonSel.rows[0].n === 1, `n=${preAnonSel.rows[0].n}`)
  const preAnonIns = await asError(client, 'anon', '', `insert into storage.objects (bucket_id, name) values ('store-logos', $1)`, [`${STORE1}/x.png`])
  check('PRE: anon INSERT store-logos denegado (RLS ya cerraba escritura)', preAnonIns?.code === '42501', preAnonIns?.code ?? 'permitido (MAL)')
  printTable('PRE · storage.buckets', preBuckets.rows)
  const prePolicies = await client.query(`select policyname, cmd, roles::text, qual from pg_policies where schemaname='storage' and tablename='objects' order by policyname`)
  printTable('PRE · pg_policies (storage.objects)', prePolicies.rows)

  console.log('\n== 2. aplicar el BUNDLE completo (una sola pasada, como el SQL Editor) ==')
  await client.query(bundle)
  check('el bundle se ejecutó sin error', true)

  console.log('\n== 3. post-condiciones del criterio de cierre ==')
  const buckets = await client.query(`select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id`)
  check('POST: 5 buckets', buckets.rows.length === 5, buckets.rows.map((b) => b.id).join(','))
  for (const [id, exp] of Object.entries(EXPECTED_BUCKETS)) {
    const b = buckets.rows.find((x) => x.id === id)
    const mimeOk = exp.mime === null
      ? b?.allowed_mime_types === null
      : JSON.stringify(b?.allowed_mime_types) === JSON.stringify(exp.mime)
    const limitOk = exp.limit === null ? b?.file_size_limit === null : Number(b?.file_size_limit) === exp.limit
    check(`bucket ${id}: public=${exp.public} limit=${exp.limit} mime=${exp.mime ? 'allowlist' : 'null'}`,
      !!b && b.public === exp.public && limitOk && mimeOk,
      b ? `public=${b.public} limit=${b.file_size_limit} mime=${JSON.stringify(b.allowed_mime_types)}` : 'no existe')
  }
  printTable('POST · storage.buckets (= consulta 1 de la tarjeta)', buckets.rows)

  const policies = await client.query(`select policyname, cmd, roles::text as roles, qual, with_check from pg_policies where schemaname='storage' and tablename='objects' order by policyname`)
  printTable('POST · pg_policies (storage.objects) (= consulta 2 de la tarjeta)', policies.rows)
  const names = policies.rows.map((p) => p.policyname).sort()
  check('POST: exactamente las 7 policies de 044', JSON.stringify(names) === JSON.stringify([...POLICIES_044].sort()), names.join(','))
  check('POST: 0 public_read_store_logos', !names.includes('public_read_store_logos'))
  check('POST: 0 policies de site-assets de 038', !names.includes('tenant_upload_site_assets') && !names.includes('tenant_delete_site_assets'))
  check('POST: no quedan policies de otros buckets', policies.rows.every((p) => p.policyname.startsWith('tenant_') || p.policyname.startsWith('platform_')), `${policies.rows.length} policies`)

  const counts = await client.query(`
    select
      (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
        and cmd in ('INSERT','UPDATE','DELETE','ALL') and roles && array['public','anon']::name[])::int as escrituras_anon,
      (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
        and cmd in ('INSERT','UPDATE','DELETE','ALL')
        and (btrim(coalesce(with_check,'')) in ('true','(true)') or btrim(coalesce(qual,'')) in ('true','(true)')))::int as escrituras_true,
      (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
        and cmd in ('INSERT','UPDATE','DELETE','ALL')
        and (coalesce(qual,'') || ' ' || coalesce(with_check,'')) not like '%bucket_id%')::int as escrituras_sin_bucket,
      (select count(*) from supabase_migrations.schema_migrations where version='044')::int as tracking_044,
      (select count(*) from storage.objects)::int as objetos`)
  const c = counts.rows[0]
  check('POST: 0 escrituras visibles a anon/public', c.escrituras_anon === 0, `n=${c.escrituras_anon}`)
  check('POST: 0 escrituras con predicado literal true', c.escrituras_true === 0, `n=${c.escrituras_true}`)
  check('POST: 0 escrituras sin bucket_id (barrido de la revisión)', c.escrituras_sin_bucket === 0, `n=${c.escrituras_sin_bucket}`)
  check('POST: versión 044 registrada en schema_migrations', c.tracking_044 === 1, `n=${c.tracking_044}`)
  check('POST: los objetos existentes NO se tocaron (3)', c.objetos === 3, `n=${c.objetos}`)

  console.log('\n== 4. comportamiento post-bundle ==')
  const anonSel = await as(client, 'anon', '', `select count(*)::int n from storage.objects where bucket_id = 'store-logos'`)
  check('anon SELECT store-logos -> 0 filas', anonSel.rows[0].n === 0, `n=${anonSel.rows[0].n}`)
  const anonSii = await as(client, 'anon', '', `select count(*)::int n from storage.objects where bucket_id = 'sii-xml-archive'`)
  check('anon SELECT sii-xml-archive -> 0 filas', anonSii.rows[0].n === 0, `n=${anonSii.rows[0].n}`)
  for (const [bucket, name] of [
    ['store-logos', `${STORE1}/x.png`],
    ['invoice-files', `stores/${STORE1}/invoices/x.pdf`],
    ['site-assets', 'hero/x.png'],
    ['sii-xml-archive', `${STORE1}/2026/11/x.xml`],
    ['sii_files', `${STORE1}/x.xml`],
  ]) {
    const err = await asError(client, 'anon', '', `insert into storage.objects (bucket_id, name) values ($1,$2)`, [bucket, name])
    check(`anon INSERT ${bucket} -> 42501`, err?.code === '42501', err?.code ?? 'permitido (MAL)')
  }
  const ownLogo = await asError(client, 'authenticated', OWNER, `insert into storage.objects (bucket_id, name) values ('store-logos', $1)`, [`${STORE1}/nuevo.webp`])
  check('owner INSERT store-logos propio -> OK', ownLogo === null, ownLogo?.code ?? 'ok')
  const otherLogo = await asError(client, 'authenticated', OWNER, `insert into storage.objects (bucket_id, name) values ('store-logos', $1)`, [`${STORE2}/ajeno.webp`])
  check('owner INSERT store-logos ajeno -> 42501', otherLogo?.code === '42501', otherLogo?.code ?? 'permitido (MAL)')
  const ownInv = await asError(client, 'authenticated', OWNER, `insert into storage.objects (bucket_id, name) values ('invoice-files', $1)`, [`stores/${STORE1}/invoices/f.pdf`])
  check('owner INSERT invoice-files propio (folder[2]) -> OK', ownInv === null, ownInv?.code ?? 'ok')
  const otherInv = await asError(client, 'authenticated', OWNER, `insert into storage.objects (bucket_id, name) values ('invoice-files', $1)`, [`stores/${STORE2}/invoices/f.pdf`])
  check('owner INSERT invoice-files ajeno -> 42501', otherInv?.code === '42501', otherInv?.code ?? 'permitido (MAL)')
  const devSite = await asError(client, 'authenticated', DEV, `insert into storage.objects (bucket_id, name) values ('site-assets', 'hero/z.png')`)
  check('developer INSERT site-assets -> OK', devSite === null, devSite?.code ?? 'ok')

  console.log('\n== 5. idempotencia: segunda pasada del bundle ==')
  await client.query(bundle)
  const idem = await client.query(`
    select (select count(*) from storage.buckets)::int as buckets,
           (select count(*) from pg_policies where schemaname='storage' and tablename='objects')::int as policies,
           (select count(*) from supabase_migrations.schema_migrations where version='044')::int as tracking`)
  check('2ª pasada: 5 buckets', idem.rows[0].buckets === 5, `n=${idem.rows[0].buckets}`)
  check('2ª pasada: 7 policies (sin duplicar)', idem.rows[0].policies === 7, `n=${idem.rows[0].policies}`)
  check('2ª pasada: 1 sola fila de tracking', idem.rows[0].tracking === 1, `n=${idem.rows[0].tracking}`)

  console.log('\n== 6. rollback -> post-038 y re-aplicación ==')
  await client.query(down044)
  const down = await client.query(`
    select (select count(*) from pg_policies where schemaname='storage' and policyname='public_read_store_logos')::int as pub_read,
           (select count(*) from pg_policies where schemaname='storage' and policyname='tenant_upload_site_assets')::int as site_up`)
  check('rollback restaura public_read_store_logos', down.rows[0].pub_read === 1)
  check('rollback restaura tenant_upload_site_assets', down.rows[0].site_up === 1)
  await client.query(bundle)
  const re = await client.query(`select (select count(*) from pg_policies where schemaname='storage' and policyname='public_read_store_logos')::int as pub_read`)
  check('re-aplicar el bundle vuelve a cerrar el agujero', re.rows[0].pub_read === 0)

  console.log('\n== 7. preflight EXTRA: debe abortar si hay una escritura sin bucket_id ==')
  await client.query(`create policy "sonda_amplia_sin_bucket" on storage.objects
    for insert to authenticated with check ((auth.jwt() ->> 'role') = 'authenticated')`)
  const before = await client.query(`select (select count(*) from storage.buckets)::int as b,
                                            (select count(*) from pg_policies where schemaname='storage' and policyname='public_read_store_logos')::int as pr`)
  let caught = null
  try { await client.query(bundle) } catch (e) { caught = e }
  const after = await client.query(`select (select count(*) from storage.buckets)::int as b,
                                           (select count(*) from pg_policies where schemaname='storage' and policyname='public_read_store_logos')::int as pr,
                                           (select count(*) from pg_policies where schemaname='storage' and policyname='sonda_amplia_sin_bucket')::int as sonda`)
  check('el bundle aborta con el preflight EXTRA (no aplica a ciegas)',
    !!caught && /PREFLIGHT 044 FAIL-CLOSED/.test(caught.message), caught?.message?.slice(0, 90) ?? 'NO ABORTÓ (MAL)')
  check('no dejó cambios: buckets y policies intactos',
    before.rows[0].b === after.rows[0].b && before.rows[0].pr === after.rows[0].pr && after.rows[0].sonda === 1,
    `buckets ${before.rows[0].b}->${after.rows[0].b}, public_read ${before.rows[0].pr}->${after.rows[0].pr}`)
  await client.query(`drop policy "sonda_amplia_sin_bucket" on storage.objects`)
  await client.query(bundle)
  check('tras quitar la policy amplia, el bundle aplica otra vez', true)
} catch (e) {
  failures++
  console.error('\nEXCEPCIÓN NO ESPERADA:', e.message)
  console.error((e.stack ?? '').split('\n').slice(0, 8).join('\n'))
} finally {
  console.log(`\n=== RESULTADO BUNDLE 044: ${passes} PASS / ${failures} FAIL ===`)
  try { client?.end?.() } catch {}
  try { await pg.stop() } catch {}
  process.exit(failures === 0 && passes > 0 ? 0 : 1)
}
