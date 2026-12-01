-- ============================================================================
-- 052_dinero_clp_consolidada.down.sql — rollback de la 052 consolidada
-- ============================================================================
-- Deja la base en el estado exacto pre-052:
--   * Dropea los 15 CHECK `chk_<tabla>_<columna>_clp` de la 052:
--       products.price, order_items.price,
--       orders.total|discount|shipping_cost|service_fee|picker_incentive,
--       payments.amount, cash_movements.amount,
--       admin_finances.amount, master_catalog_products.reference_price,
--       sii_documents.monto_total|mnt_neto|mnt_exe|mnt_iva.
--   * Vuelve las 4 columnas del DTE de `numeric` (sin escala) a `integer`.
--   * No toca datos, RLS, triggers, defaults, nulabilidad ni índices (052 no los
--     cambió).
--   * Borra la fila de tracking `052` en supabase_migrations.schema_migrations
--     (si la tabla existe), para que `db:migrate` no la considere aplicada.
--
-- GUARDA OBLIGATORIA (antes de dropear ningún CHECK): por cada columna DTE que
-- esté en numeric/bigint, ABORTA si hay filas con decimales (`col <> trunc(col)`)
-- o con `col > 2147483647`. El cast numeric -> int4 REDONDEA en silencio
-- (1490.5 -> 1491/1490) o falla con 22003; las dos cosas pierden el dato. Si
-- aborta, la base queda igual que antes de intentar el rollback.
--
-- ADVERTENCIAS:
--   1. Los typmods que la 052 quitó a las 11 columnas CLP (`numeric(p,s)` ->
--      `numeric`) NO se restauran: restaurarlos reintroduciría el redondeo
--      silencioso que la migración elimina. Tampoco se revierte el redondeo
--      hecho con el opt-in `yahpos.dinero_normalizar=on`; para eso hace falta el
--      respaldo previo a la migración (DEPLOY.md §7).
--   2. Al revertir, la base vuelve a aceptar CLP con centavos, negativos y montos
--      sobre el tope desde cualquier escritor. El borde HTTP endurecido sigue
--      devolviendo 400, pero `master_catalog_products.reference_price` no tiene
--      writer en el código: ahí la DB era la única capa. Ejecutar sólo si el DDL
--      rompe un flujo.
--
-- Idempotente: `if exists` en todo; correrlo dos veces (o sobre una base donde
-- 052 nunca se aplicó) no falla.
-- ============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- ----------------------------------------------------------------------------
-- 1. Guarda: ninguna fila del DTE que no quepa exacta en int4
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
  v_tipo text;
  v_mal  text := '';
  v_cnt  bigint;
begin
  if to_regclass('public.sii_documents') is null then
    raise notice 'rollback 052: public.sii_documents no existe (no-op)';
    return;
  end if;

  for r in
    select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
      as v(columna)
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = to_regclass('public.sii_documents')
       and a.attname  = r.columna
       and a.attnum   > 0
       and not a.attisdropped;

    if v_tipo is null then
      raise notice 'rollback 052: public.sii_documents.% no existe (no-op)', r.columna;
    elsif v_tipo = 'integer' then
      raise notice 'rollback 052: public.sii_documents.% ya es integer (no-op)', r.columna;
    elsif v_tipo = 'bigint' or v_tipo = 'numeric' or v_tipo like 'numeric(%' then
      execute format(
        'select count(*) from public.sii_documents where %I is not null and (%I > 2147483647 or %I <> trunc(%I))',
        r.columna, r.columna, r.columna, r.columna) into v_cnt;
      if v_cnt > 0 then
        v_mal := v_mal || format('%s=%s; ', r.columna, v_cnt);
      end if;
    else
      raise exception 'rollback 052: public.sii_documents.% está en % (se esperaba integer, bigint o numeric) — se aborta sin cambios',
        r.columna, v_tipo;
    end if;
  end loop;

  if v_mal <> '' then
    raise exception
      'ROLLBACK 052 ABORTADO: hay filas del DTE que no caben exactas en integer (decimales o > 2147483647) en: %. El cast numeric -> int4 redondea en silencio o falla con 22003: exportar/corregir esas filas antes de revertir. No se tocó nada (los CHECK siguen puestos).',
      v_mal;
  end if;

  raise notice 'rollback 052: guarda OK — ninguna fila del DTE con decimales ni > 2147483647';
end
$$;

