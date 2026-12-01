-- 00_baseline.sql — PRE autocontenido del lab de 051 (ensayo local, NO es un dump).
--
-- Reproduce SÓLO lo que `051_legal_archive.sql` necesita encontrar en una base
-- Supabase, incluido el modelo de privilegios que hace fallar la versión pre-fix:
--
--   * roles anon / authenticated / service_role (service_role con BYPASSRLS)
--   * schema auth con auth.uid() / auth.jwt() / auth.role() (las RPC usan auth.uid())
--   * pgcrypto en el schema `extensions`, como lo instala Supabase
--   * public.stores con una tienda sembrada (FK de legal_documents/outbox)
--   * storage.buckets / storage.objects (preflight de 051) + la policy
--     `tenant_manage_sii_xml` que 044 §3.3 dejó abierta (051 §8 la retira; §10.9
--     verifica que ya no exista). Acá es un stand-in: en producción usa get_store_id().
--   * DEFAULT PRIVILEGES de Supabase: toda tabla/secuencia/función NUEVA de public
--     nace con ALL para anon, authenticated **y service_role**. Éste es el modelo que
--     rompía 051: revocar sólo a public/anon/authenticated dejaba UPDATE y DELETE en
--     service_role y la post-condición §10.3 abortaba la migración completa.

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
-- public.stores (+ 1 tienda para los RPC y la FK)
-- ===========================================================================
create table if not exists public.stores (
  id      uuid primary key default gen_random_uuid(),
  name    text not null,
  slug    text not null unique,
  tier    text,
  config  jsonb default '{}'::jsonb
);

insert into public.stores (id, name, slug, tier)
values ('11111111-0000-4000-8000-000000000001', 'Lab Austral', 'lab-austral', 'basico')
on conflict (id) do nothing;

-- ===========================================================================
-- Storage (mínimo: lo que 051 toca y verifica)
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

-- 044 §3.3: policy FOR ALL (incluye DELETE) sobre el XML legal. 051 §8 la retira.
create policy "tenant_manage_sii_xml" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii-xml');

-- ===========================================================================
-- Default privileges de Supabase + grants del baseline
-- ===========================================================================
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
