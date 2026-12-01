-- ============================================================================
-- 052 — Dinero CLP consolidado: tipo `numeric` sin escala + 15 CHECK de escala
--       (absorbe la 050-B de dinero, la 051_dinero_dte_numeric y la 052 de
--        columnas sin contrato; no se mergean esos archivos por separado)
-- ============================================================================
-- Problema verificado (auditoría t_326f3c50, 2026-12-01, sondas de SOLO LECTURA
-- sobre el proyecto vivo `bddpzqayurvhgpllykku` / "supermercado-sf", 100% de las
-- filas de cada tabla):
--   * 11 columnas CLP son `numeric` y hoy aceptan centavos, negativos y montos
--     sobre el tope desde cualquier escritor (SQL Editor, scripts, importadores).
--     El borde HTTP endurecido (f913812 / c04d728 / 0383b46) devuelve 400, pero la
--     DB es la última capa y no tenía contrato.
--   * 4 columnas del DTE (`sii_documents.monto_total|mnt_neto|mnt_exe|mnt_iva`)
--     son `integer` (int32). El motor firma un MntTotal validado hasta
--     9.999.999.999 y después falla al persistir con 22003: el DTE queda sin
--     documento. Es el único dominio donde > 2,1 mil millones es legítimo.
--   * Datos medidos: 0 centavos, 0 negativos y 0 fuera de tope en las 29 columnas
--     monetarias. NULLs legítimos se preservan (no se hace coalesce).
--
-- Decisión (ADR-011 §2, ADR-012 y ADR-013; propuesta
-- docs/propuestas/dinero-auditoria-columnas-2026-12-01.md §5–§9):
--   → `numeric` SIN precisión ni escala + CHECK
--     `col IS NULL OR (col = trunc(col) AND col >= 0 AND col <= 9999999999)`
--     en las 15 columnas.
--   NO se usa `bigint` ni `numeric(p,0)`: el cast de asignación/typmod REDONDEA
--   en silencio (1.5 -> 2, 1990.4 -> 1990) antes de que el CHECK evalúe, así que
--   el cliente recibe éxito y la base guardó otro número. `numeric` sin escala es
--   el único tipo que puede representar el valor inválido y, por eso, rechazarlo
--   con SQLSTATE 23514. El cast `integer -> numeric` es exacto (un entero no
--   tiene decimales que perder).
--   Tope 9.999.999.999 = `MONTO_CLP_MAXIMO` (src/lib/validations/dinero.ts).
--   Piso 0: el signo vive en `type` en cash_movements/admin_finances.
--
-- Qué hace (una sola transacción):
--   0. Crea una tabla temporal con las 15 columnas objetivo (allowlist explícita;
--      NUNCA descubrimiento por catálogo: `ai_usage_logs.cost_usd` es USD y debe
--      seguir aceptando decimales) y un snapshot de information_schema.
--   1. Preflight fail-closed:
--      - ABORTA si falta alguna de las 15 columnas (si faltan mnt_*: aplicar 041);
--      - imprime el catálogo real (`data_type`, `numeric_precision`,
--        `numeric_scale`, `is_nullable`, `column_default`): la escala NO la expone
--        PostgREST y es el gate que no se puede saltear;
--      - ABORTA si una de las 11 CLP no es `numeric`, o si una de las 4 DTE no es
--        integer/bigint/numeric, o si una DTE es `numeric(p,s)` con s > 0;
--      - las 11 CLP que tengan cualquier typmod (`numeric(p,s)`, p. ej.
--        `numeric(12,0)`) se convierten a `numeric` sin typmod: sobre `numeric(p,0)`
--        el CHECK sería inerte (el typmod redondea antes);
--      - ABORTA nombrando el objeto si una vista/matview o columna generada lee
--        una columna que este archivo va a convertir con ALTER COLUMN TYPE
--        (el ALTER no es binary-coercible y rompería el dependiente). Las
--        dependencias de columnas que quedan en `numeric` sólo se reportan como
--        warning: un CHECK no las rompe.
--   2. ALTER TYPE idempotente: integer/bigint/numeric(p,s) -> numeric sin escala,
--      con `USING col::numeric` (exacto). Si ya es `numeric`, NOTICE no-op.
--   3. Drift (100% de filas): mide centavos, negativos y sobre-tope por columna.
--      - negativos o > 9.999.999.999: ABORTA SIEMPRE (no hay corrección
--        automática defendible);
--      - centavos en las 9 columnas de la 050-B: ABORTA salvo opt-in explícito
--        del dueño en la MISMA transacción
--        (`select set_config('yahpos.dinero_normalizar','on',true);` justo después
--        de `begin;`), en cuyo caso redondea half-up con `round()`;
--      - centavos en sii_documents / admin_finances / master_catalog_products:
--        ABORTA SIEMPRE (dato legal/contable o informativo sin total derivado que
--        haga defendible un redondeo).
--   4. Agrega los 15 CHECK `chk_<tabla>_<columna>_clp` con
--      `drop constraint if exists` + `add ... not valid` + `validate constraint`.
--      El VALIDATE toma SHARE UPDATE EXCLUSIVE (no bloquea lecturas) y es la
--      prueba de que las filas existentes cumplen.
--   5. POST: las 15 columnas en `numeric`; los 15 CHECK existen, están
--      `convalidated` y tienen la fórmula esperada (trunc + tope); 0 filas con
--      centavos. `notify pgrst, 'reload schema'`.
--   Bloqueos: `lock_timeout = 5s` y `statement_timeout = 120s`. El ALTER TYPE
--   toma ACCESS EXCLUSIVE (tablas chicas: 1.764 filas máx.); si hay una
--   transacción larga adelante, el archivo aborta limpio y se reintenta en una
--   ventana de baja actividad. No se reintenta solo.
--
-- Qué NO toca:
--   - `subscription_tiers.price` (DEPRECADA por ADR-012: un CHECK legitimaría una
--     columna que debe morir; el DROP va con P0-6).
--   - `ai_usage_logs.cost_usd` (USD con decimales reales; es el CONTROL NEGATIVO
--     de los CHECK CLP y DEBE seguir aceptando 0.5).
--   - `products.price_per_kg`, las 7 de `cash_sessions`, las 3 de `shifts` y
--     `subscription_tiers.price_clp`: son int32 y no pueden guardar centavos
--     (ADR-011 c.4 decidió no tocarlas).
--   - Nulabilidad, defaults, nombres de columnas, RLS/policies, GRANT/REVOKE,
--     triggers e índices. No hay INSERT/UPDATE/DELETE salvo el opt-in de
--     redondeo, que por defecto está apagado.
--   - `sii_documents` fuera de las 4 columnas monetarias: no toca `folio`,
--     `ted_xml`, `rut_emisor`, estados ni ninguna otra columna.
--
-- Numeración (P0 de la auditoría): `main` ya usa 050 (cookie_consents) y el
-- runner `scripts/db-migrate.mjs` filtra por prefijo numérico. Una `050_dinero`
-- o una `051_dinero` se SALTA en silencio. Éste es el único archivo de dinero
-- válido: NO mergear `050_dinero_clp_escala.sql`, `051_dinero_dte_numeric.sql`
-- ni `052_dinero_columnas_sin_contrato.sql` como archivos.
--
-- Orden/prerrequisito:
--   - Requiere `041_dte_documents_lifecycle` aplicada (mnt_neto/mnt_exe/mnt_iva
--     existen en vivo desde 2026-12-01; el preflight aborta si faltan).
--   - Desplegar en la MISMA ventana que el código con los validadores
--     (f913812 + c04d728 + 0383b46): con el código viejo, un formulario con
--     centavos recibiría 23514 -> 500 en vez del 400 actual.
--   - NO aplicar en vivo sin autorización del dueño + respaldo (DEPLOY.md §7).
--     Este archivo sólo se entrega; no se aplica desde la tarjeta t_09afbd95.
--
-- Rollback: supabase/rollbacks/052_dinero_clp_consolidada.down.sql
--   Dropea los 15 CHECK; las 4 columnas DTE vuelven a integer con guarda (aborta
--   si hay decimales o valores > 2147483647). Los typmods quitados a las 11 CLP
--   NO se restauran (restaurarlos reintroduciría el redondeo silencioso); los
--   datos redondeados con el opt-in tampoco se revierten: hace falta el respaldo.
-- ============================================================================