-- ----------------------------------------------------------------------------
-- 2. Dropea los 15 CHECK de la 052
-- ----------------------------------------------------------------------------
alter table if exists public.products                drop constraint if exists chk_products_price_clp;
alter table if exists public.order_items             drop constraint if exists chk_order_items_price_clp;
alter table if exists public.orders                  drop constraint if exists chk_orders_total_clp;
alter table if exists public.orders                  drop constraint if exists chk_orders_discount_clp;
alter table if exists public.orders                  drop constraint if exists chk_orders_shipping_cost_clp;
alter table if exists public.orders                  drop constraint if exists chk_orders_service_fee_clp;
alter table if exists public.orders                  drop constraint if exists chk_orders_picker_incentive_clp;
alter table if exists public.payments                drop constraint if exists chk_payments_amount_clp;
alter table if exists public.cash_movements          drop constraint if exists chk_cash_movements_amount_clp;
alter table if exists public.admin_finances          drop constraint if exists chk_admin_finances_amount_clp;
alter table if exists public.master_catalog_products drop constraint if exists chk_master_catalog_products_reference_price_clp;
alter table if exists public.sii_documents           drop constraint if exists chk_sii_documents_monto_total_clp;
alter table if exists public.sii_documents           drop constraint if exists chk_sii_documents_mnt_neto_clp;
alter table if exists public.sii_documents           drop constraint if exists chk_sii_documents_mnt_exe_clp;
alter table if exists public.sii_documents           drop constraint if exists chk_sii_documents_mnt_iva_clp;

-- ----------------------------------------------------------------------------
-- 3. Vuelve las 4 columnas DTE a integer (sólo si están en numeric/bigint)
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
  v_tipo text;
begin
  if to_regclass('public.sii_documents') is null then
    raise notice 'rollback 052: public.sii_documents no existe (no-op)';
    return;
  end if;

  for r in
    select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
      as v(columna)
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = to_regclass('public.sii_documents')
       and a.attname  = r.columna
       and a.attnum   > 0
       and not a.attisdropped;

    if v_tipo is null or v_tipo = 'integer' then
      raise notice 'rollback 052: public.sii_documents.% ya es integer o no existe (no-op)', r.columna;
    elsif v_tipo = 'bigint' or v_tipo = 'numeric' or v_tipo like 'numeric(%' then
      execute format('alter table public.sii_documents alter column %I type integer using %I::integer',
                     r.columna, r.columna);
      raise notice 'rollback 052: public.sii_documents.% % -> integer', r.columna, v_tipo;
    else
      raise exception 'rollback 052: public.sii_documents.% está en % (se esperaba integer, bigint o numeric) — se aborta sin cambios',
        r.columna, v_tipo;
    end if;
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 4. Tracking: borrar la fila 052 para que db:migrate no la saltee
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '052';
    raise notice 'rollback 052: fila de tracking version=052 eliminada (si existía)';
  else
    raise notice 'rollback 052: supabase_migrations.schema_migrations no existe (sin tracking que borrar)';
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- 5. POST: 0 CHECK de la 052 y las 4 columnas DTE en integer
-- ----------------------------------------------------------------------------
do $$
declare
  v_checks int;
  v_sobran text;
  r record;
  v_tipo text;
begin
  select count(*), string_agg(conname, ', ' order by conname)
    into v_checks, v_sobran
    from pg_constraint
   where conname in (
           'chk_products_price_clp',
           'chk_order_items_price_clp',
           'chk_orders_total_clp',
           'chk_orders_discount_clp',
           'chk_orders_shipping_cost_clp',
           'chk_orders_service_fee_clp',
           'chk_orders_picker_incentive_clp',
           'chk_payments_amount_clp',
           'chk_cash_movements_amount_clp',
           'chk_admin_finances_amount_clp',
           'chk_master_catalog_products_reference_price_clp',
           'chk_sii_documents_monto_total_clp',
           'chk_sii_documents_mnt_neto_clp',
           'chk_sii_documents_mnt_exe_clp',
           'chk_sii_documents_mnt_iva_clp'
         )
     and connamespace = 'public'::regnamespace;

  if v_checks <> 0 then
    raise exception 'ROLLBACK 052 INCOMPLETO: quedan % CHECK de la 052 (%).', v_checks, v_sobran;
  end if;

  if to_regclass('public.sii_documents') is not null then
    for r in
      select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
        as v(columna)
    loop
      select format_type(a.atttypid, a.atttypmod)
        into v_tipo
        from pg_attribute a
       where a.attrelid = to_regclass('public.sii_documents')
         and a.attname  = r.columna
         and a.attnum   > 0
         and not a.attisdropped;

      if v_tipo is not null and v_tipo <> 'integer' then
        raise exception 'ROLLBACK 052 INCOMPLETO: public.sii_documents.% quedó en % (se esperaba integer)',
          r.columna, v_tipo;
      end if;
    end loop;
  end if;

  raise notice 'rollback 052 OK: 0 CHECK de la 052 y las 4 columnas DTE en integer';
end
$$;

notify pgrst, 'reload schema';

commit;
