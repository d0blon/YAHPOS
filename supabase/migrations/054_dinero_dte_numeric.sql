-- ============================================================================
-- 054 — DTE: sii_documents.monto_total / mnt_neto|mnt_exe|mnt_iva a numeric sin
--       escala + CHECK CLP (el int32 de la columna es más angosto que el contrato)
-- ============================================================================
-- RENUMERADA (t_3d7b93c0, 2026-12-01): este archivo era `051_dinero_dte_numeric.sql`.
--   Se movió a 054 porque `051` lo ocupa `051_legal_archive.sql` (ya en main) y para
--   mantener el orden interno de la pila (053 escala -> 054 DTE -> 055 sin contrato).
--   El DDL no cambió: sólo el número, las etiquetas de los mensajes y las rutas de
--   `supabase/verify/`.
-- Problema verificado (2026-11-28):
--   * `sii_documents.monto_total` es INTEGER NOT NULL
--     (006_consolidate_schema.sql:103) y `mnt_neto|mnt_exe|mnt_iva` son integer
--     (041_dte_documents_lifecycle.sql:47-49). Medido en el esquema vivo con el
--     OpenAPI de PostgREST: `monto_total` = int32 NOT NULL (max 2.147.483.647).
--     OJO: al 2026-11-28 `mnt_neto|mnt_exe|mnt_iva` NO existen en el proyecto vivo
--     porque 041 no está aplicada (ver "Orden/prerrequisito").
--   * El motor escribe esos montos desde `payload.Encabezado.MntTotal`, validado en
--     el borde por `pesos` hasta MONTO_CLP_MAXIMO = 9_999_999_999
--     (src/lib/validations/dinero.ts:16 vía src/lib/validations/sii.ts:36-40) y
--     sólo acotado con Number.isSafeInteger (src/lib/sii/engine.ts:417).
--   * Un MntTotal en (2_147_483_647, 9_999_999_999] se firma y después revienta al
--     insertar (engine.ts:543) con 22003. El motor devuelve el folio si lo reservó
--     el RPC (engine.ts:625), pero el DTE queda SIN DOCUMENTO. Es el único dominio
--     donde un monto > 2,1 mil millones es legítimo (una factura mayorista de
--     2.500 millones de pesos lo es) y el borde ya lo acepta.
--
-- Decisión (ADR-011 §2, corregido 2026-11-28; propuesta
-- docs/propuestas/dinero-columnas-contrato.md §1.3 (c.2) y §1.4):
--   `integer -> numeric` SIN precisión ni escala + CHECK CLP.
--   NO se cambia a `bigint`. Un `int32` ya es entero, pero un tipo entero NO puede
--   ser fail-closed con dinero: el cast de asignación numeric -> int8 REDONDEA en
--   silencio (1490.5 -> 1491, 1990.4 -> 1990; probado en PostgreSQL real por el lab
--   de 053-B, `supabase/verify/053/run_local.mjs` escenario A), así que el CHECK
--   nunca ve el centavo: para cuando evalúa, el cast ya redondeó y el valor es un
--   entero válido -> el cliente recibe éxito y la base guardó otro número.
--   `numeric` sin escala es el único tipo que puede representar el valor inválido y,
--   por eso, rechazarlo con SQLSTATE 23514 (misma doctrina que 053-B).
--   El cast int4 -> numeric es exacto: un entero no tiene decimales que perder.
--
-- Qué hace:
--   1. Preflight:
--      - imprime `information_schema.columns` (data_type, numeric_precision,
--        is_nullable) de las 4 columnas: queda en el log del SQL Editor;
--      - ABORTA si falta alguna columna (nombra las ausentes);
--      - ABORTA si alguna tiene un tipo que no sea integer, bigint o numeric
--        (un numeric(p,s) con s > 0 también aborta: volvería a redondear);
--      - ABORTA si una vista/matview o una columna generada lee esas columnas.
--        A diferencia de 053 (CHECK, que no rompe dependientes), acá el DDL es un
--        ALTER COLUMN TYPE: no es binary-coercible, así que la vista/columna
--        generada se rompe. Decisión de la tarjeta: el reporte es BLOQUEANTE y
--        nombra el objeto, en vez de dejar que Postgres falle con un mensaje
--        genérico a mitad del DDL.
--   2. DDL idempotente por columna: `alter column ... type numeric` sólo si el tipo
--      actual es integer o bigint; si ya es numeric, NOTICE no-op. Correrla dos
--      veces no falla ni duplica nada. `int8` se acepta únicamente para reparar el
--      caso de una 054-bigint ya aplicada: bigint -> numeric también es exacto.
--   3. CHECK CLP con el naming de 053: `chk_sii_documents_<col>_clp` =
--      `col is null or (col = trunc(col) and col >= 0 and col <= 9999999999)`,
--      con `add ... not valid` + `validate constraint`: el VALIDATE toma SHARE
--      UPDATE EXCLUSIVE y no bloquea lecturas.
--   4. POST: las 4 columnas en `numeric`, los 4 CHECK `convalidated`, 0 filas con
--      decimales; `notify pgrst, 'reload schema'`.
--
-- Qué NO toca:
--   - `sii_documents.folio` (sigue integer): no es dinero. Se reporta, no se
--     arregla acá aunque src/lib/sii/rcof.ts:164 lo valide hasta 9_999_999_999
--     (propuesta §4.4 / ADR-011 §1.5).
--   - Las 9 columnas `numeric` de 053 ni su tope 9.999.999.999: 053 no se reescribe.
--   - `cash_sessions` (se queda en int32; su borde se acota en la tarjeta de backend).
--   - RLS/policies, índices, defaults, NOT NULL, CHECK existentes y datos.
--
-- Orden/prerrequisito:
--   - Requiere `041_dte_documents_lifecycle` aplicada: en el proyecto vivo
--     (verificado 2026-11-28) `mnt_neto|mnt_exe|mnt_iva` NO existen, así que el
--     preflight ABORTA hasta que 041 esté aplicada. Es fail-closed a propósito.
--   - Independiente de 042..053 por contenido. No se aplica hasta que el dueño
--     resuelva el conflicto de numeración del 050 histórico (hoy 053; ADR-013,
--     PROPUESTA) y autorice con respaldo (docs/operacion/DEPLOY.md §7).
--   - Si alguna vez se aplicó una 054-bigint, esta migración la corrige (int8 -> numeric).
--
-- Rollback: supabase/rollbacks/054_dinero_dte_numeric.down.sql
--   Vuelve las 4 columnas a `integer` y dropea los CHECK. ABORTA si existe alguna
--   fila con decimales o con valor > 2147483647 (el cast numeric -> int4 redondearía
--   en silencio o fallaría con 22003: las dos cosas pierden el dato).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. PREFLIGHT: columnas presentes, tipos soportados y dependientes
-- ----------------------------------------------------------------------------
do $$
declare
  v_faltantes text;
  v_catalogo  text;
  v_tipos     text;
  v_deps      text;
  v_filas     bigint;