begin;

-- Ventana acotada: si un lock no se consigue en 5s, abortar limpio y reintentar.
set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- Por si una corrida previa falló sin limpiar la sesión (idempotencia defensiva).
-- Se califica pg_temp para no poder dropear una tabla homónima en public.
drop table if exists pg_temp._dinero_052_catalogo;
drop table if exists pg_temp._dinero_052_objetivo;

-- ----------------------------------------------------------------------------
-- 0. Allowlist explícita de las 15 columnas (única fuente de verdad del archivo)
-- ----------------------------------------------------------------------------
-- `normalizable` = puede redondearse con opt-in del dueño (las 9 de la 050-B).
-- Las 6 restantes abortan siempre ante centavos.
create temporary table _dinero_052_objetivo (
  tabla        text    not null,
  columna      text    not null,
  grupo        text    not null check (grupo in ('clp', 'dte')),
  normalizable boolean not null,
  primary key (tabla, columna)
) on commit drop;

insert into _dinero_052_objetivo (tabla, columna, grupo, normalizable) values
  ('products',                 'price',              'clp', true),
  ('order_items',              'price',              'clp', true),
  ('orders',                   'total',              'clp', true),
  ('orders',                   'discount',           'clp', true),
  ('orders',                   'shipping_cost',      'clp', true),
  ('orders',                   'service_fee',        'clp', true),
  ('orders',                   'picker_incentive',   'clp', true),
  ('payments',                 'amount',             'clp', true),
  ('cash_movements',           'amount',             'clp', true),
  ('admin_finances',           'amount',             'clp', false),
  ('master_catalog_products',  'reference_price',    'clp', false),
  ('sii_documents',            'monto_total',        'dte', false),
  ('sii_documents',            'mnt_neto',           'dte', false),
  ('sii_documents',            'mnt_exe',            'dte', false),
  ('sii_documents',            'mnt_iva',            'dte', false);

