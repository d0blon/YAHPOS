#!/usr/bin/env node
/**
 * gen_baseline_000.mjs — genera `supabase/migrations/000_baseline.sql` a partir del
 * snapshot del OpenAPI de PostgREST de la DB viva.
 *
 * Uso:  node supabase/verify/000/gen_baseline_000.mjs [--check]
 *   (sin flags) escribe supabase/migrations/000_baseline.sql
 *   --check     sólo compara el archivo generado con el que está en disco (exit 1 si difiere)
 *
 * El snapshot (`live-schema.snapshot.json`) se generó con `snapshot_from_openapi.mjs`
 * a partir de `GET /rest/v1/` (PostgREST, service_role) y NO contiene datos ni PII:
 * sólo tablas, columnas, tipos, NOT NULL, defaults, PK y FKs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const SNAPSHOT = resolve(here, 'live-schema.snapshot.json');
const TARGET = resolve(repo, 'supabase/migrations/000_baseline.sql');

/** Tablas que NO van en 000 porque las crea una migración posterior y todavía no
 *  existen en la DB viva (051). Se dejan fuera a propósito: 000 debe ser no-op en vivo. */
const EXCLUDE_TABLES = new Set(['legal_documents', 'legal_archive_events', 'legal_archive_outbox']);

const snap = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
const tables = snap.tables;

function pgType(col) {
  const f = col.format || col.type || '';
  // arrays: PostgREST da format 'text[]' (o similar) + items
  if (f.endsWith('[]')) {
    const innerFmt = f.slice(0, -2);
    const inner = pgType({ format: innerFmt === 'string' ? 'text' : innerFmt, type: null });
    return `${inner}[]`;
  }
  switch (f) {
    case 'uuid': return 'uuid';
    case 'text': return 'text';
    case 'string': return 'text';
    case 'character varying': return col.maxLength ? `varchar(${col.maxLength})` : 'varchar';
    case 'character': return col.maxLength ? `char(${col.maxLength})` : 'char';
    case 'integer':
    case 'int32': return 'integer';
    case 'int64':
    case 'int8': return 'bigint';
    case 'int4': return 'integer';
    case 'int2': return 'smallint';
    case 'numeric': return 'numeric';
    case 'boolean': return 'boolean';
    case 'jsonb': return 'jsonb';
    case 'json': return 'json';
    case 'timestamp with time zone': return 'timestamptz';
    case 'timestamp without time zone': return 'timestamp';
    case 'date': return 'date';
    case 'time without time zone': return 'time';
    case 'bytea': return 'bytea';
    case 'real': return 'real';
    case 'double precision': return 'double precision';
    default:
      if (col.items) {
        const inner = pgType({ format: col.items.format || col.items.type, type: null });
        return `${inner}[]`;
      }
      throw new Error(`tipo no mapeado: ${JSON.stringify(col)}`);
  }
}

