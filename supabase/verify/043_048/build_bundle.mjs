#!/usr/bin/env node
/**
 * build_bundle.mjs — genera APPLY_043_048_sql_editor.sql a partir de las
 * migraciones reales (sin transcripción manual), con sha256 para evidencia.
 *
 * Uso:
 *   node supabase/verify/043_048/build_bundle.mjs
 *
 * El bundle está pensado para el SQL Editor de Supabase (fallback documentado
 * en docs/operacion/DEPLOY.md §7 y en la tarjeta t_2f0116c2):
 *   bootstrap de supabase_migrations → 043 → tracking → 048 → tracking →
 *   notify pgrst (recarga del schema cache) → verificaciones de sólo lectura.
 *
 * NO modifica supabase/migrations/**: sólo lee los archivos y escribe el bundle.
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const migrations = resolve(repo, 'supabase/migrations')
const outFile = resolve(here, 'APPLY_043_048_sql_editor.sql')

const files = [
  { version: '043', name: '043_rls_role_scoped_policies.sql' },
  { version: '048', name: '048_stores_supervisor_pin_hash.sql' },
]

const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const stamp = new Date().toISOString()

const header = `-- ============================================================================
-- APPLY_043_048_sql_editor.sql — GENERADO por build_bundle.mjs, NO editar a mano.
-- Generado: ${stamp}
--
-- Aplica, en este orden y en una sola pasada por el SQL Editor de Supabase:
--   1. bootstrap de supabase_migrations.schema_migrations (misma tabla que el CLI)
--   2. 043_rls_role_scoped_policies.sql
--   3. registro de la versión 043
--   4. 048_stores_supervisor_pin_hash.sql
--   5. registro de la versión 048
--   6. recarga del schema cache de PostgREST (columnas y RPCs nuevas)
--   7. verificaciones de sólo lectura
--
-- PRERREQUISITOS (tarjeta t_2f0116c2 / docs/operacion/DEPLOY.md §7):
--   * Respaldo o PITR confirmado.
--   * Autorización explícita del dueño para migrar producción.
--   * Producción con 025/038/039/040/041 aplicadas (get_store_id + base RLS).
--     El preflight de 043 falla explícito si falta profiles/stores/get_store_id()
--     o el rol authenticated. NO requiere 042/045/046/047: 043/048 no tocan sus
--     columnas (verificado en PostgreSQL 18 sin ellas).
--
-- NOTAS:
--   * 043 y 048 traen su propio begin/commit: si una falla, su transacción se
--     revierte entera y el editor detiene la ejecución en ese punto.
--   * Si 048 falla después de que 043 commiteó, 043 queda aplicada y registrada
--     (es una mejora de seguridad por sí sola). Corregir 048 y volver a correr
--     este bundle: ambas migraciones son idempotentes.
--   * Rollbacks: supabase/rollbacks/043_*.down.sql y 048_*.down.sql.
--
-- sha256 de las fuentes:
`

const footer = `
-- ============================================================================
-- 7. Verificaciones de sólo lectura (no modifican nada)
-- ============================================================================
select version, name, inserted_at
  from supabase_migrations.schema_migrations
 where version in ('043', '048')
 order by version;

select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'stores'
   and column_name = 'supervisor_pin_hash';

select p.proname as rpc
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('set_store_supervisor_pin', 'verify_store_supervisor_pin', 'store_has_supervisor_pin')
 order by 1;

select policyname, tablename, cmd
  from pg_policies
 where schemaname = 'public'
   and policyname like 'rls043\\_%'
 order by tablename, policyname;

select id, name,
       config ? 'supervisorPin' as plaintext_pin,
       supervisor_pin_hash is not null as has_hash
  from public.stores
 order by name;
`

let bundle = header
const parts = []
for (const f of files) {
  const buf = readFileSync(resolve(migrations, f.name))
  bundle += `--   ${f.name}: ${sha(buf)}\n`
  parts.push({ ...f, sql: buf.toString('utf8') })
}

bundle += `
-- ============================================================================
-- 1. Bootstrap del historial de migraciones (idempotente)
-- ============================================================================
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text,
  inserted_at timestamptz not null default now()
);

`

for (const p of parts) {
  bundle += `-- ============================================================================
-- ${p.version}. ${p.name}
-- ============================================================================
${p.sql}

-- ----------------------------------------------------------------------------
-- Tracking ${p.version}
-- ----------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('${p.version}', '${p.name}')
on conflict (version) do nothing;

`
}

bundle += `
-- ============================================================================
-- 6. Recargar el schema cache de PostgREST (columna y RPCs nuevas)
-- ============================================================================
notify pgrst, 'reload schema';

${footer}`

writeFileSync(outFile, bundle)
console.log(`OK ${outFile}`)
for (const p of parts) console.log(`  ${p.name} sha256=${sha(readFileSync(resolve(migrations, p.name)))}`)
console.log(`  bytes=${Buffer.byteLength(bundle)}`)