-- Si hay drift y el dueño autorizó el redondeo half-up de las 9 columnas de la
-- 050-B, descomentar esta línea (debe quedar DENTRO de la misma transacción):
-- select set_config('yahpos.dinero_normalizar', 'on', true);

-- ----------------------------------------------------------------------------
-- 1. PREFLIGHT: columnas presentes, catálogo real, tipos y dependientes
-- ----------------------------------------------------------------------------

-- 1.a Las 15 columnas existen.
do $$
declare
  v_faltantes text;
begin
  select string_agg(format('public.%I.%I', o.tabla, o.columna), ', ' order by o.tabla, o.columna)
    into v_faltantes
    from _dinero_052_objetivo o
   where to_regclass(format('public.%I', o.tabla)) is null
      or not exists (
           select 1
             from pg_attribute a
            where a.attrelid = to_regclass(format('public.%I', o.tabla))
              and a.attname  = o.columna
              and a.attnum   > 0
              and not a.attisdropped
         );

  if v_faltantes is not null then
    raise exception
      'MIGRACIÓN 052 ABORTADA: columnas de dinero ausentes en el catálogo: %. Si faltan mnt_neto/mnt_exe/mnt_iva, aplicar antes 041_dte_documents_lifecycle. No se tocó nada.',
      v_faltantes;
  end if;

  raise notice '052 preflight: las 15 columnas objetivo existen';
end
$$;

-- 1.b Snapshot del catálogo real (la escala no la expone PostgREST).
create temporary table _dinero_052_catalogo on commit drop as
select o.tabla,
       o.columna,
       o.grupo,
       o.normalizable,
       c.data_type,
       c.numeric_precision,
       c.numeric_scale,
       c.is_nullable,
       c.column_default,
       format_type(a.atttypid, a.atttypmod) as tipo_actual
  from _dinero_052_objetivo o
  join information_schema.columns c
    on c.table_schema = 'public'
   and c.table_name   = o.tabla
   and c.column_name  = o.columna
  join pg_attribute a
    on a.attrelid = to_regclass(format('public.%I', o.tabla))
   and a.attname  = o.columna
   and a.attnum   > 0
   and not a.attisdropped;

do $$
declare
  v_catalogo text;
begin
  select string_agg(
           format('public.%I.%I: tipo=%s data_type=%s precision=%s scale=%s nullable=%s default=%s',
                  tabla, columna, tipo_actual, data_type,
                  coalesce(numeric_precision::text, '-'),
                  coalesce(numeric_scale::text, 'sin escala'),
                  is_nullable,
                  coalesce(column_default, 'sin default')),
           E'\n' order by tabla, columna)
    into v_catalogo
    from _dinero_052_catalogo;

  raise notice E'052 preflight information_schema:\n%', v_catalogo;
end
$$;

