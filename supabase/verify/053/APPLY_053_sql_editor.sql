-- ============================================================================
-- APPLY_053_sql_editor.sql — GENERADO por supabase/verify/053/build_bundle_053.mjs
-- NO editar a mano: regenerar con `node supabase/verify/053/build_bundle_053.mjs`.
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
-- nada. El `begin;`/`commit;` propios de la migración se quitaron al generar
-- (quedan reemplazados por el encuadre de este archivo).
--
-- sha256 de las fuentes:
--   supabase/migrations/053_dinero_clp_escala.sql: ccafde3a612d182334876c4e63178d34b86c6412c964504ecde9d1c827181cdf
--   supabase/rollbacks/053_dinero_clp_escala.down.sql: 3f74f613728c30161605f6bebc2188265b42954abf93602a9703aadfed99586f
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
select 'products.price' as columna,
       count(*)                                          as filas,
       count(*) filter (where price is not null and price <> trunc(price)) as con_centavos,
       count(*) filter (where price < 0)                  as negativos,
       count(*) filter (where price > 9999999999)         as fuera_de_tope
  from public.products
union all
select 'order_items.price' as columna,
       count(*)                                          as filas,
       count(*) filter (where price is not null and price <> trunc(price)) as con_centavos,
       count(*) filter (where price < 0)                  as negativos,
       count(*) filter (where price > 9999999999)         as fuera_de_tope
  from public.order_items
