-- 056_get_next_folio_membership_guard.sql
-- Renumerada desde `043_get_next_folio_membership_guard.sql` (rama `sii/t_92c29417`,
-- commit `a5d4abf`, 2026-11-23). El número 043 ya lo ocupa
-- `043_rls_role_scoped_policies.sql`, consolidada en `main`, y la pila de dinero tomó
-- 053–055 (`infra/t_3d7b93c0` @ `60409fe`: `053_dinero_clp_escala`,
-- `054_dinero_dte_numeric`, `055_dinero_columnas_sin_contrato`). La primera ventana
-- libre post-consolidación es 056. Correlato: 043 → 056. Nunca se aplicó a la DB viva.
--
-- Cierra la deuda defensiva P0-7 (docs/operacion/multitenancy-analysis.md §4.1 P0-7):
-- la autorización de `get_next_folio` deja de depender sólo de un GRANT y pasa a
-- tener chequeo de membresía dentro de la función, como `reserve_folios` (029:21-23).
--
-- Contrato intacto: misma firma `(p_store_id uuid, p_tipo_dte integer)`, mismas
-- columnas de retorno `(v_id, v_folio_actual, v_folio_hasta, v_caf_xml)` y el mismo
-- efecto sobre `sii_folios` (reserva con FOR UPDATE + incremento de folio_actual).
-- Es una migración forward con CREATE OR REPLACE: no se editan 007 ni 029.
--
-- Callers reales:
--   * `src/lib/sii/engine.ts:146-151` → cliente con SUPABASE_SERVICE_ROLE_KEY
--     (`engine.ts:81-84`), o sea `service_role`, que NO tiene `auth.uid()`.
--   * Ningún otro caller en src/: no hay ruta que invoque la RPC con sesión de usuario.
--
-- Cómo se resuelve el rol sin `auth.uid()`:
--   PostgREST expone el JWT verificado en `request.jwt.claim` / `request.jwt.claims`
--   (misma fuente que `auth.jwt()`) y además hace `SET LOCAL ROLE <rol del JWT>`.
--   Ninguno de los dos lo puede elegir el cliente: los fija el servidor a partir del
--   token validado. El bypass se concede **sólo** si el rol resuelto es `service_role`,
--   usando el claim como fuente primaria y `current_setting('role')` como respaldo
--   (por si el GUC de claims no estuviera seteado en alguna versión de PostgREST).
--   Todo lo demás falla cerrado:
--     - `authenticated` con `p_store_id` ajeno  → 42501 (aunque tenga EXECUTE)
--     - `authenticated` sin tienda en el perfil → 42501
--     - `anon` (si algún día se le concede EXECUTE) → 42501
--
-- Aplicación: requiere ventana coordinada del dueño (migración del dominio fiscal).
-- Verificación local reproducible: `node supabase/verify/056/run.mjs`.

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
  v_claims jsonb;
  v_role text;
  v_store_id uuid;
begin
  -- 1. Rol del request, leído del JWT de PostgREST (equivalente a auth.jwt()).
  --    Si el GUC está vacío o no es JSON válido, v_role queda NULL → fail-closed.
  begin
    v_claims := coalesce(
      nullif(current_setting('request.jwt.claim', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')
    )::jsonb;
  exception when others then
    v_claims := null;
  end;

  v_role := coalesce(
    v_claims ->> 'role',
    nullif(current_setting('request.jwt.claim.role', true), ''),
    -- Respaldo: rol efectivo del request (PostgREST hace `SET LOCAL ROLE` con el rol
    -- del JWT verificado). Cubre el caso en que el GUC de claims no esté seteado.
    -- Fuera de PostgREST vale 'none' → no coincide con service_role → fail-closed.
    nullif(current_setting('role', true), '')
  );

  -- 2. Autorización por membresía (no por GRANT).
  --    Bypass único y explícito: service_role, el motor DTE server-side.
  if v_role is distinct from 'service_role' then
    v_store_id := public.get_store_id();

    if v_store_id is null then
      raise exception 'No autorizado: la sesión no tiene tienda asignada'
        using errcode = '42501',
              hint = 'get_next_folio sólo acepta la tienda del perfil autenticado o service_role';
    end if;

    if p_store_id is distinct from v_store_id then
      raise exception 'No autorizado para esta tienda'
        using errcode = '42501';
    end if;
  end if;

  -- 3. Desde acá, el cuerpo es el de 007 sin cambios de contrato.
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

-- Reafirma el mínimo privilegio (032:61-63, 039:12-13) para que el estado quede
-- reproducible desde el repo y no dependa de un ajuste fuera de banda.
revoke all on function public.get_next_folio(uuid, integer) from public, anon, authenticated;
grant execute on function public.get_next_folio(uuid, integer) to service_role;

-- Post-condiciones fail-closed: si algo revirtió los grants, la migración no pasa.
do $$
begin
  if has_function_privilege('anon', 'public.get_next_folio(uuid,integer)', 'EXECUTE') then
    raise exception '056: get_next_folio sigue ejecutable por anon';
  end if;
  if has_function_privilege('authenticated', 'public.get_next_folio(uuid,integer)', 'EXECUTE') then
    raise exception '056: get_next_folio sigue ejecutable por authenticated';
  end if;
  if not has_function_privilege('service_role', 'public.get_next_folio(uuid,integer)', 'EXECUTE') then
    raise exception '056: service_role perdió EXECUTE; el motor DTE no podría emitir';
  end if;
end
$$;

comment on function public.get_next_folio(uuid, integer) is
  'Reserva atómica del siguiente folio. Guard de membresía: sólo la tienda del perfil autenticado (public.get_store_id()) o service_role (motor DTE, sin auth.uid()). Migración 056.';
