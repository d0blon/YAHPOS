-- 00_baseline.sql — PRE autocontenido del lab de 050 (ensayo local, NO es un dump).
--
-- Reproduce SÓLO lo que `050_cookie_consents.sql` necesita encontrar en una base
-- Supabase, para que `run_local.mjs` corra desde un clon limpio sin depender de un
-- `supabase/verify/<otra>/00_baseline.sql` sin trackear:
--
--   * roles anon / authenticated / service_role (service_role con BYPASSRLS)
--   * schema auth con auth.uid() / auth.jwt() como en Supabase
--   * pgcrypto en el schema `extensions` (así lo instala Supabase; en PG >= 13
--     gen_random_uuid() es del core y se resuelve igual)
--   * public.stores con las columnas que usa el seed del lab (FK de store_id)
--   * DEFAULT PRIVILEGES de Supabase: toda tabla/secuencia/función NUEVA de public
--     nace con ALL para anon, authenticated **y service_role**. Sin esto el lab
--     miente: 050 y 051 revocan `service_role` explícitamente justamente por este
--     modelo (ver 050:168-171 y 051 §9).
--
-- No incluye las 23 policies legacy de 025/026 ni el resto del esquema vivo: 050
-- sólo crea su propia tabla y no lee nada más que `public.stores`.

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
-- public.stores (FK de cookie_consents.store_id)
-- ===========================================================================
create table if not exists public.stores (
  id      uuid primary key default gen_random_uuid(),
  name    text not null,
  slug    text not null unique,
  tier    text,
  config  jsonb default '{}'::jsonb
);

-- ===========================================================================
-- Default privileges de Supabase + grants del baseline
-- ===========================================================================
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
