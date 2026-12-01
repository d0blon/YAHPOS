-- 050_dinero_clp_escala.down.sql
--
-- Rollback manual de 050. Deja la base en el estado exacto pre-050:
--   * Dropea los 9 CHECK `chk_*_clp` (products.price, order_items.price,
--     orders.total|discount|shipping_cost|service_fee|picker_incentive,
--     payments.amount, cash_movements.amount).
--   * No toca tipos, datos, RLS ni índices (050 no los cambió).
--
-- ADVERTENCIA 1: el redondeo de centavos que 050 hizo con
-- `yahpos.dinero_normalizar=on` NO se revierte acá (no hay forma de recuperar
-- los decimales redondeados). Para volver atrás los datos hace falta el
-- respaldo previo a la migración.
--
-- ADVERTENCIA 2: al revertir, la base vuelve a aceptar CLP con centavos desde
-- cualquier escritor (SQL Editor, scripts, importadores). El borde HTTP
-- endurecido (f913812) los sigue rechazando con 400, pero el drift puede
-- volver a entrar por fuera de la API. Ejecutar sólo si el CHECK rompe un flujo.

begin;

alter table public.products       drop constraint if exists chk_products_price_clp;
alter table public.order_items    drop constraint if exists chk_order_items_price_clp;
alter table public.orders         drop constraint if exists chk_orders_total_clp;
alter table public.orders         drop constraint if exists chk_orders_discount_clp;
alter table public.orders         drop constraint if exists chk_orders_shipping_cost_clp;
alter table public.orders         drop constraint if exists chk_orders_service_fee_clp;
alter table public.orders         drop constraint if exists chk_orders_picker_incentive_clp;
alter table public.payments       drop constraint if exists chk_payments_amount_clp;
alter table public.cash_movements drop constraint if exists chk_cash_movements_amount_clp;

-- Verificación: no debe quedar ningún CHECK CLP.
do $$
declare
  v_n int;
begin
  select count(*) into v_n
    from pg_constraint
   where conname like 'chk\_%\_clp'
     and connamespace = 'public'::regnamespace;
  if v_n <> 0 then
    raise exception 'ROLLBACK 050 INCOMPLETO: quedan % CHECK chk_*_clp', v_n;
  end if;
  raise notice 'rollback 050 OK: 0 CHECK chk_*_clp';
end
$$;

notify pgrst, 'reload schema';

commit;
