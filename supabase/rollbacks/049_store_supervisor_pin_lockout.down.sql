-- 049_store_supervisor_pin_lockout.down.sql
--
-- Rollback manual de 049. Deja la base en el estado exacto post-048:
--   * `verify_store_supervisor_pin` vuelve a la versión de 048 (sin lockout).
--   * Se elimina `store_supervisor_pin_attempts` (contador y auditoría de
--     intentos). No se toca `stores.supervisor_pin_hash` ni ningún PIN.
--
-- ADVERTENCIA: al revertir, la RPC queda SIN freno de fuerza bruta (estado 048).
-- Ejecutar sólo si se va a re-aplicar 049 o si el lockout rompe el POS.

begin;

-- 1. Restaurar la función de 048 (idéntica a 048_stores_supervisor_pin_hash.sql).
create or replace function public.verify_store_supervisor_pin(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $verifypin$
declare
  v_store uuid := public.get_store_id();
  v_hash  text;
begin
  if v_store is null then
    return false;
  end if;

  -- Lo usa el POS: caja o gestión. Un `customer` no.
  if not public.has_store_role(array['owner', 'admin', 'manager', 'cashier']) then
    raise exception 'prohibido' using errcode = '42501';
  end if;

  select s.supervisor_pin_hash
    into v_hash
    from public.stores s
   where s.id = v_store;

  if v_hash is null or p_pin is null or p_pin = '' then
    return false;
  end if;

  return v_hash = extensions.crypt(p_pin, v_hash);
end;
$verifypin$;

comment on function public.verify_store_supervisor_pin(text) is null;

revoke all on function public.verify_store_supervisor_pin(text) from public, anon;
grant execute on function public.verify_store_supervisor_pin(text) to authenticated;

-- 2. Eliminar el contador (el índice y las constraints caen con la tabla).
drop table if exists public.store_supervisor_pin_attempts;

commit;