-- 1.c Tipos soportados. En las 11 CLP el tipo tiene que ser numeric (un entero
--     redondearía antes del CHECK). En las 4 DTE se acepta integer/bigint/numeric
--     entero; un numeric(p,s) con s > 0 aborta (el typmod ya perdería el centavo).
do $$
declare
  v_tipos text;
begin
  select string_agg(
           format('public.%I.%I tipo=%s (data_type=%s, scale=%s)',
                  tabla, columna, tipo_actual, data_type,
                  coalesce(numeric_scale::text, 'sin escala')),
           ', ' order by tabla, columna)
    into v_tipos
    from _dinero_052_catalogo
   where (grupo = 'clp'  and data_type <> 'numeric')
      or (grupo = 'dte'  and data_type not in ('integer', 'bigint', 'numeric'))
      or (grupo = 'dte'  and data_type = 'numeric'
                          and numeric_scale is not null and numeric_scale > 0);

  if v_tipos is not null then
    raise exception
      'MIGRACIÓN 052 ABORTADA: tipos inesperados o incapaces de representar el centavo: %. Se esperaba numeric en las 11 CLP y integer/bigint/numeric sin escala > 0 en las 4 DTE. Revisar el esquema vivo antes de aplicar (no se tocó nada).',
      v_tipos;
  end if;

  raise notice '052 preflight: tipos soportados (11 clp numeric, 4 dte entero/numeric sin escala > 0)';
end
$$;

-- 1.d Dependientes de las columnas que este archivo va a convertir con ALTER TYPE.
--     Bloqueante: el ALTER no es binary-coercible y rompería la vista/columna
--     generada. Se nombra el objeto antes de que Postgres falle genéricamente.
do $$
declare
  v_alterables text;
  v_deps       text;
begin
  select string_agg(format('public.%I.%I (%s)', tabla, columna, tipo_actual), ', ' order by tabla, columna)
    into v_alterables
    from _dinero_052_catalogo
   where tipo_actual <> 'numeric';

  if v_alterables is null then
    raise notice '052 preflight: las 15 columnas ya son numeric sin typmod — ningún ALTER TYPE';
  else
    raise notice '052 preflight: ALTER TYPE en %', v_alterables;
  end if;

  with alterables as (
    select tabla, columna
      from _dinero_052_catalogo
     where tipo_actual <> 'numeric'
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
      join alterables al on al.tabla = tc.relname and al.columna = a.attname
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
      join alterables al on al.tabla = tc.relname and al.columna = a.attname
     where d.classid = 'pg_attrdef'::regclass
       and d.refclassid = 'pg_class'::regclass
       and gn.nspname = 'public'
       and ga.attgenerated <> ''
  )
  select string_agg(obj, ', ' order by obj)
    into v_deps
    from (select obj from vistas union select obj from generadas) u;

  if v_deps is not null then
    raise exception
      'MIGRACIÓN 052 ABORTADA: objetos que dependen de columnas que este archivo convierte con ALTER COLUMN TYPE (se romperían): %. Dropear/recrear esos objetos en la misma ventana y re-aplicar. No se tocó nada.',
      v_deps;
  end if;

  raise notice '052 preflight: sin vistas/matviews ni columnas generadas dependientes de las columnas a convertir';
end
$$;

-- 1.e Dependientes de las columnas que quedan en numeric: un CHECK no las rompe.
--     Sólo warning, para que quede en el log del SQL Editor.
do $$
declare
  v_estables   text;
  v_deps       text;
begin
  select string_agg(format('public.%I.%I', tabla, columna), ', ' order by tabla, columna)
    into v_estables
    from _dinero_052_catalogo
   where tipo_actual = 'numeric';

  if v_estables is null then
    return;
  end if;

  with estables as (
    select tabla, columna
      from _dinero_052_catalogo
     where tipo_actual = 'numeric'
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
      join estables e on e.tabla = tc.relname and e.columna = a.attname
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
      join estables e on e.tabla = tc.relname and e.columna = a.attname
     where d.classid = 'pg_attrdef'::regclass
       and d.refclassid = 'pg_class'::regclass
       and gn.nspname = 'public'
       and ga.attgenerated <> ''
  )
  select string_agg(obj, ', ' order by obj)
    into v_deps
    from (select obj from deps union select obj from generadas) u;

  if v_deps is not null then
    raise warning '052: objetos que leen columnas que quedan en numeric (no bloquean un CHECK): %', v_deps;
  end if;

  raise notice '052 preflight: dependientes de columnas estables reportados como warning (si hubo)';