union all
select 'orders.total' as columna,
       count(*)                                          as filas,
       count(*) filter (where total is not null and total <> trunc(total)) as con_centavos,
       count(*) filter (where total < 0)                  as negativos,
       count(*) filter (where total > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.discount' as columna,
       count(*)                                          as filas,
       count(*) filter (where discount is not null and discount <> trunc(discount)) as con_centavos,
       count(*) filter (where discount < 0)                  as negativos,
       count(*) filter (where discount > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.shipping_cost' as columna,
       count(*)                                          as filas,
       count(*) filter (where shipping_cost is not null and shipping_cost <> trunc(shipping_cost)) as con_centavos,
       count(*) filter (where shipping_cost < 0)                  as negativos,
       count(*) filter (where shipping_cost > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.service_fee' as columna,
       count(*)                                          as filas,
       count(*) filter (where service_fee is not null and service_fee <> trunc(service_fee)) as con_centavos,
       count(*) filter (where service_fee < 0)                  as negativos,
       count(*) filter (where service_fee > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.picker_incentive' as columna,
       count(*)                                          as filas,
       count(*) filter (where picker_incentive is not null and picker_incentive <> trunc(picker_incentive)) as con_centavos,
       count(*) filter (where picker_incentive < 0)                  as negativos,
       count(*) filter (where picker_incentive > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'payments.amount' as columna,
       count(*)                                          as filas,
       count(*) filter (where amount is not null and amount <> trunc(amount)) as con_centavos,
       count(*) filter (where amount < 0)                  as negativos,
       count(*) filter (where amount > 9999999999)         as fuera_de_tope
  from public.payments
union all
select 'cash_movements.amount' as columna,
       count(*)                                          as filas,
       count(*) filter (where amount is not null and amount <> trunc(amount)) as con_centavos,
       count(*) filter (where amount < 0)                  as negativos,
       count(*) filter (where amount > 9999999999)         as fuera_de_tope
  from public.cash_movements;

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
-- 2. Migración supabase/migrations/053_dinero_clp_escala.sql (verbatim, sin su encuadre begin/commit)
-- ============================================================================
-- ============================================================================
-- 053 — Dinero CLP: normalización de centavos legacy + CHECK de escala en la DB
-- ============================================================================
-- RENUMERADA (t_3d7b93c0, 2026-12-01): este archivo era `050_dinero_clp_escala.sql`.
--   Se movió a 053 porque `050` lo ocupa `050_cookie_consents.sql` (ya en main) y
--   `052` lo reclama `052_dinero_clp_consolidada.sql` (infra/t_09afbd95, la variante
--   consolidada de esta misma pila). Mapeo: 050 -> 053, 051 -> 054, 052 -> 055.
--   El DDL no cambió: sólo el número, las etiquetas de los mensajes y las rutas de
--   `supabase/verify/`.
-- Problema verificado (2026-11-28, sonda de SOLO LECTURA sobre el proyecto vivo
-- `bddpzqayurvhgpllykku` / "supermercado-sf", vía PostgREST OpenAPI + SELECTs):
--   `products.price`, `order_items.price`, `orders.total|discount|shipping_cost|
--   service_fee|picker_incentive`, `payments.amount` y `cash_movements.amount`
--   son `NUMERIC` SIN escala (006:22,51; 011:16 y columnas creadas fuera del
--   repo). Cualquier escritor puede persistir CLP con centavos, y desde
--   f913812 (t_b3178c6f) el borde HTTP los rechaza con 400 y
--   `payloadDesdeVentaPos` se niega a timbrar un DTE con montos fraccionarios:
--   un dato legacy con centavos deja la venta en la cola sin poder emitir.
--
-- Decisión (H-14 de la auditoría de dinero, t_745b9eb6):
--   NO se cambia el tipo a `numeric(p,0)` ni a `bigint`. En PostgreSQL el cast
--   de asignación REDONDEA en silencio (1.5 -> 2), así que el cambio de tipo
--   escondería el drift en lugar de rechazarlo, y `numeric(12,0)` no puede
--   distinguir "1990" de "1990.4". Se mantiene `numeric` sin escala y se agrega
--   `CHECK (col = trunc(col))`: la base rechaza el centavo con SQLSTATE 23514,
--   en paridad con el 400 del borde HTTP (fail-closed en las dos capas).
--   El tope 9.999.999.999 replica `MONTO_CLP_MAXIMO`
--   (src/lib/validations/dinero.ts) y el piso 0 replica `pesos` (no negativo).
--   `NaN` también queda rechazado: en numeric ordena por encima de todo, así
--   que falla el tope.
--
-- Qué hace:
--   1. Preflight: aborta si falta alguna de las 9 columnas (catálogo
--      inesperado). Las vistas / columnas generadas que lean estas columnas se
--      reportan como warning: un CHECK no las rompe (eso sólo pasa con ALTER
--      COLUMN TYPE), así que no deben bloquear el fix.
--   2. Mide el drift (centavos, negativos, fuera de tope) por columna.
--      - centavos: si hay drift, ABORTA salvo autorización explícita del dueño
--        (`set local yahpos.dinero_normalizar = 'on'` en la MISMA transacción),
--        en cuyo caso redondea con round() (half-up) y sigue.
--      - negativos o fuera de tope: ABORTA siempre (no hay corrección
--        automática defendible; requiere decisión humana sobre el dato).
--   3. Agrega 9 CHECK (`chk_<tabla>_<columna>_clp`) y los VALIDA. El VALIDATE
--      es a la vez el control de que no quedó drift y el registro de que las
--      filas existentes cumplen el contrato.
--
-- Qué NO toca:
--   - Tipos, nulabilidad, defaults, RLS ni ningún índice.
--   - `ai_usage_logs.cost_usd` (es USD, sí admite decimales).
--   - `subscription_tiers.price`, `admin_finances.amount` y
--     `master_catalog_products.reference_price`: columnas de dinero sin
--     contrato de validación en el código (semántica no verificada / posible
--     feed de proveedor con centavos). Van a tarjeta de seguimiento.
--   - Columnas de dinero `int32` (cash_sessions, shifts, products.price_per_kg,
--     subscription_tiers.price_clp, sii_documents.monto_total): ya son enteras,
--     no pueden tener centavos. Su rango (< 2^31) vs el tope del validador es
--     otro hallazgo, también a seguimiento.
--
-- Orden/prerrequisito:
--   - Ninguna migración previa (053 > 052). Independiente de 042..052.
--   - Aplicar en la MISMA ventana de despliegue que f913812, nunca mucho antes:
--     con el código viejo (pre-f913812) un formulario que mande centavos
--     recibiría 23514 -> 500 en vez del 400 actual.
--   - Con drift presente: correr 053 (con opt-in) ANTES de desplegar el código,
--     porque el código endurecido devuelve 400 al leer un precio fraccionario
--     del catálogo.
--
-- Rollback: supabase/rollbacks/053_dinero_clp_escala.down.sql
--   Dropea los 9 CHECK. El redondeo de datos NO es reversible (por eso el
--   respaldo previo es obligatorio, DEPLOY.md §7).
-- ============================================================================

-- Lista única de columnas objetivo. Se repite en los DO con un CTE `values`
-- para que cada bloque sea autónomo (un DO no ve variables de otro).


-- ----------------------------------------------------------------------------
-- 1. PREFLIGHT: columnas presentes + dependencias (vistas / generadas)
-- ----------------------------------------------------------------------------
do $$
declare
  v_faltantes text;
  v_deps text;
  v_n int;
begin
  with objetivo(tabla, columna) as (
    values
      ('products',       'price'),
      ('order_items',    'price'),
      ('orders',         'total'),
      ('orders',         'discount'),
      ('orders',         'shipping_cost'),
      ('orders',         'service_fee'),
      ('orders',         'picker_incentive'),
      ('payments',       'amount'),
      ('cash_movements', 'amount')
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
      'MIGRACIÓN 053 ABORTADA: columnas de dinero ausentes en el catálogo: %. Revisar el esquema vivo antes de aplicar (no se tocó nada).',
      v_faltantes;
  end if;

  -- Vistas y matviews que lean estas columnas (pg_rewrite -> pg_depend).
  with objetivo(tabla, columna) as (
    values
      ('products', 'price'), ('order_items', 'price'), ('orders', 'total'),
      ('orders', 'discount'), ('orders', 'shipping_cost'), ('orders', 'service_fee'),
      ('orders', 'picker_incentive'), ('payments', 'amount'), ('cash_movements', 'amount')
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
  select string_agg(obj, ', ') into v_deps from (select obj from deps union select obj from generadas) u;

  if v_deps is not null then
    -- Informativo: un CHECK no rompe vistas ni columnas generadas (eso sólo
    -- pasa con ALTER COLUMN TYPE). Se reporta para que quede en el log del
    -- SQL Editor, pero NO bloquea la migración.
    raise warning '053: objetos que leen las columnas de dinero (no bloquean un CHECK): %', v_deps;
  end if;

  select count(*) into v_n
    from pg_constraint
   where conname like 'chk\_%\_clp'
     and connamespace = 'public'::regnamespace;
  raise notice 'preflight OK: 9 columnas presentes, sin vistas ni columnas generadas dependientes (CHECK previos: %)', v_n;
end
$$;

-- ----------------------------------------------------------------------------
-- 2. DRIFT: medir y (sólo con autorización) normalizar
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
  v_forzar text := coalesce(current_setting('yahpos.dinero_normalizar', true), '');
begin
  for c in
    select * from (values
      ('products',       'price'),
      ('order_items',    'price'),
      ('orders',         'total'),
      ('orders',         'discount'),
      ('orders',         'shipping_cost'),
      ('orders',         'service_fee'),
      ('orders',         'picker_incentive'),
      ('payments',       'amount'),
      ('cash_movements', 'amount')
    ) as v(tabla, columna)
  loop
    execute format(
      'select count(*) from public.%I where %I is not null and %I <> trunc(%I)',
      c.tabla, c.columna, c.columna, c.columna) into v_frac;
    execute format('select count(*) from public.%I where %I < 0', c.tabla, c.columna) into v_neg;
    execute format('select count(*) from public.%I where %I > 9999999999', c.tabla, c.columna) into v_tope;

    if v_frac > 0 then v_centavos := v_centavos || format('%s.%s=%s; ', c.tabla, c.columna, v_frac); end if;
    if v_neg  > 0 then v_negativos := v_negativos || format('%s.%s=%s; ', c.tabla, c.columna, v_neg); end if;
    if v_tope > 0 then v_topeados := v_topeados || format('%s.%s=%s; ', c.tabla, c.columna, v_tope); end if;
  end loop;

  -- Negativos y fuera de tope no tienen corrección automática defendible.
  if v_negativos <> '' then
    raise exception
      'MIGRACIÓN 053 ABORTADA: montos negativos persistidos (%). Ningún redondeo arregla eso: corregir el dato a mano (y documentar el ajuste) antes de re-aplicar.',
      v_negativos;
  end if;
  if v_topeados <> '' then
    raise exception
      'MIGRACIÓN 053 ABORTADA: montos por encima de 9.999.999.999 (%). Fuera del contrato MontoType del SII: revisar esas filas antes de re-aplicar.',
      v_topeados;
  end if;

  if v_centavos = '' then
    raise notice 'drift: 0 filas con centavos en las 9 columnas — nada que normalizar';
    return;
  end if;

  if lower(v_forzar) <> 'on' then
    raise exception
      'MIGRACIÓN 053 ABORTADA: hay drift con centavos (%). No se redondea nada sin autorización del dueño: la diferencia cambia totales de ventas y arqueos ya cerrados. Para normalizar con round() (half-up) y continuar, ejecutar en la MISMA transacción: select set_config(''yahpos.dinero_normalizar'', ''on'', true); y re-aplicar. Respaldo obligatorio antes (DEPLOY.md §7).',
      v_centavos;
  end if;

  raise warning 'drift autorizado (yahpos.dinero_normalizar=on): se normalizará con round() -> %', v_centavos;

  for c in
    select * from (values
      ('products',       'price'),
      ('order_items',    'price'),
      ('orders',         'total'),
      ('orders',         'discount'),
      ('orders',         'shipping_cost'),
      ('orders',         'service_fee'),
      ('orders',         'picker_incentive'),
      ('payments',       'amount'),
      ('cash_movements', 'amount')
    ) as v(tabla, columna)
  loop
    execute format(
      'update public.%I set %I = round(%I) where %I is not null and %I <> trunc(%I)',
      c.tabla, c.columna, c.columna, c.columna, c.columna, c.columna);
    get diagnostics v_frac = row_count;
    if v_frac > 0 then
      raise warning 'normalizado public.%.%: % fila(s) redondeada(s)', c.tabla, c.columna, v_frac;
    end if;
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 3. CHECK de escala (idempotente: drop + add + validate)
-- ----------------------------------------------------------------------------
-- `not valid` + `validate` en vez de un CHECK validado de entrada: valida con
-- SHARE UPDATE EXCLUSIVE (no bloquea lecturas) y deja el error apuntando al
-- CHECK, no al ALTER.

alter table public.products drop constraint if exists chk_products_price_clp;
alter table public.products add constraint chk_products_price_clp
  check (price is null or (price = trunc(price) and price >= 0 and price <= 9999999999)) not valid;
alter table public.products validate constraint chk_products_price_clp;

alter table public.order_items drop constraint if exists chk_order_items_price_clp;
alter table public.order_items add constraint chk_order_items_price_clp
  check (price is null or (price = trunc(price) and price >= 0 and price <= 9999999999)) not valid;
alter table public.order_items validate constraint chk_order_items_price_clp;

alter table public.orders drop constraint if exists chk_orders_total_clp;
alter table public.orders add constraint chk_orders_total_clp
  check (total is null or (total = trunc(total) and total >= 0 and total <= 9999999999)) not valid;
alter table public.orders validate constraint chk_orders_total_clp;

alter table public.orders drop constraint if exists chk_orders_discount_clp;
alter table public.orders add constraint chk_orders_discount_clp
  check (discount is null or (discount = trunc(discount) and discount >= 0 and discount <= 9999999999)) not valid;
alter table public.orders validate constraint chk_orders_discount_clp;

alter table public.orders drop constraint if exists chk_orders_shipping_cost_clp;
alter table public.orders add constraint chk_orders_shipping_cost_clp
  check (shipping_cost is null or (shipping_cost = trunc(shipping_cost) and shipping_cost >= 0 and shipping_cost <= 9999999999)) not valid;
alter table public.orders validate constraint chk_orders_shipping_cost_clp;

alter table public.orders drop constraint if exists chk_orders_service_fee_clp;
alter table public.orders add constraint chk_orders_service_fee_clp
  check (service_fee is null or (service_fee = trunc(service_fee) and service_fee >= 0 and service_fee <= 9999999999)) not valid;
alter table public.orders validate constraint chk_orders_service_fee_clp;

alter table public.orders drop constraint if exists chk_orders_picker_incentive_clp;
alter table public.orders add constraint chk_orders_picker_incentive_clp
  check (picker_incentive is null or (picker_incentive = trunc(picker_incentive) and picker_incentive >= 0 and picker_incentive <= 9999999999)) not valid;
alter table public.orders validate constraint chk_orders_picker_incentive_clp;

alter table public.payments drop constraint if exists chk_payments_amount_clp;
alter table public.payments add constraint chk_payments_amount_clp
  check (amount is null or (amount = trunc(amount) and amount >= 0 and amount <= 9999999999)) not valid;
alter table public.payments validate constraint chk_payments_amount_clp;

alter table public.cash_movements drop constraint if exists chk_cash_movements_amount_clp;
alter table public.cash_movements add constraint chk_cash_movements_amount_clp
  check (amount is null or (amount = trunc(amount) and amount >= 0 and amount <= 9999999999)) not valid;
alter table public.cash_movements validate constraint chk_cash_movements_amount_clp;

-- ----------------------------------------------------------------------------
-- 4. POST: los 9 CHECK existen y están validados; no quedó drift
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
  v_frac bigint;
  v_n int := 0;
begin
  for c in
    select * from (values
      ('products',       'price'),
      ('order_items',    'price'),
      ('orders',         'total'),
      ('orders',         'discount'),
      ('orders',         'shipping_cost'),
      ('orders',         'service_fee'),
      ('orders',         'picker_incentive'),
      ('payments',       'amount'),
      ('cash_movements', 'amount')
    ) as v(tabla, columna)
  loop
    if not exists (
      select 1 from pg_constraint
       where conname = format('chk_%s_%s_clp', c.tabla, c.columna)
         and conrelid = format('public.%I', c.tabla)::regclass
         and contype = 'c'
         and convalidated
    ) then
      raise exception 'POST 053 FALLÓ: falta el CHECK validado chk_%s_%s_clp', c.tabla, c.columna;
    end if;

    execute format(
      'select count(*) from public.%I where %I is not null and %I <> trunc(%I)',
      c.tabla, c.columna, c.columna, c.columna) into v_frac;
    if v_frac > 0 then
      raise exception 'POST 053 FALLÓ: quedan % fila(s) con centavos en public.%.%', v_frac, c.tabla, c.columna;
    end if;
    v_n := v_n + 1;
  end loop;

  raise notice 'POST OK: % CHECK CLP validados, 0 filas con centavos', v_n;
end
$$;

-- Refrescar el cache de esquema de PostgREST (Supabase) tras el DDL.
notify pgrst, 'reload schema';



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
      and contype = 'c' and convalidated and conname like 'chk\_%\_clp'
 ) = 9
on conflict (version) do nothing;

do $bundle053$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '053') then
    raise exception 'BUNDLE 053: no están las 9 CHECK validadas; versión NO registrada y transacción revertida.';
  end if;
  raise notice 'BUNDLE 053: versión 053 registrada';
end
$bundle053$;

-- ============================================================================
-- 4. VERIFICACIÓN POST (sólo lectura) — todas las filas deben dar 0/0/0
-- ============================================================================
select 'products.price' as columna,
       count(*)                                          as filas,
       count(*) filter (where price is not null and price <> trunc(price)) as con_centavos,
       count(*) filter (where price < 0)                  as negativos,
       count(*) filter (where price > 9999999999)         as fuera_de_tope
  from public.products
union all
select 'order_items.price' as columna,
       count(*)                                          as filas,
       count(*) filter (where price is not null and price <> trunc(price)) as con_centavos,
       count(*) filter (where price < 0)                  as negativos,
       count(*) filter (where price > 9999999999)         as fuera_de_tope
  from public.order_items
union all
select 'orders.total' as columna,
       count(*)                                          as filas,
       count(*) filter (where total is not null and total <> trunc(total)) as con_centavos,
       count(*) filter (where total < 0)                  as negativos,
       count(*) filter (where total > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.discount' as columna,
       count(*)                                          as filas,
       count(*) filter (where discount is not null and discount <> trunc(discount)) as con_centavos,
       count(*) filter (where discount < 0)                  as negativos,
       count(*) filter (where discount > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.shipping_cost' as columna,
       count(*)                                          as filas,
       count(*) filter (where shipping_cost is not null and shipping_cost <> trunc(shipping_cost)) as con_centavos,
       count(*) filter (where shipping_cost < 0)                  as negativos,
       count(*) filter (where shipping_cost > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.service_fee' as columna,
       count(*)                                          as filas,
       count(*) filter (where service_fee is not null and service_fee <> trunc(service_fee)) as con_centavos,
       count(*) filter (where service_fee < 0)                  as negativos,
       count(*) filter (where service_fee > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'orders.picker_incentive' as columna,
       count(*)                                          as filas,
       count(*) filter (where picker_incentive is not null and picker_incentive <> trunc(picker_incentive)) as con_centavos,
       count(*) filter (where picker_incentive < 0)                  as negativos,
       count(*) filter (where picker_incentive > 9999999999)         as fuera_de_tope
  from public.orders
union all
select 'payments.amount' as columna,
       count(*)                                          as filas,
       count(*) filter (where amount is not null and amount <> trunc(amount)) as con_centavos,
       count(*) filter (where amount < 0)                  as negativos,
       count(*) filter (where amount > 9999999999)         as fuera_de_tope
  from public.payments
union all
select 'cash_movements.amount' as columna,
       count(*)                                          as filas,
       count(*) filter (where amount is not null and amount <> trunc(amount)) as con_centavos,
       count(*) filter (where amount < 0)                  as negativos,
       count(*) filter (where amount > 9999999999)         as fuera_de_tope
  from public.cash_movements
order by columna;

select conname as check_validado, conrelid::regclass::text as tabla
  from pg_constraint
 where contype = 'c' and convalidated and conname like 'chk\_%\_clp'
 order by 2, 1;

-- Refrescar el cache de esquema de PostgREST (Supabase) tras el DDL.
notify pgrst, 'reload schema';

commit;
