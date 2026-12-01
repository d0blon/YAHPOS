-- Baseline de laboratorio para verificar la migración 055 (guard de membresía en
-- public.get_next_folio). NO es una migración del repo: sólo vive acá para levantar
-- un PostgreSQL efímero con la forma mínima del esquema vivo de Supabase.
--
-- Reproduce:
--   * roles nologin anon / authenticated / service_role (como Supabase),
--   * auth.uid() leyendo request.jwt.claim.sub (igual que el arnés de 041),
--   * public.get_store_id() de 025 (SECURITY DEFINER sobre profiles),
--   * public.sii_folios de 006:85-96 con RLS y policy de 025,
--   * public.get_next_folio con el cuerpo de 007 (estado PRE-055: sin guard),
--   * public.reserve_folios de 029 (para probar que el flujo offline no se toca),
--   * el privilegio por defecto de Postgres: EXECUTE para PUBLIC en ambas funciones
--     (así se demuestra que antes de 055 la barrera era sólo el GRANT).

begin;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  is_active boolean default true,
  config jsonb default '{}'::jsonb
);

create table if not exists public.profiles (
  id uuid primary key,
  email text,
  role text default 'customer',
  store_id uuid references public.stores(id) on delete set null
);

-- 006:85-96
create table if not exists public.sii_folios (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references public.stores(id) not null,
  tipo_dte integer not null,
  folio_desde integer not null,
  folio_hasta integer not null,
  folio_actual integer not null,
  caf_xml text not null,
  fecha_autorizacion date,
  activo boolean default true,
  created_at timestamptz default now()
);

-- 025:17
create or replace function public.get_store_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select store_id from public.profiles where id = auth.uid();
$$;

-- 006:166 sólo ENABLE (sin FORCE): el dueño de la tabla, que es el rol de las
-- funciones SECURITY DEFINER, no queda sujeto a la policy; es el estado vivo.
alter table public.sii_folios enable row level security;
drop policy if exists store_isolation_policy on public.sii_folios;
create policy store_isolation_policy on public.sii_folios
  for all using (store_id = public.get_store_id());

-- 007:4-46 — estado PRE-055 (sin guard de membresía)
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

-- 029:3-57 — flujo offline (no se toca en 055; se prueba como no-regresión)
create or replace function public.reserve_folios(
  p_store_id uuid,
  p_tipo_dte integer,
  p_count integer
)
returns table(v_start integer, v_end integer, v_caf_xml text)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  target_id uuid;
  v_actual integer;
  v_hasta integer;
  v_tomar integer;
begin
  if p_store_id is distinct from public.get_store_id() then
    raise exception 'No autorizado para esta tienda';
  end if;

  if p_count is null or p_count <= 0 then
    raise exception 'count debe ser mayor que cero';
  end if;

  select f.id, f.folio_actual, f.folio_hasta
    into target_id, v_actual, v_hasta
  from public.sii_folios f
  where f.store_id = p_store_id
    and f.tipo_dte = p_tipo_dte
    and f.activo = true
    and f.folio_actual <= f.folio_hasta
  order by f.folio_desde asc
  limit 1
  for update;

  if target_id is null then
    return;
  end if;

  v_tomar := least(p_count, v_hasta - v_actual + 1);

  update public.sii_folios
     set folio_actual = v_actual + v_tomar
   where id = target_id;

  return query
    select v_actual, v_actual + v_tomar - 1,
           (select caf_xml from public.sii_folios where id = target_id);
end;
$function$;

grant execute on function public.reserve_folios(uuid, integer, integer) to authenticated;

-- Privilegios de tabla estilo Supabase.
grant all on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant select on all tables in schema public to anon;
grant execute on function public.get_store_id() to anon, authenticated, service_role;

commit;
