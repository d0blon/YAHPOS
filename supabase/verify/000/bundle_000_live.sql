-- bundle_000_live.sql — registra 000_baseline.sql en la DB VIVA (no-op)
--
-- GENERADO por supabase/verify/000/build_bundle_000.mjs — NO editar a mano.
-- Fuente: supabase/migrations/*.sql de la rama, con sha256 por archivo (abajo).
-- Uso: Supabase Dashboard → SQL Editor → pegar TODO el archivo → Run.
--   * Es SQL puro (sin meta-comandos de psql): el editor manda cada sentencia a Postgres.
--   * Cada migración conserva su propio BEGIN/COMMIT, igual que scripts/db-migrate.mjs.
--   * Si una sentencia falla, el editor corta ahí: lo ya commiteado queda aplicado y
--     trackeado, y la verificación final aborta si falta alguna versión.
--
-- Para qué: la DB viva YA tiene las 39 tablas de la línea base, así que 000_baseline.sql es
-- un no-op ahí (todos los `create table if not exists` cortocircuitan; las FKs y unicidades
-- se detectan por catálogo). Este bundle sólo lo *registra* en schema_migrations para que
-- el repo y la DB no divergan y `db-migrate` no intente re-aplicarlo.
--
-- Preflight fail-closed: si falta alguna de las 39 tablas, NO corre (esa DB no es la viva).
-- Requiere autorización del dueño + respaldo confirmado (docs/operacion/DEPLOY.md §7).
--   2372fbf33cc9129005ddd2bb4912a689483da8383a514405611fe7a8532738cd  000_baseline.sql

-- sha256 de las migraciones incluidas:

-- ---------------------------------------------------------------------------
-- Bootstrap del tracking (misma tabla que usa el CLI de Supabase y db-migrate.mjs)
-- ---------------------------------------------------------------------------
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version    text primary key,
  name       text,
  statements text[],
  created_at timestamptz not null default now()
);

do $pre$
declare
  v_missing text;
begin
  select string_agg(t, ', ' order by t) into v_missing
    from unnest(array[
    'cash_movements',
    'terminals',
    'payments',
    'master_catalog_submissions',
    'ai_usage_logs',
    'user_stores',
    'orders',
    'subscriptions',
    'store_supervisor_pin_attempts',
    'subscription_tiers',
    'catalogo_global',
    'store_settings',
    'sii_config',
    'sii_folios',
    'merchants',
    'profiles',
    'settings',
    'shifts',
    'sii_documents',
    'pos_drafts',
    'store_api_keys',
    'branches',
    'products',
    'sii_document_events',
    'sii_logs',
    'admin_finances',
    'cash_sessions',
    'master_catalog_products',
    'order_items',
    'cookie_consents',
    'supplier_product_mappings',
    'pending_inventory_adjustments',
    'inventory',
    'users',
    'stores',
    'sii_certification_cases',
    'categories',
    'security_audit_log',
    'catalogo_global_distribuidores'
    ]) as t
   where to_regclass('public.' || t) is null;
  if v_missing is not null then
    raise exception 'PREFLIGHT: faltan tablas del baseline (%). Esta DB no es la viva: usá bundle_000_fresh.sql.', v_missing;
  end if;
  raise notice 'PREFLIGHT OK: las 39 tablas del baseline ya existen';
end
$pre$;

-- ===========================================================================
-- 000_baseline.sql
-- ===========================================================================

-- 000_baseline.sql — LÍNEA BASE del esquema: lleva una base vacía a la forma de la DB
-- viva (proyecto bddpzqayurvhgpllykku) tal como está hoy, para que 001..051 apliquen
-- encima sin errores y una segunda pasada quede en delta 0. NO es un dump de datos.
--
-- PROVENANCIA (todo lo de abajo está medido, no inventado)
--   Fuente ....... POST /rest/v1/ (OpenAPI de PostgREST, service_role) sobre la DB viva
--   Fetch ........ 2026-12-01  ·  host bddpzqayurvhgpllykku.supabase.co:443
--   sha256 ...... 19c8cfe466407208d72e3e9396106ea690db525dce0e8e31699b5f9f1ce94037
--   Snapshot ..... supabase/verify/000/live-schema.snapshot.json (sin datos ni PII)
--   Generador .... supabase/verify/000/gen_baseline_000.mjs  (no editar a mano: regenerar)
--   Lab .......... supabase/verify/000/run_local.mjs  (PG18 real, doble pasada)
--
-- QUÉ ES Y QUÉ NO
--   * Crea las 39 tablas vivas que 001..051 esperan encontrar (todas `if not exists`),
--     con las columnas, tipos, NOT NULL, defaults y PK que expone el OpenAPI.
--   * Las tablas que sólo crea una migración posterior y que HOY no existen en vivo
--     (legal_documents, legal_archive_events, legal_archive_outbox — 051) quedan FUERA a propósito: 000 tiene que ser no-op en vivo.
--   * NO VERIFICABLE desde el OpenAPI (queda declarado, no adivinado): policies, RLS,
--     triggers, ACL/grants, CHECKs, índices y unicidad distinta de la PK, escala de
--     numeric(p,s), collation, y si los PK enteros son identity/serial.
--     Para esos objetos la fuente de verdad son las migraciones 001..051.
--   * Dos cosas que el OpenAPI no expone se INFIEREN y se crean con guarda de catálogo
--     (no-op si ya existen): unicidades que necesitan 004/017 y las funciones que 039
--     exige por firma y que ningún archivo del repo crea (ver la sección "OBJETOS QUE
--     EL OPENAPI NO EXPONE"). Los cuerpos se infirieron del nombre y del uso: NO están
--     verificados contra la DB viva.
--   * Sin DML: ni un insert/update/delete. Sin drop table/column ni alter type.
--     En la DB viva (donde ya existe todo) la única acción posible es un NOTICE.
--
-- IDEMPOTENCIA
--   create table/index if not exists + DO $$ … pg_constraint … $$ para PK/FK.
--   Re-ejecutarlo sobre el esquema ya construido no cambia nada (el lab lo mide).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;

-- cash_movements: 9 columnas (OpenAPI)
create table if not exists public.cash_movements (
  id                           uuid default extensions.uuid_generate_v4() not null,
  session_id                   uuid,
  type                         varchar(10) not null,
  category                     varchar(50) not null,
  amount                       numeric not null,
  reason                       text,
  cashier_name                 varchar(255) not null,
  created_at                   timestamptz default now(),
  store_id                     uuid,
  constraint cash_movements_pkey primary key (id)
);

-- terminals: 9 columnas (OpenAPI)
create table if not exists public.terminals (
  id                           uuid default extensions.uuid_generate_v4() not null,
  name                         text not null,
  status                       text default 'active',
  last_ip                      text,
  created_at                   timestamptz default timezone('utc'::text, now()) not null,
  store_id                     uuid,
  current_user_id              uuid,
  is_active                    boolean default true,
  description                  text,
  constraint terminals_pkey primary key (id)
);

-- payments: 9 columnas (OpenAPI)
create table if not exists public.payments (
  id                           bigint generated by default as identity not null,
  created_at                   timestamptz default now() not null,
  order_id                     bigint not null,
  amount                       numeric not null,
  method                       text not null,
  status                       text default 'pending' not null,
  transaction_id               text,
  paid_at                      timestamptz,
  store_id                     uuid,
  constraint payments_pkey primary key (id)
);

-- master_catalog_submissions: 11 columnas (OpenAPI)
create table if not exists public.master_catalog_submissions (
  id                           uuid default gen_random_uuid() not null,
  sku                          varchar not null,
  name                         varchar not null,
  brand                        varchar,
  category                     varchar,
  description                  text,
  image_url                    text,
  submitted_by_store_id        uuid,
  status                       varchar default 'pending' not null,
  created_at                   timestamptz default now(),
  reviewed_at                  timestamptz,
  constraint master_catalog_submissions_pkey primary key (id)
);

-- ai_usage_logs: 9 columnas (OpenAPI)
create table if not exists public.ai_usage_logs (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  user_id                      uuid,
  prompt_tokens                integer default 0,
  completion_tokens            integer default 0,
  model_name                   text,
  feature_name                 text,
  cost_usd                     numeric default 0,
  created_at                   timestamptz default now(),
  constraint ai_usage_logs_pkey primary key (id)
);

-- user_stores: 7 columnas (OpenAPI)
create table if not exists public.user_stores (
  id                           uuid default gen_random_uuid() not null,
  user_id                      uuid not null,
  store_id                     uuid not null,
  role                         text default 'customer' not null,
  is_active                    boolean default true,
  created_at                   timestamptz default now(),
  updated_at                   timestamptz default now(),
  constraint user_stores_pkey primary key (id)
);

-- orders: 24 columnas (OpenAPI)
create table if not exists public.orders (
  id                           bigint generated by default as identity not null,
  created_at                   timestamptz default now() not null,
  user_id                      text not null,
  total                        numeric not null,
  discount                     numeric not null,
  status                       text default 'pending' not null,
  address                      text not null,
  payment_method               text not null,
  payment_status               text default 'pending' not null,
  register_id                  integer default 1,
  shipping_type                text default 'pickup',
  shipping_cost                numeric default 0,
  shipping_address_json        jsonb,
  fulfillment_status           text default 'pending',
  tracking_id                  text,
  service_fee                  numeric default 0,
  picker_id                    uuid,
  picker_incentive             numeric default 0,
  branch_id                    uuid,
  store_id                     uuid,
  metadata                     jsonb,
  sii_document_id              uuid,
  sii_status                   text,
  folio                        bigint,
  constraint orders_pkey primary key (id)
);

-- subscriptions: 8 columnas (OpenAPI)
create table if not exists public.subscriptions (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  tier_id                      uuid not null,
  status                       text default 'active',
  current_period_end           timestamptz default (now() + '1 mon'::interval),
  cancel_at_period_end         boolean default false,
  created_at                   timestamptz default now(),
  updated_at                   timestamptz default now(),
  constraint subscriptions_pkey primary key (id)
);

-- store_supervisor_pin_attempts: 7 columnas (OpenAPI)
create table if not exists public.store_supervisor_pin_attempts (
  store_id                     uuid not null,
  user_id                      uuid not null,
  window_started_at            timestamptz default now() not null,
  failed_count                 integer default 0 not null,
  lockout_count                integer default 0 not null,
  locked_until                 timestamptz,
  last_attempt_at              timestamptz default now() not null,
  constraint store_supervisor_pin_attempts_pkey primary key (store_id, user_id)
);

-- subscription_tiers: 13 columnas (OpenAPI)
create table if not exists public.subscription_tiers (
  id                           uuid default gen_random_uuid() not null,
  name                         text not null,
  slug                         text not null,
  price                        numeric not null,
  features                     jsonb not null,
  limit_products               integer,
  limit_users                  integer,
  created_at                   timestamptz default now(),
  updated_at                   timestamptz default now(),
  price_clp                    integer default 0,
  max_terminals                integer default 1,
  has_loyalty                  boolean default false,
  has_ai_assistant             boolean default false,
  constraint subscription_tiers_pkey primary key (id)
);

-- catalogo_global: 9 columnas (OpenAPI)
create table if not exists public.catalogo_global (
  sku                          text not null,
  name                         text not null,
  brand                        text default '',
  volume                       text default '',
  category                     text default 'Abarrotes',
  multipack                    text default '',
  image_url                    text default '',
  created_at                   timestamp default now(),
  updated_at                   timestamp default now(),
  constraint catalogo_global_pkey primary key (sku)
);

-- store_settings: 8 columnas (OpenAPI)
create table if not exists public.store_settings (
  id                           uuid not null,
  store_name                   text,
  tier                         text default 'basico',
  store_logo                   text,
  white_label_enabled          boolean default false,
  accent_color                 text default '#003399',
  created_at                   timestamptz default now() not null,
  site_content                 jsonb,
  constraint store_settings_pkey primary key (id)
);

-- sii_config: 16 columnas (OpenAPI)
create table if not exists public.sii_config (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  rut_emisor                   varchar(12) not null,
  razon_social                 varchar(100) not null,
  giro                         varchar(80),
  direccion                    varchar(60),
  comuna                       varchar(20),
  ciudad                       varchar(20),
  certificado_pfx_encrypted    text,
  certificado_password_encrypted varchar(255),
  environment                  varchar(20) default 'certification',
  certificado_expira           date,
  created_at                   timestamptz default now(),
  fch_resol                    date,
  nro_resol                    integer,
  acteco                       integer,
  constraint sii_config_pkey primary key (id)
);

-- sii_folios: 10 columnas (OpenAPI)
create table if not exists public.sii_folios (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  tipo_dte                     integer not null,
  folio_desde                  integer not null,
  folio_hasta                  integer not null,
  folio_actual                 integer not null,
  caf_xml                      text not null,
  fecha_autorizacion           date,
  activo                       boolean default true,
  created_at                   timestamptz default now(),
  constraint sii_folios_pkey primary key (id)
);

-- merchants: 4 columnas (OpenAPI)
create table if not exists public.merchants (
  id                           uuid default gen_random_uuid() not null,
  user_id                      uuid not null,
  config                       jsonb,
  created_at                   timestamptz default now(),
  constraint merchants_pkey primary key (id)
);

-- profiles: 14 columnas (OpenAPI)
create table if not exists public.profiles (
  id                           uuid not null,
  email                        text,
  first_name                   text,
  last_name                    text,
  phone                        text,
  rut                          text,
  role                         text default 'customer',
  current_area                 text default 'Inactivo',
  loyalty_points               integer default 0,
  created_at                   timestamptz default timezone('utc'::text, now()) not null,
  updated_at                   timestamptz default timezone('utc'::text, now()) not null,
  identity_verified            boolean default false,
  store_id                     uuid,
  is_full_account              boolean default false,
  constraint profiles_pkey primary key (id)
);

-- settings: 4 columnas (OpenAPI)
create table if not exists public.settings (
  key                          text not null,
  value                        text,
  updated_at                   timestamptz default now(),
  store_id                     uuid not null,
  constraint settings_pkey primary key (key, store_id)
);

-- shifts: 10 columnas (OpenAPI)
create table if not exists public.shifts (
  id                           uuid default gen_random_uuid() not null,
  user_id                      text not null,
  register_id                  text not null,
  start_time                   timestamptz default now(),
  end_time                     timestamptz,
  status                       text default 'active',
  opening_cash                 integer default 0,
  closing_cash                 integer default 0,
  total_sales                  integer default 0,
  store_id                     uuid,
  constraint shifts_pkey primary key (id)
);

-- sii_documents: 29 columnas (OpenAPI)
create table if not exists public.sii_documents (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  folio                        integer not null,
  tipo_dte                     integer not null,
  monto_total                  integer not null,
  xml_content                  text not null,
  track_id                     text,
  estado                       text default 'FIRMADO',
  sii_response                 text,
  created_at                   timestamptz default now(),
  updated_at                   timestamptz default now(),
  estado_sii                   varchar(20) default 'PENDIENTE',
  xml_envio                    text,
  metadata                     jsonb,
  storage_path                 text,
  rut_emisor                   varchar(20),
  rut_receptor                 varchar(20),
  razon_social_receptor        varchar(200),
  fecha_emision                date,
  mnt_neto                     integer,
  mnt_exe                      integer,
  mnt_iva                      integer,
  ted_xml                      text,
  ambiente                     varchar(20),
  idempotency_key              text,
  intentos_envio               integer default 0 not null,
  enviado_at                   timestamptz,
  aceptado_at                  timestamptz,
  sii_glosa                    text,
  constraint sii_documents_pkey primary key (id)
);

-- pos_drafts: 7 columnas (OpenAPI)
create table if not exists public.pos_drafts (
  id                           bigint generated by default as identity not null,
  session_id                   uuid default gen_random_uuid() not null,
  user_id                      uuid not null,
  cart_data                    jsonb,
  suspended_orders_data        jsonb,
  updated_at                   timestamptz default now(),
  store_id                     uuid,
  constraint pos_drafts_pkey primary key (id)
);

-- store_api_keys: 8 columnas (OpenAPI)
create table if not exists public.store_api_keys (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  name                         varchar(255) not null,
  key_hash                     varchar(64) not null,
  scopes                       text[] not null,
  created_at                   timestamptz default timezone('utc'::text, now()) not null,
  expires_at                   timestamptz,
  is_active                    boolean default true not null,
  constraint store_api_keys_pkey primary key (id)
);

-- branches: 7 columnas (OpenAPI)
create table if not exists public.branches (
  id                           uuid default extensions.uuid_generate_v4() not null,
  name                         text not null,
  address                      text,
  phone                        text,
  is_active                    boolean default true,
  created_at                   timestamptz default now(),
  store_id                     uuid,
  constraint branches_pkey primary key (id)
);

-- products: 27 columnas (OpenAPI)
create table if not exists public.products (
  id                           bigint generated by default as identity not null,
  created_at                   timestamptz default now() not null,
  name                         text not null,
  description                  text not null,
  price                        numeric not null,
  stock                        integer default 0 not null,
  category                     text not null,
  image                        text,
  unit                         text default 'un',
  barcode                      text,
  scale_plu                    text,
  sold_by_weight               boolean default false,
  price_per_kg                 integer,
  aisle_location               text,
  expiration_date              timestamptz,
  store_id                     uuid,
  slug                         text not null,
  is_exempt                    boolean default false,
  sku                          text,
  nutritional_seals            integer default 0,
  is_realtime_tracked          boolean default false,
  brand                        text default '',
  volume                       text default '',
  supplier_name                text,
  supplier_metadata            jsonb,
  is_active                    boolean default true not null,
  updated_at                   timestamptz default now() not null,
  constraint products_pkey primary key (id)
);

-- sii_document_events: 10 columnas (OpenAPI)
create table if not exists public.sii_document_events (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  document_id                  uuid not null,
  tipo_evento                  text not null,
  estado_anterior              text,
  estado_nuevo                 text,
  track_id                     text,
  origen                       text default 'motor' not null,
  detalle                      jsonb not null,
  created_at                   timestamptz default now() not null,
  constraint sii_document_events_pkey primary key (id)
);

-- sii_logs: 18 columnas (OpenAPI)
create table if not exists public.sii_logs (
  id                           uuid default extensions.uuid_generate_v4() not null,
  store_id                     uuid,
  tipo_dte                     integer,
  folio                        integer,
  event_type                   text not null,
  payload                      jsonb,
  response                     jsonb,
  error                        text,
  created_at                   timestamptz default now(),
  document_id                  uuid,
  operacion                    text,
  endpoint                     text,
  request_resumen              text,
  response_resumen             text,
  resultado                    text,
  http_status                  integer,
  duracion_ms                  integer,
  ambiente                     varchar(20),
  constraint sii_logs_pkey primary key (id)
);

-- admin_finances: 6 columnas (OpenAPI)
create table if not exists public.admin_finances (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid,
  amount                       numeric not null,
  type                         varchar(10),
  description                  text,
  created_at                   timestamptz default now(),
  constraint admin_finances_pkey primary key (id)
);

-- cash_sessions: 17 columnas (OpenAPI)
create table if not exists public.cash_sessions (
  id                           uuid default extensions.uuid_generate_v4() not null,
  terminal_id                  uuid,
  cashier_id                   uuid,
  cashier_name                 text,
  status                       text default 'open',
  opening_amount               integer default 0,
  closing_amount               integer,
  opened_at                    timestamptz default timezone('utc'::text, now()) not null,
  closed_at                    timestamptz,
  notes                        text,
  user_id                      uuid,
  store_id                     uuid,
  total_cash_sales             integer default 0,
  total_card_sales             integer default 0,
  total_transfer_sales         integer default 0,
  total_incomes                integer default 0,
  total_expenses               integer default 0,
  constraint cash_sessions_pkey primary key (id)
);

-- master_catalog_products: 10 columnas (OpenAPI)
create table if not exists public.master_catalog_products (
  id                           uuid default gen_random_uuid() not null,
  sku                          varchar not null,
  name                         varchar not null,
  brand                        varchar,
  category                     varchar,
  description                  text,
  image_url                    text,
  reference_price              numeric,
  created_at                   timestamptz default now(),
  updated_at                   timestamptz default now(),
  constraint master_catalog_products_pkey primary key (id)
);

-- order_items: 7 columnas (OpenAPI)
create table if not exists public.order_items (
  id                           bigint generated by default as identity not null,
  created_at                   timestamptz default now() not null,
  order_id                     bigint not null,
  product_id                   bigint not null,
  quantity                     integer default 1 not null,
  price                        numeric not null,
  store_id                     uuid,
  constraint order_items_pkey primary key (id)
);

-- cookie_consents: 8 columnas (OpenAPI)
create table if not exists public.cookie_consents (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid,
  domain                       text not null,
  consent_version              text not null,
  categories                   jsonb not null,
  accepted_at                  timestamptz default now() not null,
  ip_hash                      text not null,
  user_agent_hash              text not null,
  constraint cookie_consents_pkey primary key (id)
);

-- supplier_product_mappings: 7 columnas (OpenAPI)
create table if not exists public.supplier_product_mappings (
  id                           bigint generated by default as identity not null,
  store_id                     uuid,
  supplier_name                text not null,
  supplier_product_name        text not null,
  mapped_product_id            bigint,
  created_at                   timestamptz default timezone('utc'::text, now()) not null,
  updated_at                   timestamptz default timezone('utc'::text, now()) not null,
  constraint supplier_product_mappings_pkey primary key (id)
);

-- pending_inventory_adjustments: 10 columnas (OpenAPI)
create table if not exists public.pending_inventory_adjustments (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid,
  invoice_url                  text,
  invoice_number               text,
  supplier_name                text,
  status                       text default 'pending' not null,
  items                        jsonb not null,
  created_at                   timestamptz default timezone('utc'::text, now()) not null,
  updated_at                   timestamptz default timezone('utc'::text, now()) not null,
  supplier_metadata            jsonb,
  constraint pending_inventory_adjustments_pkey primary key (id)
);

-- inventory: 7 columnas (OpenAPI)
create table if not exists public.inventory (
  id                           uuid default extensions.uuid_generate_v4() not null,
  product_id                   bigint,
  branch_id                    uuid,
  stock                        integer default 0,
  min_stock                    integer default 5,
  updated_at                   timestamptz default now(),
  store_id                     uuid,
  constraint inventory_pkey primary key (id)
);

-- users: 10 columnas (OpenAPI)
create table if not exists public.users (
  id                           bigint generated by default as identity not null,
  created_at                   timestamptz default now() not null,
  email                        text not null,
  name                         text not null,
  last_name                    text not null,
  phone                        text not null,
  address                      text not null,
  role                         text default 'customer' not null,
  avatar                       text,
  loyalty_points               integer default 0 not null,
  constraint users_pkey primary key (id)
);

-- stores: 24 columnas (OpenAPI)
create table if not exists public.stores (
  id                           uuid default gen_random_uuid() not null,
  name                         text not null,
  slug                         text not null,
  tier                         text default 'basico' not null,
  is_active                    boolean default true not null,
  created_at                   timestamptz default now() not null,
  tier_id                      uuid,
  config                       jsonb,
  next_payment_date            date,
  payment_status               varchar(20) default 'paid',
  merchant_id                  uuid,
  owner_email                  text,
  owner_name                   text,
  contact_phone                text,
  address                      text,
  city                         text,
  payment_months               integer default 1,
  subdomain                    text,
  custom_domain                text,
  commune                      text,
  region                       text,
  is_demo                      boolean default false not null,
  supervisor_pin_hash          text,
  domain_verified              boolean default false not null,
  constraint stores_pkey primary key (id)
);

-- sii_certification_cases: 9 columnas (OpenAPI)
create table if not exists public.sii_certification_cases (
  id                           uuid default gen_random_uuid() not null,
  store_id                     uuid not null,
  case_number                  integer not null,
  status                       text default 'pending',
  xml_sent                     text,
  sii_track_id                 text,
  sii_response                 text,
  created_at                   timestamptz default now(),
  updated_at                   timestamptz default now(),
  constraint sii_certification_cases_pkey primary key (id)
);

-- categories: 7 columnas (OpenAPI)
create table if not exists public.categories (
  id                           uuid default extensions.uuid_generate_v4() not null,
  name                         text not null,
  slug                         text not null,
  description                  text,
  image                        text,
  created_at                   timestamptz default timezone('utc'::text, now()) not null,
  store_id                     uuid,
  constraint categories_pkey primary key (id)
);

-- security_audit_log: 11 columnas (OpenAPI)
create table if not exists public.security_audit_log (
  id                           bigint generated by default as identity not null,
  occurred_at                  timestamptz default now() not null,
  actor                        uuid,
  actor_email                  text,
  table_name                   text not null,
  operation                    text not null,
  record_id                    text,
  store_id                     uuid,
  changed_columns              text[] not null,
  old_values                   jsonb not null,
  new_values                   jsonb not null,
  constraint security_audit_log_pkey primary key (id)
);

-- catalogo_global_distribuidores: 8 columnas (OpenAPI)
create table if not exists public.catalogo_global_distribuidores (
  id                           bigint generated by default as identity not null,
  sku                          text not null,
  distributor_name             text not null,
  city                         text not null,
  commune                      text not null,
  region                       text not null,
  last_seen                    timestamptz default now(),
  distributor_metadata         jsonb,
  constraint catalogo_global_distribuidores_pkey primary key (id)
);

-- ===========================================================================
-- OBJETOS QUE EL OPENAPI NO EXPONE
-- Unicidades inferidas: 004 hace `INSERT … ON CONFLICT (user_id)` sobre merchants y
-- 017 `ON CONFLICT (user_id, store_id)` sobre user_stores; esas migraciones sólo
-- pudieron aplicarse en la DB viva si el índice único existía. La guarda mira la
-- forma (columnas), no el nombre, para no duplicar el índice si allá se llama
-- distinto. En vivo: no-op.
-- ===========================================================================
do $uniq$
declare
  r record;
begin
  for r in
    select * from (values
      ('merchants',   'merchants_user_id_key',        array['user_id']),
      ('user_stores', 'user_stores_user_id_store_id_key', array['user_id','store_id'])
    ) as v(tbl, idx, cols)
  loop
    if to_regclass('public.' || r.tbl) is null then
      raise notice '000: unicidad % omitida (tabla inexistente)', r.idx;
      continue;
    end if;
    if exists (
      select 1 from pg_index i
       where i.indrelid = to_regclass('public.' || r.tbl)
         and i.indisunique
         and (select array_agg(a.attname::text order by a.attname)
                from unnest(i.indkey) k join pg_attribute a
                  on a.attrelid = i.indrelid and a.attnum = k)
             = (select array_agg(c order by c) from unnest(r.cols) c)
    ) then
      continue;  -- ya hay un único con esas columnas: no-op
    end if;
    execute format('create unique index %I on public.%I (%s)', r.idx, r.tbl,
                   (select string_agg(quote_ident(c), ', ') from unnest(r.cols) c));
    raise notice '000: creado índice único % (no existía)', r.idx;
  end loop;
end
$uniq$;

-- ===========================================================================
-- Funciones que ninguna migración del repo crea pero que 039 exige por firma
-- (`revoke`/`alter function` abortan con 42883 si no existen).
--   increment_product_stock(uuid,text,integer) — la llama el código: 
--     src/app/api/admin/inventory/adjustments/[id]/approve/route.ts:61 y
--     src/app/api/v1/bot/inventory/update/route.ts:52 con
--     { p_store_id, p_sku, p_quantity } y espera el nº de filas actualizadas.
--   sync_product_to_global_catalog() / sync_product_distributor_to_global() —
--     sólo aparecen en 039; su cuerpo real NO está versionado: se crean como
--     trigger mínimo (return new) para que la firma exista.
-- Guarda por firma: en vivo (donde ya existen) esto es no-op y el cuerpo real no
-- se toca; si falta, se crea y se avisa con NOTICE.
-- ===========================================================================
do $fns$
begin
  if to_regprocedure('public.increment_product_stock(uuid,text,integer)') is null then
    create function public.increment_product_stock(p_store_id uuid, p_sku text, p_quantity integer)
    returns integer
    language plpgsql
    security definer
    set search_path = public, pg_temp
    as $fn$
    declare
      v_count integer;
    begin
      update public.products
         set stock = coalesce(stock, 0) + p_quantity
       where store_id = p_store_id and sku = p_sku;
      get diagnostics v_count = row_count;
      return v_count;
    end
    $fn$;
    raise notice '000: creada public.increment_product_stock(uuid,text,integer) (no verificable en vivo: no existía)';
  end if;
  -- Helpers legacy que 039 revoca/ajusta por firma y que ningún archivo del repo crea.
  -- En vivo existen (salen en el OpenAPI como RPC): acá sólo se crean si faltan.
  -- Los cuerpos son inferidos del nombre y del uso en policies; NO verificados contra la DB viva.
  if to_regprocedure('public.get_merchant_id()') is null then
    create function public.get_merchant_id() returns uuid
    language sql stable security definer set search_path = public, pg_temp as $fn$
      select id from public.merchants where user_id = auth.uid() limit 1
    $fn$;
    raise notice '000: creada public.get_merchant_id() (cuerpo inferido)';
  end if;
  if to_regprocedure('public.get_current_store_id()') is null then
    create function public.get_current_store_id() returns uuid
    language sql stable security definer set search_path = public, pg_temp as $fn$
      select store_id from public.profiles where id = auth.uid() limit 1
    $fn$;
    raise notice '000: creada public.get_current_store_id() (cuerpo inferido)';
  end if;
  if to_regprocedure('public.current_user_role()') is null then
    create function public.current_user_role() returns text
    language sql stable security definer set search_path = public, pg_temp as $fn$
      select role from public.profiles where id = auth.uid() limit 1
    $fn$;
    raise notice '000: creada public.current_user_role() (cuerpo inferido)';
  end if;
  if to_regprocedure('public.es_admin()') is null then
    create function public.es_admin() returns boolean
    language sql stable security definer set search_path = public, pg_temp as $fn$
      select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'superadmin', 'developer'))
    $fn$;
    raise notice '000: creada public.es_admin() (cuerpo inferido)';
  end if;
  if to_regprocedure('public.sync_product_to_global_catalog()') is null then
    create function public.sync_product_to_global_catalog() returns trigger
    language plpgsql as $fn$ begin return new; end $fn$;
    raise notice '000: creada public.sync_product_to_global_catalog() como trigger mínimo (039 sólo necesita la firma)';
  end if;
  if to_regprocedure('public.sync_product_distributor_to_global()') is null then
    create function public.sync_product_distributor_to_global() returns trigger
    language plpgsql as $fn$ begin return new; end $fn$;
    raise notice '000: creada public.sync_product_distributor_to_global() como trigger mínimo (039 sólo necesita la firma)';
  end if;
end
$fns$;

-- ===========================================================================
-- FKs del esquema vivo (el OpenAPI las marca en la descripción de la columna).
-- Se agregan acá y no inline para no depender del orden de creación; la guarda
-- mira la columna, no el nombre del constraint (en vivo los nombres son otros).
-- Si el destino no existe todavía (lo crea una migración posterior), NOTICE y sigue.
-- ===========================================================================
do $fk$
declare
  r record;
  v_attnum smallint;
begin
  for r in
    select * from (values
      ('cash_movements', 'session_id', 'cash_sessions', 'id'),
      ('cash_movements', 'store_id', 'stores', 'id'),
      ('terminals', 'current_user_id', 'profiles', 'id'),
      ('payments', 'order_id', 'orders', 'id'),
      ('payments', 'store_id', 'stores', 'id'),
      ('master_catalog_submissions', 'submitted_by_store_id', 'stores', 'id'),
      ('ai_usage_logs', 'store_id', 'stores', 'id'),
      ('user_stores', 'store_id', 'stores', 'id'),
      ('orders', 'branch_id', 'branches', 'id'),
      ('orders', 'sii_document_id', 'sii_documents', 'id'),
      ('subscriptions', 'store_id', 'stores', 'id'),
      ('subscriptions', 'tier_id', 'subscription_tiers', 'id'),
      ('store_supervisor_pin_attempts', 'store_id', 'stores', 'id'),
      ('store_settings', 'id', 'stores', 'id'),
      ('sii_config', 'store_id', 'stores', 'id'),
      ('shifts', 'store_id', 'stores', 'id'),
      ('pos_drafts', 'store_id', 'stores', 'id'),
      ('store_api_keys', 'store_id', 'stores', 'id'),
      ('sii_document_events', 'store_id', 'stores', 'id'),
      ('sii_document_events', 'document_id', 'sii_documents', 'id'),
      ('sii_logs', 'store_id', 'stores', 'id'),
      ('sii_logs', 'document_id', 'sii_documents', 'id'),
      ('admin_finances', 'store_id', 'stores', 'id'),
      ('cash_sessions', 'terminal_id', 'terminals', 'id'),
      ('cash_sessions', 'cashier_id', 'profiles', 'id'),
      ('order_items', 'order_id', 'orders', 'id'),
      ('order_items', 'product_id', 'products', 'id'),
      ('cookie_consents', 'store_id', 'stores', 'id'),
      ('supplier_product_mappings', 'store_id', 'stores', 'id'),
      ('supplier_product_mappings', 'mapped_product_id', 'products', 'id'),
      ('pending_inventory_adjustments', 'store_id', 'stores', 'id'),
      ('inventory', 'product_id', 'products', 'id'),
      ('inventory', 'branch_id', 'branches', 'id'),
      ('stores', 'tier_id', 'subscription_tiers', 'id'),
      ('stores', 'merchant_id', 'merchants', 'id')
    ) as v(tbl, col, ref_tbl, ref_col)
  loop
    if to_regclass('public.' || r.tbl) is null or to_regclass('public.' || r.ref_tbl) is null then
      raise notice '000: FK %.% -> %.% omitida (tabla inexistente todavía)', r.tbl, r.col, r.ref_tbl, r.ref_col;
      continue;
    end if;
    select attnum into v_attnum from pg_attribute
     where attrelid = to_regclass('public.' || r.tbl) and attname = r.col and not attisdropped;
    if v_attnum is null then
      raise notice '000: FK %.% -> %.% omitida (columna inexistente)', r.tbl, r.col, r.ref_tbl, r.ref_col;
      continue;
    end if;
    if exists (select 1 from pg_constraint
                where conrelid = to_regclass('public.' || r.tbl)
                  and contype = 'f' and conkey = array[v_attnum]) then
      continue;  -- ya existe: no-op
    end if;
    execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I(%I)',
                   r.tbl, r.tbl || '_' || r.col || '_fkey', r.col, r.ref_tbl, r.ref_col);
  end loop;
end
$fk$;

do $verify$
declare
  v_missing text;
begin
  select string_agg(t, ', ') into v_missing
    from unnest(array[
      'cash_movements',
      'terminals',
      'payments',
      'master_catalog_submissions',
      'ai_usage_logs',
      'user_stores',
      'orders',
      'subscriptions',
      'store_supervisor_pin_attempts',
      'subscription_tiers',
      'catalogo_global',
      'store_settings',
      'sii_config',
      'sii_folios',
      'merchants',
      'profiles',
      'settings',
      'shifts',
      'sii_documents',
      'pos_drafts',
      'store_api_keys',
      'branches',
      'products',
      'sii_document_events',
      'sii_logs',
      'admin_finances',
      'cash_sessions',
      'master_catalog_products',
      'order_items',
      'cookie_consents',
      'supplier_product_mappings',
      'pending_inventory_adjustments',
      'inventory',
      'users',
      'stores',
      'sii_certification_cases',
      'categories',
      'security_audit_log',
      'catalogo_global_distribuidores'
    ]) as t
   where to_regclass('public.' || t) is null;
  if v_missing is not null then
    raise exception '000 POST: faltan tablas del baseline: %', v_missing;
  end if;
  raise notice '000 POST: % tablas del baseline presentes', 39;
end
$verify$;


-- Tracking condicionado: sólo registra si el baseline realmente está completo.
do $track$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '000') then
    raise notice '000 ya estaba trackeada; sin cambios';
    return;
  end if;
  insert into supabase_migrations.schema_migrations (version, name) values ('000', 'baseline');
  raise notice '000 registrada en schema_migrations';
end
$track$;

notify pgrst, 'reload schema';
