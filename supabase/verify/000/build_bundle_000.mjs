#!/usr/bin/env node
/**
 * build_bundle_000.mjs — genera los bundles para el **SQL Editor** de Supabase a partir de
 * los archivos de `supabase/migrations/` (nunca transcribiendo SQL a mano).
 *
 *   node supabase/verify/000/build_bundle_000.mjs
 *
 * Salidas (en esta misma carpeta):
 *
 *   bundle_000_fresh.sql  Proyecto NUEVO / vacío: preflight fail-closed (public sin tablas),
 *                         000_baseline.sql + 001..051 en orden, tracking por archivo en
 *                         supabase_migrations.schema_migrations y verificación final
 *                         (52 versiones + 42 tablas + notify pgrst). Es el equivalente a
 *                         `supabase db reset` con el repo actual.
 *
 *   bundle_000_live.sql   DB VIVA: sólo 000_baseline.sql (no-op: las 39 tablas ya existen),
 *                         preflight que exige que existan las 39 tablas del baseline, y
 *                         registra la versión 000 para que el repo y la DB no divergan.
 *
 * Ambos son SQL puro: sin `\echo`, sin meta-comandos de psql, sin DML sobre datos.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const MIG = resolve(repo, 'supabase/migrations');

const files = readdirSync(MIG)
  .filter((f) => f.endsWith('.sql'))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
if (files[0] !== '000_baseline.sql') {
  console.error(`[ABORT] 000_baseline.sql no es la primera migración: ${files.slice(0, 3).join(', ')}`);
  process.exit(1);
}

const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const versionOf = (f) => f.match(/^(\d+)/)?.[1] ?? null;
const read = (f) => readFileSync(resolve(MIG, f), 'utf8').replace(/\r\n/g, '\n');

const snapshot = JSON.parse(readFileSync(resolve(here, 'live-schema.snapshot.json'), 'utf8'));
const BASELINE_TABLES = snapshot.tableOrder.filter((t) => !['legal_documents', 'legal_archive_events', 'legal_archive_outbox'].includes(t));

const HEADER = (title, extra) => `-- ${title}
--
-- GENERADO por supabase/verify/000/build_bundle_000.mjs — NO editar a mano.
-- Fuente: supabase/migrations/*.sql de la rama, con sha256 por archivo (abajo).
-- Uso: Supabase Dashboard → SQL Editor → pegar TODO el archivo → Run.
--   * Es SQL puro (sin meta-comandos de psql): el editor manda cada sentencia a Postgres.
--   * Cada migración conserva su propio BEGIN/COMMIT, igual que scripts/db-migrate.mjs.
--   * Si una sentencia falla, el editor corta ahí: lo ya commiteado queda aplicado y
--     trackeado, y la verificación final aborta si falta alguna versión.
--${extra}
-- sha256 de las migraciones incluidas:
`;

function trackingInsert(f) {
  const v = versionOf(f);
  const name = f.replace(/^\d+_/, '').replace(/\.sql$/, '');
  return `insert into supabase_migrations.schema_migrations (version, name)
values ('${v}', '${name}')
on conflict (version) do nothing;`;
}

const BOOTSTRAP = `-- ---------------------------------------------------------------------------
-- Bootstrap del tracking (misma tabla que usa el CLI de Supabase y db-migrate.mjs)
-- ---------------------------------------------------------------------------
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version    text primary key,
  name       text,
  statements text[],
  created_at timestamptz not null default now()
);`;

// ============================ bundle FRESH ============================
{
  const parts = [];
  const hashes = files.map((f) => `--   ${sha(resolve(MIG, f))}  ${f}`).join('\n');
  parts.push(HEADER('bundle_000_fresh.sql — reconstruye el esquema vivo desde CERO (proyecto Supabase vacío)', `
-- Preflight fail-closed: si \`public\` ya tiene tablas, este bundle NO corre (para eso está
-- bundle_000_live.sql o el runner normal). Todo el contenido es aditivo e idempotente.
` + hashes + '\n'));
  parts.push(BOOTSTRAP);
  parts.push(`
-- ---------------------------------------------------------------------------
-- Preflight: este bundle es para un proyecto VACÍO.
-- ---------------------------------------------------------------------------
do $pre$
declare
  v_tables integer;
begin
  select count(*) into v_tables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p');
  if v_tables > 0 then
    raise exception 'PREFLIGHT: public ya tiene % tablas. Este bundle es para un proyecto NUEVO; para la DB viva usá bundle_000_live.sql.', v_tables;
  end if;
  raise notice 'PREFLIGHT OK: public vacío';
end
$pre$;
`);
  for (const f of files) {
    parts.push(`\n-- ===========================================================================\n-- ${f}\n-- ===========================================================================\n`);
    parts.push(read(f).trimEnd() + '\n');
    parts.push(trackingInsert(f) + '\n');
  }
  const tableList = BASELINE_TABLES.map((t) => `    '${t}'`).join(',\n');
  parts.push(`
-- ---------------------------------------------------------------------------
-- Verificación final fail-closed: versiones trackeadas + tablas del baseline + cache
-- ---------------------------------------------------------------------------
do $post$
declare
  v_missing_versions text;
  v_missing_tables   text;
  v_n_versions       integer;
begin
  select string_agg(v, ', ' order by v) into v_missing_versions
    from unnest(array[${files.map((f) => `'${versionOf(f)}'`).join(', ')}]) as v
   where not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v);

  select string_agg(t, ', ' order by t) into v_missing_tables
    from unnest(array[
${tableList}
    ]) as t
   where to_regclass('public.' || t) is null;

  select count(*) into v_n_versions from supabase_migrations.schema_migrations;

  if v_missing_versions is not null or v_missing_tables is not null then
    raise exception 'POST: bundle incompleto. Versiones sin trackear: [%]. Tablas del baseline ausentes: [%]',
      coalesce(v_missing_versions, '-'), coalesce(v_missing_tables, '-');
  end if;
  raise notice 'POST OK: % versiones trackeadas, % tablas del baseline presentes', v_n_versions, ${BASELINE_TABLES.length};
end
$post$;

-- PostgREST: recargar el cache de esquema para que la API vea las tablas nuevas.
notify pgrst, 'reload schema';
`);
  const out = parts.join('\n');
  writeFileSync(resolve(here, 'bundle_000_fresh.sql'), out);
  console.log(`escrito bundle_000_fresh.sql  (${out.split('\n').length} líneas, ${files.length} migraciones)`);
}

// ============================ bundle LIVE ============================
{
  const parts = [];
  const hashes = [sha(resolve(MIG, files[0]))].map((h) => `--   ${h}  ${files[0]}`).join('\n');
  parts.push(HEADER('bundle_000_live.sql — registra 000_baseline.sql en la DB VIVA (no-op)', `
-- Para qué: la DB viva YA tiene las 39 tablas de la línea base, así que 000_baseline.sql es
-- un no-op ahí (todos los \`create table if not exists\` cortocircuitan; las FKs y unicidades
-- se detectan por catálogo). Este bundle sólo lo *registra* en schema_migrations para que
-- el repo y la DB no divergan y \`db-migrate\` no intente re-aplicarlo.
--
-- Preflight fail-closed: si falta alguna de las 39 tablas, NO corre (esa DB no es la viva).
-- Requiere autorización del dueño + respaldo confirmado (docs/operacion/DEPLOY.md §7).
` + hashes + '\n'));
  parts.push(BOOTSTRAP);
  const tableList = BASELINE_TABLES.map((t) => `    '${t}'`).join(',\n');
  parts.push(`
do $pre$
declare
  v_missing text;
begin
  select string_agg(t, ', ' order by t) into v_missing
    from unnest(array[
${tableList}
    ]) as t
   where to_regclass('public.' || t) is null;
  if v_missing is not null then
    raise exception 'PREFLIGHT: faltan tablas del baseline (%). Esta DB no es la viva: usá bundle_000_fresh.sql.', v_missing;
  end if;
  raise notice 'PREFLIGHT OK: las ${BASELINE_TABLES.length} tablas del baseline ya existen';
end
$pre$;

-- ===========================================================================
-- ${files[0]}
-- ===========================================================================
`);
  parts.push(read(files[0]).trimEnd() + '\n');
  parts.push(`\n-- Tracking condicionado: sólo registra si el baseline realmente está completo.
do $track$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '000') then
    raise notice '000 ya estaba trackeada; sin cambios';
    return;
  end if;
  insert into supabase_migrations.schema_migrations (version, name) values ('000', 'baseline');
  raise notice '000 registrada en schema_migrations';
end
$track$;

notify pgrst, 'reload schema';
`);
  const out = parts.join('\n');
  writeFileSync(resolve(here, 'bundle_000_live.sql'), out);
  console.log(`escrito bundle_000_live.sql  (${out.split('\n').length} líneas)`);
}
