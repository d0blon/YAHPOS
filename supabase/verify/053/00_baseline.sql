-- 00_baseline.sql — forma VIVA mínima de las 5 tablas que toca 053.
-- Tipos tomados del OpenAPI real de PostgREST (2026-11-28): las columnas de
-- dinero son `numeric` sin escala; las de caja son int32 (por eso 053 no las
-- toca: no pueden tener centavos).
-- No crea roles: eso es a nivel de cluster y lo hace run_local.mjs una vez.

create schema if not exists public;

create table public.products (
  id bigint generated always as identity primary key,
  store_id uuid not null,
  name text,
  price numeric not null,          -- OpenAPI: numeric (sin escala)
  price_per_kg int,                -- OpenAPI: int32 (ya entero)
  stock int default 0
);

create table public.orders (
  id bigint generated always as identity primary key,
  store_id uuid,
  folio bigint,
  total numeric not null,          -- OpenAPI: numeric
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
  price numeric                        -- OpenAPI: numeric
);

create table public.payments (
  id bigint generated always as identity primary key,
  order_id bigint references public.orders(id) on delete cascade,
  amount numeric not null              -- OpenAPI: numeric
);

create table public.cash_movements (
  id bigint generated always as identity primary key,
  store_id uuid,
  type varchar(10),
  amount numeric not null              -- OpenAPI: numeric
);

-- Tablas que 053 NO debe tocar (control negativo): cost_usd es USD.
create table public.ai_usage_logs (
  id bigint generated always as identity primary key,
  cost_usd numeric
);

-- Demostración del motivo por el que 053 NO cambia el tipo.
create table public.demo_escala (
  v_numeric_12_0 numeric(12, 0),
  v_bigint bigint
);