end
$$;

-- ----------------------------------------------------------------------------
-- 2. ALTER TYPE: integer/bigint/numeric(p,s) -> numeric sin escala
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
  v_tipo text;
begin
  for r in select * from _dinero_052_catalogo order by grupo desc, tabla, columna
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = to_regclass(format('public.%I', r.tabla))
       and a.attname  = r.columna
       and a.attnum   > 0
       and not a.attisdropped;

    if v_tipo = 'numeric' then
      raise notice '052: public.%.% ya es numeric sin typmod (no-op)', r.tabla, r.columna;
    elsif v_tipo like 'numeric(%' then
      -- Quitar el typmod es exacto (no redondea); con numeric(p,0) el CHECK
      -- sería inerte porque el typmod redondea antes.
      execute format('alter table public.%I alter column %I type numeric using %I::numeric',
                     r.tabla, r.columna, r.columna);
      raise notice '052: public.%.% % -> numeric (typmod removido)', r.tabla, r.columna, v_tipo;
    elsif r.grupo = 'dte' and v_tipo in ('integer', 'bigint') then
      execute format('alter table public.%I alter column %I type numeric using %I::numeric',
                     r.tabla, r.columna, r.columna);
      raise notice '052: public.%.% % -> numeric', r.tabla, r.columna, v_tipo;
    else
      raise exception '052: public.%.% está en % (inesperado) — se aborta sin cambios',
        r.tabla, r.columna, v_tipo;
    end if;
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 3. DRIFT: medir (100% de filas) y, sólo con opt-in, normalizar las 9 de 050-B
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
  v_frac bigint;
  v_neg  bigint;
  v_tope bigint;
  v_cent_norm text := '';
  v_cent_fijo text := '';
  v_negativos text := '';
  v_topeados  text := '';
  v_forzar    text := lower(coalesce(current_setting('yahpos.dinero_normalizar', true), ''));
begin
  for r in select * from _dinero_052_objetivo order by grupo desc, tabla, columna
  loop
    execute format(
      'select count(*) from public.%I where %I is not null and %I <> trunc(%I)',
      r.tabla, r.columna, r.columna, r.columna) into v_frac;
    execute format('select count(*) from public.%I where %I < 0', r.tabla, r.columna) into v_neg;
    execute format('select count(*) from public.%I where %I > 9999999999', r.tabla, r.columna) into v_tope;

    if v_frac > 0 then
      if r.normalizable then
        v_cent_norm := v_cent_norm || format('%s.%s=%s; ', r.tabla, r.columna, v_frac);
      else
        v_cent_fijo := v_cent_fijo || format('%s.%s=%s; ', r.tabla, r.columna, v_frac);
      end if;
    end if;
    if v_neg  > 0 then v_negativos := v_negativos || format('%s.%s=%s; ', r.tabla, r.columna, v_neg);  end if;
    if v_tope > 0 then v_topeados  := v_topeados  || format('%s.%s=%s; ', r.tabla, r.columna, v_tope); end if;

    raise notice 'drift public.%.%: centavos=% negativos=% sobre_tope=%',
      r.tabla, r.columna, v_frac, v_neg, v_tope;
  end loop;

  -- Negativos y sobre-tope: no hay redondeo defendible, ni con opt-in.
  if v_negativos <> '' then
    raise exception
      'MIGRACIÓN 052 ABORTADA: montos negativos persistidos (%). El contrato CLP es >= 0 (el signo vive en `type`): corregir el dato a mano antes de re-aplicar. No se tocó nada.',
      v_negativos;
  end if;
  if v_topeados <> '' then
    raise exception
      'MIGRACIÓN 052 ABORTADA: montos por encima de 9.999.999.999 (%). Fuera de MONTO_CLP_MAXIMO: revisar esas filas antes de re-aplicar. No se tocó nada.',
      v_topeados;
  end if;

  -- Centavos en columnas que NO admiten normalización automática: siempre aborta.
  if v_cent_fijo <> '' then
    raise exception
      'MIGRACIÓN 052 ABORTADA: CLP con centavos en columnas sin normalización automática (%). Son datos legales/contables o informativos sin total derivado que haga defendible un redondeo: corregir el dato a mano antes de re-aplicar. No se tocó nada.',
      v_cent_fijo;
  end if;

  if v_cent_norm = '' then
    raise notice 'drift: 0 filas con centavos en las 15 columnas — nada que normalizar';
    return;
  end if;

  if v_forzar <> 'on' then
    raise exception
      'MIGRACIÓN 052 ABORTADA: hay centavos en las 9 columnas de la 050-B (%). No se redondea nada sin autorización del dueño: la diferencia cambia totales de ventas y arqueos ya cerrados. Para normalizar con round() (half-up) y continuar, ejecutar en la MISMA transacción (justo después de begin;): select set_config(''yahpos.dinero_normalizar'', ''on'', true); y re-aplicar. Respaldo obligatorio antes (DEPLOY.md §7).',
      v_cent_norm;
  end if;

  raise warning '052: drift autorizado (yahpos.dinero_normalizar=on) — se normalizará con round() -> %', v_cent_norm;

  for r in select * from _dinero_052_objetivo where normalizable order by tabla, columna
  loop
    execute format(
      'update public.%I set %I = round(%I) where %I is not null and %I <> trunc(%I)',
      r.tabla, r.columna, r.columna, r.columna, r.columna, r.columna);
    get diagnostics v_frac = row_count;
    if v_frac > 0 then
      raise warning '052 normalizado public.%.%: % fila(s) redondeada(s)', r.tabla, r.columna, v_frac;
    end if;
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 4. CHECK CLP (idempotente: drop + add not valid + validate)
-- ----------------------------------------------------------------------------
-- `not valid` + `validate` en vez de un CHECK validado de entrada: el VALIDATE
-- toma SHARE UPDATE EXCLUSIVE (no bloquea lecturas) y deja el error apuntando al
-- CHECK, no al ALTER.
do $$
declare
  r record;
  v_chk text;