const TEXTY = /^(text|varchar|char)/;
function pgDefault(col, sqlType) {
  const d = col.default;
  if (d === undefined) return null;
  if (d === null) return null;
  // Los defaults de PostgREST llegan como expresión SQL (now(), gen_random_uuid(), …)
  // salvo en columnas de texto, donde llega el literal ya desnudo.
  const looksExpression = /\(|::|^null$|^true$|^false$|^-?\d+(\.\d+)?$/.test(String(d));
  if (TEXTY.test(sqlType) && !looksExpression) {
    return `'${String(d).replace(/'/g, "''")}'`;
  }
  return String(d);
}

const isIntType = (t) => t === 'integer' || t === 'bigint';

const order = snap.tableOrder.filter((t) => !EXCLUDE_TABLES.has(t));
const out = [];
const fkList = [];

out.push(`-- 000_baseline.sql — LÍNEA BASE del esquema: lleva una base vacía a la forma de la DB`);
out.push(`-- viva (proyecto bddpzqayurvhgpllykku) tal como está hoy, para que 001..051 apliquen`);
out.push(`-- encima sin errores y una segunda pasada quede en delta 0. NO es un dump de datos.`);
out.push(`--`);
out.push(`-- PROVENANCIA (todo lo de abajo está medido, no inventado)`);
out.push(`--   Fuente ....... POST /rest/v1/ (OpenAPI de PostgREST, service_role) sobre la DB viva`);
out.push(`--   Fetch ........ ${snap.fetchedAt}  ·  host ${snap.host}`);
out.push(`--   sha256 ...... ${snap.sourceSha256}`);
out.push(`--   Snapshot ..... supabase/verify/000/live-schema.snapshot.json (sin datos ni PII)`);
out.push(`--   Generador .... supabase/verify/000/gen_baseline_000.mjs  (no editar a mano: regenerar)`);
out.push(`--   Lab .......... supabase/verify/000/run_local.mjs  (PG18 real, doble pasada)`);
out.push(`--`);
out.push(`-- QUÉ ES Y QUÉ NO`);
out.push(`--   * Crea las ${order.length} tablas vivas que 001..051 esperan encontrar (todas \`if not exists\`),`);
out.push(`--     con las columnas, tipos, NOT NULL, defaults y PK que expone el OpenAPI.`);
out.push(`--   * Las tablas que sólo crea una migración posterior y que HOY no existen en vivo`);
out.push(`--     (${[...EXCLUDE_TABLES].join(', ')} — 051) quedan FUERA a propósito: 000 tiene que ser no-op en vivo.`);
out.push(`--   * NO VERIFICABLE desde el OpenAPI (queda declarado, no adivinado): policies, RLS,`);
out.push(`--     triggers, ACL/grants, CHECKs, índices y unicidad distinta de la PK, escala de`);
out.push(`--     numeric(p,s), collation, y si los PK enteros son identity/serial.`);
out.push(`--     Para esos objetos la fuente de verdad son las migraciones 001..051.`);
out.push(`--   * Dos cosas que el OpenAPI no expone se INFIEREN y se crean con guarda de catálogo`);
out.push(`--     (no-op si ya existen): unicidades que necesitan 004/017 y las funciones que 039`);
out.push(`--     exige por firma y que ningún archivo del repo crea (ver la sección "OBJETOS QUE`);
out.push(`--     EL OPENAPI NO EXPONE"). Los cuerpos se infirieron del nombre y del uso: NO están`);
out.push(`--     verificados contra la DB viva.`);
out.push(`--   * Sin DML: ni un insert/update/delete. Sin drop table/column ni alter type.`);
out.push(`--     En la DB viva (donde ya existe todo) la única acción posible es un NOTICE.`);
out.push(`--`);
out.push(`-- IDEMPOTENCIA`);
out.push(`--   create table/index if not exists + DO $$ … pg_constraint … $$ para PK/FK.`);
out.push(`--   Re-ejecutarlo sobre el esquema ya construido no cambia nada (el lab lo mide).`);
out.push('');

out.push(`create schema if not exists extensions;`);
out.push(`create extension if not exists pgcrypto with schema extensions;`);
out.push(`create extension if not exists "uuid-ossp" with schema extensions;`);
out.push('');

for (const t of order) {
  const def = tables[t];
  const cols = Object.entries(def.columns);
  const pks = cols.filter(([, c]) => c.pk).map(([n]) => n);
  const lines = [];
  for (const [name, col] of cols) {
    const sqlType = pgType(col);
    let line = `  ${name.padEnd(28)} ${sqlType}`;
    if (!col.hasDefault && isIntType(sqlType) && pks.includes(name)) {
      line += ' generated by default as identity';
    }
    const d = pgDefault(col, sqlType);
    if (d !== null) line += ` default ${d}`;
    if (col.required) line += ' not null';
    lines.push(line);
    if (col.fk) fkList.push({ table: t, column: name, refTable: col.fk.table, refColumn: col.fk.column });
  }
  if (pks.length) lines.push(`  constraint ${t}_pkey primary key (${pks.join(', ')})`);
  out.push(`-- ${t}: ${cols.length} columnas (OpenAPI)`);
  out.push(`create table if not exists public.${t} (`);
  out.push(lines.join(',\n'));
  out.push(`);`);
  out.push('');
}

// ---- EXTRA: objetos que el OpenAPI NO expone pero que el repo necesita y que la DB viva
// tiene (inferidos de migraciones que sólo pudieron aplicarse si existían). Todos con
// guarda de catálogo: si el objeto ya existe, no se toca (no-op en vivo).
out.push(`-- ===========================================================================`);
out.push(`-- OBJETOS QUE EL OPENAPI NO EXPONE`);
out.push(`-- Unicidades inferidas: 004 hace \`INSERT … ON CONFLICT (user_id)\` sobre merchants y`);
out.push(`-- 017 \`ON CONFLICT (user_id, store_id)\` sobre user_stores; esas migraciones sólo`);
out.push(`-- pudieron aplicarse en la DB viva si el índice único existía. La guarda mira la`);
out.push(`-- forma (columnas), no el nombre, para no duplicar el índice si allá se llama`);
out.push(`-- distinto. En vivo: no-op.`);
out.push(`-- ===========================================================================`);
out.push(`do $uniq$`);
out.push(`declare`);
out.push(`  r record;`);
out.push(`begin`);
out.push(`  for r in`);
out.push(`    select * from (values`);
out.push(`      ('merchants',   'merchants_user_id_key',        array['user_id']),`);
out.push(`      ('user_stores', 'user_stores_user_id_store_id_key', array['user_id','store_id'])`);
out.push(`    ) as v(tbl, idx, cols)`);
out.push(`  loop`);
out.push(`    if to_regclass('public.' || r.tbl) is null then`);
out.push(`      raise notice '000: unicidad % omitida (tabla inexistente)', r.idx;`);
out.push(`      continue;`);
out.push(`    end if;`);
out.push(`    if exists (`);
out.push(`      select 1 from pg_index i`);
out.push(`       where i.indrelid = to_regclass('public.' || r.tbl)`);
out.push(`         and i.indisunique`);
out.push(`         and (select array_agg(a.attname::text order by a.attname)`);
out.push(`                from unnest(i.indkey) k join pg_attribute a`);
out.push(`                  on a.attrelid = i.indrelid and a.attnum = k)`);
out.push(`             = (select array_agg(c order by c) from unnest(r.cols) c)`);
out.push(`    ) then`);
out.push(`      continue;  -- ya hay un único con esas columnas: no-op`);
out.push(`    end if;`);
out.push(`    execute format('create unique index %I on public.%I (%s)', r.idx, r.tbl,`);
out.push(`                   (select string_agg(quote_ident(c), ', ') from unnest(r.cols) c));`);
out.push(`    raise notice '000: creado índice único % (no existía)', r.idx;`);
out.push(`  end loop;`);
out.push(`end`);
out.push(`$uniq$;`);
out.push('');
out.push(`-- ===========================================================================`);
out.push(`-- Funciones que ninguna migración del repo crea pero que 039 exige por firma`);
out.push(`-- (\`revoke\`/\`alter function\` abortan con 42883 si no existen).`);
out.push(`--   increment_product_stock(uuid,text,integer) — la llama el código: `);
out.push(`--     src/app/api/admin/inventory/adjustments/[id]/approve/route.ts:61 y`);
out.push(`--     src/app/api/v1/bot/inventory/update/route.ts:52 con`);
out.push(`--     { p_store_id, p_sku, p_quantity } y espera el nº de filas actualizadas.`);
out.push(`--   sync_product_to_global_catalog() / sync_product_distributor_to_global() —`);
out.push(`--     sólo aparecen en 039; su cuerpo real NO está versionado: se crean como`);
out.push(`--     trigger mínimo (return new) para que la firma exista.`);
out.push(`-- Guarda por firma: en vivo (donde ya existen) esto es no-op y el cuerpo real no`);
out.push(`-- se toca; si falta, se crea y se avisa con NOTICE.`);
out.push(`-- ===========================================================================`);
out.push(`do $fns$`);
out.push(`begin`);
out.push(`  if to_regprocedure('public.increment_product_stock(uuid,text,integer)') is null then`);
out.push(`    create function public.increment_product_stock(p_store_id uuid, p_sku text, p_quantity integer)`);
out.push(`    returns integer`);
out.push(`    language plpgsql`);
out.push(`    security definer`);
out.push(`    set search_path = public, pg_temp`);
out.push(`    as $fn$`);
out.push(`    declare`);
out.push(`      v_count integer;`);
out.push(`    begin`);
out.push(`      update public.products`);
out.push(`         set stock = coalesce(stock, 0) + p_quantity`);
out.push(`       where store_id = p_store_id and sku = p_sku;`);
out.push(`      get diagnostics v_count = row_count;`);
out.push(`      return v_count;`);
out.push(`    end`);
out.push(`    $fn$;`);
out.push(`    raise notice '000: creada public.increment_product_stock(uuid,text,integer) (no verificable en vivo: no existía)';`);
out.push(`  end if;`);
out.push(`  -- Helpers legacy que 039 revoca/ajusta por firma y que ningún archivo del repo crea.`);
out.push(`  -- En vivo existen (salen en el OpenAPI como RPC): acá sólo se crean si faltan.`);
out.push(`  -- Los cuerpos son inferidos del nombre y del uso en policies; NO verificados contra la DB viva.`);
out.push(`  if to_regprocedure('public.get_merchant_id()') is null then`);
out.push(`    create function public.get_merchant_id() returns uuid`);
out.push(`    language sql stable security definer set search_path = public, pg_temp as $fn$`);
out.push(`      select id from public.merchants where user_id = auth.uid() limit 1`);
out.push(`    $fn$;`);
out.push(`    raise notice '000: creada public.get_merchant_id() (cuerpo inferido)';`);
out.push(`  end if;`);
out.push(`  if to_regprocedure('public.get_current_store_id()') is null then`);
out.push(`    create function public.get_current_store_id() returns uuid`);
out.push(`    language sql stable security definer set search_path = public, pg_temp as $fn$`);
out.push(`      select store_id from public.profiles where id = auth.uid() limit 1`);
out.push(`    $fn$;`);
out.push(`    raise notice '000: creada public.get_current_store_id() (cuerpo inferido)';`);
out.push(`  end if;`);
out.push(`  if to_regprocedure('public.current_user_role()') is null then`);
out.push(`    create function public.current_user_role() returns text`);
out.push(`    language sql stable security definer set search_path = public, pg_temp as $fn$`);
out.push(`      select role from public.profiles where id = auth.uid() limit 1`);
out.push(`    $fn$;`);
out.push(`    raise notice '000: creada public.current_user_role() (cuerpo inferido)';`);
out.push(`  end if;`);
out.push(`  if to_regprocedure('public.es_admin()') is null then`);
out.push(`    create function public.es_admin() returns boolean`);
out.push(`    language sql stable security definer set search_path = public, pg_temp as $fn$`);
out.push(`      select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'superadmin', 'developer'))`);
out.push(`    $fn$;`);
out.push(`    raise notice '000: creada public.es_admin() (cuerpo inferido)';`);
out.push(`  end if;`);
out.push(`  if to_regprocedure('public.sync_product_to_global_catalog()') is null then`);
out.push(`    create function public.sync_product_to_global_catalog() returns trigger`);
out.push(`    language plpgsql as $fn$ begin return new; end $fn$;`);
out.push(`    raise notice '000: creada public.sync_product_to_global_catalog() como trigger mínimo (039 sólo necesita la firma)';`);
out.push(`  end if;`);
out.push(`  if to_regprocedure('public.sync_product_distributor_to_global()') is null then`);
out.push(`    create function public.sync_product_distributor_to_global() returns trigger`);
out.push(`    language plpgsql as $fn$ begin return new; end $fn$;`);
out.push(`    raise notice '000: creada public.sync_product_distributor_to_global() como trigger mínimo (039 sólo necesita la firma)';`);
out.push(`  end if;`);
out.push(`end`);
out.push(`$fns$;`);
out.push('');

// ---- FKs: en bloque aparte, con guarda por columna (no por nombre: en vivo los nombres
// pueden no coincidir con el default de Postgres).
out.push(`-- ===========================================================================`);
out.push(`-- FKs del esquema vivo (el OpenAPI las marca en la descripción de la columna).`);
out.push(`-- Se agregan acá y no inline para no depender del orden de creación; la guarda`);
out.push(`-- mira la columna, no el nombre del constraint (en vivo los nombres son otros).`);
out.push(`-- Si el destino no existe todavía (lo crea una migración posterior), NOTICE y sigue.`);
out.push(`-- ===========================================================================`);
out.push(`do $fk$`);
out.push(`declare`);
out.push(`  r record;`);
out.push(`  v_attnum smallint;`);
out.push(`begin`);
out.push(`  for r in`);
out.push(`    select * from (values`);
const fkValues = fkList.map((f) => `      ('${f.table}', '${f.column}', '${f.refTable}', '${f.refColumn}')`);
out.push(fkValues.join(',\n'));
out.push(`    ) as v(tbl, col, ref_tbl, ref_col)`);
out.push(`  loop`);
out.push(`    if to_regclass('public.' || r.tbl) is null or to_regclass('public.' || r.ref_tbl) is null then`);
out.push(`      raise notice '000: FK %.% -> %.% omitida (tabla inexistente todavía)', r.tbl, r.col, r.ref_tbl, r.ref_col;`);
out.push(`      continue;`);
out.push(`    end if;`);
out.push(`    select attnum into v_attnum from pg_attribute`);
out.push(`     where attrelid = to_regclass('public.' || r.tbl) and attname = r.col and not attisdropped;`);
out.push(`    if v_attnum is null then`);
out.push(`      raise notice '000: FK %.% -> %.% omitida (columna inexistente)', r.tbl, r.col, r.ref_tbl, r.ref_col;`);
out.push(`      continue;`);
out.push(`    end if;`);
out.push(`    if exists (select 1 from pg_constraint`);
out.push(`                where conrelid = to_regclass('public.' || r.tbl)`);
out.push(`                  and contype = 'f' and conkey = array[v_attnum]) then`);
out.push(`      continue;  -- ya existe: no-op`);
out.push(`    end if;`);
out.push(`    execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I(%I)',`);
out.push(`                   r.tbl, r.tbl || '_' || r.col || '_fkey', r.col, r.ref_tbl, r.ref_col);`);
out.push(`  end loop;`);
out.push(`end`);
out.push(`$fk$;`);
out.push('');

// ---- Verificación final: las tablas de 000 existen (no-op si ya estaban)
out.push(`do $verify$`);
out.push(`declare`);
out.push(`  v_missing text;`);
out.push(`begin`);
out.push(`  select string_agg(t, ', ') into v_missing`);
out.push(`    from unnest(array[`);
out.push(order.map((t) => `      '${t}'`).join(',\n'));
out.push(`    ]) as t`);
out.push(`   where to_regclass('public.' || t) is null;`);
out.push(`  if v_missing is not null then`);
out.push(`    raise exception '000 POST: faltan tablas del baseline: %', v_missing;`);
out.push(`  end if;`);
out.push(`  raise notice '000 POST: % tablas del baseline presentes', ${order.length};`);
out.push(`end`);
out.push(`$verify$;`);
out.push('');

const sql = out.join('\n') + '\n';
const check = process.argv.includes('--check');
if (check) {
  let current = '';
  try { current = readFileSync(TARGET, 'utf8'); } catch { /* no existe */ }
  const norm = (s) => s.replace(/\r\n/g, '\n');
  if (norm(current) !== norm(sql)) {
    console.error('DRIFT: supabase/migrations/000_baseline.sql no coincide con el generador. Regenerar.');
    process.exit(1);
  }
  console.log('OK: 000_baseline.sql coincide con el generador');
} else {
  writeFileSync(TARGET, sql);
  console.log(`escrito ${TARGET}  (${sql.split('\n').length} líneas, ${order.length} tablas, ${fkList.length} FKs)`);
}
