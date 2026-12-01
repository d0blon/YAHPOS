-- 00_baseline.sql — PRE autocontenido del lab de idempotencia (ensayo local, NO es un dump).
--
-- Reproduce SÓLO las preexistencias que necesitan las migraciones ejercitadas:
--   003_hierarchy_and_plans, 011_admin_enhancements, 012_fix_subscription_schema,
--   013_migrate_tier_names, 017_domain_management, 023_enable_realtime_products,
--   024_master_catalog, 040_lints_hardening.
--
--   * roles anon / authenticated / service_role (service_role con BYPASSRLS)
--   * auth.users (FK de 003/017 + trigger de 012), auth.uid()/jwt()/role()
--   * public.stores con owner_id (003 lo renombra a merchant_id), public.profiles,
--     public.products (023) y public.settings con PK `settings_pkey` (040 §5 aborta
--     si falta: es una de sus guardas fail-closed)
--   * funciones helper que 040 §2/§6 buscan en el catálogo
--     (is_platform_role, protect_profile_insert, audit_sensitive_changes) y
--     reserve_folios(...) para el aviso de §3
--   * storage.buckets / storage.objects (040 §4 consulta pg_policies)
--   * publicación supabase_realtime (023) — en Supabase existe por defecto
--   * DEFAULT PRIVILEGES de Supabase (ALL para anon/authenticated/service_role en
--     cada objeto nuevo de public), para no medir un modelo de privilegios falso.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ===========================================================================
-- Roles de Supabase
-- ===========================================================================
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

-- ===========================================================================
-- auth (igual que Supabase)
-- ===========================================================================
create schema if not exists auth;

create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text,
  raw_user_meta_data jsonb default '{}'::jsonb
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''), '{}')::jsonb;
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon');
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;
grant execute on function auth.role() to anon, authenticated, service_role;

-- ===========================================================================
-- Tablas base (columnas mínimas que las migraciones tocan)
-- ===========================================================================
create table if not exists public.stores (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  slug               text not null unique,
  owner_id           uuid,                          -- 003 lo renombra a merchant_id
  tier               text,
  payment_status     text default 'paid',
  next_payment_date  date,
  is_active          boolean not null default true,
  config             jsonb default '{}'::jsonb
);

create table if not exists public.profiles (
  id         uuid primary key,
  full_name  text,
  email      text,
  role       text not null default 'customer',
  store_id   uuid
);

create table if not exists public.products (
  id       bigint generated always as identity primary key,
  store_id uuid,
  name     text
);

create table if not exists public.settings (
  id       bigint generated always as identity primary key,
  store_id uuid not null,
  key      text,
  value    text
);

-- ===========================================================================
-- Storage mínimo (040 §4 consulta pg_policies sobre storage.objects)
-- ===========================================================================
create schema if not exists storage;

create table if not exists storage.buckets (
  id                 text primary key,
  name               text not null,
  public             boolean not null default false,
  file_size_limit    bigint,
  allowed_mime_types text[]
);

create table if not exists storage.objects (
  id        uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name      text,
  owner     uuid
);

-- ===========================================================================
-- Publicación de Realtime (023). En Supabase existe por defecto.
-- ===========================================================================
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- ===========================================================================
-- Helpers que 040 verifica por catálogo
-- ===========================================================================
create or replace function public.is_platform_role() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('developer', 'superadmin'));
$$;

create or replace function public.protect_profile_insert() returns trigger
language plpgsql security definer as $$
begin
  return new;
end $$;

-- 040 §6 le fija search_path = public, pg_temp (acá nace sin search_path a propósito).
create or replace function public.audit_sensitive_changes() returns trigger
language plpgsql security definer as $$
begin
  return coalesce(new, old);
end $$;

create or replace function public.reserve_folios(p_store_id uuid, p_tipo integer, p_cantidad integer)
returns integer
language sql as $$ select 1 $$;