begin
  -- 1.a Columnas presentes.
  with objetivo(columna) as (
    values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva')
  )
  select string_agg(o.columna, ', ' order by o.columna)
    into v_faltantes
    from objetivo o
   where not exists (
     select 1
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = 'sii_documents'
        and a.attname = o.columna
        and a.attnum > 0
        and not a.attisdropped
   );

  if v_faltantes is not null then
    raise exception
      'MIGRACIÓN 054 ABORTADA: faltan columnas en public.sii_documents: %. Si entre ellas están mnt_neto/mnt_exe/mnt_iva, aplicar antes 041_dte_documents_lifecycle (verificado 2026-11-28: las 3 NO existen en el proyecto vivo). No se tocó nada.',
      v_faltantes;
  end if;

  -- 1.b Catálogo actual, para el log (pedido explícito de la tarjeta).
  select string_agg(
           format('%s: data_type=%s numeric_precision=%s numeric_scale=%s is_nullable=%s',
                  column_name, data_type,
                  coalesce(numeric_precision::text, '-'),
                  coalesce(numeric_scale::text, '-'),
                  is_nullable),
           ' | ' order by ordinal_position)
    into v_catalogo
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'sii_documents'
     and column_name in ('monto_total', 'mnt_neto', 'mnt_exe', 'mnt_iva');
  raise notice '054 preflight information_schema -> %', v_catalogo;

  -- 1.c Tipos soportados. Un numeric con escala tampoco sirve: vuelve a redondear.
  with objetivo(columna) as (
    values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva')
  ),
  actual as (
    select o.columna, format_type(a.atttypid, a.atttypmod) as tipo
      from objetivo o
      join pg_attribute a
        on a.attrelid = 'public.sii_documents'::regclass
       and a.attname = o.columna
     where a.attnum > 0 and not a.attisdropped
  )
  select string_agg(format('%s=%s', columna, tipo), ', ' order by columna)
    into v_tipos
    from actual
   where tipo not in ('integer', 'bigint', 'numeric');

  if v_tipos is not null then
    raise exception
      'MIGRACIÓN 054 ABORTADA: tipos inesperados en public.sii_documents (se esperaba integer, bigint o numeric sin escala): %. Revisar el esquema vivo antes de aplicar; no se tocó nada.',
      v_tipos;
  end if;

  -- 1.d Dependientes que un ALTER COLUMN TYPE rompe: vistas/matviews y columnas
  --     generadas. Se aborta con el nombre del objeto.
  with objetivo(columna) as (
    values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva')
  ),
  vistas as (
    select distinct format('%s %I.%I', 'vista/matview', vn.nspname, vc.relname) as obj
      from pg_depend d
      join pg_rewrite r on r.oid = d.objid
      join pg_class vc on vc.oid = r.ev_class
      join pg_namespace vn on vn.oid = vc.relnamespace
      join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
      join pg_class tc on tc.oid = a.attrelid
      join pg_namespace tn on tn.oid = tc.relnamespace
      join objetivo o on o.columna = a.attname
     where d.classid = 'pg_rewrite'::regclass
       and d.refclassid = 'pg_class'::regclass
       and tn.nspname = 'public'
       and tc.relname = 'sii_documents'
       and vc.oid <> tc.oid
  ),
  generadas as (
    select distinct format('%s %I.%I.%I', 'columna generada', gn.nspname, gc.relname, ga.attname) as obj
      from pg_depend d
      join pg_attrdef ad on ad.oid = d.objid
      join pg_class gc on gc.oid = ad.adrelid
      join pg_namespace gn on gn.oid = gc.relnamespace
      join pg_attribute ga on ga.attrelid = ad.adrelid and ga.attnum = ad.adnum
      join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
      join pg_class tc on tc.oid = a.attrelid
      join pg_namespace tn on tn.oid = tc.relnamespace
      join objetivo o on o.columna = a.attname
     where d.classid = 'pg_attrdef'::regclass
       and d.refclassid = 'pg_class'::regclass
       and tn.nspname = 'public'
       and tc.relname = 'sii_documents'
       and ga.attgenerated <> ''
  )
  select string_agg(obj, ', ' order by obj)
    into v_deps
    from (select obj from vistas union select obj from generadas) u;

  if v_deps is not null then
    raise exception
      'MIGRACIÓN 054 ABORTADA: objetos que dependen de las columnas a convertir y que un ALTER COLUMN TYPE rompe: %. Dropear/recrear esos objetos en la misma ventana (o convertirlos a una expresión sobre numeric) y re-aplicar. No se tocó nada.',
      v_deps;
  end if;

  -- 1.e Tamaño de la tabla: el ALTER TYPE reescribe (int4 -> numeric no es
  --     binary-coercible) y toma ACCESS EXCLUSIVE. Se reporta para dimensionar
  --     la ventana; no bloquea.
  execute 'select count(*) from public.sii_documents' into v_filas;
  raise notice '054 preflight OK: 4 columnas presentes, sin vistas/matviews ni columnas generadas dependientes; filas a reescribir = %', v_filas;
