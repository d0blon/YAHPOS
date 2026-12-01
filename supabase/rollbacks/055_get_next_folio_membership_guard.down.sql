-- 055_get_next_folio_membership_guard.down.sql
-- Renumerada desde 043 (correlato 043 → 055; ver la cabecera de la migración 055).
-- Revierte 055 devolviendo `get_next_folio` al cuerpo de 007 (sin guard de membresía)
-- manteniendo el mínimo privilegio vigente: EXECUTE sólo para service_role
-- (032:61-63 y 039:12-13), para no reintroducir el hueco al hacer rollback.
--
-- Efecto esperado del rollback: `authenticated` vuelve a depender exclusivamente del
-- REVOKE. Es una regresión *conocida y deliberada* de seguridad; sólo usar si la 055
-- (guard) causa un incidente de emisión y no hay versión corregida a mano.

create or replace function public.get_next_folio(
  p_store_id uuid,
  p_tipo_dte integer
)
returns table (
  v_id uuid,
  v_folio_actual integer,
  v_folio_hasta integer,
  v_caf_xml text
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r_folio record;
begin
  select id, folio_actual, folio_hasta, caf_xml
    into r_folio
  from public.sii_folios
  where store_id = p_store_id
    and tipo_dte = p_tipo_dte
    and activo = true
    and folio_actual <= folio_hasta
  order by folio_desde asc
  limit 1
  for update;

  if not found then
    raise exception 'No hay folios disponibles para el tipo %', p_tipo_dte;
  end if;

  v_id := r_folio.id;
  v_folio_actual := r_folio.folio_actual;
  v_folio_hasta := r_folio.folio_hasta;
  v_caf_xml := r_folio.caf_xml;

  update public.sii_folios
     set folio_actual = folio_actual + 1,
         activo = (case when folio_actual + 1 > folio_hasta then false else true end)
   where id = r_folio.id;

  return next;
end;
$function$;

revoke all on function public.get_next_folio(uuid, integer) from public, anon, authenticated;
grant execute on function public.get_next_folio(uuid, integer) to service_role;
