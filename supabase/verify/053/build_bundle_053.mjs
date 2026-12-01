#!/usr/bin/env node
/**
 * build_bundle_053.mjs — genera `APPLY_053_sql_editor.sql` a partir de los
 * archivos reales (nunca transcribe) para aplicarlos de una pasada por el SQL
 * Editor de Supabase.
 *
 * Qué hace distinto de un pegote a mano:
 *   - Calcula sha256 de la migración y del rollback y los deja en el header.
 *   - Ajusta el encuadre transaccional: quita exactamente el `begin;` inicial y
 *     el `commit;` final de la migración para que TODO el bundle (DDL +
 *     tracking) sea UNA sola transacción. Si el ajuste no encuentra exactamente
 *     una ocurrencia de cada uno, aborta la generación.
 *   - Snapshot PRE (sólo lectura), bootstrap de supabase_migrations,
 *     migración, tracking condicionado con post-condiciones, POST (sólo
 *     lectura) y `notify pgrst`.
 *
 * Uso: node supabase/verify/053/build_bundle_053.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const MIG = 'supabase/migrations/053_dinero_clp_escala.sql'
const DOWN = 'supabase/rollbacks/053_dinero_clp_escala.down.sql'
const OUT = 'supabase/verify/053/APPLY_053_sql_editor.sql'

const sha = (s) => createHash('sha256').update(s).digest('hex')
const migRaw = readFileSync(resolve(repo, MIG), 'utf8')
const downRaw = readFileSync(resolve(repo, DOWN), 'utf8')

// --- encuadre transaccional: quitar el begin;/commit; propios de la migración
const lines = migRaw.split('\n')
const firstBegin = lines.findIndex((l) => /^begin;\s*$/.test(l))
const lastCommit = lines.map((l, i) => (/^commit;\s*$/.test(l) ? i : -1)).filter((i) => i >= 0).pop()
if (firstBegin < 0 || lastCommit < 0) {
  console.error('[bundle] la migración no tiene encuadre begin;/commit; — revisar antes de generar')
  process.exit(2)
}
const beginCount = lines.filter((l) => /^begin;\s*$/.test(l)).length
const commitCount = lines.filter((l) => /^commit;\s*$/.test(l)).length
if (beginCount !== 1 || commitCount !== 1) {
  console.error(`[bundle] encuadre inesperado: begin=${beginCount} commit=${commitCount} (debe ser 1/1)`)
  process.exit(2)
}
const mig = lines.filter((_, i) => i !== firstBegin && i !== lastCommit).join('\n')

const COLUMNAS = [
  ['products', 'price'],
  ['order_items', 'price'],
  ['orders', 'total'],
  ['orders', 'discount'],
  ['orders', 'shipping_cost'],
  ['orders', 'service_fee'],
  ['orders', 'picker_incentive'],
  ['payments', 'amount'],
  ['cash_movements', 'amount'],
]

const snapshot = COLUMNAS.map(
  ([t, c]) => `select '${t}.${c}' as columna,
       count(*)                                          as filas,
       count(*) filter (where ${c} is not null and ${c} <> trunc(${c})) as con_centavos,
       count(*) filter (where ${c} < 0)                  as negativos,
       count(*) filter (where ${c} > 9999999999)         as fuera_de_tope
  from public.${t}`
).join('\nunion all\n')

const post = COLUMNAS.map(
  ([t, c]) => `select '${t}.${c}' as columna,
       count(*)                                          as filas,
       count(*) filter (where ${c} is not null and ${c} <> trunc(${c})) as con_centavos,
       count(*) filter (where ${c} < 0)                  as negativos,
       count(*) filter (where ${c} > 9999999999)         as fuera_de_tope
  from public.${t}`
).join('\nunion all\n')

const bundle = `-- ============================================================================
-- APPLY_053_sql_editor.sql — GENERADO por supabase/verify/053/build_bundle_053.mjs
-- NO editar a mano: regenerar con \`node supabase/verify/053/build_bundle_053.mjs\`.
--
-- Qué es: 053 lleva CHECK de escala CLP (rechaza centavos con 23514) a las 9
-- columnas de dinero endurecidas por f913812 (t_b3178c6f), normalizando antes
-- el drift si el dueño lo autoriza.
--
-- PRERREQUISITOS (docs/operacion/DEPLOY.md §7):
--   * Respaldo/PITR confirmado y autorización explícita del dueño.
--   * Aplicar en la MISMA ventana que f913812 (no semanas antes: con el código
--     viejo un formulario que mande centavos recibiría 500 en vez de 400).
--
-- SI LA MIGRACIÓN ABORTA POR DRIFT CON CENTAVOS:
--   1. Leer el mensaje: lista tabla.columna=filas.
--   2. Con respaldo hecho y decisión del dueño sobre redondear totales/arqueos
--      ya cerrados, DESCOMENTAR la línea marcada como AUTORIZACIÓN más abajo
--      (está DENTRO de la transacción: set_config(...,true) es local a ella) y
--      volver a ejecutar el bundle completo (es idempotente).
--   3. Si hay montos NEGATIVOS o > 9.999.999.999 el bundle aborta siempre:
--      eso se corrige a mano (no hay redondeo defendible).
--
-- Todo el bundle es UNA transacción: o queda aplicado y registrado, o no queda
-- nada. El \`begin;\`/\`commit;\` propios de la migración se quitaron al generar
-- (quedan reemplazados por el encuadre de este archivo).
--
-- sha256 de las fuentes:
--   ${MIG}: ${sha(migRaw)}
--   ${DOWN}: ${sha(downRaw)}
--
-- Rollback: supabase/rollbacks/053_dinero_clp_escala.down.sql
--   (el redondeo de datos NO es reversible -> respaldo obligatorio).
-- ============================================================================

begin;

-- ============================================================================
-- AUTORIZACIÓN DE NORMALIZACIÓN (dueño). Sólo si el paso 2 del header ya
-- abortó por drift con centavos y hay respaldo + decisión sobre los totales y
-- arqueos cerrados: descomentar la línea siguiente. Es local a ESTA
-- transacción, así que no queda activa para nadie más.
-- select set_config('yahpos.dinero_normalizar', 'on', true);
-- ============================================================================

-- ============================================================================
-- 0. SNAPSHOT PRE (sólo lectura) — guardar esta salida como evidencia
-- ============================================================================
-- 0.a Tipos reales: el OpenAPI de PostgREST expone 'numeric' pero NO la
--     precisión/escala, y el DDL de estas columnas no está en el repo. Esto lo
--     deja registrado en el momento de aplicar.
select c.table_name, c.column_name, c.data_type,
       c.numeric_precision, c.numeric_scale, c.is_nullable
  from information_schema.columns c
 where c.table_schema = 'public'
   and (c.table_name, c.column_name) in (
     ('products','price'), ('order_items','price'), ('orders','total'),
     ('orders','discount'), ('orders','shipping_cost'), ('orders','service_fee'),
     ('orders','picker_incentive'), ('payments','amount'), ('cash_movements','amount'))
 order by c.table_name, c.column_name;

-- 0.b Drift de datos por columna
${snapshot};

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

-- ============================================================================
-- 2. Migración ${MIG} (verbatim, sin su encuadre begin/commit)
-- ============================================================================
${mig}

-- ============================================================================
-- 3. Registro de la versión 053 (condicionado a las post-condiciones)
-- ============================================================================
insert into supabase_migrations.schema_migrations (version, name, statements)
select '053', 'dinero_clp_escala', array['053_dinero_clp_escala.sql']
 where (
   select count(*) from pg_constraint
    where conrelid in ('public.products'::regclass, 'public.order_items'::regclass,
                       'public.orders'::regclass, 'public.payments'::regclass,
                       'public.cash_movements'::regclass)
      and contype = 'c' and convalidated and conname like 'chk\\_%\\_clp'
 ) = ${COLUMNAS.length}
on conflict (version) do nothing;

do $bundle053$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '053') then
    raise exception 'BUNDLE 053: no están las ${COLUMNAS.length} CHECK validadas; versión NO registrada y transacción revertida.';
  end if;
  raise notice 'BUNDLE 053: versión 053 registrada';
end
$bundle053$;

-- ============================================================================
-- 4. VERIFICACIÓN POST (sólo lectura) — todas las filas deben dar 0/0/0
-- ============================================================================
${post}
order by columna;

select conname as check_validado, conrelid::regclass::text as tabla
  from pg_constraint
 where contype = 'c' and convalidated and conname like 'chk\\_%\\_clp'
 order by 2, 1;

-- Refrescar el cache de esquema de PostgREST (Supabase) tras el DDL.
notify pgrst, 'reload schema';

commit;
`

const outPath = resolve(repo, OUT)
writeFileSync(outPath, bundle, 'utf8')
console.log(JSON.stringify({
  out: OUT,
  bytes: Buffer.byteLength(bundle),
  sha256_migracion: sha(migRaw),
  sha256_rollback: sha(downRaw),
  begin_removed: firstBegin + 1,
  commit_removed: lastCommit + 1,
  columnas: COLUMNAS.length,
}, null, 2))
