-- 00_baseline.sql — forma VIVA mínima de las tablas que toca la 052 consolidada.
-- Tipos tomados del OpenAPI real de PostgREST + auditoría t_326f3c50 (2026-12-01):
--   * 11 columnas CLP: numeric sin escala (el typmod no se puede ver por PostgREST;
--     los escenarios de typmod se construyen en run_local.mjs sobre esta base).
--   * 4 columnas DTE: integer (int32), como en producción.
--   * Controles negativos: ai_usage_logs.cost_usd (USD) y subscription_tiers.price
--     (deprecada) NO se tocan.
-- No crea roles: la migración no toca RLS, policies ni grants.

create schema if not exists public;

-- ---------------------------------------------------------------------------
-- 11 columnas CLP (numeric sin escala en el vivo)
-- ---------------------------------------------------------------------------
create table public.products (
  id bigint generated always as identity primary key,
  store_id uuid not null,
  name text,
  price numeric not null,
  price_per_kg int,                 -- int32: ADR-011 c.4 no la toca
  stock int default 0
);

create table public.orders (
  id bigint generated always as identity primary key,
  store_id uuid,
  folio bigint,
  total numeric not null,
  discount numeric not null default 0,
  shipping_cost numeric default 0,
  service_fee numeric default 0,
  picker_incentive numeric default 0,
  created_at timestamptz default now()
);

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint references public.orders(id) on delete cascade,
  product_id bigint,
  quantity int default 1,
  price numeric not null
);

create table public.payments (
  id bigint generated always as identity primary key,
  order_id bigint references public.orders(id) on delete cascade,
  amount numeric not null
);

create table public.cash_movements (
  id bigint generated always as identity primary key,
  store_id uuid,
  type varchar(10),
  amount numeric not null
);

create table public.admin_finances (
  id bigint generated always as identity primary key,
  store_id uuid,
  type varchar(20),
  description text,
  amount numeric not null
);

create table public.master_catalog_products (
  id bigint generated always as identity primary key,
  name text,
  reference_price numeric,          -- nullable: 25 NULL en el vivo
  distributor text
);

-- ---------------------------------------------------------------------------
-- 4 columnas DTE (int32 en el vivo; 041 ya aplicada)
-- ---------------------------------------------------------------------------
create table public.sii_documents (
  id bigint generated always as identity primary key,
  folio integer,
  tipo_dte integer,
  monto_total integer not null,
  mnt_neto integer,
  mnt_exe integer,
  mnt_iva integer,
  estado text
);

-- ---------------------------------------------------------------------------
-- Controles negativos: la 052 NO debe tocarlos
-- ---------------------------------------------------------------------------
create table public.ai_usage_logs (
  id bigint generated always as identity primary key,
  cost_usd numeric default 0        -- USD con decimales: debe aceptar 0.5
);

create table public.subscription_tiers (
  id bigint generated always as identity primary key,
  name text,
  price numeric not null,           -- DEPRECADA (ADR-012): sin CHECK
  price_clp int default 0           -- int32, no se toca
);

create table public.cash_sessions (
  id bigint generated always as identity primary key,
  opening_amount int default 0,     -- int32, no se toca
  closing_amount int,
  total_cash_sales int default 0
);

-- ---------------------------------------------------------------------------
-- Tracking de migraciones (el runner inserta la fila; el rollback la borra)
-- ---------------------------------------------------------------------------
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text,
  inserted_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Evidencia H-14: por qué NO se usa un tipo entero ni numeric(p,0)
-- ---------------------------------------------------------------------------
create table public.demo_escala (
  v_numeric_12_0 numeric(12, 0),
  v_bigint bigint
);
