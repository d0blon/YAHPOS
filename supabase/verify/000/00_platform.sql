-- 00_platform.sql — PRE del lab de 000: reproduce SÓLO la plataforma Supabase
-- (roles, schemas, auth.*, storage.*, extensiones, publicación y default privileges).
--
-- NO contiene nada del producto: ni una tabla de `public`, ni una policy de negocio.
-- Todo el esquema del producto lo aporta `supabase/migrations/000_baseline.sql`, que es
-- exactamente lo que este lab mide. Si el PRE aportara tablas de producto, el lab mentiría
-- (el baseline podría faltar y el test pasaría igual).
--
-- Lo que sí tiene que estar, porque `supabase db reset` lo da por sentado y las
-- migraciones lo usan sin crearlo:
--   * roles anon / authenticated / service_role (service_role con BYPASSRLS)
--   * extensiones pgcrypto + uuid-ossp + pg_trgm en el schema `extensions`
--   * auth.users (FKs de 001/002/003/004/006/012/017 + trigger de 012)
--   * auth.uid() / auth.jwt() / auth.role() con la semántica de Supabase
--   * storage.buckets / storage.objects / storage.foldername() (038, 039, 040, 044)
--   * publicación supabase_realtime (023)
--   * DEFAULT PRIVILEGES de Supabase: toda tabla/secuencia/función NUEVA de `public`
--     nace con ALL para anon, authenticated **y service_role**. Sin esto el lab miente
--     (050/051 revocan service_role explícitamente por este modelo).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pg_trgm with schema extensions;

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
-- auth (mismo contrato que el schema auth de Supabase)
-- ===========================================================================
create schema if not exists auth;

create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at         timestamptz default now()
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
-- storage (mínimo que consultan/crean 038, 039, 040 y 044)
-- ===========================================================================
create schema if not exists storage;

create table if not exists storage.buckets (
  id                 text primary key,
  name               text not null,
  owner              uuid,
  public             boolean not null default false,
  avif_autodetection boolean not null default false,
  file_size_limit    bigint,
  allowed_mime_types text[],
  created_at         timestamptz default now(),
  updated_at         timestamptz default now()
);

create table if not exists storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text references storage.buckets(id),
  name       text,
  owner      uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  last_accessed_at timestamptz default now(),
  metadata   jsonb
);

create or replace function storage.foldername(name text) returns text[]
language plpgsql immutable as $$
declare
  _parts text[];
begin
  _parts := string_to_array(name, '/');
  return _parts[1:array_length(_parts, 1) - 1];
end
$$;

alter table storage.objects enable row level security;

grant usage on schema storage to anon, authenticated, service_role;

-- ===========================================================================
-- Publicación de Realtime (en Supabase existe por defecto)
-- ===========================================================================
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- ===========================================================================
-- DEFAULT PRIVILEGES de Supabase: los objetos NUEVOS de public nacen con ALL
-- para anon/authenticated/service_role. Se declara como `postgres` (el rol que
-- corre las migraciones en Supabase y en este lab).
-- ===========================================================================
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema storage grant all on tables to anon, authenticated, service_role;

-- La tabla de tracking del runner (scripts/db-migrate.mjs) también existe en Supabase.
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  name    text,
  statements text[],
  created_at timestamptz default now()
);
