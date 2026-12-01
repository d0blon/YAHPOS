-- 00_baseline.sql — esquema VIVO simulado de YAHPOS pre-047 (para el lab de 047).
--
-- No es un dump: reproduce sólo lo que 047 necesita que exista, con la misma
-- semántica que la base real al 2026-11-23:
--   * roles anon / authenticated / service_role (service_role con BYPASSRLS)
--   * auth.uid() / auth.jwt() como en Supabase
--   * public.get_store_id() SECURITY DEFINER con EXECUTE revocado a PUBLIC y anon (039/040)
--   * 23 policies store_isolation_policy FOR ALL USING (store_id = get_store_id())
--     creadas SIN `TO` (= PUBLIC, incluye anon)  → 025/026
--   * admin_total / manager_profile_access / "System can insert logs" de 034 (sin TO)
--   * policies de 038 ya acotadas a authenticated (para probar que 047 no las toca)
--   * FORCE RLS (034) y grants tipo Supabase (anon con ALL sobre public)
--   * 041 aplicada: sii_document_events con policy authenticated + revoke anon

create extension if not exists pgcrypto;

-- ===========================================================================
-- Roles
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

grant usage on schema public to anon, authenticated, service_role;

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

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;

-- ===========================================================================
-- Tablas de tienda (todas con store_id, como en la base real)
-- ===========================================================================
create table public.stores (
  id uuid primary key,
  name text not null,
  slug text not null,
  subdomain text,
  tier text,
  is_active boolean not null default true,
  config jsonb default '{}'::jsonb
);

create table public.profiles (
  id uuid primary key,
  store_id uuid,
  role text not null default 'customer',
  email text
);

create table public.products (
  id bigint generated always as identity primary key,
  store_id uuid not null,
  name text not null,
  price integer not null default 0,
  stock integer not null default 0,
  sku text,
  supplier_metadata jsonb default '{}'::jsonb
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  name text not null,
  slug text not null
);

create table public.settings (id bigint generated always as identity primary key, store_id uuid not null, key text, value text);
create table public.orders (id bigint generated always as identity primary key, store_id uuid not null, total integer default 0);
create table public.order_items (id bigint generated always as identity primary key, store_id uuid not null, product_id bigint, qty integer default 1);
create table public.payments (id bigint generated always as identity primary key, store_id uuid not null, amount integer default 0);
create table public.inventory (id bigint generated always as identity primary key, store_id uuid not null, product_id bigint, stock integer default 0, min_stock integer default 5);
create table public.branches (id bigint generated always as identity primary key, store_id uuid not null, name text);
create table public.cash_sessions (id bigint generated always as identity primary key, store_id uuid not null);
create table public.cash_movements (id bigint generated always as identity primary key, store_id uuid not null);
create table public.shifts (id bigint generated always as identity primary key, store_id uuid not null);
create table public.terminals (id bigint generated always as identity primary key, store_id uuid not null);
create table public.pos_drafts (id bigint generated always as identity primary key, store_id uuid not null, user_id uuid);
create table public.ai_usage_logs (id bigint generated always as identity primary key, store_id uuid not null);
create table public.pending_inventory_adjustments (id bigint generated always as identity primary key, store_id uuid not null);
create table public.supplier_product_mappings (id bigint generated always as identity primary key, store_id uuid not null, supplier_product_name text);
create table public.sii_config (id bigint generated always as identity primary key, store_id uuid not null, rut_emisor text);
create table public.sii_documents (id bigint generated always as identity primary key, store_id uuid not null, folio integer);
create table public.sii_folios (id bigint generated always as identity primary key, store_id uuid not null, tipo_dte integer);
create table public.sii_logs (id bigint generated always as identity primary key, store_id uuid not null, operacion text);
create table public.sii_certification_cases (id bigint generated always as identity primary key, store_id uuid not null);
create table public.store_api_keys (id bigint generated always as identity primary key, store_id uuid not null, key_hash text);
create table public.sii_document_events (id bigint generated always as identity primary key, store_id uuid not null);

-- Grants tipo Supabase (default privileges): anon tiene ALL sobre public.
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

-- FORCE RLS en todas (034) — service_role sigue bypasseando por BYPASSRLS.
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- ===========================================================================
-- Funciones helper (039/040: get_store_id revocada de PUBLIC y anon)
-- ===========================================================================
create or replace function public.get_store_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select store_id from public.profiles where id = auth.uid();
$$;

create or replace function public.is_platform_role() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('developer', 'superadmin'));
$$;

revoke all on function public.get_store_id() from public, anon;
grant execute on function public.get_store_id() to authenticated, service_role;

revoke all on function public.is_platform_role() from public;
grant execute on function public.is_platform_role() to anon, authenticated, service_role;

-- ===========================================================================
-- 23 policies legacy: FOR ALL SIN `TO` → visibles para PUBLIC/anon (025/026)
-- ===========================================================================
do $$
declare t text;
begin
  for t in
    select unnest(array[
      'ai_usage_logs','branches','cash_sessions','categories','inventory','order_items',
      'orders','payments','pending_inventory_adjustments','pos_drafts','products','profiles',
      'settings','shifts','sii_certification_cases','sii_config','sii_documents','sii_folios',
      'sii_logs','store_api_keys','terminals','cash_movements','supplier_product_mappings'
    ])
  loop
    execute format(
      'create policy store_isolation_policy on public.%I for all using (store_id = public.get_store_id())', t);
  end loop;
end $$;

-- 034: tres policies más, también sin `TO`
create policy "admin_total" on public.profiles
  for all
  using (store_id = public.get_store_id() and (auth.jwt() ->> 'role') = 'admin')
  with check (store_id = public.get_store_id() and (auth.jwt() ->> 'role') = 'admin');

create policy "manager_profile_access" on public.profiles
  for all
  using (store_id = public.get_store_id() and (auth.jwt() ->> 'role') = 'manager')
  with check (store_id = public.get_store_id() and (auth.jwt() ->> 'role') = 'manager');

create policy "System can insert logs" on public.sii_logs
  for insert
  with check (store_id = public.get_store_id());

-- ===========================================================================
-- 038: policies ya acotadas a authenticated (047 NO debe tocarlas)
-- ===========================================================================
create policy tenant_select_products on public.products
  for select to authenticated using (store_id = public.get_store_id());
create policy tenant_select_categories on public.categories
  for select to authenticated using (store_id = public.get_store_id());
create policy tenant_select_own_profile on public.profiles
  for select to authenticated
  using (id = auth.uid() and (store_id = public.get_store_id() or store_id is null));
create policy tenant_select_own_store on public.stores
  for select to authenticated
  using (id = public.get_store_id() or public.is_platform_role());
create policy tenant_own_drafts on public.pos_drafts
  for all to authenticated
  using (user_id = auth.uid() and store_id = public.get_store_id())
  with check (user_id = auth.uid() and store_id = public.get_store_id());

-- 041: sii_document_events ya plegada a authenticated + anon revocado
create policy store_isolation_policy on public.sii_document_events
  for all to authenticated
  using (store_id = public.get_store_id())
  with check (store_id = public.get_store_id());
revoke all on public.sii_document_events from anon;
