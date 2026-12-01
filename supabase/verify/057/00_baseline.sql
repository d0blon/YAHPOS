-- ============================================================================
-- 00_baseline.sql — PRE autocontenido del lab de 057 (NO es un dump).
--
-- Reproduce SÓLO lo que `057_store_floor_plans.sql` necesita encontrar en una
-- base Supabase, para que `run_local.mjs` corra desde un clon limpio:
--
--   * roles anon / authenticated / service_role (service_role con BYPASSRLS);
--   * schema auth con auth.uid() leyendo `request.jwt.claim.sub` (la forma que
--     usan todos los labs del repo, ver supabase/verify/050/00_baseline.sql);
--   * DEFAULT PRIVILEGES como Supabase: toda tabla/función NUEVA de public nace
--     con ALL/EXECUTE para anon, authenticated y service_role. Sin esto el test
--     de anon sería vacuo: la 057 tiene que REVOCAR lo que el default otorga;
--   * los stubs que la 057 toca o referencia:
--       - public.stores / public.branches (P0-6: no hay CREATE TABLE en migraciones)
--       - public.profiles / public.user_stores con las columnas que leen los
--         helpers (025:10-18 y 043:78-92)
--       - auth.users (FK de created_by/updated_by/published_by)
--       - public.get_store_id() / public.has_store_role(text[]) copiados de
--         025 y 043 (SECURITY DEFINER + search_path fijo + grants)
--   * RLS habilitada en profiles/user_stores SIN policies, para probar que los
--     helpers DEFINER funcionan pese a la RLS (igual que en el vivo);
--   * supabase_migrations.schema_migrations (tracking que usa db-migrate).
--
-- NO incluye el resto del esquema vivo ni las 23 policies legacy de 025: la 057
-- sólo crea su propia tabla y lee stores/branches/auth.users/profiles.
-- ============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- Roles de Supabase
-- ----------------------------------------------------------------------------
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
end $$;

grant usage on schema public, extensions to anon, authenticated, service_role;

-- Default privileges de Supabase: se declaran ANTES de crear tablas/funciones
-- para que éstas nazcan con los mismos grants que en el vivo.
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- auth (igual que Supabase: auth.uid() sale del claim del JWT)
-- ----------------------------------------------------------------------------
create schema if not exists auth;

create table if not exists auth.users (
  id    uuid primary key,
  email text unique
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''), '{}')::jsonb;
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Tablas base (stubs con la forma que usan la 057 y los helpers)
-- ----------------------------------------------------------------------------
create table public.stores (
  id   uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique
);

create table public.branches (
  id       uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name     text not null
);

create table public.profiles (
  id       uuid primary key references auth.users(id) on delete cascade,
  store_id uuid references public.stores(id),
  role     text
);

create table public.user_stores (
  user_id   uuid not null references auth.users(id) on delete cascade,
  store_id  uuid not null references public.stores(id) on delete cascade,
  role      text,
  is_active boolean default true,
  primary key (user_id, store_id)
);

-- Grants del baseline (las default privileges ya cubren lo creado después,
-- esto replica el `grant all on all tables` que Supabase deja en public).
grant all on all tables    in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

-- En el vivo estas dos tienen RLS forzada por 043. Sin policies: cualquier
-- SELECT de authenticated devuelve 0 filas salvo que lo haga un DEFINER.
alter table public.profiles    enable row level security;
alter table public.profiles    force row level security;
alter table public.user_stores enable row level security;
alter table public.user_stores force row level security;

-- ----------------------------------------------------------------------------
-- Helpers reutilizados por la 057 (copias literales de 025:10-18 y 043:78-92)
-- ----------------------------------------------------------------------------
create or replace function public.get_store_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select store_id from public.profiles where id = auth.uid();
$$;

create or replace function public.has_store_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.profiles p
     where p.id = auth.uid()
       and p.role = any (p_roles)
       and (p.store_id = public.get_store_id() or p.role in ('developer', 'superadmin'))
  );
$$;

revoke all on function public.get_store_id() from public, anon;
revoke all on function public.has_store_role(text[]) from public, anon;
grant execute on function public.get_store_id() to authenticated, service_role;
grant execute on function public.has_store_role(text[]) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Tracking de migraciones (mismo que usa scripts/db-migrate.mjs)
-- ----------------------------------------------------------------------------
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version     text primary key,
  statements  text[],
  name        text,
  inserted_at timestamptz not null default now()
);
