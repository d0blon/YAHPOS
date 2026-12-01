-- Baseline mínimo que imita el esquema vivo de Supabase (verificado vía OpenAPI
-- el 2026-11-23) para poder aplicar y probar la migración 041 sin la nube.
-- NO es una migración del repo: vive sólo en el laboratorio local.

begin;

-- Roles de Supabase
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
  tier text default 'basic',
  is_active boolean default true,
  created_at timestamptz default now(),
  config jsonb default '{}'::jsonb
);

create table if not exists public.profiles (
  id uuid primary key,
  email text,
  role text default 'customer',
  store_id uuid references public.stores(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Copia de las columnas vivas de sii_documents (incluye metadata y storage_path,
-- que existen en producción aunque ninguna migración del repo las cree).
create table if not exists public.sii_documents (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  folio integer not null,
  tipo_dte integer not null,
  monto_total integer not null default 0,
  xml_content text not null default '',
  track_id text,
  estado text default 'FIRMADO',
  sii_response text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  estado_sii varchar,
  xml_envio text,
  metadata jsonb,
  storage_path text
);

create unique index if not exists sii_documents_store_folio_key
  on public.sii_documents (store_id, tipo_dte, folio)
  where (metadata->>'test') is distinct from 'true';

create table if not exists public.sii_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  tipo_dte integer,
  folio integer,
  event_type text not null,
  payload jsonb,
  response jsonb,
  error text,
  created_at timestamptz default now()
);

create table if not exists public.sii_config (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  rut_emisor varchar(20),
  razon_social varchar(200),
  environment varchar(20) default 'certification',
  created_at timestamptz default now()
);

-- Helpers de seguridad del sistema real (025): SECURITY DEFINER sobre profiles.
create or replace function public.get_store_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select store_id from public.profiles where id = auth.uid();
$$;
grant execute on function public.get_store_id() to anon, authenticated, service_role;

create or replace function public.is_platform_role()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('developer', 'superadmin')
  );
$$;
grant execute on function public.is_platform_role() to anon, authenticated, service_role;

-- RLS base equivalente a 025 para las tablas que ya la tenían.
alter table public.sii_documents enable row level security;
alter table public.sii_documents force row level security;
drop policy if exists store_isolation_policy on public.sii_documents;
create policy store_isolation_policy on public.sii_documents
  for all using (store_id = public.get_store_id());

alter table public.sii_logs enable row level security;
alter table public.sii_logs force row level security;
drop policy if exists store_isolation_policy on public.sii_logs;
create policy store_isolation_policy on public.sii_logs
  for all using (store_id = public.get_store_id());

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
drop policy if exists self_profile on public.profiles;
create policy self_profile on public.profiles
  for select using (id = auth.uid());

-- Privilegios estilo Supabase (default privileges: ALL para authenticated).
grant all on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant select on all tables in schema public to anon;

commit;
