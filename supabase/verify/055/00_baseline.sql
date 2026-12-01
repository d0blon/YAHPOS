-- 00_baseline.sql — forma VIVA mínima de las 2 tablas que toca 055.
-- Tipos tomados del OpenAPI real de PostgREST (sonda del 2026-11-28):
--   admin_finances.amount                    -> numeric, required (NOT NULL)
--   master_catalog_products.reference_price  -> numeric, nullable
-- Los `id` se simplifican a `bigint identity` (en vivo son uuid): el lab ejercita
-- el dinero y el contrato, no la identidad. No crea roles: eso es a nivel de
-- cluster y lo hace run_local.mjs una vez.

create schema if not exists public;

-- 011_admin_enhancements.sql:13-20
create table public.admin_finances (
  id bigint generated always as identity primary key,
  store_id uuid,
  amount numeric not null,
  type varchar(10) check (type in ('income', 'expense')),
  description text,
  created_at timestamptz default now()
);

-- 024_master_catalog.sql:8-18
create table public.master_catalog_products (
  id bigint generated always as identity primary key,
  sku varchar not null unique,
  name varchar not null,
  brand varchar,
  category varchar,
  description text,
  image_url text,
  reference_price numeric,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Tablas que 055 NO debe tocar: los dos controles negativos del ADR-012.
create table public.ai_usage_logs (           -- USD: admite decimales
  id bigint generated always as identity primary key,
  cost_usd numeric
);
create table public.subscription_tiers (      -- DEPRECADA: sin CHECK a propósito
  id bigint generated always as identity primary key,
  name varchar,
  price numeric,
  price_clp int
);

-- Demostración del motivo por el que 055 NO cambia el tipo: un bigint guarda el
-- centavo REDONDEADO y sin error, así que el CHECK nunca llega a verlo.
create table public.demo_tipo_entero (
  v_bigint bigint
);