end
$$;

-- ----------------------------------------------------------------------------
-- 2. DDL idempotente: integer|bigint -> numeric (sin escala)
-- ----------------------------------------------------------------------------
-- `numeric` sin precisión ni escala no lleva typmod: format_type() devuelve
-- exactamente 'numeric', que es la post-condición que verifica el paso 4.

do $$
declare
  c record;
  v_tipo text;
begin
  for c in
    select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
      as v(columna)
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = 'public.sii_documents'::regclass
       and a.attname = c.columna
       and a.attnum > 0
       and not a.attisdropped;

    if v_tipo = 'numeric' then
      raise notice '054: public.sii_documents.% ya es numeric (no-op)', c.columna;
    elsif v_tipo in ('integer', 'bigint') then
      execute format('alter table public.sii_documents alter column %I type numeric', c.columna);
      raise notice '054: public.sii_documents.% % -> numeric', c.columna, v_tipo;
    else
      -- Inalcanzable: el preflight ya abortó por tipo inesperado.
      raise exception '054: public.sii_documents.% está en % (se esperaba integer, bigint o numeric) — se aborta sin cambios', c.columna, v_tipo;
    end if;
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 3. CHECK CLP (paridad de naming con 053)
-- ----------------------------------------------------------------------------
-- `not valid` + `validate` en vez de un CHECK validado de entrada: el VALIDATE
-- usa SHARE UPDATE EXCLUSIVE (no bloquea lecturas) y, si falla, el error apunta
-- al CHECK y no al ALTER.

