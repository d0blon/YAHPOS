-- 052_dinero_columnas_sin_contrato.down.sql
--
-- Rollback manual de 052. Deja la base en el estado exacto pre-052:
--   * Dropea los 2 CHECK `chk_*_clp` de 052:
--       - public.admin_finances.amount
--       - public.master_catalog_products.reference_price
--   * No toca tipos, datos, RLS, triggers, defaults ni índices (052 no los cambió).
--
-- Guardas: `alter table if exists` + `drop constraint if exists`, así que correrlo
-- dos veces (o sobre una base donde 052 nunca se aplicó) no falla.
--
-- ADVERTENCIA: al revertir, la base vuelve a aceptar CLP con centavos, negativos y
-- montos sobre el tope desde cualquier escritor (SQL Editor, scripts, importadores).
-- En `admin_finances` el borde HTTP endurecido (t_62270a38) los sigue rechazando con
-- 400, pero `master_catalog_products.reference_price` NO tiene writer en el código:
-- ahí la DB era la única capa. Ejecutar sólo si el CHECK rompe un flujo.
--
-- Los 9 CHECK de 050 son intocables desde acá: el bloque de verificación cuenta
-- SÓLO los dos nombres de 052.

begin;

alter table if exists public.admin_finances
  drop constraint if exists chk_admin_finances_amount_clp;

alter table if exists public.master_catalog_products
  drop constraint if exists chk_master_catalog_products_reference_price_clp;

-- Verificación: no debe quedar ninguno de los 2 CHECK de 052.
do $$
declare
  v_n int;
  v_sobrantes text;
begin
  select count(*), string_agg(conname, ', ')
    into v_n, v_sobrantes
    from pg_constraint
   where conname in ('chk_admin_finances_amount_clp',
                     'chk_master_catalog_products_reference_price_clp')
     and connamespace = 'public'::regnamespace;

  if v_n <> 0 then
    raise exception 'ROLLBACK 052 INCOMPLETO: quedan % CHECK de 052 (%).', v_n, v_sobrantes;
  end if;

  raise notice 'rollback 052 OK: 0 CHECK de admin_finances.amount y master_catalog_products.reference_price';
end
$$;

notify pgrst, 'reload schema';

commit;
