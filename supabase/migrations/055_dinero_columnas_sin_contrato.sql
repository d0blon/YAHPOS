-- ============================================================================
-- 055 — Dinero CLP sin contrato de código: CHECK de escala en
--       admin_finances.amount y master_catalog_products.reference_price
-- ============================================================================
-- RENUMERADA (t_3d7b93c0, 2026-12-01): este archivo era
--   `052_dinero_columnas_sin_contrato.sql`. Se movió a 055 para no chocar con
--   `052_dinero_clp_consolidada.sql` (infra/t_09afbd95) y conservar el orden interno
--   de la pila (053 escala -> 054 DTE -> 055 sin contrato).
--   El DDL no cambió: sólo el número, las etiquetas de los mensajes y las rutas de
--   `supabase/verify/`.
-- Problema verificado (2026-11-28, sonda de SOLO LECTURA sobre el proyecto vivo
-- `bddpzqayurvhgpllykku` / "supermercado-sf", vía OpenAPI de PostgREST + SELECTs
-- paginados al 100%):
--   * `admin_finances.amount` es `NUMERIC NOT NULL` (011_admin_enhancements.sql:16)
--     y tiene **0 filas**. Sus dos únicos writers son server actions
--     (`src/app/developer/actions/financial.ts:88`, `.../stores.ts:117`); hasta
--     t_62270a38 `recordAdminExpenseAction` recibía `{ amount: number }` y no
--     validaba nada.
--   * `master_catalog_products.reference_price` es `NUMERIC`
--     (024_master_catalog.sql:16, "precio distribuidor, solo informativo, no se
--     autofillea al store"): **1.742 filas, 25 nulos, 0 con centavos, 0 negativos,
--     0 sobre tope, rango 239–36.990**. No tiene writer en el código: los 1.742
--     registros entraron por seed/import, así que la DB es la ÚNICA capa que
--     puede atajarlos.
--
-- Decisión (ADR-012, docs/arquitectura/DECISIONES.md:265; propuesta
-- docs/propuestas/dinero-columnas-contrato.md §2.2 y §2.3):
--   las dos son CLP entero, >= 0 (el signo de `admin_finances` vive en `type`,
--   igual que `cash_movements.amount`) y <= 9.999.999.999 (MONTO_CLP_MAXIMO,
--   src/lib/validations/dinero.ts:16).
--   NO se cambia el tipo: el cast de asignación numeric -> numeric(p,0)/bigint
--   REDONDEA en silencio (1.5 -> 2, 1990.4 -> 1990; probado en PostgreSQL real por
--   el lab de 053, supabase/verify/053/run_local.mjs escenario A), así que un tipo
--   entero esconde el drift en vez de rechazarlo: para cuando el CHECK evalúa, el
--   cast ya redondeó. Se mantiene `numeric` sin escala y se agrega
--   `CHECK (col is null or (col = trunc(col) and col >= 0 and col <= 9999999999))`:
--   la base rechaza el centavo con SQLSTATE 23514, en paridad con el 400 del borde
--   HTTP y con las 9 columnas de 053.
--
-- Prerrequisito de despliegue: **t_62270a38 mergeada** (zod en los 2 writers de
--   `admin_finances`) y desplegada en la MISMA ventana. Con el validador en su
--   lugar, el 23514 de la base y el 400 del borde dicen lo mismo; sin él, un
--   formulario con centavos pasaría de 400 a 500.
--   `reference_price` no tiene writer, así que no tiene prerrequisito de código.
--   Independiente de 053 y 054 (cero solapamiento de columnas y de archivos).
--
-- Qué hace:
--   1. Preflight:
--      - ABORTA si falta alguna de las 2 columnas (nombra las ausentes);
--      - ABORTA si alguna no es `numeric` con capacidad de representar el centavo:
--        sobre un tipo entero, o sobre un `numeric(p,0)`, el CHECK sería INERTE
--        (el valor se redondea en el cast de asignación / en el typmod ANTES de
--        que el CHECK lo vea, y la base guardaría otro número sin avisar). Deja en
--        el log del SQL Editor el `information_schema` exacto (la escala no la
--        expone PostgREST);
--      - reporta como WARNING —no bloquea— las vistas/matviews y columnas
--        generadas que lean estas columnas: un CHECK no las rompe (eso sólo pasa
--        con ALTER COLUMN TYPE).
--   2. Drift: por columna mide centavos (`col <> trunc(col)`), negativos y fuera de
--      tope. **ABORTA SIEMPRE** si hay drift: acá NO hay normalización automática
--      ni opt-in como en 053. Estas dos columnas no tienen un total derivado que
--      haga defendible un redondeo (una es informativa y la otra son gastos de
--      infraestructura ya asentados); las corrige el dueño.
--   3. Agrega `chk_admin_finances_amount_clp` y
--      `chk_master_catalog_products_reference_price_clp` (naming de 053) con
--      `add ... not valid` + `validate constraint`: el VALIDATE toma SHARE UPDATE
--      EXCLUSIVE (no bloquea lecturas) y es a la vez la prueba de que las filas
--      existentes cumplen. Idempotente: `drop constraint if exists` primero.
--   4. POST: los 2 CHECK existen, están `convalidated` y su definición es la
--      esperada (contiene `trunc` y el tope); 0 filas con centavos;
--      `notify pgrst, 'reload schema'`.
--
-- Qué NO toca:
--   - `053` ni sus 9 columnas (products.price, order_items.price, orders.total|
--     discount|shipping_cost|service_fee|picker_incentive, payments.amount,
--     cash_movements.amount): ya tienen su CHECK. Cero solapamiento.
--   - `subscription_tiers.price`: está DEPRECADA (ADR-012). Un CHECK legitimaría
--     una columna que debe morir; se congela, sin lector nuevo.
--   - `orders.picker_incentive`: ya cubierta por 053; reservada, sin writer.
--   - `ai_usage_logs.cost_usd`: es USD con decimales y es el CONTROL NEGATIVO de
--     los CHECK CLP; DEBE seguir aceptando 0.5.
--   - Tipos, nulabilidad, defaults, RLS, políticas, triggers ni índices de las
--     2 tablas.
--   - Datos: no hay INSERT/UPDATE/DELETE. Con drift, aborta.
--
-- Rollback: supabase/rollbacks/055_dinero_columnas_sin_contrato.down.sql
--   Dropea los 2 CHECK. No toca datos (055 no los tocó).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. PREFLIGHT: columnas presentes, tipo apto para un CHECK fail-closed,
--    dependientes (informativos)
-- ----------------------------------------------------------------------------
do $$
declare
  v_faltantes text;
  v_tipos     text;
  v_escala    text;
  v_deps      text;
  v_info      text;
begin
  -- 1.a Las 2 columnas existen.
  with objetivo(tabla, columna) as (
    values
      ('admin_finances',            'amount'),
      ('master_catalog_products',   'reference_price')
  )
  select string_agg(format('public.%I.%I', o.tabla, o.columna), ', ')
    into v_faltantes
    from objetivo o
   where not exists (
     select 1
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = o.tabla
        and a.attname = o.columna
        and a.attnum > 0
        and not a.attisdropped
   );

  if v_faltantes is not null then
    raise exception
      'MIGRACIÓN 055 ABORTADA: columnas de dinero ausentes en el catálogo: %. Revisar el esquema vivo antes de aplicar (no se tocó nada).',
      v_faltantes;
  end if;

  -- 1.b El tipo puede REPRESENTAR el centavo (si no, el CHECK es inerte).
  --     `data_type <> 'numeric'`: integer/bigint/real redondean en el cast.
  --     `numeric_scale = 0`: numeric(p,0) redondea en el typmod.
  with objetivo(tabla, columna) as (
    values
      ('admin_finances',            'amount'),
      ('master_catalog_products',   'reference_price')
  )
  select string_agg(format('public.%I.%I (%s)', o.tabla, o.columna, c.data_type), ', ')
    into v_tipos
    from objetivo o
    join information_schema.columns c
      on c.table_schema = 'public'
     and c.table_name   = o.tabla
     and c.column_name  = o.columna
   where c.data_type <> 'numeric'
      or c.numeric_scale = 0;

  if v_tipos is not null then
    raise exception
      'MIGRACIÓN 055 ABORTADA: columnas que no pueden representar el centavo: %. Sobre un tipo entero o un numeric(p,0) el CHECK sería INERTE (el valor se redondea en el cast de asignación / en el typmod ANTES de que el CHECK lo vea, y la base guardaría otro número sin avisar). Revisar el tipo antes de aplicar (no se tocó nada).',
      v_tipos;
  end if;

  -- 1.c Log del tipo real: la escala no la expone PostgREST, sólo information_schema.
  with objetivo(tabla, columna) as (
    values
      ('admin_finances',            'amount'),
      ('master_catalog_products',   'reference_price')
  )
  select string_agg(format('public.%I.%I type=%s precision=%s scale=%s nullable=%s',
                           o.tabla, o.columna,
                           c.data_type,
                           coalesce(c.numeric_precision::text, '-'),
                           coalesce(c.numeric_scale::text, 'sin escala'),
                           c.is_nullable), ' | ')
    into v_info
    from objetivo o
    join information_schema.columns c
      on c.table_schema = 'public'
     and c.table_name   = o.tabla
     and c.column_name  = o.columna;

  -- 1.d Aviso si declaran decimales: el CHECK los sigue acotando a entero (el
  --     typmod puede representar el centavo, así que no es un riesgo de redondeo),
  --     pero conviene que quede en el log.
  with objetivo(tabla, columna) as (
    values
      ('admin_finances',            'amount'),
      ('master_catalog_products',   'reference_price')
  )
  select string_agg(format('public.%I.%I scale=%s', o.tabla, o.columna, c.numeric_scale), ', ')
    into v_escala
    from objetivo o
    join information_schema.columns c
      on c.table_schema = 'public'
     and c.table_name   = o.tabla
     and c.column_name  = o.columna
   where c.numeric_scale is not null
     and c.numeric_scale > 0;

  if v_escala is not null then
    raise warning '055: columnas con escala declarada > 0 (el CHECK las sigue acotando a entero): %', v_escala;
  end if;

  -- 1.e Vistas / matviews / columnas generadas que lean las columnas.
  --     Informativo: un CHECK no las rompe.
  with objetivo(tabla, columna) as (
    values
      ('admin_finances',            'amount'),
      ('master_catalog_products',   'reference_price')
  ),
  deps as (
    select distinct format('%s %I.%I', 'vista/matview', vn.nspname, vc.relname) as obj
      from pg_depend d
      join pg_rewrite r on r.oid = d.objid
      join pg_class vc on vc.oid = r.ev_class
      join pg_namespace vn on vn.oid = vc.relnamespace
      join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
      join pg_class tc on tc.oid = a.attrelid
      join pg_namespace tn on tn.oid = tc.relnamespace
      join objetivo o on o.tabla = tc.relname and o.columna = a.attname
     where d.classid = 'pg_rewrite'::regclass
       and d.refclassid = 'pg_class'::regclass
       and tn.nspname = 'public'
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
      join objetivo o on o.tabla = tc.relname and o.columna = a.attname
     where d.classid = 'pg_attrdef'::regclass
       and d.refclassid = 'pg_class'::regclass
       and gn.nspname = 'public'
       and ga.attgenerated <> ''
  )
  select string_agg(obj, ', ') into v_deps
    from (select obj from deps union select obj from generadas) u;

  if v_deps is not null then
    raise warning '055: objetos que leen las columnas (no bloquean un CHECK): %', v_deps;
  end if;

  raise notice 'preflight OK: 2 columnas presentes y en numeric sin escala 0 — %', v_info;
end
$$;

-- ----------------------------------------------------------------------------
-- 2. DRIFT: medir. Sin normalización: cualquier drift ABORTA.
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
  v_frac bigint;
  v_neg bigint;
  v_tope bigint;
  v_centavos text := '';
  v_negativos text := '';
  v_topeados text := '';
begin
  for c in
    select * from (values
      ('admin_finances',          'amount'),
      ('master_catalog_products', 'reference_price')
    ) as v(tabla, columna)
  loop
    execute format(
      'select count(*) from public.%I where %I is not null and %I <> trunc(%I)',
      c.tabla, c.columna, c.columna, c.columna) into v_frac;
    execute format('select count(*) from public.%I where %I < 0', c.tabla, c.columna) into v_neg;
    execute format('select count(*) from public.%I where %I > 9999999999', c.tabla, c.columna) into v_tope;

    if v_frac > 0 then v_centavos  := v_centavos  || format('%s.%s=%s; ', c.tabla, c.columna, v_frac); end if;
    if v_neg  > 0 then v_negativos := v_negativos || format('%s.%s=%s; ', c.tabla, c.columna, v_neg);  end if;
    if v_tope > 0 then v_topeados  := v_topeados  || format('%s.%s=%s; ', c.tabla, c.columna, v_tope); end if;

    raise notice 'drift %: centavos=% negativos=% sobre_tope=% (de public.%.%)',
      c.columna, v_frac, v_neg, v_tope, c.tabla, c.columna;
  end loop;

  if v_negativos <> '' then
    raise exception
      'MIGRACIÓN 055 ABORTADA: montos negativos persistidos (%). El contrato de estas columnas es CLP entero >= 0 (el signo vive en `type`) y ningún redondeo arregla un negativo: corregir el dato a mano antes de re-aplicar (no se tocó nada).',
      v_negativos;
  end if;

  if v_topeados <> '' then
    raise exception
      'MIGRACIÓN 055 ABORTADA: montos por encima de 9.999.999.999 (%). Están fuera de MONTO_CLP_MAXIMO (src/lib/validations/dinero.ts): revisar esas filas antes de re-aplicar (no se tocó nada).',
      v_topeados;
  end if;

  if v_centavos <> '' then
    raise exception
      'MIGRACIÓN 055 ABORTADA: CLP con centavos persistidos (%). Esta migración NO normaliza: estas columnas no tienen un total derivado que haga defendible un redondeo automático, y la diferencia cambiaría importes ya asentados. Corregir el dato a mano (y documentar el ajuste) antes de re-aplicar (no se tocó nada).',
      v_centavos;
  end if;

  raise notice 'drift: 0 filas con centavos, 0 negativas y 0 sobre 9.999.999.999 en las 2 columnas — nada que corregir';
end
$$;

-- ----------------------------------------------------------------------------
-- 3. CHECK de escala (idempotente: drop + add + validate)
-- ----------------------------------------------------------------------------
-- Fórmula idéntica a las 9 de 053 (`col is null or (col = trunc(col) and
-- col >= 0 and col <= 9999999999)`). En `admin_finances.amount`, que es NOT NULL,
-- la rama `col is null` es inalcanzable: se deja por uniformidad con 053 y para
-- que el mismo texto sea auditable con un grep.
--
-- `not valid` + `validate` en vez de un CHECK validado de entrada: el VALIDATE
-- toma SHARE UPDATE EXCLUSIVE (no bloquea lecturas) y deja el error apuntando al
-- CHECK, no al ALTER.

alter table public.admin_finances drop constraint if exists chk_admin_finances_amount_clp;
alter table public.admin_finances add constraint chk_admin_finances_amount_clp
  check (amount is null or (amount = trunc(amount) and amount >= 0 and amount <= 9999999999)) not valid;
alter table public.admin_finances validate constraint chk_admin_finances_amount_clp;

alter table public.master_catalog_products drop constraint if exists chk_master_catalog_products_reference_price_clp;
alter table public.master_catalog_products add constraint chk_master_catalog_products_reference_price_clp
  check (reference_price is null or (reference_price = trunc(reference_price) and reference_price >= 0 and reference_price <= 9999999999)) not valid;
alter table public.master_catalog_products validate constraint chk_master_catalog_products_reference_price_clp;

-- ----------------------------------------------------------------------------
-- 4. POST: los 2 CHECK existen, están validados y con la fórmula esperada;
--    no quedó drift
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
  v_def text;
  v_frac bigint;
  v_n int := 0;
begin
  for c in
    select * from (values
      ('admin_finances',          'amount'),
      ('master_catalog_products', 'reference_price')
    ) as v(tabla, columna)
  loop
    select pg_get_constraintdef(oid) into v_def
      from pg_constraint
     where conname = format('chk_%s_%s_clp', c.tabla, c.columna)
       and conrelid = format('public.%I', c.tabla)::regclass
       and contype = 'c'
       and convalidated;

    if v_def is null then
      raise exception 'POST 055 FALLÓ: falta el CHECK validado chk_%s_%s_clp', c.tabla, c.columna;
    end if;

    if position('trunc' in v_def) = 0 or position('9999999999' in v_def) = 0 then
      raise exception 'POST 055 FALLÓ: el CHECK chk_%s_%s_clp no tiene la fórmula esperada (trunc + tope): %',
        c.tabla, c.columna, v_def;
    end if;

    execute format(
      'select count(*) from public.%I where %I is not null and %I <> trunc(%I)',
      c.tabla, c.columna, c.columna, c.columna) into v_frac;
    if v_frac > 0 then
      raise exception 'POST 055 FALLÓ: quedan % fila(s) con centavos en public.%.%', v_frac, c.tabla, c.columna;
    end if;

    raise notice 'POST chk_%s_%s_clp: %', c.tabla, c.columna, v_def;
    v_n := v_n + 1;
  end loop;

  raise notice 'POST OK: % CHECK CLP validados (trunc + tope), 0 filas con centavos', v_n;
end
$$;

-- Refrescar el cache de esquema de PostgREST (Supabase) tras el DDL.
notify pgrst, 'reload schema';

commit;