alter table public.sii_documents drop constraint if exists chk_sii_documents_monto_total_clp;
alter table public.sii_documents add constraint chk_sii_documents_monto_total_clp
  check (monto_total is null or (monto_total = trunc(monto_total) and monto_total >= 0 and monto_total <= 9999999999)) not valid;
alter table public.sii_documents validate constraint chk_sii_documents_monto_total_clp;

alter table public.sii_documents drop constraint if exists chk_sii_documents_mnt_neto_clp;
alter table public.sii_documents add constraint chk_sii_documents_mnt_neto_clp
  check (mnt_neto is null or (mnt_neto = trunc(mnt_neto) and mnt_neto >= 0 and mnt_neto <= 9999999999)) not valid;
alter table public.sii_documents validate constraint chk_sii_documents_mnt_neto_clp;

alter table public.sii_documents drop constraint if exists chk_sii_documents_mnt_exe_clp;
alter table public.sii_documents add constraint chk_sii_documents_mnt_exe_clp
  check (mnt_exe is null or (mnt_exe = trunc(mnt_exe) and mnt_exe >= 0 and mnt_exe <= 9999999999)) not valid;
alter table public.sii_documents validate constraint chk_sii_documents_mnt_exe_clp;

alter table public.sii_documents drop constraint if exists chk_sii_documents_mnt_iva_clp;
alter table public.sii_documents add constraint chk_sii_documents_mnt_iva_clp
  check (mnt_iva is null or (mnt_iva = trunc(mnt_iva) and mnt_iva >= 0 and mnt_iva <= 9999999999)) not valid;
alter table public.sii_documents validate constraint chk_sii_documents_mnt_iva_clp;

-- ----------------------------------------------------------------------------
-- 4. POST: las 4 en numeric, los 4 CHECK validados, 0 filas con decimales
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
  v_tipo text;
  v_frac bigint;
  v_n int := 0;
begin
  for c in
    select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
      as v(columna)
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = 'public.sii_documents'::regclass
       and a.attname = c.columna
       and a.attnum > 0
       and not a.attisdropped;

    if v_tipo <> 'numeric' then
      raise exception 'POST 054 FALLÓ: public.sii_documents.% quedó en % (se esperaba numeric)', c.columna, v_tipo;
    end if;

    if not exists (
      select 1
        from pg_constraint
       where conname = format('chk_sii_documents_%s_clp', c.columna)
         and conrelid = 'public.sii_documents'::regclass
         and contype = 'c'
         and convalidated
    ) then
      raise exception 'POST 054 FALLÓ: falta el CHECK validado chk_sii_documents_%s_clp', c.columna;
    end if;

    execute format(
      'select count(*) from public.sii_documents where %I is not null and %I <> trunc(%I)',
      c.columna, c.columna, c.columna) into v_frac;
    if v_frac > 0 then
      raise exception 'POST 054 FALLÓ: quedan % fila(s) con decimales en public.sii_documents.%', v_frac, c.columna;
    end if;

    v_n := v_n + 1;
  end loop;

  raise notice 'POST OK: % columnas en numeric con CHECK CLP validado, 0 filas con decimales', v_n;
end
$$;

-- Refrescar el cache de esquema de PostgREST (Supabase) tras el DDL.
notify pgrst, 'reload schema';

commit;