begin
  for r in select * from _dinero_052_objetivo order by grupo desc, tabla, columna
  loop
    v_chk := format('chk_%s_%s_clp', r.tabla, r.columna);

    execute format('alter table public.%I drop constraint if exists %I',
                   r.tabla, v_chk);
    execute format(
      'alter table public.%I add constraint %I check (%I is null or (%I = trunc(%I) and %I >= 0 and %I <= 9999999999)) not valid',
      r.tabla, v_chk, r.columna, r.columna, r.columna, r.columna, r.columna);
    execute format('alter table public.%I validate constraint %I',
                   r.tabla, v_chk);

    raise notice '052: CHECK % validado en public.%', v_chk, r.tabla;
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 5. POST: 15 columnas numeric, 15 CHECK validados con la fórmula, 0 centavos
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
  v_tipo text;
  v_def  text;
  v_frac bigint;
  v_n    int := 0;
begin
  for r in select * from _dinero_052_objetivo order by grupo desc, tabla, columna
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = to_regclass(format('public.%I', r.tabla))
       and a.attname  = r.columna
       and a.attnum   > 0
       and not a.attisdropped;

    if v_tipo <> 'numeric' then
      raise exception 'POST 052 FALLÓ: public.%.% quedó en % (se esperaba numeric)',
        r.tabla, r.columna, v_tipo;
    end if;

    select pg_get_constraintdef(c.oid)
      into v_def
      from pg_constraint c
     where c.conname    = format('chk_%s_%s_clp', r.tabla, r.columna)
       and c.conrelid   = to_regclass(format('public.%I', r.tabla))
       and c.contype    = 'c'
       and c.convalidated;

    if v_def is null then
      raise exception 'POST 052 FALLÓ: falta el CHECK validado chk_%s_%s_clp',
        r.tabla, r.columna;
    end if;

    if position('trunc' in v_def) = 0 or position('9999999999' in v_def) = 0 then
      raise exception 'POST 052 FALLÓ: el CHECK chk_%s_%s_clp no tiene la fórmula esperada (trunc + tope): %',
        r.tabla, r.columna, v_def;
    end if;

    execute format(
      'select count(*) from public.%I where %I is not null and %I <> trunc(%I)',
      r.tabla, r.columna, r.columna, r.columna) into v_frac;
    if v_frac > 0 then
      raise exception 'POST 052 FALLÓ: quedan % fila(s) con centavos en public.%.%',
        v_frac, r.tabla, r.columna;
    end if;

    v_n := v_n + 1;
  end loop;

  raise notice 'POST OK: % columnas en numeric con CHECK CLP validado (trunc + tope), 0 filas con centavos', v_n;
end
$$;

-- Refrescar el cache de esquema de PostgREST (Supabase) tras el DDL.
notify pgrst, 'reload schema';

commit;
