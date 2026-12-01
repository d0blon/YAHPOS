-- bundle_000_fresh.sql — reconstruye el esquema vivo desde CERO (proyecto Supabase vacío)
--
-- GENERADO por supabase/verify/000/build_bundle_000.mjs — NO editar a mano.
-- Fuente: supabase/migrations/*.sql de la rama, con sha256 por archivo (abajo).
-- Uso: Supabase Dashboard → SQL Editor → pegar TODO el archivo → Run.
--   * Es SQL puro (sin meta-comandos de psql): el editor manda cada sentencia a Postgres.
--   * Cada migración conserva su propio BEGIN/COMMIT, igual que scripts/db-migrate.mjs.
--   * Si una sentencia falla, el editor corta ahí: lo ya commiteado queda aplicado y
--     trackeado, y la verificación final aborta si falta alguna versión.
--
-- Preflight fail-closed: si `public` ya tiene tablas, este bundle NO corre (para eso está
-- bundle_000_live.sql o el runner normal). Todo el contenido es aditivo e idempotente.
--   2372fbf33cc9129005ddd2bb4912a689483da8383a514405611fe7a8532738cd  000_baseline.sql
--   10918c9bc67681d222b645b06809354a6d81d1c43e839cc8c8ed46e3c55cd205  001_fix_multitenancy_rls.sql
--   fbc458703adb7b17639c5f1bf1d00d6e36ce1e0eb504b4292f6f571416d2ee80  002_ai_infrastructure.sql
--   fc3ac973a5434e525c7f14165044ddca09ed89db4994c2b9e3bc48f16540a52a  003_hierarchy_and_plans.sql
--   b9f236369e2e1ff4a183769161b10ba2ef6bacdcbc91bf6eb4041c3897bba887  004_create_merchants.sql
--   fb62a3d9ce056dedff44c7736319e2d9cef429b9950e192f3f0a99454a52d1d8  005_rls_toggles.sql
--   870aea48ad5662917b651f001fa87614d31dd31e51785f53039cd5ad3a2b0928  006_consolidate_schema.sql
--   7cda7d5c29ca0aa4962849a4050d69cc89fa16cd77a6e1910e74e8fdf7777f92  007_sii_folio_rpc.sql
--   56589bd834009f1e28e68e64d5c9cc57eda8d2fca5cb52d475ff352645c7270c  008_roles_validation.sql
--   95f4b9ebcad1ec48bb00184ad32ff9f2152c23df378638036d558528ea511444  009_subscriptions.sql
--   27adf3dd63180d03e938e49309502bdc3e467678a0bc9d2d670f213b1026df88  010_roles.sql
--   347087288ff020eb27f677a8d681fb7cf325e446aa842914035313f76b799c4b  011_admin_enhancements.sql
--   6c95d1d7da341781bef2d86333998512519e28cd43288294dcf2b570ab45a158  012_fix_subscription_schema.sql
--   6c6e149f1d634f4fd335a66f2371ad66735e412454e4fc4b8e61f141ba6d0590  013_migrate_tier_names.sql
--   68ab653db16a9d69304211c7c696df28337a5e175de6b1940d7ef70a888724d4  014_populate_subscriptions.sql
--   4c5461c792286fe0e6ab3cc1c4720a59c9b0b95917b022ef633ef09a1f068ec1  015_standardize_saas_tiers.sql
--   7e864f994783c075a4c0640a95e9ac24ad351da760305d11dc6ad44ebf36da83  017_domain_management.sql
--   eff36bfab3e65f06550321e9298df66de381ab3031642eee00383c69db011915  018_domain_agnostic_rpc.sql
--   594532507c159ddc5eb6495c8d2425671a8af0359e2e744733234783effaef08  019_killer_features_v1.sql
--   9831403ab7d04dce8e84a0ad2f2b2faee48502aceead35ccd189429b1c3cd30d  020_consolidate_seals.sql
--   ba47b47f7fa40602fd4382b49ab2eadb20a36f1b7ce2fdb13da2c83857711a4f  021_identity_verification.sql
--   2056afa397bb8a690c1ef9f79ccbf83c0101181461261ec8b1c143763e12e6ba  022_fix_drafts_session_id.sql
--   38b9484807d73a6b8feafe11db451fa4005e5e889b65a8f85ce17b9c94ec3e62  023_enable_realtime_products.sql
--   ea74d87df0cbc74fa3799a114a88c335f42a14f00b3506daf37733adf782ca9b  024_master_catalog.sql
--   e0b1e4f1c809e937f742c84717dc9de554d22642df8df87151a966f0292799bf  025_fix_get_store_id_live_lookup.sql
--   97f5ad4cc10b9d2c07c5df7011e28032552795c8eb9a2c24b20ff87baeea0875  026_security_fix_rls_holes.sql
--   0b74ce57f5105b9ea9e2221ae901ac7288cc4850c48126f7a57d8d96982b9e88  027_sii_config_datos_emision.sql
--   390c3508098280bb4c6404a25ebc3cfe94246d014b022909c4d6ffb7fe8d2a5c  028_orders_sii_link.sql
--   9db4d6d72369d7bad14ae9c37e1dbd2e3763729533a8f4ae61c20330ea0e37b7  029_reserve_folios.sql
--   95f5ee734eb9cbd240b7fd7355e594f57c5074e003055f0da8957356a57534e4  030_sii_documents_folio_unique.sql
--   9deff45666dc682078ea418abcffdad8cbf9abbfa808de6de751841f491a62c5  031_store_delete_and_demo.sql
--   f3739a82fcb4c66fe09a6ee7d8b009df8dc8f864fa122a3064011348d1e06e23  032_sii_db_fixes.sql
--   de3ab949df637217b3ff76d94bb4db00ab761ab8682ec2a0737659ba3c75821e  033_update_sii_config_emisor.sql
--   fb757b7811cbc2eb77c543ffb1ebd3bcaf970c20afe618b06bf134183135354f  034_security_fix_cross_tenant_and_rls.sql
--   32c39a405abb2bb857ed4f6b116effb7183279774a3e202792d8cffc6ae59934  035_audit_triggers.sql
--   9ada639a6c0a06d6b8d4f1e436da9f3a372f8c19bd0ef3a20e67413daac18b57  036_final_security_fixes.sql
--   377ae9716dd7ae028e6828fe14b262b60fa9920fb26df8932a9038b092ef6e0a  037_orders_offline_id_unique.sql
--   b17756d2dc733dcfa5d43ebb89e2e361be3162e7a3ebecc732181a2c87dea40e  038_multi_tenant_hardening.sql
--   150f6eceb3f352d81d62eb7d89f0a57a5c3fce5c6e697e6c07b8ee9825dc1686  039_function_privileges_hardening.sql
--   fe19df1da319a062614caf720f390fcafdd9a5f6a029d58cb8be1da74253fe3d  040_lints_hardening.sql
--   89221bc6a3267d66c8689db781516cb0fccc33d0b59ebb895533e600a3febfcf  041_dte_documents_lifecycle.sql
--   2ae53d7dd9fb229beff2a29c22b5601589ddfa55f071d2518454bc90b1663075  042_stores_domain_verified.sql
--   5cf90342d567e5441f571bef5555543af2a7403b00da24f0c48304b995cc686c  043_rls_role_scoped_policies.sql
--   3732a833d367be9da0a4433aa4d9f7ad4200b35457df9da1651e9ac2ca76bd0b  044_storage_buckets_and_policies.sql
--   77d051fea9f543ac1c56b8ff4fcdc379fcab446e3aee5204cd3dd9b2db4115e3  045_products_soft_delete_and_updated_at.sql
--   c274fa5a317f48bee9d3e798544c4ccfc2318a52c8c311cb6dbfec03bd9fdeed  046_products_search_indexes.sql
--   dd75af7352338d73c4cad5b2ef0c20a598848aa0f51dcf1637c815dc9c0ba126  047_anon_catalog_fail_closed.sql
--   102279e336aba5f8109101a225114897bf5e1bde913133241625893c93066a02  048_stores_supervisor_pin_hash.sql
--   6cacef1679b96cb45c105d526482a53d1cb8f2ae600cd042566ad9fc6b3af352  049_store_supervisor_pin_lockout.sql
--   7a72283e9150bd60dc3376fa9d0d45ad711ff6416b981dc396569ab605fa02a0  050_cookie_consents.sql
--   f4df56b53a0c92ec483427936228b36310f148ce24a290b3bd9d5e637c9eba43  051_legal_archive.sql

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

-- ---------------------------------------------------------------------------
-- Preflight: este bundle es para un proyecto VACÍO.
-- ---------------------------------------------------------------------------
do $pre$
declare
  v_tables integer;
begin
  select count(*) into v_tables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p');
  if v_tables > 0 then
    raise exception 'PREFLIGHT: public ya tiene % tablas. Este bundle es para un proyecto NUEVO; para la DB viva usá bundle_000_live.sql.', v_tables;
  end if;
  raise notice 'PREFLIGHT OK: public vacío';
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

insert into supabase_migrations.schema_migrations (version, name)
values ('000', 'baseline')
on conflict (version) do nothing;


-- ===========================================================================
-- 001_fix_multitenancy_rls.sql
-- ===========================================================================

-- 001_fix_multitenancy_rls.sql
-- Auditoría y Blindaje Multi-tenant YAHPOS!

BEGIN;

-- 1. Función Auxiliar para obtener store_id del JWT
CREATE OR REPLACE FUNCTION auth.get_store_id() 
RETURNS UUID AS $$
  SELECT (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb -> 'user_metadata' ->> 'store_id')::uuid;
$$ LANGUAGE sql STABLE;

-- 2. Estandarización de Columnas (business_id -> store_id)
DO $$ 
BEGIN
    -- sii_documents
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sii_documents' AND column_name = 'business_id') THEN
        ALTER TABLE public.sii_documents RENAME COLUMN business_id TO store_id;
    END IF;
    -- sii_folios
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sii_folios' AND column_name = 'business_id') THEN
        ALTER TABLE public.sii_folios RENAME COLUMN business_id TO store_id;
    END IF;
    -- sii_logs
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sii_logs' AND column_name = 'business_id') THEN
        ALTER TABLE public.sii_logs RENAME COLUMN business_id TO store_id;
    END IF;
END $$;

-- 3. Agregar store_id a tablas faltantes
DO $$
BEGIN
    -- payments
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'payments' AND column_name = 'store_id') THEN
        ALTER TABLE public.payments ADD COLUMN store_id UUID REFERENCES public.stores(id);
    END IF;
    -- shifts
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'shifts' AND column_name = 'store_id') THEN
        ALTER TABLE public.shifts ADD COLUMN store_id UUID REFERENCES public.stores(id);
    END IF;
    -- pos_drafts
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'pos_drafts' AND column_name = 'store_id') THEN
        ALTER TABLE public.pos_drafts ADD COLUMN store_id UUID REFERENCES public.stores(id);
    END IF;
    -- cash_movements
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'cash_movements' AND column_name = 'store_id') THEN
        ALTER TABLE public.cash_movements ADD COLUMN store_id UUID REFERENCES public.stores(id);
    END IF;
END $$;

-- 4. Migración de Datos Existentes (Tienda Principal)
-- Usamos 'c828f16e-4572-4700-97e6-66b6180d6a9d' como ID de la tienda maestra
UPDATE public.products SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.orders SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.order_items SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.payments SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.shifts SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.settings SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.profiles SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.categories SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.terminals SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.cash_sessions SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.pos_drafts SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.branches SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.inventory SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.sii_certification_cases SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.sii_documents SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.sii_folios SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.sii_logs SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;
UPDATE public.sii_config SET store_id = 'c828f16e-4572-4700-97e6-66b6180d6a9d' WHERE store_id IS NULL;

-- 5. Habilitar RLS en todas las tablas
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_certification_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_folios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_config ENABLE ROW LEVEL SECURITY;

-- 6. Crear Politicas Genéricas (Aislamiento por store_id)
-- Nota: Usamos DO para aplicar a múltiples tablas si fuera necesario, pero lo haremos explícito para mayor seguridad.

CREATE POLICY store_isolation_policy ON public.products FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.orders FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.order_items FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.payments FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.shifts FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.settings FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.profiles FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.categories FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.terminals FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.cash_sessions FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.pos_drafts FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.branches FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.inventory FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.sii_certification_cases FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.sii_documents FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.sii_folios FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.sii_logs FOR ALL USING (store_id = auth.get_store_id());
CREATE POLICY store_isolation_policy ON public.sii_config FOR ALL USING (store_id = auth.get_store_id());

-- 7. Blindaje de user_metadata (Evitar suplantación de store_id)
CREATE OR REPLACE FUNCTION public.protect_store_id_in_metadata()
RETURNS TRIGGER AS $$
BEGIN
  IF (TG_OP = 'UPDATE') THEN
    -- Bloquear si el usuario intenta cambiar su propio store_id en metadata
    -- EXCEPCIÓN: Permitir si es service_role (backend/admin)
    IF current_setting('role') <> 'service_role' THEN
      IF (OLD.raw_user_meta_data->>'store_id' IS DISTINCT FROM NEW.raw_user_meta_data->>'store_id') THEN
        RAISE EXCEPTION 'Seguridad: No se permite la modificación manual del store_id.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS tr_protect_store_id ON auth.users;
CREATE TRIGGER tr_protect_store_id
BEFORE UPDATE ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.protect_store_id_in_metadata();

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('001', 'fix_multitenancy_rls')
on conflict (version) do nothing;


-- ===========================================================================
-- 002_ai_infrastructure.sql
-- ===========================================================================

-- 002_ai_infrastructure.sql
-- Infraestructura para control de costos de IA por Tienda

BEGIN;

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id),
    user_id UUID REFERENCES auth.users(id),
    model TEXT NOT NULL,
    prompt_tokens INTEGER DEFAULT 0,
    completion_tokens INTEGER DEFAULT 0,
    cost NUMERIC(10, 5) DEFAULT 0,
    feature TEXT, -- e.g., 'description_gen', 'sales_prediction'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

-- Aplicar la misma política de aislamiento que el resto del sistema
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'ai_usage_logs' AND policyname = 'store_isolation_policy'
    ) THEN
        CREATE POLICY store_isolation_policy ON public.ai_usage_logs 
        FOR ALL USING (store_id = auth.get_store_id());
    END IF;
END $$;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('002', 'ai_infrastructure')
on conflict (version) do nothing;


-- ===========================================================================
-- 003_hierarchy_and_plans.sql
-- ===========================================================================

-- 003_hierarchy_and_plans.sql
-- Implementación de Jerarquía Comerciante -> Tiendas y Planes de Servicio

BEGIN;

-- 1. Crear tabla merchants primero (Topología)
CREATE TABLE IF NOT EXISTS public.merchants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE REFERENCES auth.users(id) NOT NULL,
    config JSONB DEFAULT '{"max_stores": 10, "global_branding": {}}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Función Helper para Merchant ID (Consultando la nueva tabla)
CREATE OR REPLACE FUNCTION auth.get_merchant_id() 
RETURNS UUID AS $$
  SELECT id FROM public.merchants WHERE user_id = auth.uid();
$$ LANGUAGE sql STABLE;

-- 3. Renombrar owner_id a merchant_id
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'owner_id') THEN
        ALTER TABLE public.stores RENAME COLUMN owner_id TO merchant_id;
    END IF;
END $$;

-- 4. Expandir configuración de tienda
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS config JSONB DEFAULT '{"share_inventory": false, "consolidate_reports": false, "max_terminals": 2}'::jsonb;

-- 5. Actualizar RLS de Stores (Aislamiento Nivel 1: Merchant vs Merchant)
-- Eliminamos políticas antiguas si existen (DROP IF EXISTS = re-ejecutable: sin esto
-- la segunda pasada aborta con 42710 policy already exists)
DROP POLICY IF EXISTS "Merchants manage their own stores" ON public.stores;
DROP POLICY IF EXISTS "Public read active stores" ON public.stores;
DROP POLICY IF EXISTS "Developers can manage all stores" ON public.stores;
DROP POLICY IF EXISTS "Developers see all stores" ON public.stores;

-- Nota: La política principal se redefine en 004 después de vincular el merchant_id real.

-- Política para Desarrolladores (Solo Lectura para soporte)
CREATE POLICY "Developers see all stores" ON public.stores
FOR SELECT USING ( (current_setting('request.jwt.claims', true)::jsonb ->> 'role') = 'developer' );

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('003', 'hierarchy_and_plans')
on conflict (version) do nothing;


-- ===========================================================================
-- 004_create_merchants.sql
-- ===========================================================================

-- 004_create_merchants.sql
-- Migración de datos y vinculación de jerarquía

BEGIN;

-- 1. Habilitar RLS en merchants (ya creada en 003)
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their own merchant profile" ON public.merchants;
CREATE POLICY "Users can manage their own merchant profile" ON public.merchants
FOR ALL USING (user_id = auth.uid());

-- 2. Migración de Datos Existentes
-- Insertamos merchants basados en los user_id actuales de las tiendas
INSERT INTO public.merchants (user_id)
SELECT DISTINCT merchant_id FROM public.stores
ON CONFLICT (user_id) DO NOTHING;

-- Actualizamos stores.merchant_id para que use el ID de la tabla merchants (UUID real)
-- en lugar del ID de auth.users
UPDATE public.stores s
SET merchant_id = m.id
FROM public.merchants m
WHERE s.merchant_id = m.user_id;

-- 3. Actualizar stores.merchant_id para referenciar public.merchants(id)
-- Primero eliminamos la referencia antigua si existe
ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS stores_merchant_id_fkey;
ALTER TABLE public.stores DROP CONSTRAINT IF EXISTS fk_merchant;

-- Agregamos la nueva FK
ALTER TABLE public.stores ADD CONSTRAINT fk_merchant FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);

-- 4. Política Definitiva para Stores (Nivel 1)
DROP POLICY IF EXISTS "Merchants manage their own stores" ON public.stores;
CREATE POLICY "Merchants manage their own stores" ON public.stores
FOR ALL USING (merchant_id = auth.get_merchant_id());

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('004', 'create_merchants')
on conflict (version) do nothing;


-- ===========================================================================
-- 005_rls_toggles.sql
-- ===========================================================================

-- 005_rls_toggles.sql
-- Implementación de lógica dinámica para toggles de configuración (Plus/Elite)

BEGIN;

-- 1. Helper para obtener el merchant_id de cualquier tienda (Seguro)
CREATE OR REPLACE FUNCTION public.get_merchant_id_of_store(store_uuid UUID)
RETURNS UUID AS $$
  SELECT merchant_id FROM public.stores WHERE id = store_uuid;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- 2. Actualizar política de Órdenes (Consolidación de Reportes)
DROP POLICY IF EXISTS store_isolation_policy ON public.orders;
CREATE POLICY store_isolation_policy ON public.orders FOR ALL
USING (
    -- Caso base: Acceso a la tienda activa
    store_id = auth.get_store_id()
    OR 
    -- Caso consolidado: El merchant puede ver otras tiendas si el toggle está activo en la tienda actual
    (
        (SELECT (config->>'consolidate_reports')::boolean FROM public.stores WHERE id = auth.get_store_id())
        AND 
        public.get_merchant_id_of_store(store_id) = auth.get_merchant_id()
    )
);

-- 3. Actualizar política de Inventario (Inventario Compartido)
DROP POLICY IF EXISTS store_isolation_policy ON public.inventory;
CREATE POLICY store_isolation_policy ON public.inventory FOR ALL
USING (
    store_id = auth.get_store_id()
    OR 
    (
        (SELECT (config->>'share_inventory')::boolean FROM public.stores WHERE id = auth.get_store_id())
        AND 
        public.get_merchant_id_of_store(store_id) = auth.get_merchant_id()
    )
);

-- 4. Repetir lógica para productos si es necesario compartir catálogo
DROP POLICY IF EXISTS store_isolation_policy ON public.products;
CREATE POLICY store_isolation_policy ON public.products FOR ALL
USING (
    store_id = auth.get_store_id()
    OR 
    (
        (SELECT (config->>'share_inventory')::boolean FROM public.stores WHERE id = auth.get_store_id())
        AND 
        public.get_merchant_id_of_store(store_id) = auth.get_merchant_id()
    )
);

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('005', 'rls_toggles')
on conflict (version) do nothing;


-- ===========================================================================
-- 006_consolidate_schema.sql
-- ===========================================================================

-- 006_consolidate_schema.sql
-- Consolidación de tablas faltantes y unificación de configuraciones

BEGIN;

-- 1. TABLA DE SUCURSALES (Branches)
CREATE TABLE IF NOT EXISTS public.branches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    name TEXT NOT NULL,
    address TEXT,
    phone TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 2. TABLA DE PAGOS (Payments)
CREATE TABLE IF NOT EXISTS public.payments (
    id BIGSERIAL PRIMARY KEY,
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    order_id UUID REFERENCES public.orders(id) NOT NULL,
    amount NUMERIC NOT NULL,
    method TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    transaction_id TEXT,
    paid_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 3. TABLA DE TURNOS (Shifts)
CREATE TABLE IF NOT EXISTS public.shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    user_id UUID REFERENCES auth.users(id) NOT NULL,
    register_id TEXT NOT NULL,
    start_time TIMESTAMP WITH TIME ZONE DEFAULT now(),
    end_time TIMESTAMP WITH TIME ZONE,
    status TEXT DEFAULT 'active',
    opening_cash INTEGER DEFAULT 0,
    closing_cash INTEGER DEFAULT 0,
    total_sales INTEGER DEFAULT 0
);

-- 4. TABLA DE MOVIMIENTOS DE CAJA (Cash Movements)
CREATE TABLE IF NOT EXISTS public.cash_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    session_id UUID REFERENCES public.cash_sessions(id), -- Referencia a cash_sessions(id)
    type VARCHAR NOT NULL,
    category VARCHAR NOT NULL,
    amount NUMERIC NOT NULL,
    reason TEXT,
    cashier_name VARCHAR NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 5. TABLA DE INVENTARIO (Inventory)
CREATE TABLE IF NOT EXISTS public.inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    product_id UUID REFERENCES public.products(id),
    branch_id UUID REFERENCES public.branches(id),
    stock INTEGER DEFAULT 0,
    min_stock INTEGER DEFAULT 5,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 6. TABLAS SII (Servicio de Impuestos Internos)
CREATE TABLE IF NOT EXISTS public.sii_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    rut_emisor VARCHAR NOT NULL,
    razon_social VARCHAR NOT NULL,
    giro VARCHAR,
    direccion VARCHAR,
    comuna VARCHAR,
    ciudad VARCHAR,
    certificado_pfx_encrypted TEXT,
    certificado_password_encrypted VARCHAR,
    environment VARCHAR DEFAULT 'certification',
    certificado_expira DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sii_folios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    tipo_dte INTEGER NOT NULL,
    folio_desde INTEGER NOT NULL,
    folio_hasta INTEGER NOT NULL,
    folio_actual INTEGER NOT NULL,
    caf_xml TEXT NOT NULL,
    fecha_autorizacion DATE,
    activo BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sii_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    folio INTEGER NOT NULL,
    tipo_dte INTEGER NOT NULL,
    monto_total INTEGER NOT NULL,
    xml_content TEXT NOT NULL,
    xml_envio TEXT,
    track_id TEXT,
    estado TEXT DEFAULT 'FIRMADO',
    estado_sii VARCHAR DEFAULT 'PENDIENTE',
    sii_response TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sii_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    tipo_dte INTEGER,
    folio INTEGER,
    event_type TEXT NOT NULL,
    payload JSONB,
    response JSONB,
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sii_certification_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) NOT NULL,
    case_number INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    xml_sent TEXT,
    sii_track_id TEXT,
    sii_response TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 7. UNIFICACIÓN DE CONFIGURACIONES
-- Mover datos de store_settings a stores.config si la tabla existe
DO $$
BEGIN
    -- [infra/t_7eb8ff02] `store_settings` puede existir SIN `store_id`: en el esquema vivo
    -- la PK/FK es `id -> stores.id` y no hay `store_id`. La guarda original sólo miraba
    -- que la tabla existiera y el UPDATE abortaba con 42703 al reconstruir desde cero.
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'store_settings'
                  AND column_name = 'store_id') THEN
        UPDATE public.stores s
        SET config = s.config || jsonb_build_object(
            'store_logo', ss.store_logo,
            'accent_color', ss.accent_color,
            'white_label_enabled', ss.white_label_enabled,
            'site_content', ss.site_content,
            'tier', ss.tier -- Aseguramos que el tier también se mueva
        )
        FROM public.store_settings ss
        WHERE s.id = ss.store_id; -- Corregido join (ss.store_id)
        
        -- Opcional: Eliminar la tabla store_settings después de la migración
        -- DROP TABLE public.store_settings;
    END IF;
END $$;

-- 8. RLS PARA TABLAS CONSOLIDADAS
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_folios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sii_certification_cases ENABLE ROW LEVEL SECURITY;

-- Aplicar política de aislamiento por store_id
DROP POLICY IF EXISTS store_isolation_policy ON public.branches;
CREATE POLICY store_isolation_policy ON public.branches FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.payments;
CREATE POLICY store_isolation_policy ON public.payments FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.shifts;
CREATE POLICY store_isolation_policy ON public.shifts FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.cash_movements;
CREATE POLICY store_isolation_policy ON public.cash_movements FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.inventory;
CREATE POLICY store_isolation_policy ON public.inventory FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_config;
CREATE POLICY store_isolation_policy ON public.sii_config FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_folios;
CREATE POLICY store_isolation_policy ON public.sii_folios FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_documents;
CREATE POLICY store_isolation_policy ON public.sii_documents FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_logs;
CREATE POLICY store_isolation_policy ON public.sii_logs FOR ALL USING (store_id = auth.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_certification_cases;
CREATE POLICY store_isolation_policy ON public.sii_certification_cases FOR ALL USING (store_id = auth.get_store_id());

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('006', 'consolidate_schema')
on conflict (version) do nothing;


-- ===========================================================================
-- 007_sii_folio_rpc.sql
-- ===========================================================================

-- 007_sii_folio_rpc.sql
-- Función atómica para obtener el siguiente folio disponible y marcarlo como usado

CREATE OR REPLACE FUNCTION public.get_next_folio(
    p_store_id UUID,
    p_tipo_dte INTEGER
)
RETURNS TABLE (
    v_id UUID,
    v_folio_actual INTEGER,
    v_folio_hasta INTEGER,
    v_caf_xml TEXT
) AS $$
DECLARE
    r_folio RECORD;
BEGIN
    -- Bloquear la fila para evitar condiciones de carrera (FOR UPDATE)
    SELECT id, folio_actual, folio_hasta, caf_xml
    INTO r_folio
    FROM public.sii_folios
    WHERE store_id = p_store_id 
      AND tipo_dte = p_tipo_dte
      AND activo = true
      AND folio_actual <= folio_hasta
    ORDER BY folio_desde ASC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No hay folios disponibles para el tipo %', p_tipo_dte;
    END IF;

    -- Retornar los datos actuales
    v_id := r_folio.id;
    v_folio_actual := r_folio.folio_actual;
    v_folio_hasta := r_folio.folio_hasta;
    v_caf_xml := r_folio.caf_xml;

    -- Incrementar el folio para la próxima vez
    UPDATE public.sii_folios
    SET folio_actual = folio_actual + 1,
        activo = (CASE WHEN folio_actual + 1 > folio_hasta THEN false ELSE true END)
    WHERE id = r_folio.id;

    RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

insert into supabase_migrations.schema_migrations (version, name)
values ('007', 'sii_folio_rpc')
on conflict (version) do nothing;


-- ===========================================================================
-- 008_roles_validation.sql
-- ===========================================================================

-- 008_roles_validation.sql
-- Refuerza la integridad de los roles en la tabla de perfiles

BEGIN;

-- 1. Eliminar restricciones de roles anteriores si existen
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS check_valid_role;

-- 2. Agregar la nueva restricción con los roles formalizados para YAHPOS!
ALTER TABLE public.profiles 
ADD CONSTRAINT check_valid_role 
CHECK (role IN ('customer', 'employee', 'owner', 'developer', 'admin', 'manager', 'cashier', 'warehouse'));

-- NOTA: Se mantienen manager, cashier y warehouse por compatibilidad con el motor POS actual, 
-- aunque el plan simplificado mencione 'employee'.

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('008', 'roles_validation')
on conflict (version) do nothing;


-- ===========================================================================
-- 009_subscriptions.sql
-- ===========================================================================

-- 009_subscriptions.sql
-- Añadir gestión de pagos y morosidad a las tiendas

ALTER TABLE public.stores 
ADD COLUMN IF NOT EXISTS next_payment_date DATE,
ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'paid' CHECK (payment_status IN ('paid', 'pending', 'overdue'));

-- Actualizar datos existentes para que no estén vacíos
UPDATE public.stores 
SET next_payment_date = CURRENT_DATE + INTERVAL '30 days' 
WHERE next_payment_date IS NULL;

-- Comentario para el log de migraciones
COMMENT ON COLUMN public.stores.next_payment_date IS 'Fecha del próximo cobro de la suscripción';
COMMENT ON COLUMN public.stores.payment_status IS 'Estado de pago del negocio: paid, pending, overdue';

insert into supabase_migrations.schema_migrations (version, name)
values ('009', 'subscriptions')
on conflict (version) do nothing;


-- ===========================================================================
-- 010_roles.sql
-- ===========================================================================

-- 010_roles.sql
-- Asegurar que la tabla profiles acepte el rol 'picker' y otros
ALTER TABLE public.profiles 
DROP CONSTRAINT IF EXISTS check_role;

ALTER TABLE public.profiles 
ADD CONSTRAINT check_role 
CHECK (role IN ('customer', 'employee', 'picker', 'owner', 'developer', 'admin', 'manager', 'cashier', 'warehouse'));

insert into supabase_migrations.schema_migrations (version, name)
values ('010', 'roles')
on conflict (version) do nothing;


-- ===========================================================================
-- 011_admin_enhancements.sql
-- ===========================================================================

-- 011_admin_enhancements.sql
-- Metadata extendida para negocios y tracking financiero del administrador

-- 1. Añadir columnas de metadata a stores
ALTER TABLE public.stores 
ADD COLUMN IF NOT EXISTS owner_email TEXT,
ADD COLUMN IF NOT EXISTS contact_phone TEXT,
ADD COLUMN IF NOT EXISTS address TEXT,
ADD COLUMN IF NOT EXISTS city TEXT,
ADD COLUMN IF NOT EXISTS payment_months INTEGER DEFAULT 1;

-- 2. Crear tabla de finanzas administrativas
CREATE TABLE IF NOT EXISTS public.admin_finances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
    amount NUMERIC NOT NULL,
    type VARCHAR(10) CHECK (type IN ('income', 'expense')),
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Habilitar RLS para admin_finances
ALTER TABLE public.admin_finances ENABLE ROW LEVEL SECURITY;

-- Solo el dueño del sistema (o desarrolladores) pueden ver/editar finanzas
DROP POLICY IF EXISTS "Admins can manage finances" ON public.admin_finances;
CREATE POLICY "Admins can manage finances" ON public.admin_finances
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role IN ('owner', 'developer')
        )
    );

-- 3. Índices para performance
CREATE INDEX IF NOT EXISTS idx_admin_finances_type ON public.admin_finances(type);
CREATE INDEX IF NOT EXISTS idx_stores_owner_email ON public.stores(owner_email);

COMMENT ON TABLE public.admin_finances IS 'Registro de ingresos por suscripciones y gastos de infraestructura del sistema';

insert into supabase_migrations.schema_migrations (version, name)
values ('011', 'admin_enhancements')
on conflict (version) do nothing;


-- ===========================================================================
-- 012_fix_subscription_schema.sql
-- ===========================================================================

-- 012_fix_subscription_schema.sql
-- Sincronización de esquema SaaS: Tablas de Suscripción y Triggers de Perfil

BEGIN;

-- 1. Crear tabla de Tiers (Planes)
CREATE TABLE IF NOT EXISTS public.subscription_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    price_clp NUMERIC NOT NULL DEFAULT 0,
    max_products INTEGER NOT NULL DEFAULT 100,
    max_users INTEGER NOT NULL DEFAULT 2,
    max_terminals INTEGER NOT NULL DEFAULT 1,
    features JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Habilitar RLS para tiers (Lectura pública, Escritura Admin/Developer)
ALTER TABLE public.subscription_tiers ENABLE ROW LEVEL SECURITY;

-- DROP IF EXISTS antes de cada CREATE POLICY: la migración debe poder re-ejecutarse
-- (db reset parcial / reparación de drift) sin abortar con 42710.
DROP POLICY IF EXISTS "Allow public read on subscription tiers" ON public.subscription_tiers;

CREATE POLICY "Allow public read on subscription tiers" 
ON public.subscription_tiers FOR SELECT USING (true);

-- 2. Crear tabla de Suscripciones (Vinculación Store -> Tier)
CREATE TABLE IF NOT EXISTS public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE NOT NULL,
    tier_id UUID REFERENCES public.subscription_tiers(id) NOT NULL,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled', 'trialing')),
    current_period_start TIMESTAMPTZ DEFAULT NOW(),
    current_period_end TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(store_id) -- Una suscripción activa por tienda
);

-- Habilitar RLS para subscriptions
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Stores can see their own subscription" ON public.subscriptions;

CREATE POLICY "Stores can see their own subscription" 
ON public.subscriptions FOR SELECT 
USING (
    EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE profiles.id = auth.uid() AND profiles.store_id = subscriptions.store_id
    )
);

-- 3. Poblado inicial de Tiers (Si no existen)
-- [infra/t_7eb8ff02] `max_products`/`max_users` son del modelo viejo. Cuando la tabla ya
-- existe con la forma viva (000_baseline: `limit_products`/`limit_users`), el INSERT
-- abortaba con 42703 y tumbaba la migración entera. El seed sólo aplica al modelo viejo.
DO $seed012$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'subscription_tiers'
                      AND column_name = 'max_products') THEN
        RAISE NOTICE '012: subscription_tiers ya tiene el modelo nuevo (sin max_products/max_users); seed inicial omitido';
        RETURN;
    END IF;

    INSERT INTO public.subscription_tiers (name, price_clp, max_products, max_users, max_terminals, features)
    VALUES 
    ('Básico', 15000, 500, 2, 1, '["POS Básico", "Reportes Mensuales", "Soporte Email"]'),
    ('plus', 35000, 5000, 10, 3, '["POS Avanzado", "Gestión de Inventario", "Soporte WhatsApp", "SII Integración"]'),
    ('elite', 65000, 999999, 100, 10, '["Multi-tienda", "API Acceso", "Soporte 24/7", "Personalización Branding"]')
    ON CONFLICT (name) DO NOTHING;
END
$seed012$;

-- 4. Trigger de Creación Automática de Perfiles (handle_new_user)
-- Esta función asegura que cada usuario de Auth tenga un registro en profiles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'Nuevo Usuario'),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'role', 'cashier') -- Rol por defecto
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Eliminar trigger si ya existe para evitar errores
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

-- Crear el trigger en la tabla de auth.users (esquema auth)
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. Función de Automatización de Estados de Pago
CREATE OR REPLACE FUNCTION public.check_overdue_subscriptions()
RETURNS VOID AS $$
BEGIN
    -- Marcar como overdue en la tabla stores si la fecha ya pasó
    UPDATE public.stores
    SET payment_status = 'overdue'
    WHERE next_payment_date < CURRENT_DATE
    AND payment_status = 'paid';
    
    -- También actualizar el status en la tabla subscriptions
    UPDATE public.subscriptions
    SET status = 'past_due'
    WHERE current_period_end < NOW()
    AND status = 'active';
END;
$$ LANGUAGE plpgsql;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('012', 'fix_subscription_schema')
on conflict (version) do nothing;


-- ===========================================================================
-- 013_migrate_tier_names.sql
-- ===========================================================================

-- 013_migrate_tier_names.sql
-- Migrar nombres heredados al estándar comercial (plus, elite)

BEGIN;

-- 1. Agregar columna slug si no existe (CRÍTICO para el código)
ALTER TABLE public.subscription_tiers ADD COLUMN IF NOT EXISTS slug TEXT UNIQUE;

-- 2. Actualizar datos en subscription_tiers (según migración 012)
UPDATE public.subscription_tiers SET name = 'plus', slug = 'plus' WHERE name = 'Pro';
UPDATE public.subscription_tiers SET name = 'elite', slug = 'elite' WHERE name = 'Enterprise';
UPDATE public.subscription_tiers SET slug = 'basico' WHERE name = 'Básico';

-- 3. Actualizar tiendas si tienen el texto antiguo
UPDATE public.stores SET tier = 'plus' WHERE tier = 'pro' OR tier = 'Pro';
UPDATE public.stores SET tier = 'elite' WHERE tier = 'enterprise' OR tier = 'Enterprise';

-- 4. Verificación de integridad (Lanza error si quedan nombres inválidos)
--    Vocabulario aceptado: el de esta migración (basico/plus/elite) MÁS el que fija
--    015 (austral/archipielago/patagonia). Sin el segundo conjunto, re-ejecutar 013
--    sobre un esquema ya estandarizado por 015 aborta — y 013 va antes que 015.
--    El mensaje se arma con string_agg: una subconsulta escalar con >1 fila aborta
--    con 21000 ("more than one row returned...") y esconde el diagnóstico real.
DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(DISTINCT slug, ', ' ORDER BY slug) INTO v_bad
    FROM public.subscription_tiers
   WHERE slug NOT IN ('basico', 'plus', 'elite', 'austral', 'archipielago', 'patagonia');

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Tiers inválidos en subscription_tiers: %', v_bad;
  END IF;

  SELECT string_agg(DISTINCT tier, ', ' ORDER BY tier) INTO v_bad
    FROM public.stores
   WHERE tier NOT IN ('basico', 'plus', 'elite', 'austral', 'archipielago', 'patagonia');

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Tiers inválidos en stores: %', v_bad;
  END IF;
END $$;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('013', 'migrate_tier_names')
on conflict (version) do nothing;


-- ===========================================================================
-- 014_populate_subscriptions.sql
-- ===========================================================================

-- 014_populate_subscriptions.sql
-- Poblar tabla subscriptions con datos reales basados en las tiendas existentes.

BEGIN;

-- 1. Insertar suscripciones para tiendas existentes que no tengan una
-- [infra/t_7eb8ff02] `current_period_start` no existe en el esquema vivo (sólo
-- `current_period_end`): el INSERT abortaba con 42703 al reconstruir desde cero.
DO $ins014$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'subscriptions'
                      AND column_name = 'current_period_start') THEN
        RAISE NOTICE '014: subscriptions no tiene current_period_start (esquema vivo); seed de suscripciones omitido';
        RETURN;
    END IF;

    INSERT INTO public.subscriptions (store_id, tier_id, status, current_period_start, current_period_end)
    SELECT 
        s.id as store_id,
        t.id as tier_id,
        CASE 
            WHEN s.payment_status = 'paid' THEN 'active'::VARCHAR(20)
            WHEN s.payment_status = 'overdue' THEN 'past_due'::VARCHAR(20)
            ELSE 'active'::VARCHAR(20)
        END as status,
        COALESCE(s.next_payment_date - INTERVAL '1 month' * s.payment_months, NOW() - INTERVAL '1 month') as current_period_start,
        COALESCE(s.next_payment_date, NOW() + INTERVAL '1 month') as current_period_end
    FROM public.stores s
    LEFT JOIN public.subscriptions sub ON sub.store_id = s.id
    LEFT JOIN public.subscription_tiers t ON t.slug = s.tier
    WHERE sub.id IS NULL
      AND t.id IS NOT NULL;
END
$ins014$;

-- 2. Actualizar tier_id en stores si no tiene (para consistencia)
UPDATE public.stores s
SET tier_id = t.id
FROM public.subscription_tiers t
WHERE s.tier = t.slug
  AND (s.tier_id IS NULL OR s.tier_id != t.id);

-- 3. Verificar integridad (Lanza error si hay tiendas sin suscripción)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.stores s
    LEFT JOIN public.subscriptions sub ON sub.store_id = s.id
    WHERE sub.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Hay tiendas sin suscripción: %', (SELECT COUNT(*) FROM public.stores s LEFT JOIN public.subscriptions sub ON sub.store_id = s.id WHERE sub.id IS NULL);
  END IF;
END $$;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('014', 'populate_subscriptions')
on conflict (version) do nothing;


-- ===========================================================================
-- 015_standardize_saas_tiers.sql
-- ===========================================================================

-- 015_standardize_saas_tiers.sql
-- Actualización de nombres comerciales: Austral, Archipiélago, Patagonia
-- Actualización de precios según UF (Valor base ~45,220 CLP)

BEGIN;

-- 1. Asegurar que la columna slug existe
ALTER TABLE public.subscription_tiers ADD COLUMN IF NOT EXISTS slug TEXT UNIQUE;

-- 2. Limpiar tiers existentes y poblar con los nuevos estándares
-- Usamos DELETE para asegurar una base limpia, pero cuidando las referencias
DO $$
BEGIN
    -- Actualizar registros existentes para que no se rompan las FKs temporalmente
    UPDATE public.subscription_tiers SET slug = 'austral' WHERE slug = 'basico' OR name = 'Básico';
    UPDATE public.subscription_tiers SET slug = 'archipielago' WHERE slug = 'plus' OR name = 'Pro';
    UPDATE public.subscription_tiers SET slug = 'patagonia' WHERE slug = 'elite' OR name = 'Enterprise';
END $$;

-- 3. Actualizar nombres, slugs y precios
-- Plan Austral (1 UF)
UPDATE public.subscription_tiers 
SET name = 'Austral', 
    slug = 'austral', 
    price_clp = 45220,
    features = '["Boletas Ilimitadas", "Control de Inventario", "Club de Puntos", "Soporte Local"]'::jsonb
WHERE slug = 'austral';

-- Plan Archipiélago (1.5 UF)
UPDATE public.subscription_tiers 
SET name = 'Archipiélago', 
    slug = 'archipielago', 
    price_clp = 67830,
    features = '["Todo lo de Austral", "Tienda Online (E-commerce)", "Facturación Electrónica", "Gestión de Pedidos"]'::jsonb
WHERE slug = 'archipielago';

-- Plan Patagonia (2.5 UF)
UPDATE public.subscription_tiers 
SET name = 'Patagonia', 
    slug = 'patagonia', 
    price_clp = 113050,
    features = '["Todo lo de Archipiélago", "Multi-sucursal", "Guías de Despacho", "API Pública", "Soporte 24/7"]'::jsonb
WHERE slug = 'patagonia';

-- 4. Si no existían (por si acaso), los insertamos
-- [infra/t_7eb8ff02] En el esquema vivo `subscription_tiers.price` es NOT NULL **sin**
-- default: el INSERT abortaba con 23502 al reconstruir desde cero (y tumbaba 015 entera).
-- Sobre el modelo viejo (price nullable/con default) el seed sigue intacto; sobre la forma
-- viva se omite, porque los tiers ya existen y las filas no son parte del esquema.
DO $seed015$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'subscription_tiers'
                  AND column_name = 'price' AND is_nullable = 'NO' AND column_default IS NULL) THEN
        RAISE NOTICE '015: subscription_tiers.price es NOT NULL sin default (esquema vivo); seed de tiers omitido';
    END IF;
END
$seed015$;

INSERT INTO public.subscription_tiers (name, slug, price_clp, features)
SELECT 'Austral', 'austral', 45220, '["Boletas Ilimitadas", "Control de Inventario", "Club de Puntos", "Soporte Local"]'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.subscription_tiers WHERE slug = 'austral')
  AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'subscription_tiers'
                     AND column_name = 'price' AND is_nullable = 'NO' AND column_default IS NULL);

INSERT INTO public.subscription_tiers (name, slug, price_clp, features)
SELECT 'Archipiélago', 'archipielago', 67830, '["Todo lo de Austral", "Tienda Online (E-commerce)", "Facturación Electrónica", "Gestión de Pedidos"]'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.subscription_tiers WHERE slug = 'archipielago')
  AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'subscription_tiers'
                     AND column_name = 'price' AND is_nullable = 'NO' AND column_default IS NULL);

INSERT INTO public.subscription_tiers (name, slug, price_clp, features)
SELECT 'Patagonia', 'patagonia', 113050, '["Todo lo de Archipiélago", "Multi-sucursal", "Guías de Despacho", "API Pública", "Soporte 24/7"]'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.subscription_tiers WHERE slug = 'patagonia')
  AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'subscription_tiers'
                     AND column_name = 'price' AND is_nullable = 'NO' AND column_default IS NULL);

-- 5. Actualizar la tabla stores para usar los nuevos slugs
UPDATE public.stores SET tier = 'austral' WHERE tier = 'basico' OR tier = 'basic';
UPDATE public.stores SET tier = 'archipielago' WHERE tier = 'plus' OR tier = 'pro';
UPDATE public.stores SET tier = 'patagonia' WHERE tier = 'elite';

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('015', 'standardize_saas_tiers')
on conflict (version) do nothing;


-- ===========================================================================
-- 017_domain_management.sql
-- ===========================================================================

-- 017_domain_management.sql
-- Migración para soporte multi-tenant basado en dominios y gestión de membresías multi-tienda.

-- 1. Agregar columnas de dominio a la tabla stores
ALTER TABLE public.stores 
ADD COLUMN IF NOT EXISTS subdomain TEXT UNIQUE,
ADD COLUMN IF NOT EXISTS custom_domain TEXT UNIQUE;

-- 2. Poblar subdomain inicial basado en el slug (solo si está vacío)
UPDATE public.stores 
SET subdomain = slug 
WHERE subdomain IS NULL;

-- 3. Crear tabla user_stores para membresías multi-tienda
CREATE TABLE IF NOT EXISTS public.user_stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'customer',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id, store_id)
);

-- 4. Habilitar RLS en user_stores
ALTER TABLE public.user_stores ENABLE ROW LEVEL SECURITY;

-- 5. Políticas RLS para user_stores
-- DROP IF EXISTS antes de cada CREATE POLICY: re-ejecutar la migración no debe
-- abortar con 42710 policy already exists.
DROP POLICY IF EXISTS "Users can view their own store memberships" ON public.user_stores;
DROP POLICY IF EXISTS "Admins can view all memberships in their store" ON public.user_stores;

CREATE POLICY "Users can view their own store memberships" 
ON public.user_stores FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all memberships in their store" 
ON public.user_stores FOR SELECT 
USING (
    EXISTS (
        SELECT 1 FROM public.user_stores 
        WHERE user_id = auth.uid() 
        AND store_id = public.user_stores.store_id 
        AND role IN ('admin', 'owner', 'developer')
    )
);

-- 6. Migrar datos existentes de profiles a user_stores (solo una vez)
INSERT INTO public.user_stores (user_id, store_id, role)
SELECT id, store_id, COALESCE(role, 'customer')
FROM public.profiles
WHERE store_id IS NOT NULL
ON CONFLICT (user_id, store_id) DO NOTHING;

-- 7. Función para resolver tienda por dominio
CREATE OR REPLACE FUNCTION get_store_by_domain(p_host TEXT)
RETURNS TABLE (
    id UUID,
    name TEXT,
    slug TEXT,
    tier TEXT,
    subdomain TEXT,
    custom_domain TEXT,
    is_active BOOLEAN,
    config JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.id, s.name, s.slug, s.tier, s.subdomain, s.custom_domain, s.is_active, s.config
    FROM public.stores s
    WHERE 
        s.is_active = true AND (
            s.custom_domain = p_host OR 
            s.subdomain || '.yahpos.com' = p_host OR
            s.subdomain || '.localhost:3000' = p_host -- Para desarrollo local
        )
    LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. Comentarios
COMMENT ON COLUMN public.stores.subdomain IS 'Subdominio asignado (ej: pepito para pepito.yahpos.com)';
COMMENT ON COLUMN public.stores.custom_domain IS 'Dominio propio configurado (ej: tienda.cl)';

insert into supabase_migrations.schema_migrations (version, name)
values ('017', 'domain_management')
on conflict (version) do nothing;


-- ===========================================================================
-- 018_domain_agnostic_rpc.sql
-- ===========================================================================

-- 018_domain_agnostic_rpc.sql
-- Hace que get_store_by_domain sea agnóstica al dominio real.
-- Soporta .cl, .com, .localhost, cualquier TLD.

DROP FUNCTION IF EXISTS get_store_by_domain(TEXT);

CREATE FUNCTION get_store_by_domain(p_host TEXT)
RETURNS TABLE (
    id UUID,
    name TEXT,
    slug TEXT,
    tier TEXT,
    subdomain TEXT,
    custom_domain TEXT,
    is_active BOOLEAN,
    config JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.id, s.name, s.slug, s.tier, s.subdomain, s.custom_domain, s.is_active, s.config
    FROM public.stores s
    WHERE 
        s.is_active = true AND (
            s.custom_domain = p_host OR
            p_host LIKE s.subdomain || '.%'
        )
    LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

insert into supabase_migrations.schema_migrations (version, name)
values ('018', 'domain_agnostic_rpc')
on conflict (version) do nothing;


-- ===========================================================================
-- 019_killer_features_v1.sql
-- ===========================================================================

-- 019_killer_features_v1.sql
-- Fase 1: Índice para búsqueda rápida de SKU/Barcode
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode);

-- Fase 2: Sellos nutricionales
ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS nutritional_seals INTEGER DEFAULT 0;
COMMENT ON COLUMN public.products.nutritional_seals IS 'Cantidad de sellos de advertencia (0-4)';

-- Fase 3: Real-time Stock tracking flag
ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS is_realtime_tracked BOOLEAN DEFAULT false;

insert into supabase_migrations.schema_migrations (version, name)
values ('019', 'killer_features_v1')
on conflict (version) do nothing;


-- ===========================================================================
-- 020_consolidate_seals.sql
-- ===========================================================================

-- 020_consolidate_seals.sql
-- Migración para consolidar sellos nutricionales y eliminar redundancia

-- 1. Migrar datos de sellos_count a nutritional_seals si este último está en 0
-- [infra/t_7eb8ff02] `sellos_count` no existe en el esquema vivo (020 la dropea, pero en la
-- DB viva nunca existió): el UPDATE abortaba con 42703 al reconstruir desde cero.
DO $seals$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'sellos_count') THEN
        RAISE NOTICE '020: products.sellos_count no existe (esquema vivo); no hay nada que consolidar';
        RETURN;
    END IF;

    UPDATE public.products 
    SET nutritional_seals = sellos_count 
    WHERE (nutritional_seals IS NULL OR nutritional_seals = 0) 
    AND (sellos_count IS NOT NULL AND sellos_count > 0);
END
$seals$;

-- 2. Eliminar la columna redundante sellos_count
ALTER TABLE public.products 
DROP COLUMN IF EXISTS sellos_count;

-- 3. Asegurar que los índices para SKU y Barcode existan (por si acaso no se corrió la 019 correctamente)
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode);

-- 4. Actualizar comentario para mayor claridad
COMMENT ON COLUMN public.products.nutritional_seals IS 'Cantidad de sellos de advertencia (0-4). Reemplaza a sellos_count.';

insert into supabase_migrations.schema_migrations (version, name)
values ('020', 'consolidate_seals')
on conflict (version) do nothing;


-- ===========================================================================
-- 021_identity_verification.sql
-- ===========================================================================

-- ======================================================================
-- 021: Identity Verification + Store ID Fix
-- Agrega columnas para verificación de identidad y cuenta completa
-- ======================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_full_account boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS identity_verified boolean DEFAULT false;

-- Marcar cuentas web existentes como full_account
-- (las que tienen email y no fueron creadas desde POS)
UPDATE public.profiles
SET is_full_account = true
WHERE email IS NOT NULL AND email != ''
  AND (is_full_account IS NULL OR is_full_account = false);

insert into supabase_migrations.schema_migrations (version, name)
values ('021', 'identity_verification')
on conflict (version) do nothing;


-- ===========================================================================
-- 022_fix_drafts_session_id.sql
-- ===========================================================================

-- ======================================================================
-- 022: Fix pos_drafts.session_id type (BIGINT → UUID)
-- El código siempre ha pasado cashSession.id (UUID), pero la columna
-- estaba definida como BIGINT, causando error 22P02.
-- ======================================================================

-- Eliminar constraint previo antes de cambiar tipo
ALTER TABLE public.pos_drafts DROP CONSTRAINT IF EXISTS pos_drafts_session_id_user_id_key;

-- Eliminar datos previos (los inserts siempre fallaban, no hay datos válidos)
DELETE FROM public.pos_drafts;

-- Cambiar tipo de BIGINT a UUID
ALTER TABLE public.pos_drafts
  ALTER COLUMN session_id TYPE UUID USING gen_random_uuid(),
  ALTER COLUMN session_id SET DEFAULT gen_random_uuid();

-- Recrear unique constraint con el nuevo tipo
ALTER TABLE public.pos_drafts
  ADD CONSTRAINT pos_drafts_session_id_user_id_key UNIQUE (session_id, user_id);

insert into supabase_migrations.schema_migrations (version, name)
values ('022', 'fix_drafts_session_id')
on conflict (version) do nothing;


-- ===========================================================================
-- 023_enable_realtime_products.sql
-- ===========================================================================

-- ======================================================================
-- 023: Habilitar Supabase Realtime para la tabla products
-- El componente RealTimeStockBadge.tsx ya suscribe a postgres_changes
-- sobre 'products', pero la tabla nunca fue añadida a la publicación
-- supabase_realtime, por lo que las suscripciones no reciben eventos
-- en producción.
--
-- Idempotente: `ALTER PUBLICATION ... ADD TABLE` aborta con 42710
-- ("relation products is already member of publication") en la segunda
-- pasada, así que se consulta pg_publication_tables antes de añadir.
--   * publicación ausente (entorno sin Supabase Realtime): WARNING y skip.
--     No hay realtime que configurar y no se aborta un replay/`db reset`.
--   * tabla ya miembro (o publicación FOR ALL TABLES): no-op.
-- ======================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise warning '023: no existe la publicación supabase_realtime; se omite ADD TABLE public.products';
    return;
  end if;

  if exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'products'
  ) then
    raise notice '023: public.products ya es miembro de supabase_realtime; sin cambios';
    return;
  end if;

  alter publication supabase_realtime add table public.products;
  raise notice '023: public.products añadida a supabase_realtime';
end $$;

insert into supabase_migrations.schema_migrations (version, name)
values ('023', 'enable_realtime_products')
on conflict (version) do nothing;


-- ===========================================================================
-- 024_master_catalog.sql
-- ===========================================================================

-- ======================================================================
-- 024: Catálogo Maestro YAHPOS! Compartido (cross-tenant, intencional)
-- Tabla global de productos conocidos por SKU, propiedad del Product Owner.
-- Las tiendas individuales SOLO leen (para autocompletar); la escritura al
-- catálogo maestro pasa siempre por la cola de revisión (tabla de abajo).
-- ======================================================================

CREATE TABLE IF NOT EXISTS public.master_catalog_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku VARCHAR NOT NULL UNIQUE, -- código de barra real (EAN-13)
    name VARCHAR NOT NULL,
    brand VARCHAR,
    category VARCHAR,
    description TEXT,
    image_url TEXT, -- ruta relativa self-hosted, ej. /data/images/7804454001506.webp
    reference_price NUMERIC, -- precio distribuidor, solo informativo, no se autofillea al store
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_master_catalog_sku ON public.master_catalog_products(sku);

-- Cola de productos nuevos aportados por tiendas, pendientes de revisión del Product Owner
CREATE TABLE IF NOT EXISTS public.master_catalog_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku VARCHAR NOT NULL,
    name VARCHAR NOT NULL,
    brand VARCHAR,
    category VARCHAR,
    description TEXT,
    image_url TEXT,
    submitted_by_store_id UUID REFERENCES public.stores(id),
    status VARCHAR NOT NULL DEFAULT 'pending', -- pending | approved | rejected
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    reviewed_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX IF NOT EXISTS idx_master_catalog_submissions_status ON public.master_catalog_submissions(status);

-- Lectura del catálogo maestro: cualquier usuario autenticado puede leer (autocompletado)
ALTER TABLE public.master_catalog_products ENABLE ROW LEVEL SECURITY;
-- DROP IF EXISTS: re-ejecutar 024 no debe abortar con 42710.
DROP POLICY IF EXISTS master_catalog_read_all ON public.master_catalog_products;
CREATE POLICY master_catalog_read_all ON public.master_catalog_products
  FOR SELECT USING (auth.role() = 'authenticated');

-- Escritura al catálogo maestro: SOLO vía service role (admin client en el endpoint de
-- aprobación), igual que el patrón ya usado en pending_inventory_adjustments/approve.
-- No se crea policy de INSERT/UPDATE para 'authenticated' — bypass exclusivo por admin client.

-- Submissions: cada tienda solo puede insertar/ver las suyas; el Product Owner (rol
-- 'developer') las revisa vía admin client en el endpoint de developer panel.
ALTER TABLE public.master_catalog_submissions ENABLE ROW LEVEL SECURITY;

insert into supabase_migrations.schema_migrations (version, name)
values ('024', 'master_catalog')
on conflict (version) do nothing;


-- ===========================================================================
-- 025_fix_get_store_id_live_lookup.sql
-- ===========================================================================

-- 025_fix_get_store_id_live_lookup.sql (v2)
-- v1 fallo: permission denied for schema auth (no se puede escribir en auth.* desde
-- Supabase Studio SQL Editor, solo supabase_auth_admin puede).
-- Fix: crear la función en public en vez de auth, y reapuntar las 21 policies que
-- dependian de auth.get_store_id() (verificado contra pg_policies real, no contra
-- el historial de migraciones que tenia versiones desactualizadas/inconsistentes).

BEGIN;

CREATE OR REPLACE FUNCTION public.get_store_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT store_id FROM public.profiles WHERE id = auth.uid();
$$;

DROP POLICY IF EXISTS store_isolation_policy ON public.ai_usage_logs;
CREATE POLICY store_isolation_policy ON public.ai_usage_logs FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.branches;
CREATE POLICY store_isolation_policy ON public.branches FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.cash_sessions;
CREATE POLICY store_isolation_policy ON public.cash_sessions FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.categories;
CREATE POLICY store_isolation_policy ON public.categories FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.inventory;
CREATE POLICY store_isolation_policy ON public.inventory FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.order_items;
CREATE POLICY store_isolation_policy ON public.order_items FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.orders;
CREATE POLICY store_isolation_policy ON public.orders FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.payments;
CREATE POLICY store_isolation_policy ON public.payments FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.pending_inventory_adjustments;
CREATE POLICY store_isolation_policy ON public.pending_inventory_adjustments FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.pos_drafts;
CREATE POLICY store_isolation_policy ON public.pos_drafts FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.products;
CREATE POLICY store_isolation_policy ON public.products FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.profiles;
CREATE POLICY store_isolation_policy ON public.profiles FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.settings;
CREATE POLICY store_isolation_policy ON public.settings FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.shifts;
CREATE POLICY store_isolation_policy ON public.shifts FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_certification_cases;
CREATE POLICY store_isolation_policy ON public.sii_certification_cases FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_config;
CREATE POLICY store_isolation_policy ON public.sii_config FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_documents;
CREATE POLICY store_isolation_policy ON public.sii_documents FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_folios;
CREATE POLICY store_isolation_policy ON public.sii_folios FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.sii_logs;
CREATE POLICY store_isolation_policy ON public.sii_logs FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.store_api_keys;
CREATE POLICY store_isolation_policy ON public.store_api_keys FOR ALL USING (store_id = public.get_store_id());

DROP POLICY IF EXISTS store_isolation_policy ON public.terminals;
CREATE POLICY store_isolation_policy ON public.terminals FOR ALL USING (store_id = public.get_store_id());

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('025', 'fix_get_store_id_live_lookup')
on conflict (version) do nothing;


-- ===========================================================================
-- 026_security_fix_rls_holes.sql
-- ===========================================================================

-- 026_security_fix_rls_holes.sql
-- Cierra agujeros reales de RLS encontrados en auditoría completa (2026-08-12).
-- Ver TASK_HANDOFF.md para el detalle de cada hallazgo.

BEGIN;

-- ============================================================
-- 1. profiles: bloquear auto-escalada de role/store_id
-- ============================================================
-- Las policies de "propio perfil" (perfil_propio, self_access) permiten editar
-- CUALQUIER columna sin restricción, incluidas role y store_id -- confirmado explotable
-- con prueba real. Un trigger BEFORE UPDATE bloquea esas dos columnas específicas para
-- cualquier rol que no sea service_role, sin afectar la edición legítima de
-- nombre/telefono/rut/etc por el propio usuario.
CREATE OR REPLACE FUNCTION public.protect_profile_role_and_store_id()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('role') <> 'service_role' THEN
    IF (OLD.role IS DISTINCT FROM NEW.role) OR (OLD.store_id IS DISTINCT FROM NEW.store_id) THEN
      RAISE EXCEPTION 'Seguridad: no se permite modificar role/store_id directamente. Use una acción de servidor autorizada.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS tr_protect_profile_role_store_id ON public.profiles;
CREATE TRIGGER tr_protect_profile_role_store_id
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role_and_store_id();

-- ============================================================
-- 2. stores: sacar el "cualquiera puede editar/borrar cualquier tienda"
-- ============================================================
-- auth.get_merchant_id() (migración 003) NUNCA se aplicó de verdad a esta DB (mismo
-- permission wall del schema auth que ya vimos con get_store_id) -- se verificó con
-- pg_proc que no existe en ningún schema. La tabla merchants sí existe. Creamos el
-- equivalente en public, mismo patrón que public.get_store_id().
CREATE OR REPLACE FUNCTION public.get_merchant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT id FROM public.merchants WHERE user_id = auth.uid();
$$;

DROP POLICY IF EXISTS "Allow all for authenticated" ON public.stores;

-- [infra/t_7eb8ff02] drops previos: sin ellos la doble pasada aborta con 42710.
DROP POLICY IF EXISTS "Merchants manage own stores - insert" ON public.stores;
CREATE POLICY "Merchants manage own stores - insert" ON public.stores
FOR INSERT WITH CHECK (merchant_id = public.get_merchant_id());

DROP POLICY IF EXISTS "Merchants manage own stores - update" ON public.stores;
CREATE POLICY "Merchants manage own stores - update" ON public.stores
FOR UPDATE USING (merchant_id = public.get_merchant_id());

-- Las policies de SELECT público existentes (Allow public read access for stores,
-- Allow select for everyone) quedan intactas -- son necesarias para el storefront público.

-- ============================================================
-- 3. merchants: restaurar el scope "own" que decía la policy pero no cumplía
-- ============================================================
DROP POLICY IF EXISTS "Users can manage their own merchant profile" ON public.merchants;
CREATE POLICY "Users can manage their own merchant profile" ON public.merchants
FOR ALL USING (user_id = auth.uid());

-- ============================================================
-- 4. admin_finances: acceso total sin restricción -> bloqueado completo
-- ============================================================
-- Tabla interna de YAHPOS! (finanzas de la plataforma, no de un tenant). Todo el acceso
-- legítimo pasa por Server Actions con createAdminClient() (ver Parte 2 de este handoff)
-- -- no necesita ninguna policy para authenticated/anon, service_role bypassea RLS igual.
DROP POLICY IF EXISTS "Admins can manage finances" ON public.admin_finances;

-- ============================================================
-- 5. cash_movements: acceso total sin restricción -> scope por tienda
-- ============================================================
DROP POLICY IF EXISTS "Permitir todo a cash_movements" ON public.cash_movements;
-- [infra/t_7eb8ff02] 001 ya crea store_isolation_policy en cash_movements: sin este drop
-- la migración aborta con 42710 (y con ella 039/040/047 en cascada).
DROP POLICY IF EXISTS store_isolation_policy ON public.cash_movements;
CREATE POLICY store_isolation_policy ON public.cash_movements
FOR ALL USING (store_id = public.get_store_id());

-- ============================================================
-- 6. shifts: sacar el "cualquiera puede leer/escribir cualquier turno"
-- ============================================================
-- Las otras 3 policies existentes (Admins pueden gestionar los turnos, Todos los
-- trabajadores pueden ver sus turnos, store_isolation_policy) ya cubren los casos
-- legítimos -- esta era la única sin ninguna restricción.
DROP POLICY IF EXISTS "Permitir gestión de turnos" ON public.shifts;

-- ============================================================
-- 7. store_settings: tabla sin uso en el código actual, acceso total -> bloqueado
-- ============================================================
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.store_settings;
-- Se deja "Allow public read for store_settings" intacta (solo lectura, sin riesgo).

-- ============================================================
-- 8. supplier_product_mappings: nombre decía "admin users", condición real era
--    "cualquier usuario autenticado" -> scope por tienda
-- ============================================================
DROP POLICY IF EXISTS "Enable all actions for admin users" ON public.supplier_product_mappings;
DROP POLICY IF EXISTS "Enable select for all authenticated users" ON public.supplier_product_mappings;
-- [infra/t_7eb8ff02] misma razón que en cash_movements: 001 ya la crea.
DROP POLICY IF EXISTS store_isolation_policy ON public.supplier_product_mappings;
CREATE POLICY store_isolation_policy ON public.supplier_product_mappings
FOR ALL USING (store_id = public.get_store_id());

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('026', 'security_fix_rls_holes')
on conflict (version) do nothing;


-- ===========================================================================
-- 027_sii_config_datos_emision.sql
-- ===========================================================================

-- 027_sii_config_datos_emision.sql
--
-- Datos obligatorios para emitir DTE reales. Sin ellos el XML no valida contra
-- los XSD oficiales del SII:
--
--   acteco     -> <Acteco> dentro de <Emisor>. Obligatorio en DTE_v10.xsd
--                 (factura 33, notas 56/61, guia 52). Codigo de 4 a 6 digitos
--                 del giro declarado ante el SII.
--   fch_resol  -> <FchResol> en la caratula del sobre. Fecha de la resolucion
--                 que autoriza al emisor como facturador electronico.
--   nro_resol  -> <NroResol> en la caratula del sobre. Numero de esa resolucion
--                 (0 solo es valido cuando el SII no asigno numero).
--
-- No se toca RLS: son columnas nuevas de una tabla que ya tiene
-- store_isolation_policy (025_fix_get_store_id_live_lookup.sql).

ALTER TABLE public.sii_config
    ADD COLUMN IF NOT EXISTS acteco INTEGER,
    ADD COLUMN IF NOT EXISTS fch_resol DATE,
    ADD COLUMN IF NOT EXISTS nro_resol INTEGER;

-- Codigo de actividad economica del SII: 4 a 6 digitos, sin puntos ni ceros a la izquierda.
ALTER TABLE public.sii_config
    DROP CONSTRAINT IF EXISTS sii_config_acteco_rango;
ALTER TABLE public.sii_config
    ADD CONSTRAINT sii_config_acteco_rango
    CHECK (acteco IS NULL OR (acteco >= 1000 AND acteco <= 999999));

ALTER TABLE public.sii_config
    DROP CONSTRAINT IF EXISTS sii_config_nro_resol_rango;
ALTER TABLE public.sii_config
    ADD CONSTRAINT sii_config_nro_resol_rango
    CHECK (nro_resol IS NULL OR nro_resol >= 0);

COMMENT ON COLUMN public.sii_config.acteco IS
    'Codigo de actividad economica del SII (<Acteco>). Obligatorio para DTE 33/52/56/61.';
COMMENT ON COLUMN public.sii_config.fch_resol IS
    'Fecha de la resolucion de facturador electronico (<FchResol> de la caratula).';
COMMENT ON COLUMN public.sii_config.nro_resol IS
    'Numero de la resolucion de facturador electronico (<NroResol> de la caratula).';

insert into supabase_migrations.schema_migrations (version, name)
values ('027', 'sii_config_datos_emision')
on conflict (version) do nothing;


-- ===========================================================================
-- 028_orders_sii_link.sql
-- ===========================================================================

-- 028_orders_sii_link.sql
--
-- Enlaza una venta del POS con el DTE que la representa.
--
-- Hasta ahora el POS imprimia pidiendo `/api/sii/documentos/<id>/pdf` con el id
-- local de la orden (`POS-<timestamp>`). Ese valor no es un `sii_documents.id`,
-- asi que la ruta respondia 404 siempre. Para imprimir el DTE real hace falta
-- guardar el documento emitido en la orden.
--
--   sii_document_id -> fila de public.sii_documents con el XML firmado.
--   sii_status      -> estado de emision (firmado / enviado / aceptado / rechazado).
--   folio           -> folio del DTE, para mostrar y para reimprimir sin joins.
--
-- Se agregan con IF NOT EXISTS: `sii_status` y `folio` ya se usan en
-- `src/app/api/sii/sync/route.ts` y pueden existir en la base viva aunque no
-- estuvieran declaradas en una migracion.
--
-- RLS: `orders` ya tiene store_isolation_policy sobre `store_id`
-- (025_fix_get_store_id_live_lookup.sql). No se agrega una politica nueva: la
-- escritura de estas columnas la hace el servidor con el cliente autenticado del
-- dueno de la tienda, bajo esa misma politica.

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS sii_document_id UUID
        REFERENCES public.sii_documents(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS sii_status TEXT,
    ADD COLUMN IF NOT EXISTS folio BIGINT;

CREATE INDEX IF NOT EXISTS orders_sii_document_id_idx
    ON public.orders (sii_document_id);

COMMENT ON COLUMN public.orders.sii_document_id IS
    'DTE firmado que representa esta venta (public.sii_documents.id).';
COMMENT ON COLUMN public.orders.sii_status IS
    'Estado de emision del DTE: firmado | enviado | aceptado | rechazado.';
COMMENT ON COLUMN public.orders.folio IS
    'Folio del DTE asociado a la venta.';

insert into supabase_migrations.schema_migrations (version, name)
values ('028', 'orders_sii_link')
on conflict (version) do nothing;


-- ===========================================================================
-- 029_reserve_folios.sql
-- ===========================================================================

-- 029_reserve_folios.sql
-- Reserva un lote de folios de forma atómica y solo para la tienda del usuario.
-- Reemplaza el read-then-update de /api/sii/folios/offline, que no bloqueaba la fila
-- y permitía que dos terminales de la misma tienda reservaran el mismo rango.
CREATE OR REPLACE FUNCTION public.reserve_folios(
  p_store_id uuid,
  p_tipo_dte integer,
  p_count integer
)
RETURNS TABLE(v_start integer, v_end integer, v_caf_xml text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  target_id uuid;
  v_actual integer;
  v_hasta integer;
  v_tomar integer;
BEGIN
  IF p_store_id IS DISTINCT FROM public.get_store_id() THEN
    RAISE EXCEPTION 'No autorizado para esta tienda';
  END IF;

  IF p_count IS NULL OR p_count <= 0 THEN
    RAISE EXCEPTION 'count debe ser mayor que cero';
  END IF;

  SELECT f.id, f.folio_actual, f.folio_hasta
    INTO target_id, v_actual, v_hasta
  FROM public.sii_folios f
  WHERE f.store_id = p_store_id
    AND f.tipo_dte = p_tipo_dte
    AND f.activo = true
    AND f.folio_actual <= f.folio_hasta
  ORDER BY f.folio_desde ASC
  LIMIT 1
  FOR UPDATE;

  IF target_id IS NULL THEN
    RETURN;
  END IF;

  v_tomar := LEAST(p_count, v_hasta - v_actual + 1);

  UPDATE public.sii_folios
     SET folio_actual = v_actual + v_tomar
   WHERE id = target_id;

  RETURN QUERY
    SELECT v_actual, v_actual + v_tomar - 1,
           (SELECT caf_xml FROM public.sii_folios WHERE id = target_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.reserve_folios(uuid, integer, integer) TO authenticated;

insert into supabase_migrations.schema_migrations (version, name)
values ('029', 'reserve_folios')
on conflict (version) do nothing;


-- ===========================================================================
-- 030_sii_documents_folio_unique.sql
-- ===========================================================================

-- 030_sii_documents_folio_unique.sql
-- Un folio real es único por tienda y tipo. Se excluyen las emisiones de prueba
-- (metadata.test = true): la certificación reemite los mismos folios a propósito.
CREATE UNIQUE INDEX IF NOT EXISTS sii_documents_store_folio_key
  ON public.sii_documents (store_id, tipo_dte, folio)
  WHERE (metadata->>'test') IS DISTINCT FROM 'true';

insert into supabase_migrations.schema_migrations (version, name)
values ('030', 'sii_documents_folio_unique')
on conflict (version) do nothing;


-- ===========================================================================
-- 031_store_delete_and_demo.sql
-- ===========================================================================

-- 031_store_delete_and_demo.sql
-- Borrado atómico de tienda + flag is_demo para reemplazar el hardcode
-- DEMO_HOST_PREFIX = 'master.' de src/app/api/products/route.ts.
--
-- Hoy un DELETE FROM stores falla por FK (las 10 tablas de 006 tienen
-- store_id NOT NULL sin ON DELETE). Esta migración crea un RPC SECURITY
-- DEFINER que borra en orden de dependencia dentro de una sola transacción.

BEGIN;

-- ============================================================
-- 1. Flag is_demo en stores
-- ============================================================
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.stores.is_demo IS
  'Marca explícita de tienda demo. Reemplaza el hardcode DEMO_HOST_PREFIX = ''master.''.';

-- ============================================================
-- 2. Función delete_store(p_store_id UUID)
-- ============================================================
-- Roles reales del CHECK constraint check_role (010_roles.sql):
--   'customer','employee','picker','owner','developer','admin',
--   'manager','cashier','warehouse'
--
-- Permiso de borrado:
--   a) Rol plataforma 'owner' o 'developer' en profiles.role (008/010) —
--      son los únicos que operan la plataforma YAHPOS!, no una tienda.
--   b) Miembro de la tienda en user_stores (017) con rol 'owner', 'developer'
--      o 'admin' — el dueño/admin legítimo de esa tienda específica.
--
-- No se crea policy DELETE en public.stores (ver justificación al final).
CREATE OR REPLACE FUNCTION public.delete_store(p_store_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $func$
DECLARE
  v_caller_id   UUID;
  v_caller_role TEXT;
  v_us_role     TEXT;
BEGIN
  -- 2a. Identificar al llamador
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado: se requiere usuario autenticado para borrar una tienda';
  END IF;

  SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;

  -- 2b. Verificar permiso: rol plataforma o membresía en la tienda
  IF v_caller_role NOT IN ('owner', 'developer') THEN
    -- No es plataforma → verificar membresía en user_stores
    SELECT role INTO v_us_role
      FROM public.user_stores
     WHERE user_id = v_caller_id AND store_id = p_store_id;

    IF v_us_role IS NULL OR v_us_role NOT IN ('owner', 'developer', 'admin') THEN
      RAISE EXCEPTION 'No autorizado: solo owner/developer de plataforma o miembro owner/developer/admin de la tienda pueden borrarla';
    END IF;
  END IF;

  -- 2c. Verificar que la tienda existe
  IF NOT EXISTS (SELECT 1 FROM public.stores WHERE id = p_store_id) THEN
    RAISE EXCEPTION 'Tienda % no existe', p_store_id;
  END IF;

  -- 2d. Borrar en orden de dependencia.
  -- Orden: primero tablas con FK NOT NULL sin CASCADE (bloquean el DELETE),
  -- luego las nullable sin CASCADE, luego SET NULL explícito, y al final stores.
  -- subscriptions y user_stores tienen ON DELETE CASCADE — se limpian solas,
  -- pero las borramos explícito para que el orden sea visible y determinista.

  -- (1) inventory → FK NOT NULL a stores + FK a branches (borrar antes que branches)
  DELETE FROM public.inventory WHERE store_id = p_store_id;

  -- (2) branches → FK NOT NULL a stores
  DELETE FROM public.branches WHERE store_id = p_store_id;

  -- (3) payments → FK a stores (order_id FK a orders no bloquea porque orders no tiene FK a stores)
  DELETE FROM public.payments WHERE store_id = p_store_id;

  -- (4) shifts → FK a stores
  DELETE FROM public.shifts WHERE store_id = p_store_id;

  -- (5) pos_drafts → FK a stores
  DELETE FROM public.pos_drafts WHERE store_id = p_store_id;

  -- (6) cash_movements → FK a stores (session_id FK a cash_sessions no bloquea)
  DELETE FROM public.cash_movements WHERE store_id = p_store_id;

  -- (7) sii_config → FK NOT NULL a stores
  DELETE FROM public.sii_config WHERE store_id = p_store_id;

  -- (8) sii_folios → FK NOT NULL a stores
  DELETE FROM public.sii_folios WHERE store_id = p_store_id;

  -- (9) sii_documents → FK NOT NULL a stores
  DELETE FROM public.sii_documents WHERE store_id = p_store_id;

  -- (10) sii_logs → FK NOT NULL a stores
  DELETE FROM public.sii_logs WHERE store_id = p_store_id;

  -- (11) sii_certification_cases → FK NOT NULL a stores
  DELETE FROM public.sii_certification_cases WHERE store_id = p_store_id;

  -- (12) ai_usage_logs → FK nullable a stores (002)
  DELETE FROM public.ai_usage_logs WHERE store_id = p_store_id;

  -- (13) master_catalog_submissions → FK nullable a stores (024, columna submitted_by_store_id)
  DELETE FROM public.master_catalog_submissions WHERE submitted_by_store_id = p_store_id;

  -- (14) admin_finances → ON DELETE SET NULL (011). Borramos explícito para que
  --     no queden filas huérfanas con store_id = NULL en la tabla de finanzas.
  DELETE FROM public.admin_finances WHERE store_id = p_store_id;

  -- (15) subscriptions → ON DELETE CASCADE (012). Borramos explícito.
  DELETE FROM public.subscriptions WHERE store_id = p_store_id;

  -- (16) user_stores → ON DELETE CASCADE (017). Borramos explícito.
  DELETE FROM public.user_stores WHERE store_id = p_store_id;

  -- (17) Finalmente, la tienda.
  DELETE FROM public.stores WHERE id = p_store_id;
END;
$func$;

COMMENT ON FUNCTION public.delete_store IS
  'Borrado atómico de tienda con doble verificación de rol. Toda la función corre en una sola transacción.';

-- ============================================================
-- 3. Policy DELETE en stores — INTENCIONALMENTE NO SE CREA
-- ============================================================
-- No se crea ninguna policy DELETE en public.stores. Justificación:
--   - El único camino legítimo para borrar una tienda es el RPC delete_store(),
--     que corre con SECURITY DEFINER (bypassea RLS) y tiene su propia verificación
--     de permisos (rol plataforma owner/developer, o membresía owner/developer/admin).
--   - Sin policy DELETE, un .delete() suelto desde el cliente Supabase falla con
--     "new row violates row-level security" incluso si el usuario es owner de la tienda.
--   - service_role (admin client desde Server Actions) bypassea RLS igual, así que
--     el backend sigue pudiendo llamar al RPC sin problema.
-- Esto garantiza que el borrado NUNCA se dispara accidentalmente desde el cliente.

-- ============================================================
-- 4. GRANT / REVOKE en delete_store
-- ============================================================
-- Ejecución solo para authenticated (dueños/miembros logueados) y service_role.
-- anon NO puede ejecutar — un visitante anónimo no debería poder borrar nada.
REVOKE ALL ON FUNCTION public.delete_store(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_store(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_store(UUID) TO service_role;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('031', 'store_delete_and_demo')
on conflict (version) do nothing;


-- ===========================================================================
-- 032_sii_db_fixes.sql
-- ===========================================================================

-- 032_sii_db_fixes.sql
-- Cierra 3 gaps de robustez en el motor DTE:
--   Gap 11: trigger de folio duplicado con mensaje descriptivo (SQLSTATE 23505).
--   Gap 12: restringe get_next_folio a service_role (SECURITY DEFINER no puede escaparse al cliente).
--   Gap 13: reemplaza LIKE laxo en get_store_by_domain por matching exacto de dominios plataforma.

BEGIN;

---------------------------------------------------------------------------
-- Gap 11: Trigger BEFORE INSERT en sii_documents con mensaje descriptivo.
-- Replica la semántica del índice parcial de 030 (excluye metadata.test=true)
-- pero lanza error con contexto: folio, tipo DTE y store_id.
---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sii_documents_check_folio_duplicate()
RETURNS TRIGGER AS $$
DECLARE
    v_exists BOOLEAN;
BEGIN
    -- Saltar el chequeo si el documento es de prueba (certificación reemite folios a propósito).
    IF NEW.metadata IS NOT NULL AND (NEW.metadata->>'test') = 'true' THEN
        RETURN NEW;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.sii_documents d
        WHERE d.store_id = NEW.store_id
          AND d.tipo_dte = NEW.tipo_dte
          AND d.folio    = NEW.folio
          -- Coherente con el índice parcial 030: los tests existentes tampoco
          -- deberían chocar con uno real, pero la colisión real es contra no-tests.
          AND (d.metadata->>'test') IS DISTINCT FROM 'true'
    ) INTO v_exists;

    IF v_exists THEN
        RAISE EXCEPTION 'Folio % tipo % ya existe en tienda %',
            NEW.folio, NEW.tipo_dte, NEW.store_id
            USING ERRCODE = '23505';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sii_documents_folio_duplicate ON public.sii_documents;

CREATE TRIGGER trg_sii_documents_folio_duplicate
    BEFORE INSERT ON public.sii_documents
    FOR EACH ROW
    EXECUTE FUNCTION public.sii_documents_check_folio_duplicate();

---------------------------------------------------------------------------
-- Gap 12: Restringir get_next_folio a service_role.
-- La función es SECURITY DEFINER; sin estos REVOKEs cualquier usuario
-- autenticado puede reservar folios desde el cliente, lo cual es un
-- hueco de escalada de privilegios (el cliente nunca debe decidir
-- qué folio se consume).
---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.get_next_folio(UUID, INTEGER) FROM anon;
REVOKE ALL ON FUNCTION public.get_next_folio(UUID, INTEGER) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_next_folio(UUID, INTEGER) TO service_role;

---------------------------------------------------------------------------
-- Gap 13: Reemplazar LIKE laxo en get_store_by_domain por matching exacto.
-- El LIKE original (`p_host LIKE s.subdomain || '.%'`) aceptaba
-- `master.evil.com` como match de subdomain `master`. Ahora solo matchean:
--   1) custom_domain exacto (ya configurado por el dueño),
--   2) subdominio oficial de plataforma: <sub>.yahpos.cl,
--   3) entorno local de desarrollo: <sub>.localhost:3000.
-- Nota: el dominio oficial de plataforma será .yahpos.cl (pendiente de compra).
---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_store_by_domain(p_host TEXT)
RETURNS TABLE (
    id UUID,
    name TEXT,
    slug TEXT,
    tier TEXT,
    subdomain TEXT,
    custom_domain TEXT,
    is_active BOOLEAN,
    config JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        s.id, s.name, s.slug, s.tier, s.subdomain, s.custom_domain, s.is_active, s.config
    FROM public.stores s
    WHERE s.is_active = true AND (
        s.custom_domain = p_host OR
        s.subdomain || '.yahpos.cl' = p_host OR
        s.subdomain || '.localhost:3000' = p_host
    )
    LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('032', 'sii_db_fixes')
on conflict (version) do nothing;


-- ===========================================================================
-- 033_update_sii_config_emisor.sql
-- ===========================================================================

-- 033_update_sii_config_emisor.sql
--
-- Actualiza sii_config del store master con los datos reales del emisor
-- para emisin de boletas electrnicas contra ambiente de certificacin (maullin.sii.cl).
--
-- Datos del emisor real:
--   RUT: 21012281-8
--   Razn social: RODRIGO ALEJANDRO NUNEZ CHAURA
--   Acteco: 620200 (Servicios de contabilidad/asesora tributaria)
--
-- Ejecutar en Supabase SQL Editor.

BEGIN;

-- Asegurar columnas necesarias (idempotente)
ALTER TABLE public.sii_config
    ADD COLUMN IF NOT EXISTS acteco INTEGER,
    ADD COLUMN IF NOT EXISTS fch_resol DATE,
    ADD COLUMN IF NOT EXISTS nro_resol INTEGER;

-- Actualizar fila del store master
-- [infra/t_7eb8ff02] El comentario de abajo era falso: un UPDATE sobre una columna que no
-- existe NO se ignora, aborta con 42703. En el esquema vivo faltan `dv_emisor` y también
-- `updated_at`, así que 033 nunca se pudo aplicar tal cual. El SET se arma según lo que exista.
DO $emisor$
DECLARE
    v_sets text := $q$rut_emisor = '21012281-8',
            razon_social = 'RODRIGO ALEJANDRO NUNEZ CHAURA',
            acteco = 620200,
            nro_resol = 0,
            fch_resol = '2024-01-01',
            environment = 'certification'$q$;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'sii_config' AND column_name = 'dv_emisor') THEN
        v_sets := v_sets || $q$, dv_emisor = '8'$q$;
    ELSE
        RAISE NOTICE '033: sii_config.dv_emisor no existe (esquema vivo); UPDATE sin esa columna';
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'sii_config' AND column_name = 'updated_at') THEN
        v_sets := v_sets || $q$, updated_at = now()$q$;
    ELSE
        RAISE NOTICE '033: sii_config.updated_at no existe (esquema vivo); UPDATE sin esa columna';
    END IF;

    EXECUTE format('update public.sii_config set %s where store_id = %L',
                   v_sets, 'c828f16e-4572-4700-97e6-66b6180d6a9d');
END
$emisor$;

-- Nota: dv_emisor es una columna adicional que algunos endpoints esperan.
-- NO se crea acá: en la DB viva no existe y agregarla cambiaría el esquema.
-- Si un día se necesita: ALTER TABLE public.sii_config ADD COLUMN IF NOT EXISTS dv_emisor VARCHAR(1);

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('033', 'update_sii_config_emisor')
on conflict (version) do nothing;


-- ===========================================================================
-- 034_security_fix_cross_tenant_and_rls.sql
-- ===========================================================================

-- 034_security_fix_cross_tenant_and_rls.sql
--
-- Auditoría 2026-11-18 (ítems 4, 7 del checklist de seguridad).
-- Cierra policies con scope incompleto y activa FORCE ROW LEVEL SECURITY.
--
-- Ver: docs/seguridad/CHECKLIST_SEGURIDAD.md
--
-- Ejecutar en Supabase SQL Editor. Idempotente.

BEGIN;

-- ============================================================
-- 1. profiles: admin_total / manager_profile_access sin store_id
-- ============================================================
-- Verificado en vivo: ambas policies usaban SOLO (auth.jwt() ->> 'role'),
-- sin ningún filtro por tienda. En Supabase el claim JWT 'role' suele ser
-- 'authenticated', así que hoy probablemente son inertes — pero dejan la
-- puerta abierta si el claim pasa a poblarse con roles custom.
-- store_isolation_policy ya cubre el acceso legítimo dentro de la propia
-- tienda, así que agregar el scope no quita ningún permiso real.
DROP POLICY IF EXISTS "admin_total" ON public.profiles;
CREATE POLICY "admin_total" ON public.profiles
  FOR ALL
  USING (
    store_id = public.get_store_id()
    AND (auth.jwt() ->> 'role') = 'admin'
  )
  WITH CHECK (
    store_id = public.get_store_id()
    AND (auth.jwt() ->> 'role') = 'admin'
  );

DROP POLICY IF EXISTS "manager_profile_access" ON public.profiles;
CREATE POLICY "manager_profile_access" ON public.profiles
  FOR ALL
  USING (
    store_id = public.get_store_id()
    AND (auth.jwt() ->> 'role') = 'manager'
  )
  WITH CHECK (
    store_id = public.get_store_id()
    AND (auth.jwt() ->> 'role') = 'manager'
  );

-- ============================================================
-- 2. sii_logs: insert libre (with_check = true)
-- ============================================================
-- Verificado en vivo: "System can insert logs" tenía with_check: true,
-- permitiendo insertar logs con cualquier store_id. Los inserts del motor
-- DTE pasan por service_role (BYPASSRLS), así que este cambio no los afecta.
DROP POLICY IF EXISTS "System can insert logs" ON public.sii_logs;
CREATE POLICY "System can insert logs" ON public.sii_logs
  FOR INSERT
  WITH CHECK (store_id = public.get_store_id());

-- ============================================================
-- 3. FORCE ROW LEVEL SECURITY en todas las tablas con RLS
-- ============================================================
-- Defensa en profundidad: el dueño de la tabla también queda sujeto a RLS.
-- service_role tiene BYPASSRLS y sigue operando igual; superusers tampoco
-- se ven afectados. El cliente (anon/authenticated) ya estaba sujeto a RLS,
-- así que NO cambia el comportamiento de la app.
-- Si algún proceso interno se conectara como dueño de tabla y se rompe,
-- revertir con: ALTER TABLE public.<tabla> NO FORCE ROW LEVEL SECURITY;
DO $force_rls$
DECLARE
  tbl text;
  affected integer := 0;
BEGIN
  FOR tbl IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relrowsecurity = true
      -- [infra/t_7eb8ff02] 049 crea esta tabla DESPUÉS de esta migración y la deja a
      -- propósito con ENABLE **sin** FORCE (el definer verify_store_supervisor_pin
      -- escribe como dueño; con FORCE y 0 policies quedaría bloqueado). Sin esta
      -- exclusión la 2ª pasada del repo le pone FORCE y rompe el RPC.
      AND c.relname <> 'store_supervisor_pin_attempts'
    ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    affected := affected + 1;
  END LOOP;
  RAISE NOTICE 'FORCE RLS aplicado a % tablas', affected;
END
$force_rls$;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('034', 'security_fix_cross_tenant_and_rls')
on conflict (version) do nothing;


-- ===========================================================================
-- 035_audit_triggers.sql
-- ===========================================================================

-- 035_audit_triggers.sql
--
-- Auditoría 2026-11-18 / 2026-11-19 (ítem 13 del checklist de seguridad).
-- Registra quién, cuándo y qué cambió en profiles, stores y sii_config.
-- Valores sensibles (password/token/secret/encrypted/private_key) se redactan.
--
-- Ejecutar en Supabase SQL Editor. Idempotente.

BEGIN;

CREATE TABLE IF NOT EXISTS public.security_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor uuid,
  actor_email text,
  table_name text NOT NULL,
  operation text NOT NULL,
  record_id text,
  store_id uuid,
  changed_columns text[] NOT NULL,
  old_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  new_values jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.security_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_log FORCE ROW LEVEL SECURITY;

-- Solo service_role escribe/lee: no se crean policies para anon/authenticated.
REVOKE ALL ON public.security_audit_log FROM anon, authenticated;
GRANT SELECT, INSERT ON public.security_audit_log TO service_role;

CREATE OR REPLACE FUNCTION public.audit_sensitive_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $audit$
DECLARE
  old_json jsonb := '{}'::jsonb;
  new_json jsonb := '{}'::jsonb;
  audited_cols text[] := ARRAY[]::text[];
  changed text[] := ARRAY[]::text[];
  old_vals jsonb := '{}'::jsonb;
  new_vals jsonb := '{}'::jsonb;
  col text;
  sensitive boolean;
  rec_store text;
BEGIN
  IF TG_TABLE_NAME = 'profiles' THEN
    audited_cols := ARRAY['id', 'store_id', 'role', 'first_name', 'last_name', 'email', 'phone', 'is_full_account', 'current_area', 'updated_at'];
  ELSIF TG_TABLE_NAME = 'stores' THEN
    audited_cols := ARRAY['id', 'name', 'subdomain', 'domain', 'owner_id', 'status', 'plan', 'updated_at'];
  ELSIF TG_TABLE_NAME = 'sii_config' THEN
    audited_cols := ARRAY['store_id', 'rut_emisor', 'acteco', 'nro_resol', 'fch_resol', 'ambiente', 'certificado_pfx_encrypted', 'certificado_password_encrypted', 'updated_at'];
  ELSE
    RETURN NULL;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    new_json := to_jsonb(NEW);
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_json := to_jsonb(OLD);
  END IF;

  FOREACH col IN ARRAY audited_cols LOOP
    IF (old_json ? col OR new_json ? col) AND (old_json -> col) IS DISTINCT FROM (new_json -> col) THEN
      sensitive := col ~* '(password|token|secret|encrypted|private_key|api_key)';
      changed := array_append(changed, col);
      old_vals := old_vals || jsonb_build_object(col, CASE WHEN sensitive THEN to_jsonb('[REDACTED]'::text) ELSE old_json -> col END);
      new_vals := new_vals || jsonb_build_object(col, CASE WHEN sensitive THEN to_jsonb('[REDACTED]'::text) ELSE new_json -> col END);
    END IF;
  END LOOP;

  IF array_length(changed, 1) IS NULL THEN
    RETURN NULL;
  END IF;

  rec_store := coalesce(old_json ->> 'store_id', new_json ->> 'store_id');

  INSERT INTO public.security_audit_log (
    actor,
    actor_email,
    table_name,
    operation,
    record_id,
    store_id,
    changed_columns,
    old_values,
    new_values
  )
  VALUES (
    auth.uid(),
    auth.jwt() ->> 'email',
    TG_TABLE_NAME,
    TG_OP,
    coalesce(old_json ->> 'id', new_json ->> 'id', rec_store),
    CASE WHEN rec_store ~ '^[0-9a-fA-F-]{36}$' THEN rec_store::uuid ELSE NULL END,
    changed,
    old_vals,
    new_vals
  );

  RETURN NULL;
END
$audit$;

DROP TRIGGER IF EXISTS audit_profiles_changes ON public.profiles;
CREATE TRIGGER audit_profiles_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_sensitive_changes();

DROP TRIGGER IF EXISTS audit_stores_changes ON public.stores;
CREATE TRIGGER audit_stores_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.audit_sensitive_changes();

DROP TRIGGER IF EXISTS audit_sii_config_changes ON public.sii_config;
CREATE TRIGGER audit_sii_config_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.sii_config
  FOR EACH ROW EXECUTE FUNCTION public.audit_sensitive_changes();

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('035', 'audit_triggers')
on conflict (version) do nothing;


-- ===========================================================================
-- 036_final_security_fixes.sql
-- ===========================================================================

-- 036_final_security_fixes.sql
--
-- Cierre de la revalidación final 2026-11-19:
--  * R8: la auditoría 035 miraba `ambiente` (columna inexistente); la real es `environment`.
--  * R3: evitar duplicados de staff por (store_id, rut) sin tocar perfiles de clientes.
--  * Ítems 4/7: hacer explícito el fail-closed de las 3 tablas sin policies.
--
-- Idempotente. Ejecutar en Supabase SQL Editor.

BEGIN;

-- R8: redefinir la función conservando el nombre: los triggers ya apuntan a ella.
CREATE OR REPLACE FUNCTION public.audit_sensitive_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $audit$
DECLARE
  old_json jsonb := '{}'::jsonb;
  new_json jsonb := '{}'::jsonb;
  audited_cols text[] := ARRAY[]::text[];
  changed text[] := ARRAY[]::text[];
  old_vals jsonb := '{}'::jsonb;
  new_vals jsonb := '{}'::jsonb;
  col text;
  sensitive boolean;
  rec_store text;
BEGIN
  IF TG_TABLE_NAME = 'profiles' THEN
    audited_cols := ARRAY['id', 'store_id', 'role', 'first_name', 'last_name', 'email', 'phone', 'is_full_account', 'current_area', 'updated_at'];
  ELSIF TG_TABLE_NAME = 'stores' THEN
    audited_cols := ARRAY['id', 'name', 'subdomain', 'domain', 'owner_id', 'status', 'plan', 'updated_at'];
  ELSIF TG_TABLE_NAME = 'sii_config' THEN
    -- `environment` es la columna real (006_consolidate_schema.sql:80).
    audited_cols := ARRAY['store_id', 'rut_emisor', 'acteco', 'nro_resol', 'fch_resol', 'environment', 'certificado_pfx_encrypted', 'certificado_password_encrypted', 'updated_at'];
  ELSE
    RETURN NULL;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    new_json := to_jsonb(NEW);
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_json := to_jsonb(OLD);
  END IF;

  FOREACH col IN ARRAY audited_cols LOOP
    IF (old_json ? col OR new_json ? col) AND (old_json -> col) IS DISTINCT FROM (new_json -> col) THEN
      sensitive := col ~* '(password|token|secret|encrypted|private_key|api_key)';
      changed := array_append(changed, col);
      old_vals := old_vals || jsonb_build_object(col, CASE WHEN sensitive THEN to_jsonb('[REDACTED]'::text) ELSE old_json -> col END);
      new_vals := new_vals || jsonb_build_object(col, CASE WHEN sensitive THEN to_jsonb('[REDACTED]'::text) ELSE new_json -> col END);
    END IF;
  END LOOP;

  IF array_length(changed, 1) IS NULL THEN
    RETURN NULL;
  END IF;

  rec_store := coalesce(old_json ->> 'store_id', new_json ->> 'store_id');

  INSERT INTO public.security_audit_log (
    actor, actor_email, table_name, operation, record_id, store_id,
    changed_columns, old_values, new_values
  )
  VALUES (
    auth.uid(),
    auth.jwt() ->> 'email',
    TG_TABLE_NAME,
    TG_OP,
    coalesce(old_json ->> 'id', new_json ->> 'id', rec_store),
    CASE WHEN rec_store ~ '^[0-9a-fA-F-]{36}$' THEN rec_store::uuid ELSE NULL END,
    changed,
    old_vals,
    new_vals
  );

  RETURN NULL;
END
$audit$;

-- R3: unicidad solo para personal. Los clientes pueden repetir RUT entre tiendas.
CREATE UNIQUE INDEX IF NOT EXISTS profiles_staff_store_rut_key
  ON public.profiles (store_id, rut)
  WHERE rut IS NOT NULL
    AND role IN ('admin', 'manager', 'cashier', 'warehouse');

-- Fail-closed explícito: sin policies ya estaba bloqueado, ahora queda documentado
-- en el catálogo y no depende de que nadie agregue una policy permisiva después.
-- CREATE POLICY no acepta IF NOT EXISTS en esta versión de Postgres.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='admin_finances' AND policyname='deny_anon_admin_finances') THEN
    CREATE POLICY deny_anon_admin_finances ON public.admin_finances FOR ALL TO anon USING (false) WITH CHECK (false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='admin_finances' AND policyname='deny_authenticated_admin_finances') THEN
    CREATE POLICY deny_authenticated_admin_finances ON public.admin_finances FOR ALL TO authenticated USING (false) WITH CHECK (false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='master_catalog_submissions' AND policyname='deny_anon_master_catalog_submissions') THEN
    CREATE POLICY deny_anon_master_catalog_submissions ON public.master_catalog_submissions FOR ALL TO anon USING (false) WITH CHECK (false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='master_catalog_submissions' AND policyname='deny_authenticated_master_catalog_submissions') THEN
    CREATE POLICY deny_authenticated_master_catalog_submissions ON public.master_catalog_submissions FOR ALL TO authenticated USING (false) WITH CHECK (false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='users' AND policyname='deny_anon_users') THEN
    CREATE POLICY deny_anon_users ON public.users FOR ALL TO anon USING (false) WITH CHECK (false);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='users' AND policyname='deny_authenticated_users') THEN
    CREATE POLICY deny_authenticated_users ON public.users FOR ALL TO authenticated USING (false) WITH CHECK (false);
  END IF;
END $$;

COMMIT;

insert into supabase_migrations.schema_migrations (version, name)
values ('036', 'final_security_fixes')
on conflict (version) do nothing;


-- ===========================================================================
-- 037_orders_offline_id_unique.sql
-- ===========================================================================

-- 037_orders_offline_id_unique.sql
-- Un `offline_id` identifica una venta por tienda. El dedupe de /api/orders
-- (maybeSingle + insert) tiene carrera: dos requests concurrentes pueden insertar
-- dos órdenes para el mismo pago. Este índice parcial lo hace imposible.
-- No toca filas legacy sin offline_id. No crea tabla nueva ⇒ NO requiere nueva
-- policy RLS: siguen aplicando las policies existentes de public.orders.
-- Idempotente. Ejecutar en Supabase SQL Editor.
CREATE UNIQUE INDEX IF NOT EXISTS orders_store_offline_id_unique
  ON public.orders (store_id, (metadata->>'offline_id'))
  WHERE metadata->>'offline_id' IS NOT NULL;

insert into supabase_migrations.schema_migrations (version, name)
values ('037', 'orders_offline_id_unique')
on conflict (version) do nothing;


-- ===========================================================================
-- 038_multi_tenant_hardening.sql
-- ===========================================================================

-- 038 — Aislamiento multi-tenant estricto
-- Regla: todo dato por store_id. Ninguna policy USING(true) sobre datos de tienda.
-- Verificado en vivo antes de aplicar: get_store_id() corre como postgres (BYPASSRLS),
-- por lo que usarlo en policies de profiles no genera recursión RLS.

begin;

-- ---------------------------------------------------------------------------
-- 1. Helper de rol de plataforma (nunca confiar en claims del JWT)
-- ---------------------------------------------------------------------------
create or replace function public.is_platform_role()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('developer', 'superadmin')
  );
$$;

revoke all on function public.is_platform_role() from public;
grant execute on function public.is_platform_role() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Bajar policies permisivas confirmadas en vivo
-- ---------------------------------------------------------------------------
drop policy if exists "Allow public read for products" on public.products;
drop policy if exists "Allow public read for categories" on public.categories;
drop policy if exists "Allow public read for store_settings" on public.store_settings;
drop policy if exists "self_access" on public.profiles;
drop policy if exists "perfil_propio" on public.profiles;
drop policy if exists "Users can manage their own drafts" on public.pos_drafts;
drop policy if exists "Allow public read access for stores" on public.stores;
drop policy if exists "Allow select for everyone" on public.stores;

-- Reemplazo con scope de tienda. Las policies de aislamiento ya existentes
-- (store_isolation_policy) se conservan; las nuevas son SELECT explícito.
-- [infra/t_7eb8ff02] drop previo de cada policy: sin esto la re-aplicación (doble pasada)
-- aborta con 42710 y, en el primer pase, choca con la que crea 026 en stores.
drop policy if exists "tenant_select_products" on public.products;
create policy "tenant_select_products" on public.products
  for select to authenticated
  using (store_id = public.get_store_id());

drop policy if exists "tenant_select_categories" on public.categories;
create policy "tenant_select_categories" on public.categories
  for select to authenticated
  using (store_id = public.get_store_id());

-- store_settings no tiene columna store_id y no tiene consumidores en src/:
-- se baja su lectura pública y queda inaccesible para clientes.

-- Perfiles: solo el propio row, con tienda de la sesión. Los 17 perfiles
-- customer con store_id NULL conservan lectura de su propio row, nunca de otro.
drop policy if exists "tenant_select_own_profile" on public.profiles;
create policy "tenant_select_own_profile" on public.profiles
  for select to authenticated
  using (id = auth.uid() and (store_id = public.get_store_id() or store_id is null));

drop policy if exists "tenant_update_own_profile" on public.profiles;
create policy "tenant_update_own_profile" on public.profiles
  for update to authenticated
  using (id = auth.uid() and store_id = public.get_store_id())
  with check (id = auth.uid() and store_id = public.get_store_id() and role = 'customer');

drop policy if exists "tenant_own_drafts" on public.pos_drafts;
create policy "tenant_own_drafts" on public.pos_drafts
  for all to authenticated
  using (user_id = auth.uid() and store_id = public.get_store_id())
  with check (user_id = auth.uid() and store_id = public.get_store_id());

-- stores es el tenant root: sin config pública (contiene supervisorPin y config SII).
drop policy if exists "tenant_select_own_store" on public.stores;
create policy "tenant_select_own_store" on public.stores
  for select to authenticated
  using (id = public.get_store_id() or public.is_platform_role());

-- Catálogos globales legacy: sin consumidor en src/. Se cierra a service_role.
revoke select on public.catalogo_global from anon, authenticated;
revoke select on public.catalogo_global_distribuidores from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. get_store_by_domain: devolver solo campos públicos de branding.
--    Antes devolvía stores.config completo (supervisorPin, config SII) a anon.
--    Los callers solo usan id/tier/slug/name y colores de appearance.
-- ---------------------------------------------------------------------------
create or replace function public.get_store_by_domain(p_host text)
returns table(id uuid, name text, slug text, tier text, subdomain text,
              custom_domain text, is_active boolean, config jsonb)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  select
    s.id, s.name, s.slug, s.tier, s.subdomain, s.custom_domain, s.is_active,
    jsonb_build_object(
      'appearance_primary_color', s.config ->> 'appearance_primary_color',
      'accent_color', s.config ->> 'accent_color',
      'surface_color', s.config ->> 'surface_color'
    )
  from public.stores s
  where s.is_active = true and (
    s.custom_domain = p_host or
    s.subdomain || '.yahpos.cl' = p_host or
    s.subdomain || '.localhost:3000' = p_host or
    s.subdomain || '.localtest.me:3000' = p_host
  )
  limit 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. handle_new_user: sin emails hardcodeados, sin rol desde metadata.
--    store_id solo si la RPC de registro lo resolvió desde el Host y existe.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_store uuid := null;
begin
  begin
    v_store := (new.raw_user_meta_data ->> 'store_id')::uuid;
  exception when others then
    v_store := null;
  end;

  if v_store is not null and not exists (select 1 from public.stores where id = v_store) then
    v_store := null;
  end if;

  insert into public.profiles (id, email, first_name, last_name, role, store_id)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'given_name',
             new.raw_user_meta_data ->> 'first_name',
             split_part(new.raw_user_meta_data ->> 'name', ' ', 1), 'Usuario'),
    coalesce(new.raw_user_meta_data ->> 'family_name',
             new.raw_user_meta_data ->> 'last_name',
             split_part(new.raw_user_meta_data ->> 'name', ' ', 2), ''),
    'customer',
    v_store
  )
  on conflict (id) do update set
    email = excluded.email,
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    updated_at = now();

  return new;
end;
$$;

-- Defensa en profundidad: un INSERT directo desde cliente nunca puede elegir
-- rol ni tienda. Las escrituras de plataforma (service_role / auth) pasan.
create or replace function public.protect_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- handle_new_user corre como SECURITY DEFINER dueño postgres: su INSERT debe
  -- conservar el store_id ya validado contra public.stores. Un INSERT directo
  -- desde cliente (anon/authenticated) se fuerza a customer sin tienda.
  if current_setting('role') in ('anon', 'authenticated') then
    if new.role is distinct from 'customer' then
      raise exception 'Seguridad: no se permite elegir rol en el perfil';
    end if;
    new.store_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists tr_protect_profile_insert on public.profiles;
create trigger tr_protect_profile_insert
  before insert on public.profiles
  for each row execute function public.protect_profile_insert();

-- ---------------------------------------------------------------------------
-- 5. Backfill de categorías huérfanas a su tienda real.
--    Las 16 categorías sin store_id son las que usan los 1.742 productos de
--    Austral Market (45be9c55-...). La otra tienda ya tiene sus 2 categorías.
-- ---------------------------------------------------------------------------
update public.categories
set store_id = '45be9c55-5a5b-47c2-b06c-d1b6a487b388'
where store_id is null;

-- ---------------------------------------------------------------------------
-- 6. UNIQUE que exigen los onConflict del código (0 duplicados verificados)
-- ---------------------------------------------------------------------------
create unique index if not exists uq_sii_config_store
  on public.sii_config (store_id);
create unique index if not exists uq_sii_folios_store_tipo_desde
  on public.sii_folios (store_id, tipo_dte, folio_desde);
create unique index if not exists uq_sii_cert_store_case
  on public.sii_certification_cases (store_id, case_number);
create unique index if not exists uq_settings_store_key
  on public.settings (store_id, key);
create unique index if not exists uq_inventory_product_branch
  on public.inventory (product_id, branch_id);
create unique index if not exists uq_supplier_map_store_names
  on public.supplier_product_mappings (store_id, supplier_name, supplier_product_name);

-- ---------------------------------------------------------------------------
-- 7. Storage: toda escritura por carpeta = store_id
-- ---------------------------------------------------------------------------
drop policy if exists "Authenticated Upload" on storage.objects;
drop policy if exists "Authenticated Delete" on storage.objects;
drop policy if exists "Store admins can manage their own SII XMLs" on storage.objects;
drop policy if exists "sii_files_isolation" on storage.objects;

-- [infra/t_7eb8ff02] drops previos en storage.objects por la misma razón (42710 en la
-- re-aplicación y colisión con las policies de 044, que corre después).
drop policy if exists "tenant_upload_site_assets" on storage.objects;
create policy "tenant_upload_site_assets" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-assets'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

drop policy if exists "tenant_delete_site_assets" on storage.objects;
create policy "tenant_delete_site_assets" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-assets'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

drop policy if exists "tenant_manage_sii_xml" on storage.objects;
create policy "tenant_manage_sii_xml" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii-xml-archive'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii-xml-archive'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

drop policy if exists "tenant_manage_sii_files" on storage.objects;
create policy "tenant_manage_sii_files" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii_files'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii_files'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

-- bucket usado por /api/settings/upload-logo (no existía en vivo)
insert into storage.buckets (id, name, public)
values ('store-logos', 'store-logos', true)
on conflict (id) do nothing;

drop policy if exists "public_read_store_logos" on storage.objects;
create policy "public_read_store_logos" on storage.objects
  for select using (bucket_id = 'store-logos');

drop policy if exists "tenant_upload_store_logos" on storage.objects;
create policy "tenant_upload_store_logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'store-logos'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

drop policy if exists "tenant_delete_store_logos" on storage.objects;
create policy "tenant_delete_store_logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'store-logos'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

commit;

insert into supabase_migrations.schema_migrations (version, name)
values ('038', 'multi_tenant_hardening')
on conflict (version) do nothing;


-- ===========================================================================
-- 039_function_privileges_hardening.sql
-- ===========================================================================

-- 039_function_privileges_hardening.sql
-- Objetivo: quitar EXECUTE implícito de PUBLIC/anon/authenticated en funciones
-- SECURITY DEFINER que consumen folios, stock o borran tiendas. Los callers reales
-- usan service_role (engine.ts, bot/inventory/update, admin/inventory/approve) o
-- sesión verificada (api/sii/folios/offline -> reserve_folios).
-- NO APLICADA aún: requiere ejecución en SQL Editor con permisos de dueño.

-- 1. Funciones críticas: solo service_role
revoke all on function public.increment_product_stock(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.increment_product_stock(uuid, text, integer) to service_role;

revoke all on function public.get_next_folio(uuid, integer) from public, anon, authenticated;
grant execute on function public.get_next_folio(uuid, integer) to service_role;

-- delete_store no tiene caller en src/. Si se necesita desde developer console,
-- invocarlo con service_role.
revoke all on function public.delete_store(uuid) from public, anon, authenticated;
grant execute on function public.delete_store(uuid) to service_role;

-- reserve_folios sí lo llama una sesión autenticada autorizada.
revoke all on function public.reserve_folios(uuid, integer, integer) from public, anon;
grant execute on function public.reserve_folios(uuid, integer, integer) to authenticated, service_role;

-- 2. Trigger functions: el trigger sigue funcionando; se quita RPC directa
revoke all on function public.audit_sensitive_changes() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.protect_profile_role_and_store_id() from public, anon, authenticated;
revoke all on function public.protect_store_id_in_metadata() from public, anon, authenticated;
revoke all on function public.sync_product_to_global_catalog() from public, anon, authenticated;
revoke all on function public.sync_product_distributor_to_global() from public, anon, authenticated;
grant execute on function public.sync_product_to_global_catalog() to service_role;
grant execute on function public.sync_product_distributor_to_global() to service_role;

-- 3. Helpers: anon no los necesita. get_store_by_domain sigue público para signup/branding.
revoke all on function public.current_user_role() from public, anon;
revoke all on function public.es_admin() from public, anon;
revoke all on function public.get_current_store_id() from public, anon;
revoke all on function public.get_store_id() from public, anon;
revoke all on function public.get_merchant_id() from public, anon;
grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.es_admin() to authenticated, service_role;
grant execute on function public.get_current_store_id() to authenticated, service_role;
grant execute on function public.get_store_id() to authenticated, service_role;
grant execute on function public.get_merchant_id() to authenticated, service_role;

revoke all on function public.get_store_by_domain(text) from public;
grant execute on function public.get_store_by_domain(text) to anon, authenticated, service_role;

-- 4. search_path fijo (lint function_search_path_mutable)
alter function public.es_admin() set search_path = public, pg_temp;
alter function public.get_current_store_id() set search_path = public, pg_temp;
alter function public.protect_profile_role_and_store_id() set search_path = public, pg_temp;
alter function public.current_user_role() set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.sync_product_to_global_catalog() set search_path = public, pg_temp;
alter function public.protect_store_id_in_metadata() set search_path = public, pg_temp;
alter function public.increment_product_stock(uuid, text, integer) set search_path = public, pg_temp;
alter function public.sync_product_distributor_to_global() set search_path = public, pg_temp;
alter function public.sii_documents_check_folio_duplicate() set search_path = public, pg_temp;
alter function public.get_next_folio(uuid, integer) set search_path = public, pg_temp;
alter function public.get_store_by_domain(text) set search_path = public, pg_temp;

-- 5. Storage: quitar listado público de site-assets. El bucket sigue público
-- para URLs directas; lo que se elimina es la política SELECT amplia sobre storage.objects.
drop policy if exists "Public Access" on storage.objects;

-- 6. Fail-closed explícito para tabla interna de auditoría
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'security_audit_log'
      and policyname = 'deny_anon_security_audit_log') then
    create policy deny_anon_security_audit_log on public.security_audit_log
      for all to anon using (false) with check (false);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'security_audit_log'
      and policyname = 'deny_authenticated_security_audit_log') then
    create policy deny_authenticated_security_audit_log on public.security_audit_log
      for all to authenticated using (false) with check (false);
  end if;
end $$;

-- Verificación negativa esperada tras aplicar:
-- anon -> rpc/increment_product_stock  = 42501 permission denied
-- anon -> rpc/get_next_folio           = 42501 permission denied
-- anon -> rpc/delete_store             = 42501 permission denied
-- anon -> rpc/reserve_folios           = 42501 permission denied
-- anon -> rpc/get_store_by_domain      = 200 (branding)

insert into supabase_migrations.schema_migrations (version, name)
values ('039', 'function_privileges_hardening')
on conflict (version) do nothing;


-- ===========================================================================
-- 040_lints_hardening.sql
-- ===========================================================================

-- 040 — Endurecimiento de lints residuales (fail-closed, verificación en vivo)
-- Objetivo: cerrar los residuales del snapshot de lints 2026-11-19T20:15:39.171Z
-- contrastado con el CSV local 02:52Z, SIN reescrituras a ciegas:
--   * function_search_path_mutable 12→0 (ya resuelto por 039) → re-verificar
--     en vivo; residual previo: audit_sensitive_changes() con search_path=public.
--   * anon-definer 15→3 → quitar EXECUTE en anon a is_platform_role() y
--     protect_profile_insert(), INCLUYENDO el grant implícito a PUBLIC.
--   * duplicate_index: 6 nuevos → uq_* de 038:195-206 SOLO si la definición
--     coincide exactamente con otro índice único; settings_pkey NUNCA se dropea.
--   * storage.objects: retirar la policy de lectura pública exacta de
--     store-logos, verificando nombre y definición en pg_policies.
-- Fecha: 2026-11-19.
-- ADVERTENCIA: NO APLICAR sin verificación previa contra el catálogo en vivo.
-- El snapshot pudo ser PRE-039: si el catálogo no coincide con lo esperado,
-- cada bloque NOTIFICA y omite el cambio, o RAISE EXCEPTION y revierte el
-- bloque (fail-closed). NO asumir éxito: reconsultar lints después de aplicar.
-- PRERREQUISITO: credenciales rotadas (PAT Supabase expuesto en chat, service
-- keys y PFX). Este archivo NO contiene credenciales ni tokens.
-- Este handoff SOLO crea el archivo: no ejecuta SQL contra ninguna DB.
--
-- Invariantes NO negociables (no se tocan en esta migración):
--   - store_isolation_policy (025_fix_get_store_id_live_lookup.sql:20-81):
--     única FOR ALL con WITH_CHECK implícito por tienda. NO dropear.
--   - helpers SECURITY DEFINER conservan EXECUTE en authenticated; NO se
--     convierten a SECURITY INVOKER.
--   - get_store_by_domain(text) conserva EXECUTE en anon (login/branding público).
--   - reserve_folios(uuid, integer, integer) conserva EXECUTE en authenticated
--     (029 valida membresía de tienda).
--   - settings_pkey es PK legítima: NUNCA se dropea; el DROP siempre recae
--     sobre el uq_* duplicado.
--   - src/lib/sii/signar.ts (SHA1/C14N/ENVELOPED), src/lib/sii/engine.ts,
--     @ducanh2912/next-pwa, src/proxy.ts, src/providers/SaaSProvider.tsx,
--     src/app/(auth)/login/page.tsx y src/sections/PlatformLanding.tsx:
--     zonas rojas, fuera de alcance.
--   - auth_leaked_password_protection: OFF; se atiende SOLO en Dashboard, no SQL.

-- ---------------------------------------------------------------------------
-- 1. Re-verificación en vivo de function_search_path_mutable (039 ya aplicada)
--    Solo informa: NO fija search_path a ciegas. audit_sensitive_changes()
--    se trata puntualmente en §5.
-- ---------------------------------------------------------------------------
do $$
declare
  v_mutables integer;
  v_detalle text;
begin
  select count(*),
         coalesce(string_agg(p.proname, ', ' order by p.proname), '-')
    into v_mutables, v_detalle
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef
     and (
       p.proconfig is null
       or not exists (
         select 1
           from unnest(p.proconfig) cfg
          where split_part(cfg, '=', 1) = 'search_path'
       )
     );

  raise notice '040 §1: % función(es) SECURITY DEFINER en public sin search_path fijo: %',
               v_mutables, v_detalle;
  if v_mutables > 0 then
    raise notice '040 §1: catálogo distinto del esperado (12→0 tras 039). NO se reescriben funciones; revisar cada una manualmente.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. anon-definer residual: is_platform_role() y protect_profile_insert()
--    038:24-25 revocó PUBLIC a is_platform_role() pero NO a protect_profile_insert();
--    por defecto PostgreSQL concede EXECUTE a PUBLIC, y 039:26 revocó
--    protect_profile_role_and_store_id (otra función). Por eso se revoca
--    PUBLIC y anon en AMBAS, y se re-granta a authenticated y service_role
--    (regla 2: no revocar helpers SECURITY DEFINER a authenticated).
--    is_platform_role() lo usa la policy tenant_select_own_store (038:71).
-- ---------------------------------------------------------------------------
do $$
declare
  v_fn text;
  v_sig text;
  v_anon boolean;
  v_auth boolean;
  v_svc  boolean;
begin
  foreach v_fn in array array['is_platform_role', 'protect_profile_insert'] loop
    v_sig := 'public.' || v_fn || '()';

    -- proargtypes = ''::oidvector = función sin argumentos. El literal '{}'::oidvector
    -- funciona en PG <=17 pero en PG18 aborta con 22P02 ("invalid input syntax for
    -- type oid: \"{}\""): oidvector_in() ya no acepta llaves. '' sí es el vector vacío.
    if not exists (
      select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = v_fn
         and p.proargtypes = ''::oidvector
    ) then
      raise notice '040 §2: % no existe en public; skip (fail-closed)', v_sig;
      continue;
    end if;

    select has_function_privilege('anon', v_sig, 'EXECUTE') into v_anon;
    raise notice '040 §2: % tiene EXECUTE en anon ANTES = %', v_sig, coalesce(v_anon, false);

    execute format('revoke all on function %s from public, anon', v_sig);

    select has_function_privilege('anon', v_sig, 'EXECUTE') into v_anon;
    if coalesce(v_anon, false) then
      raise exception '040 §2 FAIL-CLOSED: anon conserva EXECUTE en % tras REVOKE ALL FROM PUBLIC, anon; abortar', v_sig;
    end if;

    -- Conservar callers legítimos: NO se revoca a authenticated ni service_role.
    execute format('grant execute on function %s to authenticated, service_role', v_sig);

    select has_function_privilege('authenticated', v_sig, 'EXECUTE') into v_auth;
    select has_function_privilege('service_role',  v_sig, 'EXECUTE') into v_svc;
    if not coalesce(v_auth, false) or not coalesce(v_svc, false) then
      raise exception '040 §2 FAIL-CLOSED: % perdió EXECUTE en authenticated/service_role; abortar', v_sig;
    end if;

    if v_fn = 'is_platform_role' and not coalesce(v_auth, false) then
      raise exception '040 §2 FAIL-CLOSED: is_platform_role() requerido por tenant_select_own_store (038:71); abortar';
    end if;

    raise notice '040 §2: % REVOKE ALL FROM PUBLIC, anon aplicado y verificado; authenticated/service_role conservados', v_sig;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Guardia de privilegios que SÍ deben conservarse (solo informa, no grant)
-- ---------------------------------------------------------------------------
do $$
begin
  if not coalesce(has_function_privilege('anon', 'public.get_store_by_domain(text)', 'EXECUTE'), false) then
    raise notice '040 §3: get_store_by_domain(text) NO tiene EXECUTE en anon; revisar flujo público de login/branding. NO se re-granta automáticamente.';
  else
    raise notice '040 §3: get_store_by_domain(text) conserva EXECUTE en anon (flujo público).';
  end if;

  if not coalesce(has_function_privilege('authenticated', 'public.reserve_folios(uuid, integer, integer)', 'EXECUTE'), false) then
    raise notice '040 §3: reserve_folios(...) NO tiene EXECUTE en authenticated; revisar 029. NO se re-granta automáticamente.';
  else
    raise notice '040 §3: reserve_folios(...) conserva EXECUTE en authenticated (validación de membresía).';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. storage.objects: retirar SOLO la policy permisiva de lectura pública
--    exacta de store-logos creada en 038:245-246. Se verifica nombre real,
--    cmd, permissive, ausencia de WITH CHECK y qual en pg_policies.
--    Si no coincide, NOTICE y skip (no se droppea nada más).
-- ---------------------------------------------------------------------------
do $$
declare
  v_nombre text := 'public_read_store_logos';
  v_qual text;
begin
  select qual into v_qual
    from pg_policies
   where schemaname = 'storage'
     and tablename = 'objects'
     and policyname = v_nombre
     and permissive = 'PERMISSIVE'
     and cmd = 'SELECT'
     and with_check is null
     and (cardinality(roles) = 0 or array_to_string(roles, ',') = 'public')
     and qual is not null
     and qual ilike '%bucket_id%store-logos%'
     and qual not ilike '%get_store_id%'
     and qual not ilike '%foldername%';

  if v_qual is null then
    raise notice '040 §4: no existe policy de lectura pública exacta % en storage.objects (o difiere del catálogo esperado); skip, no se dropea nada', v_nombre;
    return;
  end if;

  raise notice '040 §4: policy % verificada en pg_policies (QUAL=%); se dropea solo esa policy', v_nombre, v_qual;
  execute format('drop policy %I on storage.objects', v_nombre);

  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects' and policyname = v_nombre
  ) then
    raise exception '040 §4 FAIL-CLOSED: % sigue existiendo tras DROP; abortar', v_nombre;
  end if;

  raise notice '040 §4: DROP de % verificado; policies tenant_* de storage.objects intactas', v_nombre;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Índices duplicados (uq_* de 038:195-206)
--    El equivalente se elige SOLO por definición: misma tabla, mismas columnas
--    y orden (indkey/indnkeyatts/indnatts), mismo predicado, ambos únicos.
--    Se compara además pg_get_indexdef() normalizado (sin el nombre del
--    índice). NUNCA se dropea por coincidencia de nombre; settings_pkey puede
--    ser el equivalente canónico pero jamás el objetivo del DROP.
--    Si no hay coincidencia exacta o hay más de un candidato: NOTICE y skip.
-- ---------------------------------------------------------------------------
do $$
declare
  v_uqs text[] := array[
    'uq_sii_config_store',
    'uq_sii_folios_store_tipo_desde',
    'uq_sii_cert_store_case',
    'uq_settings_store_key',
    'uq_inventory_product_branch',
    'uq_supplier_map_store_names'
  ];
  v_uq text;
  v_uq_oid oid;
  v_cand_oid oid;
  v_cand_name text;
  v_cand_ct integer;
  v_def_uq text;
  v_def_cand text;
begin
  foreach v_uq in array v_uqs loop
    if v_uq = 'settings_pkey' then
      raise exception '040 §5 FAIL-CLOSED: settings_pkey es PK legítima, nunca objetivo de DROP';
    end if;

    select c.oid into v_uq_oid
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_uq and c.relkind = 'i';

    if v_uq_oid is null then
      raise notice '040 §5: % no existe en public; skip', v_uq;
      continue;
    end if;

    if not coalesce((select i.indisunique from pg_index i where i.indexrelid = v_uq_oid), false) then
      raise notice '040 §5: % no es UNIQUE; skip (fail-closed)', v_uq;
      continue;
    end if;

    select count(*) into v_cand_ct
      from pg_index cand
      join pg_class c on c.oid = cand.indexrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_index u on u.indexrelid = v_uq_oid
     where n.nspname = 'public'
       and cand.indrelid = u.indrelid
       and cand.indexrelid <> u.indexrelid
       and cand.indisunique
       and cand.indkey = u.indkey
       and cand.indnkeyatts = u.indnkeyatts
       and cand.indnatts = u.indnatts
       and pg_get_expr(cand.indpred, cand.indrelid, true) is not distinct from
           pg_get_expr(u.indpred, u.indrelid, true)
       and c.relname::text <> all(v_uqs);

    if v_cand_ct = 0 then
      raise notice '040 §5: % no tiene equivalente único por definición; skip (no se dropea)', v_uq;
      continue;
    elsif v_cand_ct > 1 then
      raise notice '040 §5: % tiene % equivalentes exactos; ambiguo, skip (fail-closed)', v_uq, v_cand_ct;
      continue;
    end if;

    select c.oid, c.relname::text into v_cand_oid, v_cand_name
      from pg_index cand
      join pg_class c on c.oid = cand.indexrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_index u on u.indexrelid = v_uq_oid
     where n.nspname = 'public'
       and cand.indrelid = u.indrelid
       and cand.indexrelid <> u.indexrelid
       and cand.indisunique
       and cand.indkey = u.indkey
       and cand.indnkeyatts = u.indnkeyatts
       and cand.indnatts = u.indnatts
       and pg_get_expr(cand.indpred, cand.indrelid, true) is not distinct from
           pg_get_expr(u.indpred, u.indrelid, true)
       and c.relname::text <> all(v_uqs);

    v_def_uq    := regexp_replace(pg_get_indexdef(v_uq_oid),    '^CREATE( UNIQUE)? INDEX [^ ]+ ON ', 'CREATE\1 INDEX ON ');
    v_def_cand  := regexp_replace(pg_get_indexdef(v_cand_oid),  '^CREATE( UNIQUE)? INDEX [^ ]+ ON ', 'CREATE\1 INDEX ON ');

    if v_def_uq is distinct from v_def_cand then
      raise notice '040 §5: % difiere de % en pg_get_indexdef normalizado; skip. uq=% / equivalente=%',
                   v_uq, v_cand_name, v_def_uq, v_def_cand;
      continue;
    end if;

    if v_cand_name = 'settings_pkey' then
      raise notice '040 §5: equivalente de % es settings_pkey (PK legítima): se conserva la PK, se dropea solo el uq', v_uq;
    end if;

    raise notice '040 §5: % duplica definición de %; DROP solo sobre %', v_uq, v_cand_name, v_uq;
    execute format('drop index public.%I', v_uq);

    if exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = v_uq and c.relkind = 'i'
    ) then
      raise exception '040 §5 FAIL-CLOSED: % sigue existiendo tras DROP; abortar', v_uq;
    end if;
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = v_cand_name and c.relkind = 'i'
    ) then
      raise exception '040 §5 FAIL-CLOSED: equivalente % desapareció; abortar', v_cand_name;
    end if;

    raise notice '040 §5: DROP de % verificado; equivalente % intacto', v_uq, v_cand_name;
  end loop;

  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'settings_pkey' and c.relkind = 'i'
  ) then
    raise exception '040 §5 FAIL-CLOSED: settings_pkey no existe en public; verificar catálogo antes de continuar';
  end if;

  raise notice '040 §5: settings_pkey conservado (PK legítima; nunca se dropea)';
end $$;

-- ---------------------------------------------------------------------------
-- 6. audit_sensitive_changes(): search_path fijo. Si no existe, NOTICE y skip.
-- ---------------------------------------------------------------------------
do $$
declare
  v_oid oid;
  v_cfg text[];
  v_ok boolean;
begin
  select p.oid, p.proconfig
    into v_oid, v_cfg
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'audit_sensitive_changes'
     and p.proargtypes = ''::oidvector;

  if v_oid is null then
    raise notice '040 §6: audit_sensitive_changes() no existe en public; skip';
    return;
  end if;

  select exists (
    select 1
      from unnest(coalesce(v_cfg, '{}'::text[])) cfg
     where replace(cfg, ' ', '') = 'search_path=public,pg_temp'
  ) into v_ok;

  if coalesce(v_ok, false) then
    raise notice '040 §6: audit_sensitive_changes() ya tiene search_path=public, pg_temp; skip';
    return;
  end if;

  if coalesce(array_length(v_cfg, 1), 0) > 0 then
    raise notice '040 §6: audit_sensitive_changes() tiene proconfig=% distinto de search_path=public, pg_temp; se fija', v_cfg;
  else
    raise notice '040 §6: audit_sensitive_changes() sin search_path fijo; se aplica ALTER ... SET search_path = public, pg_temp';
  end if;

  execute 'alter function public.audit_sensitive_changes() set search_path = public, pg_temp';

  select p.proconfig into v_cfg from pg_proc p where p.oid = v_oid;
  select exists (
    select 1
      from unnest(coalesce(v_cfg, '{}'::text[])) cfg
     where replace(cfg, ' ', '') = 'search_path=public,pg_temp'
  ) into v_ok;

  if not coalesce(v_ok, false) then
    raise exception '040 §6 FAIL-CLOSED: audit_sensitive_changes() no quedó con search_path=public, pg_temp; abortar';
  end if;

  raise notice '040 §6: search_path fijado y verificado en audit_sensitive_changes()';
end $$;

-- ---------------------------------------------------------------------------
-- 7. Guardia de store_isolation_policy: SOLO informa. NO se dropea, NO se
--    reescribe. Es la única FOR ALL con WITH_CHECK implícito por tienda
--    (025_fix_get_store_id_live_lookup.sql:20-81).
-- ---------------------------------------------------------------------------
do $$
declare
  v_ct integer;
  v_tablas text;
begin
  select count(*), coalesce(string_agg(tablename, ', ' order by tablename), '-')
    into v_ct, v_tablas
    from pg_policies
   where schemaname = 'public' and policyname = 'store_isolation_policy';

  raise notice '040 §7: store_isolation_policy presente en % tabla(s): %', v_ct, v_tablas;
  if v_ct = 0 then
    raise notice '040 §7: catálogo inesperado; NO se dropea ni se recrea store_isolation_policy (revisar 025:20-81)';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8. Lints NO automatizados (documentación; NO ejecutar)
--
-- 8.1 auth_rls_initplan (17, sin cambio): NO reescribir policies a ciegas.
--     Requiere revisión manual de las 17 policies del snapshot. Patrón a
--     corregir: llamadas directas a public.get_store_id() (y auth.uid())
--     dentro de USING / WITH CHECK → envolver en (select ... ) para forzar
--     InitPlan. Afecta al menos a las policies tenant_* creadas en 038
--     (tenant_select_products, tenant_select_categories,
--     tenant_select_own_profile, tenant_update_own_profile, tenant_own_drafts,
--     tenant_select_own_store, tenant_manage_sii_xml, tenant_manage_sii_files,
--     tenant_upload_store_logos, tenant_delete_store_logos, etc.).
--     Plantilla COMENTADA — NO ejecutar:
--
--     -- do $$
--     -- declare v_policy record;
--     -- begin
--     --   for v_policy in
--     --     select schemaname, tablename, policyname, cmd, roles,
--     --            qual, with_check
--     --       from pg_policies
--     --      where schemaname = 'public'
--     --        and (qual ilike '%get_store_id()%' or with_check ilike '%get_store_id()%')
--     --   loop
--     --     raise notice 'Revisar manualmente: %.% / % / %',
--     --       v_policy.schemaname, v_policy.tablename,
--     --       v_policy.policyname, v_policy.cmd;
--     --   end loop;
--     -- end $$;
--
--     -- Ejemplo de reescritura manual (NO ejecutar sobre 280 policies):
--     -- drop policy tenant_select_products on public.products;
--     -- create policy tenant_select_products on public.products
--     --   for select to authenticated
--     --   using (store_id = (select public.get_store_id()));
--
-- 8.2 multiple_permissive_policies (280, sin cambio): NO automatizar. Cada
--     combinación de policies permisivas tiene semántica propia (OR). Dropear
--     una cambia quién ve/escribe datos y puede romper el aislamiento por
--     tienda. Requiere revisión semántica policy por policy. NO se droppea
--     ninguna policy en este archivo salvo la excepción exacta de §4.
--
-- 8.3 auth_leaked_password_protection: OFF. Se atiende SOLO desde el
--     Dashboard de Supabase Auth. NO hay cambio SQL en esta migración.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 9. Verificación final: conteos en vivo. Solo informa; NO asume éxito.
-- ---------------------------------------------------------------------------
do $$
declare
  v_anon_ct integer;
  v_anon_fns text;
  v_dup_ct integer;
  v_dupes text;
  v_mutable_ct integer;
  v_mutable_fns text;
begin
  select count(*),
         coalesce(string_agg(format('%s.%s()', n.nspname, p.proname), ', ' order by n.nspname, p.proname), '-')
    into v_anon_ct, v_anon_fns
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef
     and has_function_privilege('anon', p.oid, 'EXECUTE');

  select count(*),
         coalesce(string_agg(ca.relname || ' ≡ ' || cb.relname, ', '), '-')
    into v_dup_ct, v_dupes
    from pg_index ia
    join pg_index ib
      on ia.indrelid = ib.indrelid
     and ia.indexrelid < ib.indexrelid
     and ia.indisunique
     and ib.indisunique
     and ia.indkey = ib.indkey
     and ia.indnkeyatts = ib.indnkeyatts
     and ia.indnatts = ib.indnatts
     and pg_get_expr(ia.indpred, ia.indrelid, true) is not distinct from
         pg_get_expr(ib.indpred, ib.indrelid, true)
    join pg_class ca on ca.oid = ia.indexrelid
    join pg_class cb on cb.oid = ib.indexrelid
    join pg_namespace na on na.oid = ca.relnamespace
   where na.nspname = 'public';

  select count(*),
         coalesce(string_agg(p.proname, ', ' order by p.proname), '-')
    into v_mutable_ct, v_mutable_fns
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef
     and (
       p.proconfig is null
       or not exists (
         select 1
           from unnest(p.proconfig) cfg
          where split_part(cfg, '=', 1) = 'search_path'
       )
     );

  raise notice '040 §9 VERIFICACIÓN FINAL (no asumir éxito):';
  raise notice '  - funciones SECURITY DEFINER en public con EXECUTE en anon: % (%)', v_anon_ct, v_anon_fns;
  raise notice '  - pares de índices únicos duplicados en public: % (%)', v_dup_ct, v_dupes;
  raise notice '  - funciones SECURITY DEFINER con search_path mutable: % (%)', v_mutable_ct, v_mutable_fns;
  raise notice '040 §9: reconsultar el Dashboard de lints tras aplicar. Este bloque solo informa: no corrige nada.';
end $$;

insert into supabase_migrations.schema_migrations (version, name)
values ('040', 'lints_hardening')
on conflict (version) do nothing;


-- ===========================================================================
-- 041_dte_documents_lifecycle.sql
-- ===========================================================================

-- 041_dte_documents_lifecycle.sql
-- Soporte de datos para el ciclo de vida de un DTE en el motor SII.
--
-- QUÉ HACE
--   1. Completa `sii_documents` con los datos que el motor ya conoce al firmar pero
--      que hasta ahora sólo quedaban dentro del XML o de `metadata`: RUT emisor y
--      receptor, desglose de montos, timbre (TED), fecha de emisión y marcas de
--      tiempo de envío/aceptación.
--   2. Crea `sii_document_events` para el historial de eventos y acuses de cada
--      documento (una fila por transición, no un JSON que se pisa).
--   3. Extiende `sii_logs` (la tabla de log/auditoría existente) con las columnas
--      necesarias para registrar *cada* llamada al SII: operación, endpoint,
--      request/response resumido, resultado, status HTTP y duración. Se extiende en
--      vez de crear una tabla paralela para no partir la auditoría en dos lugares.
--   4. Índices de consulta y las unicidades que impiden duplicar folios:
--        - (rut_emisor, tipo_dte, folio)  → un folio real es único por emisor.
--        - (store_id, idempotency_key)    → reintentos del mismo request no duplican.
--      La unicidad por RUT excluye las emisiones con `metadata.test = true`, igual
--      que el índice de 030: la certificación reemite folios a propósito.
--   5. RLS por tienda (misma política `store_isolation_policy` + `get_store_id()`
--      que el resto de las tablas de tienda) y FORCE RLS como en 034/038.
--
-- CARACTERÍSTICAS
--   - Idempotente: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS / DROP ...
--     IF EXISTS antes de cada CREATE POLICY.
--   - Reversible: supabase/rollbacks/041_dte_documents_lifecycle.down.sql
--   - No destructivo: no borra ni renombra columnas existentes (`metadata` y
--     `storage_path` fueron creadas fuera del historial de migraciones; se asumen
--     presentes).
--   - Los CHECK se agregan NOT VALID: rigen para filas nuevas/actualizadas sin
--     bloquear la migración por datos históricos. Validar después de limpiar datos:
--     ALTER TABLE public.sii_documents VALIDATE CONSTRAINT sii_documents_estado_sii_check;
--
-- ORDEN DE APLICACIÓN: después de 040. Aplicar con scripts/db-migrate.mjs o el
-- SQL Editor de Supabase. Ver docs/integraciones/dte-api.md §Migración.

begin;

-- ===========================================================================
-- 1. Columnas nuevas en sii_documents
-- ===========================================================================
alter table public.sii_documents
  add column if not exists rut_emisor varchar(20),
  add column if not exists rut_receptor varchar(20),
  add column if not exists razon_social_receptor varchar(200),
  add column if not exists fecha_emision date,
  add column if not exists mnt_neto integer,
  add column if not exists mnt_exe integer,
  add column if not exists mnt_iva integer,
  -- Timbre electrónico (TED) tal como quedó dentro del XML firmado. Se guarda aparte
  -- para poder auditar el timbre sin parsear el documento completo.
  add column if not exists ted_xml text,
  add column if not exists ambiente varchar(20),
  -- Clave de idempotencia del request de emisión. Único por tienda.
  add column if not exists idempotency_key text,
  add column if not exists intentos_envio integer not null default 0,
  add column if not exists enviado_at timestamptz,
  add column if not exists aceptado_at timestamptz,
  add column if not exists sii_glosa text;

comment on column public.sii_documents.rut_emisor is
  'RUT del emisor (con DV) usado en el DTE. Junto a tipo_dte y folio forma la identidad real del documento.';
comment on column public.sii_documents.rut_receptor is
  'RUT del receptor tal como se declaró en el DTE (66666666-6 en boletas).';
comment on column public.sii_documents.fecha_emision is
  'FchEmis del DTE (fecha de emisión, no created_at).';
comment on column public.sii_documents.ted_xml is
  'Timbre Electrónico (TED) embebido en el XML firmado.';
comment on column public.sii_documents.ambiente is
  'certification | production. Se copia de sii_config al emitir.';
comment on column public.sii_documents.idempotency_key is
  'Clave del cliente para reintentos seguros. Única por tienda (store_id, idempotency_key).';
comment on column public.sii_documents.aceptado_at is
  'momento en que el SII aceptó el documento (null si aún no hay veredicto).';

-- Backfill de lo que se puede deducir sin inventar datos.
update public.sii_documents d
   set rut_emisor = c.rut_emisor
  from public.sii_config c
 where d.store_id = c.store_id
   and d.rut_emisor is null
   and c.rut_emisor is not null;

update public.sii_documents
   set fecha_emision = created_at::date
 where fecha_emision is null;

-- Cast defensivo: `metadata` es jsonb libre (lo escriben POS, wizard y pruebas);
-- un valor no numérico no debe abortar la migración.
update public.sii_documents
   set mnt_neto = case when metadata->>'mnt_neto' ~ '^[0-9]{1,9}$' then (metadata->>'mnt_neto')::integer else mnt_neto end,
       mnt_exe  = case when metadata->>'mnt_exe'  ~ '^[0-9]{1,9}$' then (metadata->>'mnt_exe')::integer  else mnt_exe  end,
       mnt_iva  = case when metadata->>'mnt_iva'  ~ '^[0-9]{1,9}$' then (metadata->>'mnt_iva')::integer  else mnt_iva  end
 where metadata is not null
   and (mnt_neto is null or mnt_exe is null or mnt_iva is null);

update public.sii_documents
   set estado_sii = 'PENDIENTE'
 where estado_sii is null;

-- ===========================================================================
-- 2. Unicidades e índices de consulta
-- ===========================================================================

-- Identidad real del DTE: un emisor no puede tener dos documentos con el mismo
-- tipo y folio. Parcial por dos razones: (a) filas históricas sin RUT no deben
-- bloquear, (b) la certificación reemite folios con metadata.test = true (mismo
-- criterio que sii_documents_store_folio_key de 030).
--
-- Pre-chequeo explícito: si hay duplicados históricos, el CREATE UNIQUE INDEX
-- fallaría con un 23505 críptico y la transacción entera abortaría. Se prefiere
-- fallar con el detalle de las filas que hay que corregir antes de reintentar.
do $$
declare
  v_dups text;
begin
  select string_agg(
           format('rut=%s tipo=%s folio=%s (%s filas)', rut_emisor, tipo_dte, folio, n),
           '; ' order by rut_emisor, tipo_dte, folio)
    into v_dups
    from (
      select rut_emisor, tipo_dte, folio, count(*) as n
        from public.sii_documents
       where rut_emisor is not null
         and (metadata->>'test') is distinct from 'true'
       group by rut_emisor, tipo_dte, folio
      having count(*) > 1
    ) d;

  if v_dups is not null then
    raise exception 'No se puede crear la unicidad (rut_emisor, tipo_dte, folio): hay duplicados previos: %', v_dups
      using errcode = '23505',
            hint = 'Consolide o marque como test (metadata.test=true) las filas duplicadas y reaplique la migración.';
  end if;
end
$$;

create unique index if not exists sii_documents_rut_tipo_folio_key
  on public.sii_documents (rut_emisor, tipo_dte, folio)
  where rut_emisor is not null
    and (metadata->>'test') is distinct from 'true';

-- Reintento idempotente: el cliente manda su clave; el segundo insert choca y la
-- API devuelve el documento ya creado en vez de gastar otro folio.
create unique index if not exists sii_documents_idempotency_key
  on public.sii_documents (store_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_sii_documents_tipo_folio
  on public.sii_documents (tipo_dte, folio);

create index if not exists idx_sii_documents_rut_receptor
  on public.sii_documents (rut_receptor)
  where rut_receptor is not null;

create index if not exists idx_sii_documents_store_estado
  on public.sii_documents (store_id, estado_sii);

create index if not exists idx_sii_documents_store_fecha
  on public.sii_documents (store_id, fecha_emision desc, created_at desc);

-- Estados válidos del ciclo de vida. NOT VALID: aplica a filas nuevas y updates,
-- pero no tumba la migración si hay datos históricos fuera del set.
alter table public.sii_documents
  drop constraint if exists sii_documents_estado_check;
alter table public.sii_documents
  add constraint sii_documents_estado_check
  check (estado in ('FIRMADO', 'ENVIADO', 'ACEPTADO', 'RECHAZADO')) not valid;

alter table public.sii_documents
  drop constraint if exists sii_documents_estado_sii_check;
alter table public.sii_documents
  add constraint sii_documents_estado_sii_check
  check (estado_sii in ('PENDIENTE', 'ENVIADO', 'ACEPTADO', 'RECHAZADO_SII')) not valid;

-- updated_at acompaña cada cambio de estado; el motor actualiza filas sin tocarlo.
create or replace function public.sii_documents_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_sii_documents_touch_updated_at on public.sii_documents;
create trigger trg_sii_documents_touch_updated_at
  before update on public.sii_documents
  for each row
  execute function public.sii_documents_touch_updated_at();

-- ===========================================================================
-- 3. Eventos y acuses del documento
-- ===========================================================================
create table if not exists public.sii_document_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  document_id uuid not null references public.sii_documents(id) on delete cascade,
  tipo_evento text not null,
  estado_anterior text,
  estado_nuevo text,
  track_id text,
  origen text not null default 'motor',
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint sii_document_events_tipo_check check (
    tipo_evento in (
      'EMISION', 'ENVIO', 'CONSULTA_ESTADO', 'ACUSE', 'RECHAZO',
      'REINTENTO', 'TRANSICION_ESTADO', 'ANULACION'
    )
  ),
  constraint sii_document_events_origen_check check (origen in ('motor', 'api', 'sistema'))
);

comment on table public.sii_document_events is
  'Historial append-only del ciclo de vida de un DTE: emisión, envíos, consultas de estado, acuses y transiciones.';
comment on column public.sii_document_events.tipo_evento is
  'EMISION | ENVIO | CONSULTA_ESTADO | ACUSE | RECHAZO | REINTENTO | TRANSICION_ESTADO | ANULACION.';

create index if not exists idx_sii_document_events_document
  on public.sii_document_events (document_id, created_at desc);

create index if not exists idx_sii_document_events_store_tipo
  on public.sii_document_events (store_id, tipo_evento, created_at desc);

create index if not exists idx_sii_document_events_store_fecha
  on public.sii_document_events (store_id, created_at desc);

-- Toda transición de estado queda registrada aunque el escritor se olvide de
-- insertar el evento (el motor actualiza con un UPDATE directo).
create or replace function public.sii_document_log_transition()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.estado is distinct from old.estado
     or new.estado_sii is distinct from old.estado_sii then
    insert into public.sii_document_events (
      store_id, document_id, tipo_evento, estado_anterior, estado_nuevo, track_id, origen, detalle
    ) values (
      new.store_id,
      new.id,
      'TRANSICION_ESTADO',
      coalesce(old.estado_sii, old.estado),
      coalesce(new.estado_sii, new.estado),
      new.track_id,
      'sistema',
      jsonb_build_object('estado_anterior', old.estado, 'estado', new.estado,
                         'estado_sii_anterior', old.estado_sii, 'estado_sii', new.estado_sii)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sii_document_log_transition on public.sii_documents;
create trigger trg_sii_document_log_transition
  after update of estado, estado_sii on public.sii_documents
  for each row
  execute function public.sii_document_log_transition();

-- ===========================================================================
-- 4. Auditoría de llamadas al SII (extiende sii_logs)
-- ===========================================================================
alter table public.sii_logs
  add column if not exists document_id uuid references public.sii_documents(id) on delete set null,
  add column if not exists operacion text,
  add column if not exists endpoint text,
  add column if not exists request_resumen text,
  add column if not exists response_resumen text,
  add column if not exists resultado text,
  add column if not exists http_status integer,
  add column if not exists duracion_ms integer,
  add column if not exists ambiente varchar(20);

comment on column public.sii_logs.operacion is
  'SEMILLA | TOKEN | ENVIO_DTE | CONSULTA_ESTADO | CONSULTA_ACEPTACION.';
comment on column public.sii_logs.request_resumen is
  'Resumen del request al SII (sin token ni certificado, truncado).';
comment on column public.sii_logs.response_resumen is
  'Resumen de la respuesta del SII (STATUS/TRACKID/GLOSA o cuerpo truncado).';
comment on column public.sii_logs.resultado is
  'OK | ERROR | TIMEOUT.';

alter table public.sii_logs
  drop constraint if exists sii_logs_resultado_check;
alter table public.sii_logs
  add constraint sii_logs_resultado_check
  check (resultado in ('OK', 'ERROR', 'TIMEOUT')) not valid;

alter table public.sii_logs
  drop constraint if exists sii_logs_operacion_check;
alter table public.sii_logs
  add constraint sii_logs_operacion_check
  check (operacion in ('SEMILLA', 'TOKEN', 'ENVIO_DTE', 'CONSULTA_ESTADO', 'CONSULTA_ACEPTACION'))
  not valid;

create index if not exists idx_sii_logs_document
  on public.sii_logs (document_id, created_at desc);

create index if not exists idx_sii_logs_store_operacion
  on public.sii_logs (store_id, operacion, created_at desc);

create index if not exists idx_sii_logs_resultado
  on public.sii_logs (store_id, resultado, created_at desc);

-- ===========================================================================
-- 5. RLS por tienda
-- ===========================================================================
-- Misma política que el resto de las tablas de tienda (025/034/038):
-- store_isolation_policy FOR ALL + get_store_id(), con WITH CHECK explícito para
-- que un INSERT no pueda apuntar a otra tienda. No se agrega lectura de
-- plataforma: las tablas SII existentes tampoco la tienen y el soporte usa
-- service_role desde el servidor.

alter table public.sii_documents enable row level security;
alter table public.sii_documents force row level security;

drop policy if exists store_isolation_policy on public.sii_documents;
create policy store_isolation_policy on public.sii_documents
  for all
  to authenticated
  using (store_id = public.get_store_id())
  with check (store_id = public.get_store_id());

alter table public.sii_document_events enable row level security;
alter table public.sii_document_events force row level security;

drop policy if exists store_isolation_policy on public.sii_document_events;
create policy store_isolation_policy on public.sii_document_events
  for all
  to authenticated
  using (store_id = public.get_store_id())
  with check (store_id = public.get_store_id());

alter table public.sii_logs enable row level security;
alter table public.sii_logs force row level security;

drop policy if exists store_isolation_policy on public.sii_logs;
create policy store_isolation_policy on public.sii_logs
  for all
  to authenticated
  using (store_id = public.get_store_id())
  with check (store_id = public.get_store_id());

-- ===========================================================================
-- 6. Privilegios (PostgREST necesita GRANT además de RLS)
-- ===========================================================================
revoke all on public.sii_document_events from anon;
grant select, insert, update, delete on public.sii_document_events to authenticated;
grant all on public.sii_document_events to service_role;

revoke all on public.sii_documents from anon;
grant select, insert, update, delete on public.sii_documents to authenticated;
grant all on public.sii_documents to service_role;

revoke all on public.sii_logs from anon;
grant select, insert on public.sii_logs to authenticated;
grant all on public.sii_logs to service_role;

commit;

insert into supabase_migrations.schema_migrations (version, name)
values ('041', 'dte_documents_lifecycle')
on conflict (version) do nothing;


-- ===========================================================================
-- 042_stores_domain_verified.sql
-- ===========================================================================

-- 042_stores_domain_verified.sql
-- Crea `public.stores.domain_verified`, el flag que el panel de developer ya lee y
-- escribe pero que ninguna migración del historial creaba (D-002 / S2).
--
-- QUÉ HACE
--   1. Agrega `domain_verified boolean NOT NULL DEFAULT false` a public.stores.
--   2. Documenta la columna con COMMENT ON COLUMN.
--   3. Post-condición fail-closed: si la columna no quedó con el tipo, NOT NULL y
--      default esperados, la transacción aborta completa.
--
-- POR QUÉ
--   Guarda el estado de verificación DNS del `custom_domain` de cada tienda. Hoy
--   `src/app/developer/actions/stores.ts:194` resetea el flag al cambiar el dominio
--   y `:235` lo marca en true cuando `verifyDnsAction()` valida el CNAME; el tipo ya
--   existe en `src/types/index.ts:275`. Sin la columna, ambos UPDATE fallan con
--   42703 (column "domain_verified" does not exist) contra la base real y el panel
--   no puede persistir ni resetear la verificación.
--
-- CARACTERÍSTICAS
--   - Idempotente: ADD COLUMN IF NOT EXISTS + COMMENT ON COLUMN (reemplaza el
--     comentario, no falla si repite). Verificado aplicándola dos veces seguidas
--     sobre PostgreSQL 18.7 (ver reporte del handoff).
--   - No destructivo: no reescribe filas. En PostgreSQL 11+ un DEFAULT no volátil
--     (`false`) queda en el catálogo sin reescribir la tabla; las filas existentes
--     se leen como false.
--   - No toca RLS, policies ni privilegios (ver §RLS).
--   - Rollback manual (igual de idempotente):
--       ALTER TABLE public.stores DROP COLUMN IF EXISTS domain_verified;
--
-- ORDEN DE APLICACIÓN / VENTANA DE DEPLOY
--   Después de 040_lints_hardening.sql. Aplicar en la MISMA ventana de deploy que
--   040 (y que la correctiva de auditoría si entra en esa ventana). No depende del
--   baseline: sólo requiere que `public.stores` exista.
--   Numeración: 041 ya está ocupado por `041_dte_documents_lifecycle.sql` (motor
--   SII); por eso esta migración va como 042. La correctiva de auditoría —hoy
--   propuesta como `041_reproducibilidad_y_rls_fix.sql`— debe renumerarse a 043 o
--   posterior al commitearse, para no duplicar el 041.
--
-- RLS / SECURITY-REVIEW
--   La columna la escribe el panel de developer con createClient() (rol
--   `authenticated`), no con service_role. Esta migración NO crea ni modifica
--   policies: el UPDATE sigue pasando por las policies ya existentes de
--   `public.stores`:
--     * "Merchants manage own stores - update" (026):
--         USING (merchant_id = public.get_merchant_id())
--     * "tenant_select_own_store" (038):
--         SELECT sólo de la tienda de sesión, o rol de plataforma.
--   Una columna nueva no amplía el alcance de ninguna policy (no hay policies por
--   columna), así que no abre camino cross-tenant: un `authenticated` sin merchant
--   no puede escribir ninguna fila y un merchant sólo escribe las tiendas cuyo
--   merchant_id es el suyo (probado en negativo: UPDATE sobre otra tienda afecta 0
--   filas). Pendiente fuera de alcance: la policy legacy
--   "Merchants manage their own stores" (004) llama a `auth.get_merchant_id()`, que
--   no existe y hace fallar toda query de stores para `authenticated` — lo corrige
--   la migración correctiva de la auditoría, no esta.

begin;

-- ===========================================================================
-- 0. Preflight explícito: sin la tabla no tiene sentido seguir
-- ===========================================================================
do $$
begin
  if to_regclass('public.stores') is null then
    raise exception '042 PREFLIGHT: no existe public.stores. Aplicar antes el baseline/001-006.'
      using hint = 'Verificar el search_path o el schema de destino antes de reintentar.';
  end if;
end
$$;

-- ===========================================================================
-- 1. Columna
-- ===========================================================================
alter table public.stores
  add column if not exists domain_verified boolean not null default false;

comment on column public.stores.domain_verified is
  'true cuando la verificación DNS del custom_domain (CNAME al root origin) fue exitosa. Se resetea a false al cambiar subdomain o custom_domain. No aplica a subdominios .yahpos.';

-- ===========================================================================
-- 2. Post-condición fail-closed
-- ===========================================================================
do $$
declare
  v_type    text;
  v_notnull boolean;
  v_default text;
  v_nulls   bigint;
begin
  select format_type(a.atttypid, a.atttypmod),
         a.attnotnull,
         pg_get_expr(d.adbin, d.adrelid)
    into v_type, v_notnull, v_default
    from pg_attribute a
    left join pg_attrdef d
      on d.adrelid = a.attrelid
     and d.adnum = a.attnum
   where a.attrelid = 'public.stores'::regclass
     and a.attname = 'domain_verified'
     and not a.attisdropped;

  if v_type is null then
    raise exception '042 POST-CONDICIÓN: public.stores.domain_verified no quedó creada';
  end if;

  if v_type <> 'boolean' or v_notnull is not true or v_default is distinct from 'false' then
    raise exception
      '042 POST-CONDICIÓN: domain_verified quedó type=%, notnull=%, default=% (esperado boolean/true/false)',
      v_type, v_notnull, v_default;
  end if;

  execute 'select count(*) from public.stores where domain_verified is null' into v_nulls;
  if v_nulls > 0 then
    raise exception '042 POST-CONDICIÓN: % filas de public.stores con domain_verified NULL', v_nulls;
  end if;
end
$$;

commit;

insert into supabase_migrations.schema_migrations (version, name)
values ('042', 'stores_domain_verified')
on conflict (version) do nothing;


-- ===========================================================================
-- 043_rls_role_scoped_policies.sql
-- ===========================================================================

-- ============================================================================
-- 043_rls_role_scoped_policies.sql
--
-- Dueño único: t_4823c059 (consolidación de las auditorías RLS/auth/migraciones).
-- Numeración reservada en docs/arquitectura/DECISIONES.md (ADR-003). No crear
-- otra 043 en paralelo: dos policies PERMISSIVE sobre la misma tabla se combinan
-- con OR y reabren el agujero que esta migración cierra.
--
-- Cierra (ver docs/seguridad/PLAN_REMEDIACION_2026-11-23.md):
--   * H-01  policies tenant-only sin rol (23 tablas de tienda)
--   * H-02  store_api_keys: cualquier miembro emitía su propia API key
--   * H-03  profiles: PII de toda la tienda + DELETE por cualquier miembro
--   * H-04  settings: escritura de secretos de pasarela por cualquier miembro
--   * H-05  SII: folios/XML/config legibles y borrables por toda la tienda
--   * H-08  policies que confían en el claim JWT `role` (inertes)
--   * H-10  auth_rls_initplan: get_store_id() por fila -> `(select ...)`
--   * H-13/H-14 tablas internas sin policies -> deny + REVOKE
--   * S-01  user_stores: policy auto-referencial (42P17) -> helper DEFINER
--   * S-02  stores: policy llamando auth.get_merchant_id() inexistente
--   * S-03  cash_movements: policy apuntando a auth.get_store_id()
--   * S-06  doble CHECK de roles que impedía `picker`
--   * A-01..A-05, A-07 del informe de auth/authz (capa RLS)
--
-- NO aplicada por esta tarjeta: el deploy lo autoriza el dueño. Idempotente:
-- se puede correr dos veces. Una sola transacción. Rollback manual en
-- supabase/rollbacks/043_rls_role_scoped_policies.down.sql
--
-- Prerrequisitos: Supabase (roles anon/authenticated/service_role) y
-- public.get_store_id() (migración 025). Falla explícito si faltan.
--
-- HOTFIX t_2f0116c2 (2026-11-26): en producción `orders.user_id` es TEXT (guarda
-- ids legacy tipo "1"), no UUID. Las comparaciones con auth.uid() (uuid) de las
-- policies de orders/order_items se castean a text; sin el cast la policy falla
-- al crearse con `operator does not exist: text = uuid` y 043 no se aplica.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Preflight fail-closed
-- ---------------------------------------------------------------------------
do $pre$
begin
  if to_regclass('public.profiles') is null or to_regclass('public.stores') is null then
    raise exception '043 PREFLIGHT: falta el esquema base (profiles/stores). Ver P0-6 (baseline) antes de aplicar.';
  end if;
  if to_regprocedure('public.get_store_id()') is null then
    raise exception '043 PREFLIGHT: falta public.get_store_id() (aplicar 025 antes).';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise exception '043 PREFLIGHT: falta el rol authenticated (entorno Supabase).';
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Helpers de rol/membresía (SECURITY DEFINER, search_path fijo)
--    Evitan recursión de RLS sobre profiles/user_stores y permiten escribir
--    policies legibles. `security definer` corre como dueño (postgres), que
--    bypassa RLS: por eso no hay recursión.
-- ---------------------------------------------------------------------------
create or replace function public.current_store_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select p.role
    from public.profiles p
   where p.id = auth.uid()
     and p.store_id = public.get_store_id();
$fn$;

comment on function public.current_store_role() is
  '043: rol del usuario de sesión en su tienda activa (SECURITY DEFINER para no recursar en RLS de profiles).';

create or replace function public.has_store_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1
      from public.profiles p
     where p.id = auth.uid()
       and p.role = any (p_roles)
       and (p.store_id = public.get_store_id() or p.role in ('developer', 'superadmin'))
  );
$fn$;

comment on function public.has_store_role(text[]) is
  '043: true si el usuario de sesión tiene uno de los roles indicados en su tienda activa. developer/superadmin son de plataforma.';

create or replace function public.is_store_member(p_store_id uuid, p_roles text[] default null)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1
      from public.user_stores us
     where us.user_id = auth.uid()
       and us.store_id = p_store_id
       and coalesce(us.is_active, true)
       and (p_roles is null or us.role = any (p_roles))
  );
$fn$;

comment on function public.is_store_member(uuid, text[]) is
  '043: membresía activa del usuario en una tienda (SECURITY DEFINER: rompe la recursión 42P17 de user_stores).';

revoke all on function public.current_store_role() from public, anon;
revoke all on function public.has_store_role(text[]) from public, anon;
revoke all on function public.is_store_member(uuid, text[]) from public, anon;
grant execute on function public.current_store_role() to authenticated, service_role;
grant execute on function public.has_store_role(text[]) to authenticated, service_role;
grant execute on function public.is_store_member(uuid, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Roles: una sola fuente de verdad (S-06: `picker` era imposible)
--    Defensivo: solo se recrea si existe la columna y no existe ya el check.
-- ---------------------------------------------------------------------------
do $roles$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and column_name = 'role'
  ) then
    alter table public.profiles drop constraint if exists check_valid_role;
    alter table public.profiles drop constraint if exists check_role;
    alter table public.profiles drop constraint if exists profiles_role_check;
    alter table public.profiles
      add constraint check_role
      check (role in ('customer', 'employee', 'picker', 'owner', 'developer',
                      'admin', 'manager', 'cashier', 'warehouse'));
  end if;
end
$roles$;

-- ---------------------------------------------------------------------------
-- 3. user_stores (S-01): la policy de 017 se consultaba a sí misma -> 42P17
--    en TODA lectura authenticated. Se reemplaza por el helper DEFINER.
-- ---------------------------------------------------------------------------
do $us$
begin
  if to_regclass('public.user_stores') is null then
    raise notice '043: public.user_stores no existe; se omite §3';
    return;
  end if;

  execute 'alter table public.user_stores enable row level security';
  execute 'alter table public.user_stores force row level security';

  drop policy if exists "Admins can view all memberships in their store" on public.user_stores;
  drop policy if exists "Users can view their own store memberships" on public.user_stores;
  drop policy if exists user_stores_select_own on public.user_stores;
  drop policy if exists user_stores_select_managed on public.user_stores;
  drop policy if exists user_stores_insert_admin on public.user_stores;
  drop policy if exists user_stores_update_admin on public.user_stores;
  drop policy if exists user_stores_delete_admin on public.user_stores;
  drop policy if exists rls043_user_stores_select_own on public.user_stores;
  drop policy if exists rls043_user_stores_select_managed on public.user_stores;
  drop policy if exists rls043_user_stores_insert_admin on public.user_stores;
  drop policy if exists rls043_user_stores_update_admin on public.user_stores;
  drop policy if exists rls043_user_stores_delete_admin on public.user_stores;

  create policy rls043_user_stores_select_own on public.user_stores
    for select to authenticated
    using (user_id = (select auth.uid()));

  create policy rls043_user_stores_select_managed on public.user_stores
    for select to authenticated
    using (public.is_store_member(user_stores.store_id, array['owner', 'admin', 'developer']));

  create policy rls043_user_stores_insert_admin on public.user_stores
    for insert to authenticated
    with check (public.is_store_member(store_id, array['owner', 'admin', 'developer']));

  create policy rls043_user_stores_update_admin on public.user_stores
    for update to authenticated
    using (public.is_store_member(store_id, array['owner', 'admin', 'developer']))
    with check (public.is_store_member(store_id, array['owner', 'admin', 'developer']));

  create policy rls043_user_stores_delete_admin on public.user_stores
    for delete to authenticated
    using (public.is_store_member(store_id, array['owner', 'admin', 'developer']));
end
$us$;

-- ---------------------------------------------------------------------------
-- 4. Órdenes / ítems / pagos (H-01, A-02, A-03)
-- ---------------------------------------------------------------------------
do $orders$
begin
  if to_regclass('public.orders') is null then
    raise notice '043: public.orders no existe; se omite §4';
    return;
  end if;

  execute 'alter table public.orders enable row level security';
  execute 'alter table public.orders force row level security';

  drop policy if exists store_isolation_policy on public.orders;
  drop policy if exists rls043_orders_select_staff on public.orders;
  drop policy if exists rls043_orders_select_own on public.orders;
  drop policy if exists rls043_orders_insert_self on public.orders;
  drop policy if exists rls043_orders_update_staff on public.orders;
  drop policy if exists rls043_orders_delete_management on public.orders;

  -- staff ve la tienda; el cliente solo sus pedidos (PII de envío de terceros fuera)
  create policy rls043_orders_select_staff on public.orders
    for select to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'cashier', 'warehouse', 'developer']));

  create policy rls043_orders_select_own on public.orders
    for select to authenticated
    using (user_id = (select auth.uid())::text
           and store_id = (select public.get_store_id()));

  -- el comprador online inserta su propio pedido; nunca a nombre de otro.
  -- (El route fuerza payment_status='pending' para ecommerce; ver PLAN.)
  create policy rls043_orders_insert_self on public.orders
    for insert to authenticated
    with check (store_id = (select public.get_store_id())
                and user_id = (select auth.uid())::text);

  -- transición de estado/pago: solo staff (o service_role desde el PSP)
  create policy rls043_orders_update_staff on public.orders
    for update to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'cashier']))
    with check (store_id = (select public.get_store_id())
                and public.has_store_role(array['owner', 'admin', 'manager', 'cashier']));

  create policy rls043_orders_delete_management on public.orders
    for delete to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'developer']));
end
$orders$;

do $order_items$
begin
  if to_regclass('public.order_items') is null then
    raise notice '043: public.order_items no existe; se omite';
    return;
  end if;

  execute 'alter table public.order_items enable row level security';
  execute 'alter table public.order_items force row level security';

  drop policy if exists store_isolation_policy on public.order_items;
  drop policy if exists rls043_order_items_select on public.order_items;
  drop policy if exists rls043_order_items_write_staff on public.order_items;
  drop policy if exists rls043_order_items_insert_own on public.order_items;

  create policy rls043_order_items_select on public.order_items
    for select to authenticated
    using (store_id = (select public.get_store_id())
           and (public.has_store_role(array['owner', 'admin', 'manager', 'cashier', 'warehouse', 'developer'])
                or exists (select 1 from public.orders o
                            where o.id = order_items.order_id
                              and o.user_id = (select auth.uid())::text)));

  create policy rls043_order_items_write_staff on public.order_items
    for all to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'cashier']))
    with check (store_id = (select public.get_store_id())
                and public.has_store_role(array['owner', 'admin', 'manager', 'cashier']));

  -- red de seguridad: el comprador solo agrega ítems a un pedido propio
  create policy rls043_order_items_insert_own on public.order_items
    for insert to authenticated
    with check (store_id = (select public.get_store_id())
                and exists (select 1 from public.orders o
                             where o.id = order_items.order_id
                               and o.user_id = (select auth.uid())::text));
end
$order_items$;

do $payments$
begin
  if to_regclass('public.payments') is null then
    raise notice '043: public.payments no existe; se omite';
    return;
  end if;

  execute 'alter table public.payments enable row level security';
  execute 'alter table public.payments force row level security';

  drop policy if exists store_isolation_policy on public.payments;
  drop policy if exists rls043_payments_select_staff on public.payments;

  create policy rls043_payments_select_staff on public.payments
    for select to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'cashier', 'developer']));
  -- Sin INSERT/UPDATE/DELETE de cliente: el registro de pago lo hace el
  -- servidor (POST /api/orders y confirmación del PSP) con service_role.
end
$payments$;

-- ---------------------------------------------------------------------------
-- 5. Profiles (H-03, A-05, A-07)
--    El trigger tr_protect_profile_role_store_id sigue siendo la última
--    barrera contra escalada de role/store_id en UPDATE.
-- ---------------------------------------------------------------------------
do $profiles$
begin
  if to_regclass('public.profiles') is null then
    raise notice '043: public.profiles no existe; se omite §5';
    return;
  end if;

  execute 'alter table public.profiles enable row level security';
  execute 'alter table public.profiles force row level security';

  drop policy if exists store_isolation_policy on public.profiles;
  drop policy if exists admin_total on public.profiles;
  drop policy if exists manager_profile_access on public.profiles;
  drop policy if exists tenant_select_own_profile on public.profiles;
  drop policy if exists tenant_update_own_profile on public.profiles;
  drop policy if exists rls043_profiles_select_self on public.profiles;
  drop policy if exists rls043_profiles_select_staff on public.profiles;
  drop policy if exists rls043_profiles_update_self on public.profiles;
  drop policy if exists rls043_profiles_update_staff on public.profiles;
  drop policy if exists rls043_profiles_delete_management on public.profiles;

  -- el propio perfil (también cuentas legacy con store_id NULL)
  create policy rls043_profiles_select_self on public.profiles
    for select to authenticated
    using (id = (select auth.uid()));

  -- staff de la misma tienda (POS, caja, encargados). Un `customer` ya no ve la tienda.
  create policy rls043_profiles_select_staff on public.profiles
    for select to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'cashier', 'warehouse', 'developer']));

  create policy rls043_profiles_update_self on public.profiles
    for update to authenticated
    using (id = (select auth.uid())
           and (store_id = (select public.get_store_id()) or store_id is null))
    with check (id = (select auth.uid())
                and (store_id = (select public.get_store_id()) or store_id is null)
                and role = (select public.current_store_role()));

  -- acumulación de puntos de fidelidad la ejecuta la venta (staff). El trigger
  -- anti-escalada impide cambiar role/store_id desde aquí.
  create policy rls043_profiles_update_staff on public.profiles
    for update to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'cashier']))
    with check (store_id = (select public.get_store_id())
                and public.has_store_role(array['owner', 'admin', 'manager', 'cashier']));

  create policy rls043_profiles_delete_management on public.profiles
    for delete to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager', 'developer']));

  -- Sin policy de INSERT para clientes: handle_new_user (DEFINER) y las rutas
  -- con service_role son los únicos que crean perfiles.
end
$profiles$;

-- ---------------------------------------------------------------------------
-- 6. Settings (H-04 / A-01)
--    LECTURA: se mantiene a nivel de tienda porque el checkout y el POS leen
--    settings con la sesión del usuario (payments/*, orders POST, transbank).
--    Restringirla a gestión rompería la compra online: queda como deuda
--    documentada (mover lecturas de secretos a service_role y luego cerrar).
--    ESCRITURA: solo gestión; ningún `customer` puede tocar la configuración.
-- ---------------------------------------------------------------------------
do $settings$
begin
  if to_regclass('public.settings') is null then
    raise notice '043: public.settings no existe; se omite §6';
    return;
  end if;

  execute 'alter table public.settings enable row level security';
  execute 'alter table public.settings force row level security';

  drop policy if exists store_isolation_policy on public.settings;
  drop policy if exists rls043_settings_select_tenant on public.settings;
  drop policy if exists rls043_settings_insert_management on public.settings;
  drop policy if exists rls043_settings_update_management on public.settings;
  drop policy if exists rls043_settings_delete_management on public.settings;

  create policy rls043_settings_select_tenant on public.settings
    for select to authenticated
    using (store_id = (select public.get_store_id()));

  create policy rls043_settings_insert_management on public.settings
    for insert to authenticated
    with check (store_id = (select public.get_store_id())
                and public.has_store_role(array['owner', 'admin', 'manager']));

  create policy rls043_settings_update_management on public.settings
    for update to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager']))
    with check (store_id = (select public.get_store_id())
                and public.has_store_role(array['owner', 'admin', 'manager']));

  create policy rls043_settings_delete_management on public.settings
    for delete to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager']));
end
$settings$;

-- ---------------------------------------------------------------------------
-- 7. store_api_keys (H-02): emisión solo con service_role
-- ---------------------------------------------------------------------------
do $apikeys$
begin
  if to_regclass('public.store_api_keys') is null then
    raise notice '043: public.store_api_keys no existe; se omite §7';
    return;
  end if;

  execute 'alter table public.store_api_keys enable row level security';
  execute 'alter table public.store_api_keys force row level security';

  drop policy if exists store_isolation_policy on public.store_api_keys;
  drop policy if exists rls043_store_api_keys_select_management on public.store_api_keys;

  create policy rls043_store_api_keys_select_management on public.store_api_keys
    for select to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'developer']));
  -- Sin INSERT/UPDATE/DELETE de cliente: la fila ES la credencial que opera
  -- /api/v1/bot/* con service_role. Se emite desde una server action admin.
end
$apikeys$;

-- ---------------------------------------------------------------------------
-- 8. SII (H-05): folios, XML firmado, certificado y CAF
--    Lectura: roles operativos SII (owner/admin/manager/cashier/developer).
--    Escritura: management, salvo documentos (el POS emite/sincroniza).
-- ---------------------------------------------------------------------------
do $sii$
declare
  t text;
  tablas text[] := array['sii_folios', 'sii_documents', 'sii_certification_cases'];
begin
  foreach t in array tablas loop
    if to_regclass('public.' || t) is null then
      raise notice '043: public.% no existe; se omite', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop policy if exists store_isolation_policy on public.%I', t);
    execute format('drop policy if exists %I on public.%I', 'rls043_' || t || '_select_ops', t);
    execute format('drop policy if exists %I on public.%I', 'rls043_' || t || '_write_management', t);
    execute format('drop policy if exists %I on public.%I', 'rls043_' || t || '_write_ops', t);

    execute format($sql$
      create policy %I on public.%I
        for select to authenticated
        using (store_id = (select public.get_store_id())
               and public.has_store_role(array['owner','admin','manager','cashier','developer']))
      $sql$, 'rls043_' || t || '_select_ops', t);

    if t = 'sii_documents' then
      execute format($sql$
        create policy %I on public.%I
          for all to authenticated
          using (store_id = (select public.get_store_id())
                 and public.has_store_role(array['owner','admin','manager','cashier','developer']))
          with check (store_id = (select public.get_store_id())
                 and public.has_store_role(array['owner','admin','manager','cashier','developer']))
        $sql$, 'rls043_' || t || '_write_ops', t);
    else
      execute format($sql$
        create policy %I on public.%I
          for all to authenticated
          using (store_id = (select public.get_store_id())
                 and public.has_store_role(array['owner','admin','developer']))
          with check (store_id = (select public.get_store_id())
                 and public.has_store_role(array['owner','admin','developer']))
        $sql$, 'rls043_' || t || '_write_management', t);
    end if;
  end loop;
end
$sii$;

-- sii_config guarda certificado y password cifrados: solo gestión lo lee.
do $siiconfig$
begin
  if to_regclass('public.sii_config') is null then
    raise notice '043: public.sii_config no existe; se omite';
    return;
  end if;

  execute 'alter table public.sii_config enable row level security';
  execute 'alter table public.sii_config force row level security';
  drop policy if exists store_isolation_policy on public.sii_config;
  drop policy if exists rls043_sii_config_select_ops on public.sii_config;
  drop policy if exists rls043_sii_config_select_management on public.sii_config;
  drop policy if exists rls043_sii_config_write_management on public.sii_config;

  create policy rls043_sii_config_select_management on public.sii_config
    for select to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'developer']));

  create policy rls043_sii_config_write_management on public.sii_config
    for all to authenticated
    using (store_id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'developer']))
    with check (store_id = (select public.get_store_id())
                and public.has_store_role(array['owner', 'admin', 'developer']));
end
$siiconfig$;

-- ---------------------------------------------------------------------------
-- 9. Stores (S-02): policy rota contra auth.get_merchant_id() + UPDATE de gestión
-- ---------------------------------------------------------------------------
do $stores$
begin
  if to_regclass('public.stores') is null then
    raise notice '043: public.stores no existe; se omite §9';
    return;
  end if;

  execute 'alter table public.stores enable row level security';
  execute 'alter table public.stores force row level security';

  -- 004 creó esta policy llamando auth.get_merchant_id(), que nunca existió en
  -- el catálogo: cualquier SELECT/UPDATE la evalúa y puede fallar con 42883.
  drop policy if exists "Merchants manage their own stores" on public.stores;
  drop policy if exists "Developers see all stores" on public.stores;
  drop policy if exists "Developers can manage all stores" on public.stores;
  drop policy if exists "Public read active stores" on public.stores;
  drop policy if exists rls043_stores_update_management on public.stores;

  create policy rls043_stores_update_management on public.stores
    for update to authenticated
    using (id = (select public.get_store_id())
           and public.has_store_role(array['owner', 'admin', 'manager']))
    with check (id = (select public.get_store_id())
                and public.has_store_role(array['owner', 'admin', 'manager']));

  -- SELECT sigue en tenant_select_own_store (038) + policies de merchant de 026.
end
$stores$;

-- ---------------------------------------------------------------------------
-- 10. Catálogo y datos operativos: lectura de tienda, escritura de gestión
-- ---------------------------------------------------------------------------
do $g1$
declare
  t text;
  tablas text[] := array[
    'products', 'categories', 'inventory', 'terminals', 'branches',
    'supplier_product_mappings', 'pending_inventory_adjustments'
  ];
begin
  foreach t in array tablas loop
    if to_regclass('public.' || t) is null then
      raise notice '043: public.% no existe; se omite (grupo catálogo)', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);

    execute format('drop policy if exists store_isolation_policy on public.%I', t);
    execute format('drop policy if exists %I on public.%I', 'tenant_select_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'tenant_read_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'tenant_write_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'public_read_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'Allow public read for ' || t, t);
    execute format('drop policy if exists %I on public.%I', 'rls043_' || t || '_select_tenant', t);
    execute format('drop policy if exists %I on public.%I', 'rls043_' || t || '_write_management', t);

    execute format($sql$
      create policy %I on public.%I
        for select to authenticated
        using (store_id = (select public.get_store_id()))
      $sql$, 'rls043_' || t || '_select_tenant', t);

    execute format($sql$
      create policy %I on public.%I
        for all to authenticated
        using (store_id = (select public.get_store_id())
               and public.has_store_role(array['owner','admin','manager']))
        with check (store_id = (select public.get_store_id())
               and public.has_store_role(array['owner','admin','manager']))
      $sql$, 'rls043_' || t || '_write_management', t);
  end loop;
end
$g1$;

-- ---------------------------------------------------------------------------
-- 11. Operación de caja / turnos / logs: lectura y escritura de staff
-- ---------------------------------------------------------------------------
do $g2$
declare
  t text;
  tablas text[] := array['cash_sessions', 'cash_movements', 'shifts', 'sii_logs', 'ai_usage_logs'];
begin
  foreach t in array tablas loop
    if to_regclass('public.' || t) is null then
      raise notice '043: public.% no existe; se omite (grupo staff)', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);

    execute format('drop policy if exists store_isolation_policy on public.%I', t);
    execute format('drop policy if exists cashier_own_session on public.%I', t);
    execute format('drop policy if exists manager_cash_total on public.%I', t);
    execute format('drop policy if exists "System can insert logs" on public.%I', t);
    execute format('drop policy if exists %I on public.%I', 'tenant_select_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'tenant_write_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'rls043_' || t || '_select_staff', t);
    execute format('drop policy if exists %I on public.%I', 'rls043_' || t || '_write_staff', t);

    execute format($sql$
      create policy %I on public.%I
        for select to authenticated
        using (store_id = (select public.get_store_id())
               and public.has_store_role(array['owner','admin','manager','cashier','warehouse','developer']))
      $sql$, 'rls043_' || t || '_select_staff', t);

    execute format($sql$
      create policy %I on public.%I
        for all to authenticated
        using (store_id = (select public.get_store_id())
               and public.has_store_role(array['owner','admin','manager','cashier']))
        with check (store_id = (select public.get_store_id())
               and public.has_store_role(array['owner','admin','manager','cashier']))
      $sql$, 'rls043_' || t || '_write_staff', t);
  end loop;
end
$g2$;

-- ---------------------------------------------------------------------------
-- 12. pos_drafts: el borrador es del usuario, no de la tienda
-- ---------------------------------------------------------------------------
do $drafts$
begin
  if to_regclass('public.pos_drafts') is null then
    raise notice '043: public.pos_drafts no existe; se omite §12';
    return;
  end if;

  execute 'alter table public.pos_drafts enable row level security';
  execute 'alter table public.pos_drafts force row level security';

  drop policy if exists store_isolation_policy on public.pos_drafts;
  drop policy if exists tenant_own_drafts on public.pos_drafts;
  drop policy if exists rls043_pos_drafts_own on public.pos_drafts;

  create policy rls043_pos_drafts_own on public.pos_drafts
    for all to authenticated
    using (user_id = (select auth.uid())
           and store_id = (select public.get_store_id()))
    with check (user_id = (select auth.uid())
                and store_id = (select public.get_store_id()));
end
$drafts$;

-- ---------------------------------------------------------------------------
-- 13. Subscriptions (A-04): el plan solo lo cambia el servidor con pago
-- ---------------------------------------------------------------------------
do $subs$
begin
  if to_regclass('public.subscriptions') is null then
    raise notice '043: public.subscriptions no existe; se omite §13';
    return;
  end if;

  execute 'alter table public.subscriptions enable row level security';
  execute 'alter table public.subscriptions force row level security';
  drop policy if exists store_isolation_policy on public.subscriptions;
  drop policy if exists "Stores can see their own subscription" on public.subscriptions;
  drop policy if exists rls043_subscriptions_select_tenant on public.subscriptions;

  create policy rls043_subscriptions_select_tenant on public.subscriptions
    for select to authenticated
    using (store_id = (select public.get_store_id()));

  -- El privilegio se revoca ANTES que RLS: ningún cliente puede escribir el plan.
  execute 'revoke insert, update, delete, truncate, references, trigger on public.subscriptions from anon, authenticated';
  execute 'grant select on public.subscriptions to authenticated';
end
$subs$;

-- ---------------------------------------------------------------------------
-- 14. Tablas internas/sin uso (H-13/H-14): fail-closed explícito
-- ---------------------------------------------------------------------------
do $deny$
declare
  t text;
  tablas text[] := array[
    'store_settings', 'catalogo_global', 'catalogo_global_distribuidores',
    'master_catalog_submissions'
  ];
begin
  foreach t in array tablas loop
    if to_regclass('public.' || t) is null then
      raise notice '043: public.% no existe; se omite (deny)', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);

    execute format('drop policy if exists "Only admin/developer update" on public.%I', t);
    execute format('drop policy if exists "Public read settings" on public.%I', t);
    execute format('drop policy if exists "Allow public read for store_settings" on public.%I', t);
    execute format('drop policy if exists %I on public.%I', 'rls043_deny_anon_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'rls043_deny_authenticated_' || t, t);

    execute format($sql$
      create policy %I on public.%I for all to anon
        using (false) with check (false)
      $sql$, 'rls043_deny_anon_' || t, t);

    execute format($sql$
      create policy %I on public.%I for all to authenticated
        using (false) with check (false)
      $sql$, 'rls043_deny_authenticated_' || t, t);
  end loop;
end
$deny$;

-- ---------------------------------------------------------------------------
-- 15. Endurecimiento de funciones SECURITY DEFINER (H-15 / 040 §2)
--     search_path fijo donde falte y EXECUTE fuera de anon/PUBLIC en las
--     funciones que no deben ser invocables desde el cliente.
--     (No se revoca get_store_id: las policies lo evalúan y anon debe seguir
--      obteniendo 0 filas en lugar de 401 — H-09 queda documentado.)
-- ---------------------------------------------------------------------------
do $harden$
declare
  fname text;
  sig regprocedure;
  fns text[] := array[
    'get_store_id()', 'get_merchant_id()', 'get_merchant_id_of_store(uuid)',
    'is_platform_role()', 'handle_new_user()', 'protect_profile_insert()',
    'protect_profile_role_store_id()', 'audit_sensitive_changes()',
    'increment_product_stock(uuid,text,int)', 'get_store_by_domain(text)',
    'get_next_folio(uuid,integer)', 'reserve_folios(uuid,integer,integer)',
    'delete_store(uuid)', 'current_store_role()', 'has_store_role(text[])',
    'is_store_member(uuid,text[])'
  ];
  hardened text[] := array[
    'is_platform_role()', 'protect_profile_insert()', 'handle_new_user()',
    'audit_sensitive_changes()', 'increment_product_stock(uuid,text,int)',
    'get_next_folio(uuid,integer)', 'reserve_folios(uuid,integer,integer)',
    'delete_store(uuid)'
  ];
begin
  foreach fname in array fns loop
    sig := to_regprocedure('public.' || fname);
    if sig is null then
      continue;
    end if;
    if not exists (
      select 1 from pg_proc p
       where p.oid = sig
         and exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
    ) then
      execute format('alter function %s set search_path = public, pg_temp', sig);
    end if;
  end loop;

  foreach fname in array hardened loop
    sig := to_regprocedure('public.' || fname);
    if sig is null then
      continue;
    end if;
    execute format('revoke all on function %s from public, anon', sig);
  end loop;

  if to_regprocedure('public.is_platform_role()') is not null then
    execute 'grant execute on function public.is_platform_role() to authenticated, service_role';
  end if;
  if to_regprocedure('public.protect_profile_insert()') is not null then
    execute 'grant execute on function public.protect_profile_insert() to authenticated, service_role';
  end if;
  if to_regprocedure('public.get_merchant_id()') is not null then
    execute 'grant execute on function public.get_merchant_id() to authenticated, service_role';
  end if;
end
$harden$;

-- ---------------------------------------------------------------------------
-- 15.bis [infra/t_7eb8ff02] 036 crea dos policies deny-all PERMISIVAS en
-- master_catalog_submissions que §16.2 no contempla (falla con "policies permisivas no
-- previstas (drift)" y 043 nunca se pudo aplicar). Son no-op semánticos (USING false no
-- otorga nada) y las policies rls043_ de la tabla cubren el caso: se retiran.
-- ---------------------------------------------------------------------------
drop policy if exists deny_anon_master_catalog_submissions on public.master_catalog_submissions;
drop policy if exists deny_authenticated_master_catalog_submissions on public.master_catalog_submissions;

-- ---------------------------------------------------------------------------
-- 16. Post-condiciones fail-closed
-- ---------------------------------------------------------------------------
do $post$
declare
  touched text[] := array[
    'orders', 'order_items', 'payments', 'profiles', 'settings', 'store_api_keys',
    'stores', 'subscriptions', 'sii_config', 'sii_folios', 'sii_documents',
    'sii_certification_cases', 'sii_logs', 'products', 'categories', 'inventory',
    'terminals', 'branches', 'supplier_product_mappings',
    'pending_inventory_adjustments', 'cash_sessions', 'cash_movements', 'shifts',
    'ai_usage_logs', 'pos_drafts', 'user_stores', 'store_settings',
    'catalogo_global', 'catalogo_global_distribuidores', 'master_catalog_submissions'
  ];
  t text;
  v_bad text;
  v_n int;
begin
  -- 16.1 RLS habilitado y forzado en todas las tablas presentes
  foreach t in array touched loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    select count(*) into v_n
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = t
       and c.relrowsecurity and c.relforcerowsecurity;
    if v_n <> 1 then
      raise exception '043 POST: public.% no quedó con ENABLE+FORCE ROW LEVEL SECURITY', t;
    end if;
  end loop;

  -- 16.2 ninguna policy permisiva desconocida (se combinaría con OR)
  select string_agg(p.tablename || '.' || p.policyname, ', ' order by 1) into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.permissive = 'PERMISSIVE'
     and p.tablename = any (touched)
     and p.policyname not like 'rls043\_%'
     and not (p.tablename = 'stores'
              and p.policyname in ('tenant_select_own_store',
                                   'Merchants manage own stores - insert',
                                   'Merchants manage own stores - update'));
  if v_bad is not null then
    raise exception '043 POST: policies permisivas no previstas (drift): %', v_bad;
  end if;

  -- 16.3 ninguna policy referencia las funciones auth.* inexistentes
  select string_agg(p.tablename || '.' || p.policyname, ', ' order by 1) into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ 'auth\.(get_store_id|get_merchant_id)\s*\(';
  if v_bad is not null then
    raise exception '043 POST: policies con auth.get_*_id inexistente: %', v_bad;
  end if;

  -- 16.4 helpers DEFINER con search_path fijo
  select string_agg(f.proname, ', ') into v_bad
    from pg_proc f join pg_namespace n on n.oid = f.pronamespace
   where n.nspname = 'public'
     and f.proname in ('current_store_role', 'has_store_role', 'is_store_member')
     and (not f.prosecdef
          or not exists (select 1 from unnest(coalesce(f.proconfig, '{}')) c where c like 'search_path=%'));
  if v_bad is not null then
    raise exception '043 POST: helpers sin SECURITY DEFINER/search_path: %', v_bad;
  end if;

  -- 16.5 subscriptions sin DML de cliente
  if to_regclass('public.subscriptions') is not null then
    if has_table_privilege('authenticated', 'public.subscriptions', 'INSERT')
       or has_table_privilege('authenticated', 'public.subscriptions', 'UPDATE')
       or has_table_privilege('authenticated', 'public.subscriptions', 'DELETE') then
      raise exception '043 POST: authenticated conserva DML sobre public.subscriptions';
    end if;
  end if;

  -- 16.6 store_api_keys sin escritura de cliente
  if to_regclass('public.store_api_keys') is not null then
    select string_agg(p.cmd, ', ') into v_bad
      from pg_policies p
     where p.schemaname = 'public' and p.tablename = 'store_api_keys'
       and p.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL');
    if v_bad is not null then
      raise exception '043 POST: store_api_keys conserva policies de escritura: %', v_bad;
    end if;
  end if;

  raise notice '043 OK: RLS por rol aplicada, post-condiciones verificadas.';
end
$post$;

commit;

-- ============================================================================
-- Rollback manual: supabase/rollbacks/043_rls_role_scoped_policies.down.sql
-- Verificación posterior (después de aplicar, con identidades reales):
--   1. customer  -> GET /rest/v1/profiles           = solo su fila
--   2. customer  -> POST /rest/v1/store_api_keys    = 403
--   3. customer  -> POST /rest/v1/settings          = 403
--   4. customer  -> PATCH /rest/v1/orders?id=...    = 0 filas / 403
--   5. cashier   -> GET /rest/v1/products           = 200 (su tienda)
--   6. cashier   -> GET /rest/v1/sii_folios         = 200
--   7. cashier   -> POST /rest/v1/sii_folios        = 403
--   8. owner     -> GET /rest/v1/settings           = 200
--   9. authenticated -> POST /rest/v1/subscriptions = 401/403
--  10. authenticated -> GET /rest/v1/user_stores    = 200 sin 42P17
-- ============================================================================

insert into supabase_migrations.schema_migrations (version, name)
values ('043', 'rls_role_scoped_policies')
on conflict (version) do nothing;


-- ===========================================================================
-- 044_storage_buckets_and_policies.sql
-- ===========================================================================

-- 044_storage_buckets_and_policies.sql
-- Propiedad: backend · tarjeta t_aadbf4ee · rango 044 (ADR-003: 043 = RLS por rol,
-- 044 = Storage, 045+ ocupadas). Ver docs/arquitectura/DECISIONES.md.
--
-- PROBLEMA (control 16 de docs/seguridad/CHECKLIST_SEGURIDAD.md en ⚠️)
--   Los buckets y las policies de Supabase Storage no estaban versionados: sólo
--   `store-logos` se creaba en el repo (038 §7) y el resto existía únicamente en
--   vivo. Un proyecto recreado desde `supabase/migrations/` quedaba sin buckets
--   y `invoice-files` perdía su límite de 5 MB y su allowlist de MIME. Además,
--   038 creaba `public_read_store_logos` (SELECT sin `TO` ⇒ PUBLIC, incluido
--   anon) sobre el bucket público `store-logos`; 040 §4 debía retirarla pero 040
--   no está aplicada.
--
-- INVENTARIO bucket → uso → prefijo de path (verificado en el código 2026-11-26)
--   | bucket            | uso real (archivo:línea)                                              | path                          | store_id |
--   |-------------------|-----------------------------------------------------------------------|-------------------------------|----------|
--   | store-logos       | src/app/api/settings/upload-logo/route.ts:45 (upload) y :57 (getPublicUrl) | `{storeId}/{ts}-{base}.{ext}` | folder[1] |
--   | invoice-files     | src/app/api/admin/inventory/adjustments/upload/route.ts:34 (upload) y :47 (signed URL) | `stores/{storeId}/invoices/{ts}-{name}` | folder[2] |
--   | sii-xml-archive   | src/lib/sii/engine.ts:523 (archivo del DTE)                            | `{storeId}/{year}/{month}/{file}` | folder[1] |
--   | site-assets       | src/providers/EditorProvider.tsx:466 (upload) y :475 (getPublicUrl)    | `hero/{ts}-{rand}.{ext}`      | NINGUNO  |
--   | sii_files         | sin consumidor en src/ (bucket huérfano; sólo policies de 038)         | (no aplica)                   | folder[1] |
--
--   Escritores: store-logos (createAdminClient: service_role), invoice-files
--   (createAdminClient), sii-xml-archive (SiiEngine con SERVICE_ROLE_KEY) y
--   site-assets (cliente browser `@/lib/supabase` ⇒ sesión del usuario, RLS sí
--   aplica). Por eso site-assets es el único bucket donde la policy es la única
--   barrera real.
--
-- ESTADO EN VIVO re-verificado 2026-11-26 (Storage API, service_role, solo lectura)
--   sii_files       public=false  file_size_limit=null     mime=null
--   site-assets     public=true   file_size_limit=null     mime=null
--   sii-xml-archive public=false  file_size_limit=null     mime=null
--   invoice-files   public=false  file_size_limit=5242880  mime={application/pdf,image/png,image/jpeg,image/webp}
--   store-logos     public=true   file_size_limit=null     mime=null
--   anon listando (POST /storage/v1/object/list/<bucket>) ⇒ 200 [] en los 5.
--   SONDA DE POLICY (2026-11-26): se subió UN objeto temporal a store-logos con
--   service_role y se borró tras la prueba (conteo final 0 verificado). Con la
--   anon key, GET /storage/v1/object/authenticated/store-logos/<probe> ⇒ 200 y
--   el listado devolvió el objeto ⇒ `public_read_store_logos` SIGUE VIVA en
--   producción. Es exactamente el agujero que esta migración cierra.
--   La migración converge a ese estado: `on conflict (id) do update` corrige
--   drift sin duplicar nada.
--
-- DECISIONES
--   * `store-logos` y `site-assets` quedan `public=true` porque el código sirve
--     las imágenes con `getPublicUrl()` (URL pública, no pasa por RLS). La
--     lectura pública queda así limitada a esos dos buckets de branding; los
--     tres buckets de documentos son privados.
--   * `store-logos` retira `public_read_store_logos` (SELECT sin `TO` ⇒ anon y
--     cualquier autenticado podían listar los objetos de TODAS las tiendas por
--     la API de Storage) y la reemplaza por `tenant_select_store_logos`,
--     acotada a la tienda. La URL pública del bucket `public=true` no evalúa
--     RLS; la policy acotada además es necesaria para que el DELETE funcione,
--     porque PostgreSQL aplica las policies SELECT al ejecutar DELETE. Con esto
--     se cierra lo que 040 §4 intentaba y nunca se aplicó.
--   * `invoice-files` usa `stores/{store_id}/invoices/...`: el store_id está en
--     folder[2], no en folder[1]. La policy lo exige explícitamente (folder[1]
--     debe ser literalmente `stores`) — una policy copiada de 038 con folder[1]
--     habría dejado el aislamiento por tienda inerte.
--   * `site-assets` sube a `hero/...` sin store_id, así que no hay forma de
--     acotarlo por tienda: se acota a `public.is_platform_role()`
--     (developer/superadmin). Las policies de 038
--     (`tenant_upload_site_assets`/`tenant_delete_site_assets`, folder[1] =
--     get_store_id()) nunca podían matchear `hero/...` y se retiran.
--   * `sii_files` se versiona aunque no tenga consumidor (existe en vivo con 0
--     objetos): sin crearlo, las policies de 038 apuntaban a un bucket que sólo
--     existía en producción. Se marca como legacy; su retiro necesita decisión
--     del dueño.
--   * Se recrean todas las policies de estos 5 buckets en cada corrida
--     (drop if exists + create) para que 044 sea autoritativa y auto-reparable:
--     aplicarla dos veces es idempotente y restaura una policy borrada a mano.
--   * NO se agregan límites de MIME/tamaño nuevos a store-logos ni site-assets:
--     se versiona el estado vivo. El app ya restringe (logoUploadSchema:
--     PNG/WebP ≤ 2 MB) y el editor de site-assets acepta cualquier archivo, por
--     lo que un allowlist por bucket ahí podría romper subidas legítimas.
--     Queda como recomendación, no como cambio silencioso.
--
-- QUÉ NO SE PUDO VERIFICAR (residual explícito)
--   * `public_read_store_logos` en vivo: VERIFICADO con sonda real el
--     2026-11-26 ⇒ sigue viva (anon lee y lista por /object/authenticated).
--     Cerrarla depende de aplicar esta migración en producción.
--   * El texto exacto del resto de `pg_policies` en vivo: sin PAT ni password de
--     base no hay acceso a `pg_policies`; se deriva de las migraciones. Las
--     post-condiciones §4 abortan si el catálogo no queda como se define.
--   * Que no existan policies de escritura amplias con nombres desconocidos en
--     otros buckets: el barrido (§2) sólo actúa sobre los 5 buckets de este
--     inventario y la post-condición (§4) falla si alguna policy de escritura
--     de storage.objects tiene el predicado literal `true`.
--
-- Requiere: 038 (helpers is_platform_role(), get_store_id()) y 039 (grants).
-- Idempotente. Ejecutar en el SQL Editor o `npm run db:migrate`.
-- Rollback: supabase/rollbacks/044_storage_buckets_and_policies.down.sql

begin;

-- ---------------------------------------------------------------------------
-- 0. Preflight fail-closed: el schema de Storage debe existir con la forma que
--    esta migración asume (Supabase Storage). Sin esto, no hay nada que hacer.
-- ---------------------------------------------------------------------------
do $pre$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception '044 FAIL-CLOSED: storage.buckets/storage.objects no existen; ¿proyecto sin Supabase Storage?';
  end if;
  if to_regprocedure('storage.foldername(text)') is null then
    raise exception '044 FAIL-CLOSED: falta storage.foldername(text); las policies no pueden acotar por carpeta';
  end if;
  if to_regprocedure('public.get_store_id()') is null then
    raise exception '044 FAIL-CLOSED: falta public.get_store_id(); aplicar 025/038/039 antes';
  end if;
  if to_regprocedure('public.is_platform_role()') is null then
    raise exception '044 FAIL-CLOSED: falta public.is_platform_role(); aplicar 038 antes';
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Buckets (estado deseado = estado vivo verificado 2026-11-26)
--    `on conflict do update` converge el drift (p. ej. si alguien puso
--    invoice-files public=true desde el dashboard, vuelve a privado) y mantiene
--    la migración idempotente.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('store-logos',     'store-logos',     true,  null,      null::text[]),
  ('site-assets',     'site-assets',     true,  null,      null::text[]),
  ('sii-xml-archive', 'sii-xml-archive', false, null,      null::text[]),
  ('invoice-files',   'invoice-files',   false, 5242880,   array['application/pdf','image/png','image/jpeg','image/webp']::text[]),
  ('sii_files',       'sii_files',       false, null,      null::text[])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Retirar policies heredadas de escritura que no acotan por tienda.
--    a) nombres conocidos de 038/040 (borrado explícito y auditado);
--    b) barrido genérico: cualquier policy de escritura visible a
--       public/anon/authenticated que mencione uno de estos 5 buckets y NO
--       acote por `foldername(...)=get_store_id()` ni por `is_platform_role()`
--       se retira. Así un nombre desconocido con escritura amplia no sobrevive.
-- ---------------------------------------------------------------------------
drop policy if exists "public_read_store_logos" on storage.objects;

drop policy if exists "tenant_upload_store_logos" on storage.objects;
drop policy if exists "tenant_delete_store_logos" on storage.objects;
drop policy if exists "tenant_select_store_logos" on storage.objects;
drop policy if exists "tenant_insert_store_logos" on storage.objects;

drop policy if exists "tenant_upload_site_assets" on storage.objects;
drop policy if exists "tenant_delete_site_assets" on storage.objects;
drop policy if exists "platform_manage_site_assets" on storage.objects;

drop policy if exists "tenant_manage_sii_xml" on storage.objects;
drop policy if exists "tenant_manage_sii_files" on storage.objects;

drop policy if exists "tenant_manage_invoice_files" on storage.objects;

do $cleanup$
declare
  v_buckets constant text[] := array['store-logos','site-assets','sii-xml-archive','invoice-files','sii_files'];
  r record;
  v_pred text;
  v_ok boolean;
  v_dropped int := 0;
begin
  for r in
    select policyname, cmd, roles, qual, with_check
      from pg_policies
     where schemaname = 'storage'
       and tablename  = 'objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and roles && array['public','anon','authenticated']::name[]
     order by policyname
  loop
    v_pred := coalesce(r.qual, '') || ' ' || coalesce(r.with_check, '');

    -- ¿la policy habla de alguno de nuestros buckets? Si no, no es de 044.
    if not exists (
      select 1 from unnest(v_buckets) as b
       where v_pred like '%''' || b || '''%'
    ) then
      continue;
    end if;

    v_ok := (v_pred like '%is_platform_role%')
         or (v_pred like '%foldername%' and v_pred like '%get_store_id%');

    if v_ok then
      continue;
    end if;

    raise notice '044 §2: se retira policy heredada sin acotar por tienda: % (cmd=%, roles=%)',
      r.policyname, r.cmd, array_to_string(r.roles, ',');
    execute format('drop policy %I on storage.objects', r.policyname);
    v_dropped := v_dropped + 1;
  end loop;

  raise notice '044 §2: policies heredadas retiradas = % (además de las 6 nominales)', v_dropped;
end
$cleanup$;

-- ---------------------------------------------------------------------------
-- 3. Policies explícitas
--    Regla: toda escritura es `to authenticated` y acota por tienda en el path,
--    salvo site-assets (sin store_id en el path) que se acota por rol de
--    plataforma. Ninguna policy de escritura usa `USING (true)`/`true`.
-- ---------------------------------------------------------------------------

-- 3.1 store-logos: escritura del propio prefijo {storeId}/. La lectura pública
--     va por la URL pública del bucket (public=true) y NO necesita policy, pero
--     SÍ hace falta una policy SELECT acotada por tienda: PostgreSQL aplica las
--     policies SELECT también al ejecutar DELETE (el row tiene que ser visible),
--     así que sin ella `tenant_delete_store_logos` afectaría 0 filas.
create policy "tenant_select_store_logos" on storage.objects
  for select to authenticated
  using (bucket_id = 'store-logos'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_insert_store_logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'store-logos'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_delete_store_logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'store-logos'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

-- 3.2 site-assets: path `hero/...` sin store_id ⇒ sólo plataforma (editor).
create policy "platform_manage_site_assets" on storage.objects
  for all to authenticated
  using (bucket_id = 'site-assets' and public.is_platform_role())
  with check (bucket_id = 'site-assets' and public.is_platform_role());

-- 3.3 sii-xml-archive: {storeId}/{year}/{month}/{file}
create policy "tenant_manage_sii_xml" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii-xml-archive'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii-xml-archive'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

-- 3.4 invoice-files: stores/{storeId}/invoices/...  ⇒ store_id en folder[2]
create policy "tenant_manage_invoice_files" on storage.objects
  for all to authenticated
  using (bucket_id = 'invoice-files'
         and (storage.foldername(name))[1] = 'stores'
         and (storage.foldername(name))[2] = public.get_store_id()::text)
  with check (bucket_id = 'invoice-files'
              and (storage.foldername(name))[1] = 'stores'
              and (storage.foldername(name))[2] = public.get_store_id()::text);

-- 3.5 sii_files: legacy/huérfano, se mantiene la forma de 038 ({storeId}/...)
create policy "tenant_manage_sii_files" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii_files'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii_files'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

-- ---------------------------------------------------------------------------
-- 4. Post-condiciones fail-closed
-- ---------------------------------------------------------------------------
do $post$
declare
  r record;
  v_actual boolean;
begin
  -- 4.1 Los 5 buckets existen con el flag `public` esperado.
  for r in
    select * from (values
      ('store-logos',     true),
      ('site-assets',     true),
      ('sii-xml-archive', false),
      ('invoice-files',   false),
      ('sii_files',       false)
    ) as t(id, pub)
  loop
    select b.public into v_actual from storage.buckets b where b.id = r.id;
    if not found then
      raise exception '044 FAIL-CLOSED: bucket % no existe tras §1', r.id;
    end if;
    if v_actual is distinct from r.pub then
      raise exception '044 FAIL-CLOSED: bucket % tiene public=% (esperado %)', r.id, v_actual, r.pub;
    end if;
  end loop;

  -- 4.2 La policy de lectura pública heredada no existe.
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname = 'public_read_store_logos'
  ) then
    raise exception '044 FAIL-CLOSED: public_read_store_logos sigue en storage.objects';
  end if;

  -- 4.3 Ninguna policy de storage.objects con predicado literal `true`.
  for r in
    select policyname, cmd from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and (btrim(coalesce(with_check, '')) in ('true','(true)')
            or btrim(coalesce(qual, '')) in ('true','(true)'))
  loop
    raise exception '044 FAIL-CLOSED: policy de escritura sin restricción: % (cmd=%)', r.policyname, r.cmd;
  end loop;

  -- 4.4 Toda escritura sobre nuestros buckets acota por tienda o por rol de
  --     plataforma, y ninguna es visible a anon/PUBLIC.
  for r in
    select policyname, cmd, roles, qual, with_check
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and (   (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''sii_files''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''sii-xml-archive''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''invoice-files''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''store-logos''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''site-assets''%')
  loop
    if r.roles && array['public','anon']::name[] then
      raise exception '044 FAIL-CLOSED: policy de escritura % visible a anon/PUBLIC (roles=%)',
        r.policyname, array_to_string(r.roles, ',');
    end if;
    if not ((coalesce(r.qual,'') || ' ' || coalesce(r.with_check,'')) like '%is_platform_role%')
       and not ((coalesce(r.qual,'') || ' ' || coalesce(r.with_check,'')) like '%foldername%'
                and (coalesce(r.qual,'') || ' ' || coalesce(r.with_check,'')) like '%get_store_id%') then
      raise exception '044 FAIL-CLOSED: policy de escritura % sin acotar por tienda ni por rol', r.policyname;
    end if;
  end loop;

  -- 4.5 Todo bucket con policy DELETE tiene además una policy SELECT/ALL
  --     acotada: PostgreSQL aplica las SELECT policies al borrar, así que un
  --     DELETE sin SELECT visible afectaría 0 filas (letra muerta).
  for r in
    select b.id
      from (values ('store-logos'),('site-assets'),('sii-xml-archive'),('invoice-files'),('sii_files')) as b(id)
     where exists (
             select 1 from pg_policies p
              where p.schemaname = 'storage' and p.tablename = 'objects' and p.cmd = 'DELETE'
                and (coalesce(p.qual,'') || ' ' || coalesce(p.with_check,'')) like '%''' || b.id || '''%')
       and not exists (
             select 1 from pg_policies s
              where s.schemaname = 'storage' and s.tablename = 'objects'
                and s.cmd in ('SELECT','ALL')
                and (coalesce(s.qual,'') || ' ' || coalesce(s.with_check,'')) like '%''' || b.id || '''%')
  loop
    raise exception '044 FAIL-CLOSED: bucket % con policy DELETE pero sin SELECT: el borrado sería inerte', r.id;
  end loop;

  raise notice '044 §4: post-condiciones OK (5 buckets, sin lecturas públicas heredadas, 0 escrituras con true)';
end
$post$;

commit;

insert into supabase_migrations.schema_migrations (version, name)
values ('044', 'storage_buckets_and_policies')
on conflict (version) do nothing;


-- ===========================================================================
-- 045_products_soft_delete_and_updated_at.sql
-- ===========================================================================

-- 045_products_soft_delete_and_updated_at.sql
-- Propiedad: infra · tarjeta t_36f8d1f7 · rango 045+ según ADR-003
-- (043 = RLS por rol, 044 = Storage; no se toca la numeración reservada).
--
-- QUÉ HACE (y por qué)
--   `products` es la tabla que más drift acumuló contra el código: el admin y
--   /api/products pedían `is_active` y `updated_at`, que NO existen en la base
--   real (PostgREST 42703, verificado 2026-11-23 vía
--   `GET /rest/v1/products?select=is_active`). El legado
--   `scripts/database_master_init.sql` sí las tenía (esquema single-tenant); la
--   reescritura multi-tenant creó la tabla nueva sin ellas y quedaron campos
--   fantasma en la UI.
--
--   Esta migración agrega SOLO las dos columnas que tienen una semántica real y
--   un consumidor legítimo:
--     * `is_active`   → soft-delete del catálogo. Necesario porque el DELETE real
--                       del admin falla por FKs sin ON DELETE (`inventory.product_id`
--                       en 006 y `order_items.product_id`), y borrar de verdad
--                       rompe /api/admin/reports, que joinea order_items→products.
--     * `updated_at`  → fecha real de última modificación de la fila. Hoy la API
--                       devuelve `created_at` como updatedAt, que es una mentira
--                       para cualquier producto editado después de crearse.
--
--   NO agrega `low_stock_threshold`: el umbral es un dato OPERATIVO POR SUCURSAL
--   y ya vive en `inventory.min_stock` (único por product_id+branch_id, default 5).
--   `settings.pos_low_stock_threshold` es el DEFAULT de tienda para esa columna.
--   Tres fuentes de verdad para el mismo número fue exactamente el origen del bug.
--   Contrato completo: docs/arquitectura/CONTRATO-PRODUCTS.md
--
-- COMPATIBILIDAD
--   La migración es NEUTRAL en comportamiento: todas las filas existentes quedan
--   `is_active = true` (lo que hoy se deriva en código) y `updated_at = created_at`
--   (lo que hoy se deriva en código). Ningún lector cambia de resultado hasta que
--   backend/frontend adopten los filtros (tarjetas hijas de t_36f8d1f7).
--
-- IDEMPOTENCIA
--   Segura de re-ejecutar: ADD COLUMN IF NOT EXISTS, UPDATE sólo sobre NULL,
--   CREATE OR REPLACE FUNCTION, DROP TRIGGER IF EXISTS antes de crear.
--
-- FAIL-CLOSED
--   Bloque final de post-condiciones: si algo no quedó como se esperaba, RAISE
--   EXCEPTION y el COMMIT no ocurre (todo el archivo es una transacción).
--   `lock_timeout` corto: si la tabla está bloqueada, falla en vez de encolarse
--   detrás de una transacción larga en producción.
--
-- ROLLBACK
--   supabase/rollbacks/045_products_soft_delete_and_updated_at.down.sql
--   (dropear `is_active` PIERDE qué productos estaban desactivados: exportar antes).
--
-- ADVERTENCIA: no se ha aplicado a ninguna base. Aplicar con autorización del
-- dueño y respaldo/PITR confirmado (docs/operacion/DEPLOY.md §7).

begin;

set local lock_timeout = '5s';

-- ===========================================================================
-- 1. Soft-delete: is_active
-- ===========================================================================
-- ADD COLUMN con DEFAULT constante no reescribe la tabla (PG >= 11).
alter table public.products
  add column if not exists is_active boolean not null default true;

comment on column public.products.is_active is
  'Soft-delete del catálogo. false = producto retirado: invisible en tienda, POS y bot, pero conserva historial de ventas (order_items). El admin lo escribe vía PATCH /api/products/[id]; nunca se borra la fila si tiene inventario o ventas.';

-- ===========================================================================
-- 2. updated_at + backfill
-- ===========================================================================
-- Se agrega nullable, se rellena y recién después se pone NOT NULL: si alguna
-- fila tuviera created_at NULL, el COALESCE evita que el SET NOT NULL falle.
alter table public.products
  add column if not exists updated_at timestamptz;

update public.products
   set updated_at = coalesce(created_at, now())
 where updated_at is null;

alter table public.products
  alter column updated_at set default now();

do $$
begin
  if not exists (select 1 from public.products where updated_at is null) then
    alter table public.products alter column updated_at set not null;
  else
    raise exception '045: quedaron filas con products.updated_at NULL tras el backfill';
  end if;
end $$;

comment on column public.products.updated_at is
  'Última modificación de la fila (la mantiene el trigger trg_products_touch_updated_at, incluidos cambios de stock). Para "cuándo se creó" usar created_at.';

-- ===========================================================================
-- 3. Trigger que mantiene updated_at
-- ===========================================================================
-- Mismo patrón que 041 (sii_documents_touch_updated_at): función por tabla con
-- search_path fijo para no disparar el lint function_search_path_mutable.
create or replace function public.products_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_products_touch_updated_at on public.products;
create trigger trg_products_touch_updated_at
  before update on public.products
  for each row
  execute function public.products_touch_updated_at();

-- Sin índice nuevo a propósito: el catálogo más grande hoy son 1742 filas y el
-- filtro por (store_id, is_active) lo resuelve el planner sin ayuda. Agregar un
-- índice parcial acá sólo sumaría lints de "unused index" (ver 040).

-- ===========================================================================
-- 4. Post-condiciones (fail-closed)
-- ===========================================================================
do $$
declare
  fallos text[] := array[]::text[];
  n_inactivos integer;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'is_active'
  ) then
    fallos := fallos || 'falta la columna products.is_active'::text;
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'updated_at'
       and is_nullable = 'NO'
  ) then
    fallos := fallos || 'products.updated_at no quedó NOT NULL'::text;
  end if;

  if exists (select 1 from public.products where updated_at is null) then
    fallos := fallos || 'hay filas con updated_at NULL'::text;
  end if;

  if not exists (
    select 1
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'products'
       and t.tgname = 'trg_products_touch_updated_at'
       and not t.tgisinternal
       and t.tgenabled <> 'D'
  ) then
    fallos := fallos || 'falta el trigger trg_products_touch_updated_at'::text;
  end if;

  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'products_touch_updated_at'
  ) then
    fallos := fallos || 'falta la función public.products_touch_updated_at()'::text;
  end if;

  -- Invariante de negocio: ninguna fila puede quedar sin estado explícito.
  select count(*) into n_inactivos from public.products where is_active is null;
  if n_inactivos > 0 then
    fallos := fallos || format('hay %s filas con is_active NULL', n_inactivos);
  end if;

  if array_length(fallos, 1) > 0 then
    raise exception '045 post-condición fallida: %', array_to_string(fallos, ' | ');
  end if;

  raise notice '045 OK: products.is_active + products.updated_at + trigger aplicados.';
end $$;

commit;

insert into supabase_migrations.schema_migrations (version, name)
values ('045', 'products_soft_delete_and_updated_at')
on conflict (version) do nothing;


-- ===========================================================================
-- 046_products_search_indexes.sql
-- ===========================================================================

-- 046_products_search_indexes.sql
-- Propiedad: infra · tarjeta t_fce43491 (origen: t_8bf011cc, commit 0d202bf)
--
-- QUÉ HACE
--   Índices para los tres accesos que hace GET /api/products desde el fix de
--   t_8bf011cc (donde el filtrado dejó de hacerse en JS):
--
--     a) listado paginado  -> where store_id = $1 order by name, id limit/offset
--     b) búsqueda          -> where store_id = $1 and (name|sku|barcode ilike '%term%')
--     c) categoría         -> where store_id = $1 and category in (...) order by name, id
--
--   Hoy `public.products` sólo tiene idx_products_sku e idx_products_barcode
--   (migraciones 019/020, ambos btree sobre columnas sueltas): no hay ningún
--   índice que empiece por store_id, así que todo listado es Seq Scan + Sort.
--   Un ILIKE '%term%' además no puede usar un btree: necesita trigramas (pg_trgm).
--
-- ÍNDICES Y POR QUÉ CADA UNO
--   idx_products_store_name      btree (store_id, name, id)
--       Sirve el listado de una tienda ya ordenado por (name, id); el `id` está
--       incluido porque el route pagina con (name, id) como clave estable.
--   idx_products_store_category  btree (store_id, category, name, id)
--       Filtro por categoría + orden; el sufijo (name, id) permite entregar el
--       orden sin Sort, también con `category in (a, b)` (MergeAppend).
--   idx_products_{name,sku,barcode}_trgm  gin (... gin_trgm_ops)
--       Los tres son necesarios aunque sku/barcode estén casi vacíos hoy: el
--       route usa un OR de tres columnas y PostgreSQL sólo puede resolver un OR
--       con índices si TODAS las ramas son indexables (BitmapOr). Quitar el de
--       sku o el de barcode degrada la búsqueda completa a Seq Scan y deja el
--       índice de name inservible para esa consulta. Evidencia: REPORTE.
--
-- TRANSACCIÓN / CONCURRENCIA
--   El runner del repo (scripts/db-migrate.mjs) aplica cada archivo con
--   `psql --single-transaction`, y `CREATE INDEX CONCURRENTLY` no puede correr
--   dentro de un bloque de transacción. Por eso acá se usa CREATE INDEX normal:
--   con 1.764 filas (y ~100k) el build completo tarda < 1 s y el ACCESS EXCLUSIVE
--   se mantiene sólo durante el build. Si la tabla ya está en tráfico alto,
--   aplicar a mano el bloque CONCURRENTLY comentado al final (fuera de BEGIN) y
--   registrar la versión 046 en supabase_migrations.schema_migrations.
--
-- IDEMPOTENTE: `create extension if not exists` + `create index if not exists`.
-- ROLLBACK: supabase/rollbacks/046_products_search_indexes.down.sql
--
-- EXPLAIN de referencia (antes/después) y mediciones: REPORTE_t_fce43491.md

-- 1) Trigramas para los ILIKE '%term%'. En Supabase la extensión suele vivir en
--    `extensions`; acá se crea si falta y, si ya existía en un schema que no está
--    en el search_path, se agrega SÓLO a esta sesión para que `gin_trgm_ops`
--    resuelva. Sin esto, la migración aborta con:
--      ERROR: operator class "gin_trgm_ops" does not exist for access method "gin"
create extension if not exists pg_trgm;

do $$
declare
  trgm_schema text;
begin
  select n.nspname into trgm_schema
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm';

  if trgm_schema is null then
    raise exception '046: pg_trgm no quedó instalada (revisar permisos del rol que aplica la migración)';
  end if;

  if not exists (select 1 from unnest(current_schemas(false)) as cs where cs = trgm_schema) then
    perform set_config('search_path',
                       current_setting('search_path') || ', ' || quote_ident(trgm_schema),
                       false);
    raise notice '046: pg_trgm vive en "%"; agregado al search_path de esta sesión', trgm_schema;
  end if;

  raise notice '046: pg_trgm schema = %', trgm_schema;
end $$;

-- 2) Listado paginado: filtro por tienda + orden estable (name, id).
create index if not exists idx_products_store_name
  on public.products (store_id, name, id);

-- 3) Categoría: el route filtra con igualdad exacta sobre los valores reales de
--    la columna (ej. 'Lácteos') y ordena por (name, id).
create index if not exists idx_products_store_category
  on public.products (store_id, category, name, id);

-- 4) Búsqueda por ILIKE '%term%' sobre las tres columnas del OR.
create index if not exists idx_products_name_trgm
  on public.products using gin (name gin_trgm_ops);
create index if not exists idx_products_sku_trgm
  on public.products using gin (sku gin_trgm_ops);
create index if not exists idx_products_barcode_trgm
  on public.products using gin (barcode gin_trgm_ops);

-- ─────────────────────────────────────────────────────────────────────────────
-- VARIANTE PARA TABLA GRANDE / EN VIVO (aplicar a mano, NO dentro de BEGIN y
-- NO con `psql --single-transaction`). Idempotente, se puede cortar y repetir;
-- un índice que quedó INVALID se borra y se vuelve a crear.
--
--   create extension if not exists pg_trgm;
--   create index concurrently if not exists idx_products_store_name
--     on public.products (store_id, name, id);
--   create index concurrently if not exists idx_products_store_category
--     on public.products (store_id, category, name, id);
--   create index concurrently if not exists idx_products_name_trgm
--     on public.products using gin (name gin_trgm_ops);
--   create index concurrently if not exists idx_products_sku_trgm
--     on public.products using gin (sku gin_trgm_ops);
--   create index concurrently if not exists idx_products_barcode_trgm
--     on public.products using gin (barcode gin_trgm_ops);
--   insert into supabase_migrations.schema_migrations (version, name)
--     values ('046', '046_products_search_indexes.sql') on conflict (version) do nothing;
-- ─────────────────────────────────────────────────────────────────────────────

insert into supabase_migrations.schema_migrations (version, name)
values ('046', 'products_search_indexes')
on conflict (version) do nothing;


-- ===========================================================================
-- 047_anon_catalog_fail_closed.sql
-- ===========================================================================

-- 047_anon_catalog_fail_closed.sql
-- Propiedad: infra · tarjeta t_c7315633 · rango 047+ según ADR-003
-- (043 = RLS por rol y 044 = Storage están reservados: no se tocan).
--
-- PROBLEMA (verificado en vivo 2026-11-23, PostgREST contra la base real)
--   Cualquier SELECT con la anon key devuelve
--     401 {"code":"42501","message":"permission denied for function get_store_id"}
--   en TODAS las tablas de tienda: 23/23 probadas. `stores` es la única que
--   responde 200 [] porque no tiene store_isolation_policy. No es un filtro de
--   filas: la sentencia ABORTA.
--   Causa: las policies de 025/026/034 se crearon sin `TO`, o sea para PUBLIC
--   (que incluye anon), y su expresión llama a public.get_store_id(), función
--   que 039/040 revocaron de PUBLIC y anon (es SECURITY DEFINER). PostgreSQL
--   evalúa la policy para anon, no puede ejecutar la función y falla la query
--   completa en vez de filtrar filas.
--
-- DECISIÓN DE MODELO (el enunciado pedía elegir uno de los dos caminos)
--   Elegido: (A) el catálogo NO se lee con la anon key por PostgREST.
--   Fundamento, en orden de peso:
--     1. La doctrina del proyecto ya lo decidió: 038 eliminó
--        "Allow public read for products/categories" y
--        docs/seguridad/CHECKLIST_SEGURIDAD.md §0.1 T6 exige que el storefront
--        lea con AdminClient + `.eq('store_id')` resuelto por Host, mientras
--        T1 prohíbe `USING(true)` sobre datos de tienda.
--     2. Con RLS no existe forma de acotar anon "a su tienda" por fila: anon no
--        tiene auth.uid(), get_store_id() le devuelve NULL, y el filtro
--        `?store_id=eq.X` de la URL es un WHERE que se aplica DESPUÉS de RLS:
--        no puede autorizar nada. Las dos alternativas reales eran
--        `USING(true)` (= catálogo de todas las tiendas, viola T1 y el caso
--        negativo pedido) o un header de request (= spoofeable desde el
--        navegador y no llega a Realtime, que evalúa RLS sin
--        request.headers).
--     3. No hay consumidor anónimo legítimo: el storefront SSR lee
--        /api/products con service_role y el único consumidor anónimo de
--        `products` es RealTimeStockBadge, que hoy NO se activa (0 productos
--        con is_realtime_tracked=true, verificado en vivo).
--   Rechazado: (B) devolver EXECUTE de get_store_id() a anon. No aporta nada
--   (con auth.uid() NULL la función devuelve NULL → 0 filas), vuelve a abrir el
--   lint `anon-definer` que 040 cerró y deja una función SECURITY DEFINER
--   invocable como RPC pública.
--
-- QUÉ HACE
--   1. Reescribe TODA policy que (a) sea visible para PUBLIC/anon y (b) evalúe
--      get_store_id() — hoy 26: las 23 store_isolation_policy de 025/026 más
--      admin_total y manager_profile_access (profiles) y "System can insert
--      logs" (sii_logs) de 034 — conservando el MISMO cmd, qual y with_check,
--      pero `to authenticated`. No cambia la semántica para authenticated: solo
--      saca a anon de la evaluación. Idempotente (a la segunda pasada no
--      encuentra nada que reescribir).
--   2. Revoca a anon en las dos tablas del storefront (products, categories).
--      Motivo: sin grant la respuesta es 401 42501 "permission denied for
--      table" — explícita y diagnosticable — en vez de 200 [] silencioso, que
--      haría que la home SSR sirva un catálogo VACÍO sin disparar su fallback
--      (src/app/(shop)/page.tsx reintenta sólo con 42501/42703). Mismo criterio
--      que 041 ya aplicó a sii_document_events.
--   3. Fail-closed: aborta la transacción si queda alguna policy con
--      get_store_id() visible para PUBLIC/anon, si anon conserva EXECUTE de
--      get_store_id(), o si anon conserva SELECT en products/categories.
--
-- NO TOCA
--   get_store_id() ni sus grants (039/040 quedan intactos), nada de
--   authenticated/service_role, ninguna fila de datos, ni las policies que no
--   referencian get_store_id() (auth.uid() con anon devuelve NULL y filtra sin
--   error, no rompe nada).
--
-- ORDEN / PRERREQUISITO
--   No depende de 045/046. Aplicar con SQL Editor o
--   `psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f <este archivo>`.
--
-- VERIFICACIÓN
--   Lab reproducible (PostgreSQL real, sin credenciales):
--     node supabase/verify/047/run.mjs
--   Contra el proyecto real, después de aplicar:
--     node --env-file=.env.local supabase/verify/047/run-live.mjs
--
-- ROLLBACK
--   supabase/rollbacks/047_anon_catalog_fail_closed.down.sql

begin;

-- ---------------------------------------------------------------------------
-- 1. Sacar a anon de la evaluación de get_store_id() sin cambiar la semántica
--    para authenticated. El qual/with_check se copian VERBATIM de pg_policies:
--    no se reescriben expresiones (el lint auth_rls_initplan de 040 §8.1 queda
--    pendiente y se atiende aparte, no acá).
-- ---------------------------------------------------------------------------
do $$
declare
  p record;
  v_sql text;
  v_count integer := 0;
  v_ya_auth integer := 0;
  v_tablas text := '';
begin
  for p in
    select schemaname, tablename, policyname, permissive, cmd, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and roles && array['public', 'anon']::name[]
       and (qual ilike '%get_store_id%' or with_check ilike '%get_store_id%')
     order by tablename, policyname
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);

    v_sql := format(
      'create policy %I on %I.%I as %s for %s to authenticated',
      p.policyname, p.schemaname, p.tablename,
      case when p.permissive = 'RESTRICTIVE' then 'restrictive' else 'permissive' end,
      case p.cmd
        when 'ALL' then 'all'
        when 'SELECT' then 'select'
        when 'INSERT' then 'insert'
        when 'UPDATE' then 'update'
        when 'DELETE' then 'delete'
        else lower(p.cmd)
      end
    );
    if p.qual is not null then
      v_sql := v_sql || format(' using (%s)', p.qual);
    end if;
    if p.with_check is not null then
      v_sql := v_sql || format(' with check (%s)', p.with_check);
    end if;

    execute v_sql;
    v_count := v_count + 1;
    if position(',' || p.tablename || ',' in ',' || v_tablas || ',') = 0 then
      v_tablas := case when v_tablas = '' then p.tablename else v_tablas || ', ' || p.tablename end;
    end if;
  end loop;

  if v_count = 0 then
    -- Re-aplicar 047 sobre una base ya migrada debe ser un no-op exitoso: las
    -- policies siguen con get_store_id() pero ya en authenticated.
    select count(*) into v_ya_auth
      from pg_policies
     where schemaname = 'public'
       and roles = array['authenticated']::name[]
       and (qual ilike '%get_store_id%' or with_check ilike '%get_store_id%');

    if v_ya_auth = 0 then
      raise exception
        '047: no existe ninguna policy con get_store_id() (ni en PUBLIC/anon ni en authenticated). Catálogo inesperado: abortar sin cambios. Revisar pg_policies.';
    end if;

    raise notice '047 §1: ya aplicada — % policies con get_store_id() están en authenticated y ninguna es visible para PUBLIC/anon; no hay nada que reescribir', v_ya_auth;
  end if;

  if v_count > 0 and v_count < 20 then
    raise warning
      '047: se reescribieron % policies (esperado 26 = 23 store_isolation_policy + 3 de 034). Revisar pg_policies: %', v_count, v_tablas;
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and roles && array['public', 'anon']::name[]
       and (qual ilike '%get_store_id%' or with_check ilike '%get_store_id%')
  ) then
    raise exception '047 FAIL-CLOSED: quedan policies con get_store_id() visibles para PUBLIC/anon. Rollback automático.';
  end if;

  if has_function_privilege('anon', 'public.get_store_id()', 'execute') then
    raise exception '047 FAIL-CLOSED: anon conserva EXECUTE en public.get_store_id(). 039/040 deben seguir vigentes; no se re-granta en 047.';
  end if;

  raise notice '047 §1: % policies reescritas a TO authenticated (tablas: %)', v_count, v_tablas;
  raise notice '047 §1: 0 policies con get_store_id() visibles para PUBLIC/anon, verificado en pg_policies';
  raise notice '047 §1: anon NO tiene EXECUTE en public.get_store_id(), verificado';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Nevera de privilegios del storefront: anon no necesita estas tablas.
--    El storefront lee por /api/products (service_role, resuelto por Host).
-- ---------------------------------------------------------------------------
revoke all on table public.products from anon;
revoke all on table public.categories from anon;

do $$
begin
  if has_table_privilege('anon', 'public.products', 'select') then
    raise exception '047 FAIL-CLOSED: anon conserva SELECT en public.products';
  end if;
  if has_table_privilege('anon', 'public.categories', 'select') then
    raise exception '047 FAIL-CLOSED: anon conserva SELECT en public.categories';
  end if;
  raise notice '047 §2: anon sin privilegios en products/categories (401 42501 explícito, no 200 [])';
end $$;

commit;

-- ---------------------------------------------------------------------------
-- VERIFICACIÓN ESPERADA TRAS APLICAR (correr como anon y como service_role)
-- ---------------------------------------------------------------------------
-- anon  GET /rest/v1/products?select=id,name&limit=1
--       → 401 {"code":"42501","message":"permission denied for table products"}
--         (antes: "... for function get_store_id" — la query abortaba con cualquier filtro)
-- anon  GET /rest/v1/categories?...                    → 401 42501 tabla
-- anon  GET /rest/v1/orders?...                        → 200 []   (RLS filtra, ya no aborta)
-- anon  GET /rest/v1/profiles|settings|inventory|sii_* → 200 []   (idem)
-- anon  POST /rest/v1/rpc/get_store_id                 → 401 42501 función (039/040 intactos)
-- anon  POST /rest/v1/rpc/get_store_by_domain          → 200      (branding público sigue vivo)
-- svc   GET /rest/v1/products?store_id=eq.<A>          → 200 con filas (catálogo real intacto)
-- auth  (sesión real) select products                  → solo filas de su tienda, y escritura
--                                                         a otra tienda sigue bloqueada 42501
--
-- Automatizable: node --env-file=.env.local supabase/verify/047/run-live.mjs

insert into supabase_migrations.schema_migrations (version, name)
values ('047', 'anon_catalog_fail_closed')
on conflict (version) do nothing;


-- ===========================================================================
-- 048_stores_supervisor_pin_hash.sql
-- ===========================================================================

-- 048_stores_supervisor_pin_hash.sql
--
-- A-05 (informe INFORME_AUTH_AUTHZ): `stores.config->>'supervisorPin'` guardaba
-- el PIN de supervisor en texto plano y `tenant_select_own_store` (038) dejaba
-- leer la fila completa a CUALQUIER miembro del tenant, incluido `customer`.
--
-- Esta migración es el delta de A-05; la matriz general de RLS por rol sigue
-- siendo la 043 (`043_rls_role_scoped_policies.sql`), que no se re-implementa
-- acá. Cambios:
--
--   1. `stores.supervisor_pin_hash` (bcrypt vía pgcrypto). Backfill desde
--      `config->>'supervisorPin'` y eliminación de la clave en claro.
--   2. Trigger que descarta `supervisorPin` de `config` en cualquier INSERT/
--      UPDATE: ningún escritor (incluido el frontend viejo) puede reintroducir
--      el texto plano.
--   3. RPCs `set_store_supervisor_pin(pin)` / `verify_store_supervisor_pin(pin)`:
--      el hash nunca sale de la base; la verificación es server-side.
--   4. `authenticated` conserva SELECT por columna de `stores` EXCEPTO
--      `supervisor_pin_hash`. `anon` pierde el SELECT directo (el branding
--      público ya se sirve por `get_store_by_domain()`, ver 038).
--
-- Requiere: 043 aplicada (usa `public.get_store_id()` / `public.has_store_role()`).
-- Idempotente. Ejecutar en el SQL Editor o `npm run db:migrate`.

begin;

-- ---------------------------------------------------------------------------
-- 1. pgcrypto (Supabase lo trae instalado en `extensions`; por si acaso)
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 2. Columna dedicada + backfill del PIN existente
-- ---------------------------------------------------------------------------
alter table public.stores
  add column if not exists supervisor_pin_hash text;

comment on column public.stores.supervisor_pin_hash is
  'A-05: bcrypt del PIN de supervisor. Inaccesible para authenticated; solo RPCs set/verify.';

do $backfill$
begin
  -- Solo tiendas con PIN en claro. `crypt`+`gen_salt('bf', 10)` = bcrypt.
  update public.stores
     set supervisor_pin_hash = extensions.crypt(
           (config->>'supervisorPin')::text,
           extensions.gen_salt('bf', 10)
         ),
         config = config - 'supervisorPin'
   where config ? 'supervisorPin'
     and nullif(btrim(config->>'supervisorPin'), '') is not null;

  -- Claves vacías/nulas: se eliminan igual, sin hash (quedan sin PIN).
  update public.stores
     set config = config - 'supervisorPin'
   where config ? 'supervisorPin';
end
$backfill$;

-- ---------------------------------------------------------------------------
-- 3. Trigger: prohibido re-introducir `supervisorPin` en config
-- ---------------------------------------------------------------------------
create or replace function public.strip_store_supervisor_pin()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $strip$
begin
  if new.config is not null and new.config ? 'supervisorPin' then
    new.config := new.config - 'supervisorPin';
  end if;
  return new;
end;
$strip$;

revoke all on function public.strip_store_supervisor_pin() from public, anon, authenticated;

drop trigger if exists strip_store_supervisor_pin on public.stores;
create trigger strip_store_supervisor_pin
  before insert or update on public.stores
  for each row
  execute function public.strip_store_supervisor_pin();

-- ---------------------------------------------------------------------------
-- 4. RPCs de PIN (el hash nunca se expone)
-- ---------------------------------------------------------------------------
create or replace function public.set_store_supervisor_pin(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $setpin$
declare
  v_store uuid := public.get_store_id();
begin
  if v_store is null then
    raise exception 'sin tienda asociada' using errcode = '42501';
  end if;

  -- Solo gestión de la tienda puede fijar/cambiar el PIN.
  if not public.has_store_role(array['owner', 'admin', 'manager']) then
    raise exception 'prohibido' using errcode = '42501';
  end if;

  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'PIN inválido: debe tener entre 4 y 8 dígitos' using errcode = '22023';
  end if;

  update public.stores
     set supervisor_pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10))
   where id = v_store;

  return found;
end;
$setpin$;

create or replace function public.verify_store_supervisor_pin(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $verifypin$
declare
  v_store uuid := public.get_store_id();
  v_hash  text;
begin
  if v_store is null then
    return false;
  end if;

  -- Lo usa el POS: caja o gestión. Un `customer` no.
  if not public.has_store_role(array['owner', 'admin', 'manager', 'cashier']) then
    raise exception 'prohibido' using errcode = '42501';
  end if;

  select s.supervisor_pin_hash
    into v_hash
    from public.stores s
   where s.id = v_store;

  if v_hash is null or p_pin is null or p_pin = '' then
    return false;
  end if;

  return v_hash = extensions.crypt(p_pin, v_hash);
end;
$verifypin$;

create or replace function public.store_has_supervisor_pin()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $haspin$
declare
  v_store uuid := public.get_store_id();
begin
  if v_store is null then
    return false;
  end if;
  if not public.has_store_role(array['owner', 'admin', 'manager', 'cashier']) then
    raise exception 'prohibido' using errcode = '42501';
  end if;
  return exists (
    select 1 from public.stores s
     where s.id = v_store and s.supervisor_pin_hash is not null
  );
end;
$haspin$;

revoke all on function public.set_store_supervisor_pin(text) from public, anon;
revoke all on function public.verify_store_supervisor_pin(text) from public, anon;
revoke all on function public.store_has_supervisor_pin() from public, anon;

grant execute on function public.set_store_supervisor_pin(text) to authenticated;
grant execute on function public.verify_store_supervisor_pin(text) to authenticated;
grant execute on function public.store_has_supervisor_pin() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. SELECT por columna: authenticated ve stores, nunca supervisor_pin_hash
--    (Supabase concede SELECT a nivel de tabla por defecto; hay que revocarlo
--    y volver a conceder columna por columna. Las columnas futuras quedan
--    denegadas por defecto: fail-closed.)
-- ---------------------------------------------------------------------------
do $grants$
declare
  c record;
begin
  execute 'revoke select on public.stores from authenticated';
  execute 'revoke select on public.stores from anon';

  for c in
    select column_name
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'stores'
       and column_name <> 'supervisor_pin_hash'
     order by ordinal_position
  loop
    execute format('grant select (%I) on public.stores to authenticated', c.column_name);
  end loop;
end
$grants$;

commit;

-- ---------------------------------------------------------------------------
-- Verificación sugerida (service_role / SQL Editor):
--   select id, name, config ? 'supervisorPin' as plaintext_pin,
--          supervisor_pin_hash is not null as has_hash
--     from public.stores order by name;
--   -- authenticated (psql con set role) no debe poder leer la columna:
--   --   select supervisor_pin_hash from public.stores;  -> 42501
--   --   select public.verify_store_supervisor_pin('1234'); -> boolean
-- ---------------------------------------------------------------------------

insert into supabase_migrations.schema_migrations (version, name)
values ('048', 'stores_supervisor_pin_hash')
on conflict (version) do nothing;


-- ===========================================================================
-- 049_store_supervisor_pin_lockout.sql
-- ===========================================================================

-- 049_store_supervisor_pin_lockout.sql
--
-- Rate-limit / lockout de `public.verify_store_supervisor_pin(p_pin text)`.
--
-- Contexto: la 048 expuso la verificación del PIN (4–8 dígitos) a
-- `authenticated` (owner/admin/manager/cashier). Sin freno, un `cashier`
-- autenticado podía llamar `/rest/v1/rpc/verify_store_supervisor_pin` en bucle
-- desde PostgREST y agotar el espacio de 4 dígitos (10.000 combinaciones) en
-- minutos. El modal del POS no puede throttlear (es cliente) y A-08 sólo cubrió
-- el rate-limit de las rutas HTTP de auth (`src/lib/ratelimit.ts`, Upstash),
-- que no protege una RPC invocada directo contra PostgREST.
--
-- Estrategia (equivalente en espíritu a A-08: 5 intentos / 15 min):
--   * Contador por (store_id, user_id) en `store_supervisor_pin_attempts`.
--     La clave incluye el usuario de sesión (`auth.uid()`), así que el bloqueo
--     es individual: un cajero no puede bloquear a otro ni al supervisor.
--   * 5 fallos dentro de una ventana de 15 minutos → lockout de 15 minutos.
--   * Lockouts consecutivos duplican la espera (15 m → 30 m → 1 h → … tope 24 h)
--     hasta que una verificación exitosa resetee el contador. Sin éxito no hay
--     reset, así que el ataque sostenido se vuelve inviable.
--   * 24 h sin intentos: el contador se considera frío y se resetea (perdona el
--     error ocasional sin regalar el escalamiento).
--   * Durante el lockout la RPC falla ANTES de leer el hash: no gasta bcrypt y,
--     sobre todo, no filtra si el PIN existe. Error `PT429` (PostgREST lo mapea
--     a HTTP 429 y supabase-js lo expone como `error.code = 'PT429'`), distinto
--     de `false` (PIN incorrecto) y de `42501` (rol sin permiso) para que el POS
--     pueda mostrar "demasiados intentos".
--   * Se audita el fallo y el lockout en `security_audit_log` (quién, cuándo,
--     cuántos) sin guardar NUNCA el PIN.
--
-- Requiere: 048 aplicada (RPC de PIN) y 043 (`get_store_id`/`has_store_role`).
-- La tabla NO es accesible por anon/authenticated: sólo la RPC SECURITY DEFINER.
-- Idempotente. Ejecutar en el SQL Editor o `npm run db:migrate`.

begin;

-- ---------------------------------------------------------------------------
-- 0. Preflight fail-closed
-- ---------------------------------------------------------------------------
do $pre$
begin
  if to_regprocedure('public.verify_store_supervisor_pin(text)') is null then
    raise exception '049 PREFLIGHT: falta public.verify_store_supervisor_pin(text) (aplicar 048 antes).';
  end if;
  if to_regprocedure('public.get_store_id()') is null
     or to_regprocedure('public.has_store_role(text[])') is null then
    raise exception '049 PREFLIGHT: faltan get_store_id()/has_store_role() (aplicar 043 antes).';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'anon') then
    raise exception '049 PREFLIGHT: faltan los roles anon/authenticated (entorno Supabase).';
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Tabla de intentos (una fila por usuario y tienda: tamaño acotado)
-- ---------------------------------------------------------------------------
create table if not exists public.store_supervisor_pin_attempts (
  store_id          uuid        not null references public.stores(id) on delete cascade,
  user_id           uuid        not null,
  window_started_at timestamptz not null default now(),
  failed_count      integer     not null default 0,
  lockout_count     integer     not null default 0,
  locked_until      timestamptz,
  last_attempt_at   timestamptz not null default now(),
  constraint store_supervisor_pin_attempts_pkey primary key (store_id, user_id),
  constraint store_supervisor_pin_attempts_failed_count_check
    check (failed_count >= 0 and failed_count <= 1000),
  constraint store_supervisor_pin_attempts_lockout_count_check
    check (lockout_count >= 0 and lockout_count <= 64)
);

comment on table public.store_supervisor_pin_attempts is
  '049: intentos fallidos del PIN de supervisor por (tienda, usuario). 5 fallos/15 min -> lockout 15 min con backoff exponencial (tope 24 h). Sin acceso directo para anon/authenticated; sólo verify_store_supervisor_pin().';

comment on column public.store_supervisor_pin_attempts.failed_count is
  'Fallos acumulados en la ventana vigente (se reinicia al expirar la ventana, al cumplirse un lockout o tras un PIN correcto).';
comment on column public.store_supervisor_pin_attempts.lockout_count is
  'Lockouts consecutivos sin verificación exitosa; la duración es base * 2^lockout_count (tope 24 h).';

create index if not exists store_supervisor_pin_attempts_locked_until_idx
  on public.store_supervisor_pin_attempts (locked_until)
  where locked_until is not null;

-- RLS + grants: la tabla es un artefacto interno del definer.
--   * ENABLE (sin FORCE): el dueño de la tabla (postgres) sigue pudiendo
--     escribirla desde la función SECURITY DEFINER —igual que el resto de
--     helpers de 043—; anon/authenticated no tienen grants ni policies.
--   * Sin policies: cualquier acceso directo por rol cliente queda denegado.
alter table public.store_supervisor_pin_attempts enable row level security;
revoke all on table public.store_supervisor_pin_attempts from public, anon, authenticated;
grant select, delete on table public.store_supervisor_pin_attempts to service_role;

-- ---------------------------------------------------------------------------
-- 2. verify_store_supervisor_pin con ventana + lockout
-- ---------------------------------------------------------------------------
create or replace function public.verify_store_supervisor_pin(p_pin text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $verifypin$
declare
  -- Parámetros del límite. Cambiarlos exige actualizar este comentario y la
  -- tarjeta de verificación (supabase/verify/049).
  c_window       constant interval := interval '15 minutes';  -- ventana de conteo
  c_max_attempts constant integer  := 5;                      -- fallos por ventana
  c_base_lockout constant interval := interval '15 minutes';  -- lockout del 1er ciclo
  c_max_lockout  constant interval := interval '24 hours';    -- tope del backoff
  c_decay        constant interval := interval '24 hours';    -- inactividad que resetea

  v_store          uuid := public.get_store_id();
  v_user           uuid := auth.uid();
  v_hash           text;
  v_failed         integer;
  v_lockout_count  integer;
  v_locked_until   timestamptz;
  v_window_started timestamptz;
  v_last_attempt   timestamptz;
  v_lockout        interval;
  v_new_count      integer;
  v_is_lockout     boolean := false;
begin
  if v_store is null then
    return false;
  end if;

  -- Lo usa el POS: caja o gestión. Un `customer` no.
  if not public.has_store_role(array['owner', 'admin', 'manager', 'cashier']) then
    raise exception 'prohibido' using errcode = '42501';
  end if;

  -- Sin identidad no hay contador ni lockout posible: fail-closed.
  if v_user is null then
    return false;
  end if;

  -- 2.1 Fila del contador on-demand (el par (store,user) es la PK).
  insert into public.store_supervisor_pin_attempts (store_id, user_id)
  values (v_store, v_user)
  on conflict (store_id, user_id) do nothing;

  -- 2.2 Estado actual bajo lock de fila: dos intentos concurrentes del mismo
  --     usuario se serializan y no pueden saltarse el umbral.
  select failed_count, lockout_count, locked_until, window_started_at, last_attempt_at
    into v_failed, v_lockout_count, v_locked_until, v_window_started, v_last_attempt
    from public.store_supervisor_pin_attempts
   where store_id = v_store
     and user_id = v_user
   for update;

  -- 2.3 Lockout vigente: se corta ANTES de tocar el hash (no filtra si el PIN
  --     existe y no gasta bcrypt). RAISE aborta la transacción: no se registra
  --     el intento bloqueado (evita amplificación de escritura bajo ataque).
  if v_locked_until is not null and v_locked_until > now() then
    raise exception 'demasiados intentos: PIN de supervisor bloqueado temporalmente'
      using errcode = 'PT429',
            detail = format('reintentar en %s segundos',
                            greatest(1, ceil(extract(epoch from (v_locked_until - now())))::integer)),
            hint = 'Bloqueo por usuario y tienda; no depende de si el PIN existe.';
  end if;

  -- 2.4 Ventana vencida, lockout cumplido o inactividad prolongada → contador
  --     limpio. El lockout_count sólo se resetea con el decay (24 h sin
  --     intentos) o con un PIN correcto.
  if v_locked_until is not null
     or v_window_started <= now() - c_window
     or v_last_attempt <= now() - c_decay then
    update public.store_supervisor_pin_attempts
       set failed_count = 0,
           window_started_at = now(),
           locked_until = null,
           lockout_count = case when v_last_attempt <= now() - c_decay then 0 else lockout_count end
     where store_id = v_store
       and user_id = v_user;

    v_failed := 0;
    if v_last_attempt <= now() - c_decay then
      v_lockout_count := 0;
    end if;
    v_locked_until := null;
  end if;

  -- 2.5 Verificación real contra el bcrypt.
  select s.supervisor_pin_hash
    into v_hash
    from public.stores s
   where s.id = v_store;

  if v_hash is null or p_pin is null or p_pin = '' then
    -- No hay PIN que adivinar: no consume intentos.
    return false;
  end if;

  if v_hash = extensions.crypt(p_pin, v_hash) then
    -- Éxito: reset total, incluido el escalamiento del backoff.
    delete from public.store_supervisor_pin_attempts
     where store_id = v_store
       and user_id = v_user;
    return true;
  end if;

  -- 2.6 Fallo: incrementar el contador y, al llegar al umbral, fijar lockout.
  v_failed := coalesce(v_failed, 0);
  v_lockout_count := coalesce(v_lockout_count, 0);
  v_new_count := v_failed + 1;

  if v_new_count >= c_max_attempts then
    v_is_lockout := true;
    v_lockout := least(c_base_lockout * (2 ^ v_lockout_count), c_max_lockout);

    update public.store_supervisor_pin_attempts
       set failed_count = 0,
           window_started_at = now(),
           lockout_count = v_lockout_count + 1,
           locked_until = now() + v_lockout,
           last_attempt_at = now()
     where store_id = v_store
       and user_id = v_user;
  else
    update public.store_supervisor_pin_attempts
       set failed_count = v_new_count,
           locked_until = null,
           last_attempt_at = now()
     where store_id = v_store
       and user_id = v_user;
  end if;

  -- 2.7 Auditoría del fallo (sin PIN). Best-effort: el control es el contador
  --     de arriba; un fallo del log no puede romper el POS ni autorizar nada.
  begin
    if to_regclass('public.security_audit_log') is not null then
      insert into public.security_audit_log
        (actor, table_name, operation, record_id, store_id, changed_columns,
         old_values, new_values)
      values (
        v_user,
        'store_supervisor_pin_attempts',
        case when v_is_lockout then 'pin_lockout' else 'pin_verify_failed' end,
        v_user::text,
        v_store,
        array['failed_count', 'lockout_count', 'locked_until'],
        jsonb_build_object('failed_count', v_failed),
        jsonb_build_object(
          'failed_count', case when v_is_lockout then 0 else v_new_count end,
          'lockout_count', v_lockout_count + case when v_is_lockout then 1 else 0 end,
          'locked_until', case when v_is_lockout then (now() + v_lockout)::text else null end
        )
      );
    end if;
  exception
    when others then
      -- El control es el contador; la auditoría no puede romper el POS ni
      -- autorizar nada. Se deja rastro en el log del servidor, no en silencio.
      raise warning '049: no se pudo auditar el intento fallido del PIN (%): %', sqlstate, sqlerrm;
  end;

  return false;
end;
$verifypin$;

comment on function public.verify_store_supervisor_pin(text) is
  '048/049: verifica el PIN de supervisor server-side (bcrypt). A-08-equivalente: 5 fallos/15 min por (tienda, usuario) -> lockout 15 min con backoff exponencial (tope 24 h) y reset con PIN correcto. Durante el lockout lanza SQLSTATE PT429 (HTTP 429 en PostgREST) sin leer el hash, de modo que no revela si el PIN existe; PIN incorrecto = false; rol sin permiso = 42501.';

revoke all on function public.verify_store_supervisor_pin(text) from public, anon;
grant execute on function public.verify_store_supervisor_pin(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Post-condición fail-closed: si algo quedó a medias, abortar el commit.
-- ---------------------------------------------------------------------------
do $post$
declare
  v_def text;
begin
  if to_regclass('public.store_supervisor_pin_attempts') is null then
    raise exception '049 POST: falta public.store_supervisor_pin_attempts';
  end if;

  if not exists (
    select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'store_supervisor_pin_attempts'
       and c.relrowsecurity
  ) then
    raise exception '049 POST: RLS no está habilitada en store_supervisor_pin_attempts';
  end if;

  if has_table_privilege('anon', 'public.store_supervisor_pin_attempts', 'select')
     or has_table_privilege('authenticated', 'public.store_supervisor_pin_attempts', 'select')
     or has_table_privilege('authenticated', 'public.store_supervisor_pin_attempts', 'insert')
     or has_table_privilege('authenticated', 'public.store_supervisor_pin_attempts', 'update')
     or has_table_privilege('authenticated', 'public.store_supervisor_pin_attempts', 'delete') then
    raise exception '049 POST: anon/authenticated conservan privilegios sobre store_supervisor_pin_attempts';
  end if;

  select pg_get_functiondef(p.oid)
    into v_def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'verify_store_supervisor_pin'
     and pg_get_function_identity_arguments(p.oid) = 'p_pin text';

  if v_def is null then
    raise exception '049 POST: no existe public.verify_store_supervisor_pin(text)';
  end if;
  if v_def not ilike '%store_supervisor_pin_attempts%' or v_def not ilike '%PT429%' then
    raise exception '049 POST: verify_store_supervisor_pin quedó sin lockout';
  end if;
  if not (select prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'verify_store_supervisor_pin'
             and pg_get_function_identity_arguments(p.oid) = 'p_pin text') then
    raise exception '049 POST: verify_store_supervisor_pin no es SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', 'public.verify_store_supervisor_pin(text)', 'execute') then
    raise exception '049 POST: anon conserva EXECUTE sobre verify_store_supervisor_pin';
  end if;
  if not has_function_privilege('authenticated', 'public.verify_store_supervisor_pin(text)', 'execute') then
    raise exception '049 POST: authenticated perdió EXECUTE sobre verify_store_supervisor_pin';
  end if;
end
$post$;

commit;

-- ---------------------------------------------------------------------------
-- Verificación sugerida (service_role / SQL Editor):
--   -- estado del contador (no expone PINs):
--   select store_id, user_id, failed_count, lockout_count, locked_until,
--          last_attempt_at
--     from public.store_supervisor_pin_attempts order by last_attempt_at desc limit 50;
--   -- auditoría de fallos/bloqueos (sin PIN):
--   select occurred_at, actor, operation, store_id, new_values
--     from public.security_audit_log
--    where table_name = 'store_supervisor_pin_attempts'
--    order by occurred_at desc limit 50;
--
-- Códigos que ve el cliente (PostgREST / supabase-js):
--   PIN correcto .......................... data = true
--   PIN incorrecto / sin PIN configurado .. data = false
--   rol sin permiso (customer) ............ error.code = 42501   (HTTP 403)
--   lockout vigente ....................... error.code = PT429   (HTTP 429)
-- ---------------------------------------------------------------------------

insert into supabase_migrations.schema_migrations (version, name)
values ('049', 'store_supervisor_pin_lockout')
on conflict (version) do nothing;


-- ===========================================================================
-- 050_cookie_consents.sql
-- ===========================================================================

-- 050_cookie_consents.sql
--
-- Registro de consentimiento de cookies (Ley 21.719 / gestión de consentimiento).
--
-- Qué crea:
--   1. `public.cookie_consents`: una fila por evento de consentimiento (append-only).
--      - `store_id` opcional: el consentimiento se resuelve por dominio (`domain`), así
--        que un host raíz (sin tienda) deja `store_id` en NULL. `on delete set null`
--        para no perder el registro probatorio si se borra la tienda.
--      - `categories` jsonb con SOLO las cuatro claves conocidas y valores booleanos;
--        `necessary` siempre true. Un trigger BEFORE INSERT valida la forma porque un
--        CHECK no puede contener subconsultas (`jsonb_each`).
--      - `ip_hash` / `user_agent_hash`: HMAC-SHA256 hex (64 chars) calculado en el
--        servidor con `CONSENT_HASH_SECRET`. NUNCA se guarda la IP ni el user-agent en
--        claro; la columna ni siquiera admite un valor que no sea un hash hex de 64.
--      - `accepted_at` lo pone la base (`now()`); el cliente no puede elegir la fecha.
--   2. Índices: `accepted_at` (purga por retención) y `(store_id, accepted_at desc)`
--      (consultas operativas acotadas por tienda).
--   3. RLS fail-closed: RLS habilitada y FORZADA, SIN policies. `anon` y `authenticated`
--      no tienen privilegio alguno sobre la tabla (ni SELECT). El único camino es el
--      route handler `/api/consent` con `createAdminClient()` (service_role, BYPASSRLS),
--      que valida forma + rate limit antes de escribir. Sin UPDATE: el registro es
--      append-only; la retirada de consentimiento se registra con un evento nuevo o se
--      borra la fila propia (DELETE).
--   4. Retención: `public.purge_expired_cookie_consents(p_retention_days integer)`
--      SECURITY DEFINER, EXECUTE solo para service_role, con piso de 30 días. La
--      política del producto es 730 días (24 meses); el route `/api/consent/purge`
--      la aplica y puede programarse con un scheduler (CRON_SECRET).
--
-- Requiere: `public.stores` (FK) y los roles anon/authenticated/service_role de
-- Supabase. Idempotente. Ejecutar en el SQL Editor o `npm run db:migrate`.
--
-- Rollback manual: supabase/rollbacks/050_cookie_consents.down.sql.

begin;

-- ---------------------------------------------------------------------------
-- 0. Preflight fail-closed
-- ---------------------------------------------------------------------------
do $pre$
begin
  if to_regclass('public.stores') is null then
    raise exception '050 PREFLIGHT: falta public.stores (FK de store_id).';
  end if;
  if to_regprocedure('pg_catalog.gen_random_uuid()') is null then
    raise exception '050 PREFLIGHT: falta gen_random_uuid() (PostgreSQL >= 13).';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception '050 PREFLIGHT: faltan los roles anon/authenticated/service_role (entorno Supabase).';
  end if;
  if to_regclass('public.cookie_consents') is not null
     and exists (
       select 1 from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = 'cookie_consents' and c.relkind <> 'r'
     ) then
    raise exception '050 PREFLIGHT: public.cookie_consents existe y no es una tabla.';
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Tabla
-- ---------------------------------------------------------------------------
create table if not exists public.cookie_consents (
  id              uuid        primary key default gen_random_uuid(),
  store_id        uuid        null references public.stores(id) on delete set null,
  domain          text        not null,
  consent_version text        not null,
  categories      jsonb       not null,
  accepted_at     timestamptz not null default now(),
  ip_hash         text        not null,
  user_agent_hash text        not null,
  constraint cookie_consents_domain_check check (
    char_length(domain) between 1 and 253
    and domain = lower(domain)
    and domain ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$'
    and domain !~ '\.\.'
  ),
  constraint cookie_consents_version_check check (
    consent_version ~ '^[A-Za-z0-9._-]{1,32}$'
  ),
  constraint cookie_consents_ip_hash_check check (ip_hash ~ '^[0-9a-f]{64}$'),
  constraint cookie_consents_user_agent_hash_check check (user_agent_hash ~ '^[0-9a-f]{64}$'),
  constraint cookie_consents_accepted_at_check check (accepted_at >= '2020-01-01'::timestamptz)
);

comment on table public.cookie_consents is
  '050: consentimiento de cookies append-only por dominio (store_id opcional). Sin acceso para anon/authenticated (RLS forzada, sin policies); solo service_role vía /api/consent. Retención 730 días (purge_expired_cookie_consents).';
comment on column public.cookie_consents.store_id is
  'Tienda resuelta por dominio; NULL en el host raíz (consentimiento global del dominio).';
comment on column public.cookie_consents.domain is
  'Host normalizado (minúsculas, sin puerto ni punto final) desde el header Host del request.';
comment on column public.cookie_consents.categories is
  'Objeto {necessary:true, preferences:bool, analytics:bool, marketing:bool}. Validado por trigger; no admite claves extra.';
comment on column public.cookie_consents.ip_hash is
  'HMAC-SHA256 hex (64) de "ip:<ip>" con CONSENT_HASH_SECRET. Nunca la IP en claro (constraint impide cualquier otro formato).';
comment on column public.cookie_consents.user_agent_hash is
  'HMAC-SHA256 hex (64) de "ua:<user-agent>" con CONSENT_HASH_SECRET. Nunca el user-agent en claro.';

-- ---------------------------------------------------------------------------
-- 2. Índices
-- ---------------------------------------------------------------------------
create index if not exists cookie_consents_accepted_at_idx
  on public.cookie_consents (accepted_at);

create index if not exists cookie_consents_store_accepted_at_idx
  on public.cookie_consents (store_id, accepted_at desc);

-- ---------------------------------------------------------------------------
-- 3. Validación de `categories` (CHECK no admite subconsultas)
-- ---------------------------------------------------------------------------
create or replace function public.validate_cookie_consent_categories()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_key   text;
  v_value jsonb;
begin
  if new.categories is null or jsonb_typeof(new.categories) <> 'object' then
    raise exception 'cookie_consents: categories debe ser un objeto jsonb'
      using errcode = '22023';
  end if;

  for v_key, v_value in select e.key, e.value from jsonb_each(new.categories) e loop
    if v_key not in ('necessary', 'preferences', 'analytics', 'marketing') then
      raise exception 'cookie_consents: categoría desconocida "%"', v_key
        using errcode = '22023';
    end if;
    if jsonb_typeof(v_value) <> 'boolean' then
      raise exception 'cookie_consents: la categoría "%" debe ser booleana', v_key
        using errcode = '22023';
    end if;
  end loop;

  if not (new.categories ?& array['necessary', 'preferences', 'analytics', 'marketing']) then
    raise exception 'cookie_consents: faltan categorías (necessary, preferences, analytics, marketing)'
      using errcode = '22023';
  end if;

  if new.categories -> 'necessary' is distinct from 'true'::jsonb then
    raise exception 'cookie_consents: la categoría necessary debe estar aceptada (true)'
      using errcode = '22023';
  end if;

  return new;
end
$fn$;

revoke all on function public.validate_cookie_consent_categories() from public, anon, authenticated;

drop trigger if exists cookie_consents_validate_categories on public.cookie_consents;
create trigger cookie_consents_validate_categories
  before insert on public.cookie_consents
  for each row
  execute function public.validate_cookie_consent_categories();

-- ---------------------------------------------------------------------------
-- 4. RLS fail-closed + privilegios
-- ---------------------------------------------------------------------------
alter table public.cookie_consents enable row level security;
alter table public.cookie_consents force row level security;

revoke all on table public.cookie_consents from public, anon, authenticated;
-- service_role hereda ALL por default en Supabase; la tabla es append-only.
revoke update on table public.cookie_consents from service_role;
grant select, insert, delete on table public.cookie_consents to service_role;

-- ---------------------------------------------------------------------------
-- 5. Retención / borrado por política (24 meses por defecto)
-- ---------------------------------------------------------------------------
create or replace function public.purge_expired_cookie_consents(p_retention_days integer default 730)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_deleted integer;
begin
  if p_retention_days is null or p_retention_days < 30 then
    raise exception 'cookie_consents: p_retention_days debe ser >= 30 (recibido %)', p_retention_days
      using errcode = '22023';
  end if;

  delete from public.cookie_consents
   where accepted_at < now() - make_interval(days => p_retention_days);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end
$fn$;

comment on function public.purge_expired_cookie_consents(integer) is
  '050: borra consentimientos con accepted_at anterior a now()-retención (piso 30 días). SECURITY DEFINER, solo service_role.';

revoke all on function public.purge_expired_cookie_consents(integer) from public, anon, authenticated;
grant execute on function public.purge_expired_cookie_consents(integer) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Post-condición fail-closed: si algo quedó a medias, abortar el commit.
-- ---------------------------------------------------------------------------
do $post$
declare
  v_def text;
  v_forced boolean;
begin
  if to_regclass('public.cookie_consents') is null then
    raise exception '050 POST: falta public.cookie_consents';
  end if;

  select c.relrowsecurity and c.relforcerowsecurity
    into v_forced
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'cookie_consents';

  if v_forced is distinct from true then
    raise exception '050 POST: RLS no está habilitada y forzada en cookie_consents';
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'cookie_consents'
  ) then
    raise exception '050 POST: cookie_consents tiene policies; debe ser fail-closed (sin policies)';
  end if;

  if has_table_privilege('anon', 'public.cookie_consents', 'select')
     or has_table_privilege('anon', 'public.cookie_consents', 'insert')
     or has_table_privilege('anon', 'public.cookie_consents', 'update')
     or has_table_privilege('anon', 'public.cookie_consents', 'delete')
     or has_table_privilege('authenticated', 'public.cookie_consents', 'select')
     or has_table_privilege('authenticated', 'public.cookie_consents', 'insert')
     or has_table_privilege('authenticated', 'public.cookie_consents', 'update')
     or has_table_privilege('authenticated', 'public.cookie_consents', 'delete') then
    raise exception '050 POST: anon/authenticated conservan privilegios sobre cookie_consents';
  end if;

  if not has_table_privilege('service_role', 'public.cookie_consents', 'select')
     or not has_table_privilege('service_role', 'public.cookie_consents', 'insert')
     or not has_table_privilege('service_role', 'public.cookie_consents', 'delete') then
    raise exception '050 POST: service_role no puede leer/insertar/borrar cookie_consents';
  end if;

  if has_table_privilege('service_role', 'public.cookie_consents', 'update') then
    raise exception '050 POST: service_role conserva UPDATE; la tabla es append-only';
  end if;

  if not exists (
    select 1 from pg_trigger
     where tgrelid = 'public.cookie_consents'::regclass
       and tgname = 'cookie_consents_validate_categories'
       and not tgisinternal
  ) then
    raise exception '050 POST: falta el trigger de validación de categories';
  end if;

  select pg_get_functiondef(p.oid)
    into v_def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'purge_expired_cookie_consents'
     and pg_get_function_identity_arguments(p.oid) = 'p_retention_days integer';

  if v_def is null then
    raise exception '050 POST: no existe public.purge_expired_cookie_consents(integer)';
  end if;
  if position('cookie_consents' in v_def) = 0 then
    raise exception '050 POST: purge_expired_cookie_consents no borra de cookie_consents';
  end if;
  if not (select prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'purge_expired_cookie_consents'
             and pg_get_function_identity_arguments(p.oid) = 'p_retention_days integer') then
    raise exception '050 POST: purge_expired_cookie_consents no es SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', 'public.purge_expired_cookie_consents(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.purge_expired_cookie_consents(integer)', 'execute') then
    raise exception '050 POST: anon/authenticated pueden ejecutar purge_expired_cookie_consents';
  end if;
  if not has_function_privilege('service_role', 'public.purge_expired_cookie_consents(integer)', 'execute') then
    raise exception '050 POST: service_role perdió EXECUTE sobre purge_expired_cookie_consents';
  end if;
end
$post$;

commit;

-- ---------------------------------------------------------------------------
-- Verificación sugerida (service_role / SQL Editor):
--   -- forma y retención, sin datos personales (nunca hay IP/UA en claro):
--   select domain, consent_version, categories, accepted_at, store_id
--     from public.cookie_consents order by accepted_at desc limit 20;
--   -- negativos (deben fallar con 42501 insufficient_privilege):
--   set role anon;                select count(*) from public.cookie_consents; reset role;
--   set role authenticated;       select count(*) from public.cookie_consents; reset role;
--   -- purga (solo service_role):
--   select public.purge_expired_cookie_consents(730) as borrados;
-- ---------------------------------------------------------------------------

insert into supabase_migrations.schema_migrations (version, name)
values ('050', 'cookie_consents')
on conflict (version) do nothing;


-- ===========================================================================
-- 051_legal_archive.sql
-- ===========================================================================

-- 051_legal_archive.sql
-- Archivo legal inmutable de documentos tributarios: DTE (XML), su representación
-- impresa (PDF) y los acuses del SII.
-- Propiedad: backend · tarjeta t_c409b21f · rango 051 (ADR-003: 041 = ciclo de vida
-- del DTE, 043 = RLS por rol, 044 = Storage, 048/049 = PIN, 050 = cookie_consents).
-- Diseño completo y plan de respaldo: docs/propuestas/archivo-legal-inmutable.md
--
-- PROBLEMA (hoy, verificado en el código el 2026-12-01)
--   * src/lib/sii/engine.ts:599 archiva el XML con `upsert: true`: un reintento o una
--     reemisión del mismo folio SOBRESCRIBE la evidencia legal. (R-15 del spike SII)
--   * engine.ts:547 escribe `storage_path` ANTES de subir el archivo y, si la subida
--     falla (engine.ts:606), la emisión continúa: queda un DTE con ruta a un objeto
--     que no existe y nadie reintenta. (R-16)
--   * 044 §3.3 crea `tenant_manage_sii_xml` FOR ALL TO authenticated sobre
--     `sii-xml-archive`: cualquier usuario de la tienda puede DELETE/UPDATE el XML
--     legal desde el navegador con la anon key. (R-17)
--   * No hay hash, no se archiva el PDF (se genera on-demand en
--     src/app/api/sii/documentos/[id]/pdf/route.ts), no hay metadatos de archivo, ni
--     auditoría de acceso, ni verificación de integridad, ni respaldo de los objetos
--     (los backups de Supabase NO incluyen Storage). (R-18/R-19)
--
-- QUÉ HACE
--   1. Bucket privado `legal-archive`, SIN policies (solo service_role) y límite de
--      tamaño/MIME que la propia tabla exige.
--   2. `public.legal_documents`: registro append-only de cada archivo legal.
--      - Ruta canónica `legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.{xml|pdf}`,
--        impuesta por CHECK contra `legal_archive_object_path()`: una fila no puede
--        describir un path que no corresponda a su tienda/fecha/tipo/folio/versión.
--      - `sha256` (64 hex, minúsculas) + `size_bytes` + `content_type`.
--      - `version`: la v1 ocupa la ruta canónica del contrato; si llegan bytes
--        distintos para el mismo folio, la v2+ va a `{folio}.v{n}-{sha8}.{ext}`.
--        Nunca se sobrescribe: lo garantizan `unique (…, version)`, la ruta con hash
--        y el trigger append-only (UPDATE prohibido para todos, DELETE solo con
--        ticket de purga explícito).
--      - `retencion_hasta` = 31-dic del año de emisión + 7 (≥ 6 años desde cualquier
--        vencimiento tributario plausible); CHECK que impide fijar una fecha menor.
--   3. `public.legal_archive_outbox`: cola durable de escritura (prepare → subir →
--      confirm). Cierra R-16: no se puede registrar un documento si el objeto no
--      está en el bucket, y un fallo de subida queda pendiente con reintento.
--   4. `public.legal_archive_events`: auditoría append-only de quién/cuándo/IP
--      (HMAC del IP, nunca el IP en claro — mismo criterio que 050).
--   5. Retira `tenant_manage_sii_xml` (044 §3.3): `sii-xml-archive` queda legacy y
--      solo service_role. NO se implementa borrado desde la aplicación: no hay
--      grant DELETE a service_role sobre el registro y el trigger exige un GUC de
--      sesión (`legal.purge_ticket`) que solo un humano con acceso directo a la base
--      puede fijar; la purga autorizada deja evento.
--
-- QUÉ NO HACE (a propósito)
--   * No borra ni migra los objetos existentes de `sii-xml-archive` (no se puede
--     calcular el sha256 de un objeto desde SQL; requiere un script que descargue
--     los bytes). Plan de backfill en el documento de diseño §9.
--   * No crea job de purga por antigüedad: un documento tributario NO se borra por
--     cumplir años. La retención es un piso, no un vencimiento.
--   * No toca `sii_documents` (dominio Sii): el vínculo es blando (`document_id` sin
--     FK) porque la evidencia legal no puede depender de una fila operativa que hoy
--     es borrable por authenticated (041:356-357).
--   * No agrega policies de lectura para `owner`: el dueño lee por una ruta de
--     servidor que emite signed URLs de vida corta (service_role) y lo deja
--     auditado en `legal_archive_events`. Ver §5 del documento de diseño.
--
-- RIESGO DE ORDEN: si se reaplica 044 después de 051, su §3.3 vuelve a crear
--   `tenant_manage_sii_xml` y reabre R-17. La post-condición §9 lo detecta solo en
--   la corrida de 051. Mientras 044 no se corrija, NO reaplicar 044.
--
-- Requiere: public.stores, Storage, roles anon/authenticated/service_role.
-- Idempotente. Ejecutar en el SQL Editor o `npm run db:migrate`.
-- Rollback: supabase/rollbacks/051_legal_archive.down.sql

begin;

-- ---------------------------------------------------------------------------
-- 0. Preflight fail-closed
-- ---------------------------------------------------------------------------
do $pre$
begin
  if to_regclass('public.stores') is null then
    raise exception '051 PREFLIGHT: falta public.stores (FK de store_id).';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception '051 PREFLIGHT: storage.buckets/storage.objects no existen; ¿proyecto sin Supabase Storage?';
  end if;
  if to_regprocedure('pg_catalog.gen_random_uuid()') is null then
    raise exception '051 PREFLIGHT: falta gen_random_uuid() (PostgreSQL >= 13).';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception '051 PREFLIGHT: faltan los roles anon/authenticated/service_role (entorno Supabase).';
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Contrato de ruta y retención (funciones IMMUTABLE: las usan CHECKs)
-- ---------------------------------------------------------------------------

-- Ruta canónica del archivo legal. Es el contrato público del bucket:
--   legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.{xml|pdf}        (v1)
--   legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.v{n}-{sha8}.{ext} (v2+)
-- `sha8` son los primeros 8 hex del sha256: dos escrituras concurrentes del mismo
-- folio no pueden colisionar en la ruta aunque la versión aún no esté confirmada.
create or replace function public.legal_archive_object_path(
  p_store_id     uuid,
  p_fecha        date,
  p_tipo         text,
  p_folio        integer,
  p_formato      text,
  p_version      integer,
  p_sha256       text
) returns text
language sql
immutable
set search_path = pg_catalog, pg_temp
as $fn$
  select 'legal/'
      || p_store_id::text
      || '/' || extract(year from p_fecha)::int::text
      || '/' || lpad(extract(month from p_fecha)::int::text, 2, '0')
      || '/' || p_tipo
      || '/' || p_folio::text
      || case
           when p_version > 1
             then '.v' || p_version::text || '-' || left(p_sha256, 8)
           else ''
         end
      || '.' || lower(p_formato)
$fn$;

comment on function public.legal_archive_object_path(uuid, date, text, integer, text, integer, text) is
  '051: ruta canónica e inmutable del archivo legal. Congelada: cambiarla invalida el CHECK de legal_documents y la convención del bucket.';

-- Piso de retención: 31-dic del año de emisión + 7. Para un DTE de 2026 da
-- 2033-12-31, que cubre con holgura los 6 años desde el vencimiento del F22
-- (abril de 2027) que exige el art. 17/200 del Código Tributario.
-- Ver docs/legal/POLITICA_DE_PRIVACIDAD.md (tabla de retención: 6 años).
create or replace function public.legal_archive_retention_until(p_fecha date)
returns date
language sql
immutable
set search_path = pg_catalog, pg_temp
as $fn$
  select make_date(extract(year from p_fecha)::int + 7, 12, 31)
$fn$;

comment on function public.legal_archive_retention_until(date) is
  '051: retención mínima legal = 31-dic del año de emisión + 7 años (piso, no vencimiento).';

revoke all on function public.legal_archive_object_path(uuid, date, text, integer, text, integer, text)
  from public, anon, authenticated;
revoke all on function public.legal_archive_retention_until(date)
  from public, anon, authenticated;
grant execute on function public.legal_archive_object_path(uuid, date, text, integer, text, integer, text)
  to service_role;
grant execute on function public.legal_archive_retention_until(date)
  to service_role;

-- ---------------------------------------------------------------------------
-- 2. Registro append-only de archivos legales
-- ---------------------------------------------------------------------------
create table if not exists public.legal_documents (
  id              uuid        primary key default gen_random_uuid(),
  store_id        uuid        not null references public.stores(id) on delete restrict,
  -- `tipo` es el segmento de ruta: código SII del DTE (33/39/41/52/56/61 y futuros)
  -- o el documento de soporte del ciclo de envío.
  tipo            text        not null,
  folio           integer     not null,
  formato         text        not null,
  version         integer     not null default 1,
  storage_path    text        not null,
  sha256          text        not null,
  size_bytes      bigint      not null,
  content_type    text        not null,
  fecha_emision   date        not null,
  retencion_hasta date        not null,
  ambiente        text        null,
  rut_emisor      varchar(20) null,
  -- Vínculo blando con el documento operativo: sin FK a propósito (ver cabecera).
  document_id     uuid        null,
  created_at      timestamptz not null default now(),

  constraint legal_documents_tipo_check
    check (tipo ~ '^([0-9]{2}|[0-9]{3})$' or tipo in ('ENVIO', 'ACUSE')),
  constraint legal_documents_folio_check
    check (folio between 1 and 999999999),
  constraint legal_documents_formato_check
    check (formato in ('XML', 'PDF')),
  constraint legal_documents_version_check
    check (version between 1 and 999),
  constraint legal_documents_sha256_check
    check (sha256 ~ '^[0-9a-f]{64}$'),
  -- Tope = file_size_limit del bucket (16 MiB): la base no acepta metadatos de un
  -- objeto que el bucket rechazaría.
  constraint legal_documents_size_check
    check (size_bytes between 1 and 16777216),
  constraint legal_documents_content_type_check
    check (
      (formato = 'XML' and content_type in ('application/xml', 'text/xml'))
      or (formato = 'PDF' and content_type = 'application/pdf')
    ),
  constraint legal_documents_fecha_emision_check
    check (fecha_emision between date '2020-01-01' and date '2100-01-01'),
  constraint legal_documents_retencion_check
    check (retencion_hasta = public.legal_archive_retention_until(fecha_emision)),
  constraint legal_documents_ambiente_check
    check (ambiente is null or ambiente in ('certification', 'production')),
  -- La fila y el objeto tienen que ser el mismo documento: el path se deriva de
  -- store/fecha/tipo/folio/formato/versión/sha256, no se acepta uno a mano.
  constraint legal_documents_path_check
    check (storage_path = public.legal_archive_object_path(
             store_id, fecha_emision, tipo, folio, formato, version, sha256)),
  constraint legal_documents_path_prefix_check
    check (storage_path ~ '^legal/[0-9a-f-]{36}/([0-9]{4})/(0[1-9]|1[0-2])/[A-Z0-9]{2,5}/[0-9]{1,9}(\.[a-z0-9-]+)?\.(xml|pdf)$'),

  constraint legal_documents_identidad_key
    unique (store_id, tipo, folio, formato, version),
  -- Mismos bytes para el mismo documento = la misma fila (idempotencia del reintento).
  constraint legal_documents_payload_key
    unique (store_id, tipo, folio, formato, sha256),
  constraint legal_documents_path_key
    unique (storage_path)
);

comment on table public.legal_documents is
  '051: archivo legal inmutable (DTE XML, PDF, acuses). Append-only: sin UPDATE, sin DELETE desde la app. Acceso solo service_role; el owner lee por signed URL auditada.';
comment on column public.legal_documents.tipo is
  'Segmento de ruta: código SII del DTE (33,39,41,52,56,61,...) o ENVIO/ACUSE.';
comment on column public.legal_documents.version is
  'v1 = ruta canónica {folio}.{ext}; v2+ = {folio}.v{n}-{sha8}.{ext}. Nunca se sobrescribe una versión.';
comment on column public.legal_documents.sha256 is
  'SHA-256 hex (64) de los bytes EXACTOS subidos al bucket. Lo calcula el escritor sobre el mismo buffer que sube.';
comment on column public.legal_documents.retencion_hasta is
  'Piso de retención (31-dic del año de emisión + 7). No es fecha de borrado: no existe job de purga.';
comment on column public.legal_documents.document_id is
  'Vínculo blando con sii_documents.id. Sin FK: la evidencia legal no puede depender de una fila operativa borrable.';

create index if not exists legal_documents_identidad_idx
  on public.legal_documents (store_id, tipo, folio, formato, version desc);

create index if not exists legal_documents_store_fecha_idx
  on public.legal_documents (store_id, fecha_emision desc, created_at desc);

create index if not exists legal_documents_sha256_idx
  on public.legal_documents (sha256);

create index if not exists legal_documents_document_idx
  on public.legal_documents (document_id)
  where document_id is not null;

-- ---------------------------------------------------------------------------
-- 3. Cola durable de escritura (prepare → subir → confirm)
-- ---------------------------------------------------------------------------
create table if not exists public.legal_archive_outbox (
  id            uuid        primary key default gen_random_uuid(),
  store_id      uuid        not null references public.stores(id) on delete restrict,
  tipo          text        not null,
  folio         integer     not null,
  formato       text        not null,
  version       integer     not null,
  storage_path  text        not null,
  sha256        text        not null,
  size_bytes    bigint      not null,
  content_type  text        not null,
  fecha_emision date        not null,
  ambiente      text        null,
  rut_emisor    varchar(20) null,
  document_id   uuid        null,
  estado        text        not null default 'PENDIENTE',
  intentos      integer     not null default 0,
  ultimo_error  text        null,
  next_retry_at timestamptz null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  confirmed_at  timestamptz null,

  constraint legal_archive_outbox_estado_check
    check (estado in ('PENDIENTE', 'SUBIDO', 'REGISTRADO', 'ABANDONADO')),
  constraint legal_archive_outbox_tipo_check
    check (tipo ~ '^([0-9]{2}|[0-9]{3})$' or tipo in ('ENVIO', 'ACUSE')),
  constraint legal_archive_outbox_folio_check
    check (folio between 1 and 999999999),
  constraint legal_archive_outbox_formato_check
    check (formato in ('XML', 'PDF')),
  constraint legal_archive_outbox_version_check
    check (version between 1 and 999),
  constraint legal_archive_outbox_sha256_check
    check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint legal_archive_outbox_size_check
    check (size_bytes between 1 and 16777216),
  constraint legal_archive_outbox_contenido_check
    check (
      (formato = 'XML' and content_type in ('application/xml', 'text/xml'))
      or (formato = 'PDF' and content_type = 'application/pdf')
    ),
  constraint legal_archive_outbox_retencion_check
    check (public.legal_archive_retention_until(fecha_emision) >= fecha_emision + interval '6 years'),
  constraint legal_archive_outbox_path_check
    check (storage_path = public.legal_archive_object_path(
             store_id, fecha_emision, tipo, folio, formato, version, sha256)),
  constraint legal_archive_outbox_identidad_key
    unique (store_id, tipo, folio, formato, version),
  constraint legal_archive_outbox_path_key
    unique (storage_path)
);

comment on table public.legal_archive_outbox is
  '051: cola durable del archivo legal (R-16). prepare reserva versión y ruta; subir con upsert:false; confirm sólo registra si el objeto existe en el bucket. Un fallo queda PENDIENTE con reintento.';

-- Una sola fila viva por (documento, bytes): el reintento reutiliza la reserva.
create unique index if not exists legal_archive_outbox_viva_key
  on public.legal_archive_outbox (store_id, tipo, folio, formato, sha256)
  where estado in ('PENDIENTE', 'SUBIDO');

create index if not exists legal_archive_outbox_reintento_idx
  on public.legal_archive_outbox (next_retry_at)
  where estado in ('PENDIENTE', 'SUBIDO');

-- ---------------------------------------------------------------------------
-- 4. Auditoría append-only (quién, cuándo, desde qué IP)
-- ---------------------------------------------------------------------------
create table if not exists public.legal_archive_events (
  id              bigint      generated always as identity primary key,
  store_id        uuid        null,
  document_id     uuid        null,
  outbox_id       uuid        null,
  event_type      text        not null,
  actor_user_id   uuid        null,
  actor_role      text        null,
  -- HMAC-SHA256 hex (64) de "ip:<ip>" con LEGAL_HASH_SECRET. Nunca el IP en claro:
  -- mismo criterio y mismo motivo que cookie_consents (050).
  ip_hash         text        null,
  user_agent_hash text        null,
  request_id      text        null,
  detalle         jsonb       not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),

  constraint legal_archive_events_type_check check (
    event_type in (
      'ARCHIVE_PREPARED', 'ARCHIVE_COMMITTED', 'ARCHIVE_DUPLICATE', 'VERSION_APPENDED',
      'ARCHIVE_FAILED', 'ARCHIVE_ABANDONED', 'READ_URL_ISSUED', 'EXPORT',
      'VERIFY_OK', 'VERIFY_FAIL', 'RESTORE_DRILL', 'LEGAL_HOLD', 'DELETE_AUTORIZADO'
    )
  ),
  constraint legal_archive_events_ip_hash_check
    check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
  constraint legal_archive_events_ua_hash_check
    check (user_agent_hash is null or user_agent_hash ~ '^[0-9a-f]{64}$'),
  -- Toda acción humana deja IP (hasheada). Los eventos del motor no tienen actor.
  constraint legal_archive_events_actor_ip_check
    check (actor_user_id is null or ip_hash is not null),
  constraint legal_archive_events_actor_role_check
    check (actor_role is null or char_length(actor_role) between 1 and 40),
  constraint legal_archive_events_request_id_check
    check (request_id is null or char_length(request_id) between 1 and 200),
  constraint legal_archive_events_store_check
    check (store_id is not null or event_type = 'DELETE_AUTORIZADO')
);

comment on table public.legal_archive_events is
  '051: auditoría append-only del archivo legal (quién/cuándo/IP hasheada). Sin UPDATE ni DELETE; solo service_role inserta y lee.';
comment on column public.legal_archive_events.ip_hash is
  'HMAC-SHA256 hex (64) de "ip:<ip>". Nunca el IP en claro (Ley 21.719); el CHECK impide cualquier otro formato.';

create index if not exists legal_archive_events_store_idx
  on public.legal_archive_events (store_id, created_at desc);

create index if not exists legal_archive_events_document_idx
  on public.legal_archive_events (document_id, created_at desc)
  where document_id is not null;

create index if not exists legal_archive_events_tipo_idx
  on public.legal_archive_events (event_type, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. Inmutabilidad: trigger de append-only + guarda de borrado
-- ---------------------------------------------------------------------------
create or replace function public.legal_archive_guard_append_only()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_ticket text := nullif(current_setting('legal.purge_ticket', true), '');
begin
  if tg_op = 'UPDATE' then
    raise exception 'LEGAL_ARCHIVE: % es append-only; UPDATE prohibido', tg_table_name
      using errcode = '0A000',
            hint = 'La evidencia no se corrige: se agrega un evento en legal_archive_events o una versión nueva en legal_documents.';
  end if;

  -- DELETE / TRUNCATE: sin ticket de purga explícito no hay borrado. El ticket lo
  -- fija un humano con acceso directo a la base (set local legal.purge_ticket=...).
  if v_ticket is null then
    raise exception 'LEGAL_ARCHIVE: DELETE/TRUNCATE prohibido en % sin ticket de purga', tg_table_name
      using errcode = '0A000',
            hint = 'Solo un DBA con el GUC legal.purge_ticket fijado puede purgar, y queda auditado.';
  end if;

  if tg_op = 'DELETE' then
    insert into public.legal_archive_events
      (store_id, document_id, event_type, detalle)
    values (
      (to_jsonb(old) ->> 'store_id')::uuid,
      case
        when tg_table_name = 'legal_documents' then (to_jsonb(old) ->> 'id')::uuid
        else (to_jsonb(old) ->> 'document_id')::uuid
      end,
      'DELETE_AUTORIZADO',
      jsonb_build_object(
        'purge_ticket', v_ticket,
        'tabla', tg_table_name,
        'fila_id', to_jsonb(old) ->> 'id'
      )
    );
    -- DELETE autorizado: la fila SÍ se borra. Devolver null lo cancelaría.
    return old;
  end if;

  -- TRUNCATE: el valor de retorno se ignora.
  return null;
end
$fn$;

revoke all on function public.legal_archive_guard_append_only() from public, anon, authenticated;

drop trigger if exists legal_documents_append_only on public.legal_documents;
create trigger legal_documents_append_only
  before update or delete on public.legal_documents
  for each row execute function public.legal_archive_guard_append_only();

drop trigger if exists legal_documents_no_truncate on public.legal_documents;
create trigger legal_documents_no_truncate
  before truncate on public.legal_documents
  for each statement execute function public.legal_archive_guard_append_only();

drop trigger if exists legal_archive_events_append_only on public.legal_archive_events;
create trigger legal_archive_events_append_only
  before update or delete on public.legal_archive_events
  for each row execute function public.legal_archive_guard_append_only();

drop trigger if exists legal_archive_events_no_truncate on public.legal_archive_events;
create trigger legal_archive_events_no_truncate
  before truncate on public.legal_archive_events
  for each statement execute function public.legal_archive_guard_append_only();

-- La outbox SÍ se actualiza (es una cola, no evidencia): solo updated_at.
create or replace function public.legal_archive_outbox_touch()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  new.updated_at := now();
  return new;
end
$fn$;

revoke all on function public.legal_archive_outbox_touch() from public, anon, authenticated;

drop trigger if exists legal_archive_outbox_touch on public.legal_archive_outbox;
create trigger legal_archive_outbox_touch
  before update on public.legal_archive_outbox
  for each row execute function public.legal_archive_outbox_touch();

-- ---------------------------------------------------------------------------
-- 6. Versión vigente por documento (vista; no se guarda un flag que exija UPDATE)
-- ---------------------------------------------------------------------------
create or replace view public.legal_documents_current
with (security_invoker = true)
as
select d.*
  from public.legal_documents d
 where d.version = (
   select max(x.version)
     from public.legal_documents x
    where x.store_id = d.store_id
      and x.tipo = d.tipo
      and x.folio = d.folio
      and x.formato = d.formato
 );

comment on view public.legal_documents_current is
  '051: última versión registrada de cada archivo legal. Se calcula con max(version); no hay flag mutable.';

-- ---------------------------------------------------------------------------
-- 7. RPCs (SECURITY DEFINER, EXECUTE solo service_role)
-- ---------------------------------------------------------------------------

-- Paso 1: reserva versión + ruta. No escribe evidencia, solo la cola.
create or replace function public.legal_archive_prepare(
  p_store_id      uuid,
  p_tipo          text,
  p_folio         integer,
  p_formato       text,
  p_fecha_emision date,
  p_sha256        text,
  p_size_bytes    bigint,
  p_content_type  text,
  p_ambiente      text    default null,
  p_rut_emisor    text    default null,
  p_document_id   uuid    default null
) returns table (
  accion       text,
  outbox_id    uuid,
  version      integer,
  storage_path text,
  document_id  uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_exist     record;
  v_out       record;
  v_version   integer;
  v_path      text;
  v_outbox    uuid;
  v_doc       uuid;
  v_llave     text;
begin
  -- Forma: mensajes claros antes de que hablen las CHECKs.
  if p_store_id is null then
    raise exception 'legal_archive_prepare: p_store_id obligatorio' using errcode = '22023';
  end if;
  if p_tipo is null or not (p_tipo ~ '^([0-9]{2}|[0-9]{3})$' or p_tipo in ('ENVIO', 'ACUSE')) then
    raise exception 'legal_archive_prepare: tipo inválido (%)', p_tipo using errcode = '22023';
  end if;
  if p_formato is null or p_formato not in ('XML', 'PDF') then
    raise exception 'legal_archive_prepare: formato inválido (%)', p_formato using errcode = '22023';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'legal_archive_prepare: sha256 debe ser 64 hex minúsculas' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes < 1 or p_size_bytes > 16777216 then
    raise exception 'legal_archive_prepare: size_bytes fuera de rango (1..16777216)' using errcode = '22023';
  end if;
  if p_fecha_emision is null then
    raise exception 'legal_archive_prepare: p_fecha_emision obligatoria' using errcode = '22023';
  end if;
  if not exists (select 1 from public.stores s where s.id = p_store_id) then
    raise exception 'legal_archive_prepare: no existe la tienda %', p_store_id using errcode = '23503';
  end if;

  -- Serializa por documento: dos emisiones concurrentes del mismo folio no pueden
  -- elegir la misma versión.
  v_llave := p_store_id::text || '|' || p_tipo || '|' || p_folio || '|' || p_formato;
  perform pg_advisory_xact_lock(hashtextextended(v_llave, 0));

  -- a) Ya archivado con esos bytes: no hay nada que subir.
  select d.id, d.version, d.storage_path
    into v_exist
    from public.legal_documents d
   where d.store_id = p_store_id
     and d.tipo = p_tipo
     and d.folio = p_folio
     and d.formato = p_formato
     and d.sha256 = p_sha256
   order by d.version
   limit 1;

  if found then
    insert into public.legal_archive_events (store_id, document_id, event_type, detalle)
    values (p_store_id, v_exist.id, 'ARCHIVE_DUPLICATE',
            jsonb_build_object('version', v_exist.version, 'sha256', p_sha256));
    return query
      select 'YA_EXISTE'::text, null::uuid, v_exist.version, v_exist.storage_path, v_exist.id;
    return;
  end if;

  -- b) Reintento de una reserva viva con los mismos bytes: se reutiliza.
  select o.id, o.version, o.storage_path, o.estado
    into v_out
    from public.legal_archive_outbox o
   where o.store_id = p_store_id
     and o.tipo = p_tipo
     and o.folio = p_folio
     and o.formato = p_formato
     and o.sha256 = p_sha256
     and o.estado in ('PENDIENTE', 'SUBIDO')
   order by o.version
   limit 1;

  if found then
    return query
      select (case when v_out.estado = 'SUBIDO' then 'CONFIRMAR' else 'SUBIR' end)::text,
             v_out.id, v_out.version, v_out.storage_path, null::uuid;
    return;
  end if;

  -- c) Versión nueva. Se mira evidencia Y cola (una reserva abandonada no se pisa).
  select coalesce(max(x.v), 0) + 1
    into v_version
    from (
      select d.version as v
        from public.legal_documents d
       where d.store_id = p_store_id and d.tipo = p_tipo
         and d.folio = p_folio and d.formato = p_formato
      union all
      select o.version as v
        from public.legal_archive_outbox o
       where o.store_id = p_store_id and o.tipo = p_tipo
         and o.folio = p_folio and o.formato = p_formato
    ) x;

  v_path := public.legal_archive_object_path(
    p_store_id, p_fecha_emision, p_tipo, p_folio, p_formato, v_version, p_sha256);

  insert into public.legal_archive_outbox (
    store_id, tipo, folio, formato, version, storage_path, sha256, size_bytes,
    content_type, fecha_emision, ambiente, rut_emisor, document_id
  ) values (
    p_store_id, p_tipo, p_folio, p_formato, v_version, v_path, p_sha256, p_size_bytes,
    p_content_type, p_fecha_emision, p_ambiente, p_rut_emisor, p_document_id
  ) returning id into v_outbox;

  insert into public.legal_archive_events (store_id, outbox_id, event_type, detalle)
  values (p_store_id, v_outbox, 'ARCHIVE_PREPARED',
          jsonb_build_object('version', v_version, 'storage_path', v_path,
                             'sha256', p_sha256, 'tipo', p_tipo, 'folio', p_folio));

  return query select 'SUBIR'::text, v_outbox, v_version, v_path, null::uuid;
end
$fn$;

comment on function public.legal_archive_prepare(uuid, text, integer, text, date, text, bigint, text, text, text, uuid) is
  '051: reserva versión+ruta del archivo legal. Devuelve YA_EXISTE | SUBIR | CONFIRMAR. Serializado por advisory lock.';

-- Paso 2: marca la reserva como subida y confirma contra el bucket.
create or replace function public.legal_archive_confirm(
  p_outbox_id     uuid,
  p_sha256        text,
  p_size_bytes    bigint,
  p_actor_user_id uuid   default null,
  p_actor_role    text   default null,
  p_ip_hash       text   default null,
  p_request_id    text   default null
) returns table (
  document_id  uuid,
  version      integer,
  storage_path text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_out       record;
  v_obj       record;
  v_doc       uuid;
  v_doc_prev  uuid;
  v_evento    text;
  v_llave     text;
begin
  if p_outbox_id is null then
    raise exception 'legal_archive_confirm: p_outbox_id obligatorio' using errcode = '22023';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'legal_archive_confirm: sha256 debe ser 64 hex minúsculas' using errcode = '22023';
  end if;
  if p_actor_user_id is not null and (p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$') then
    raise exception 'legal_archive_confirm: acción humana exige ip_hash (64 hex)' using errcode = '22023';
  end if;

  select o.* into v_out
    from public.legal_archive_outbox o
   where o.id = p_outbox_id
   for update;

  if not found then
    raise exception 'legal_archive_confirm: no existe la reserva %', p_outbox_id using errcode = '23503';
  end if;

  -- Idempotencia del reintento: ya estaba registrado.
  if v_out.estado = 'REGISTRADO' then
    select d.id into v_doc
      from public.legal_documents d
     where d.store_id = v_out.store_id and d.tipo = v_out.tipo
       and d.folio = v_out.folio and d.formato = v_out.formato
       and d.version = v_out.version;
    if v_doc is null then
      raise exception 'legal_archive_confirm: outbox REGISTRADO sin fila en legal_documents (%)', p_outbox_id
        using errcode = '55000';
    end if;
    return query select v_doc, v_out.version, v_out.storage_path;
    return;
  end if;

  if v_out.estado = 'ABANDONADO' then
    raise exception 'legal_archive_confirm: la reserva % está ABANDONADA', p_outbox_id using errcode = '55000';
  end if;

  -- Fail-closed: los bytes confirmados son los que se reservaron.
  if p_sha256 is distinct from v_out.sha256 then
    raise exception 'legal_archive_confirm: sha256 confirmado no coincide con la reserva'
      using errcode = '22000';
  end if;
  if p_size_bytes is distinct from v_out.size_bytes then
    raise exception 'legal_archive_confirm: size_bytes confirmado no coincide con la reserva'
      using errcode = '22000';
  end if;

  v_llave := v_out.store_id::text || '|' || v_out.tipo || '|' || v_out.folio || '|' || v_out.formato;
  perform pg_advisory_xact_lock(hashtextextended(v_llave, 0));

  -- Fail-closed (R-16): no se registra evidencia que no está en el bucket.
  select o.name, o.metadata into v_obj
    from storage.objects o
   where o.bucket_id = 'legal-archive' and o.name = v_out.storage_path;

  if not found then
    raise exception 'legal_archive_confirm: el objeto % no existe en el bucket legal-archive', v_out.storage_path
      using errcode = '23503',
            hint = 'Subir con upsert:false antes de confirmar. Registrar un path sin objeto es justo el fallo R-16.';
  end if;

  -- Si Storage informa el tamaño, tiene que coincidir con los bytes hasheados.
  if (v_obj.metadata ->> 'size') is not null
     and (v_obj.metadata ->> 'size')::bigint is distinct from v_out.size_bytes then
    raise exception 'legal_archive_confirm: el tamaño del objeto (%) no coincide con la reserva (%)',
      (v_obj.metadata ->> 'size')::bigint, v_out.size_bytes
      using errcode = '22000';
  end if;

  select d.id into v_doc_prev
    from public.legal_documents d
   where d.store_id = v_out.store_id and d.tipo = v_out.tipo
     and d.folio = v_out.folio and d.formato = v_out.formato
   order by d.version desc
   limit 1;

  insert into public.legal_documents (
    store_id, tipo, folio, formato, version, storage_path, sha256, size_bytes,
    content_type, fecha_emision, retencion_hasta, ambiente, rut_emisor, document_id
  ) values (
    v_out.store_id, v_out.tipo, v_out.folio, v_out.formato, v_out.version,
    v_out.storage_path, v_out.sha256, v_out.size_bytes, v_out.content_type,
    v_out.fecha_emision, public.legal_archive_retention_until(v_out.fecha_emision),
    v_out.ambiente, v_out.rut_emisor, v_out.document_id
  ) returning id into v_doc;

  update public.legal_archive_outbox
     set estado = 'REGISTRADO',
         confirmed_at = now(),
         ultimo_error = null,
         next_retry_at = null
   where id = v_out.id;

  v_evento := case when v_out.version > 1 then 'VERSION_APPENDED' else 'ARCHIVE_COMMITTED' end;

  insert into public.legal_archive_events
    (store_id, document_id, outbox_id, event_type, actor_user_id, actor_role,
     ip_hash, request_id, detalle)
  values (
    v_out.store_id, v_doc, v_out.id, v_evento, p_actor_user_id, p_actor_role,
    p_ip_hash, p_request_id,
    jsonb_build_object(
      'version', v_out.version,
      'storage_path', v_out.storage_path,
      'sha256', v_out.sha256,
      'size_bytes', v_out.size_bytes,
      'version_anterior', case when v_doc_prev is null then null else v_out.version - 1 end,
      'documento_anterior', v_doc_prev
    )
  );

  return query select v_doc, v_out.version, v_out.storage_path;
end
$fn$;

comment on function public.legal_archive_confirm(uuid, text, bigint, uuid, text, text, text) is
  '051: confirma la subida y registra la evidencia. Fail-closed: exige el objeto en legal-archive y el mismo sha256/size de la reserva.';

-- Paso 2b: la subida falló. La reserva queda viva con backoff (R-16).
create or replace function public.legal_archive_fail(
  p_outbox_id uuid,
  p_error     text
) returns table (estado text, intentos integer, next_retry_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_out     record;
  v_intentos integer;
  v_next    timestamptz;
begin
  if p_outbox_id is null then
    raise exception 'legal_archive_fail: p_outbox_id obligatorio' using errcode = '22023';
  end if;

  select o.* into v_out
    from public.legal_archive_outbox o
   where o.id = p_outbox_id
   for update;

  if not found then
    raise exception 'legal_archive_fail: no existe la reserva %', p_outbox_id using errcode = '23503';
  end if;
  if v_out.estado = 'REGISTRADO' then
    raise exception 'legal_archive_fail: la reserva % ya está REGISTRADA', p_outbox_id using errcode = '55000';
  end if;

  v_intentos := v_out.intentos + 1;
  -- Backoff exponencial acotado a 24 h; tras 12 intentos queda ABANDONADO para que
  -- una persona lo vea (nunca se descarta evidencia en silencio).
  v_next := case when v_intentos >= 12 then null
                 else now() + least(make_interval(secs => 60 * power(2, least(v_intentos, 10))),
                                    interval '24 hours')
            end;

  update public.legal_archive_outbox
     set estado = case when v_intentos >= 12 then 'ABANDONADO' else 'PENDIENTE' end,
         intentos = v_intentos,
         ultimo_error = left(coalesce(p_error, 'sin detalle'), 500),
         next_retry_at = v_next
   where id = p_outbox_id;

  insert into public.legal_archive_events (store_id, outbox_id, event_type, detalle)
  values (v_out.store_id, v_out.id,
          case when v_intentos >= 12 then 'ARCHIVE_ABANDONED' else 'ARCHIVE_FAILED' end,
          jsonb_build_object('intentos', v_intentos, 'error', left(coalesce(p_error, 'sin detalle'), 500),
                             'storage_path', v_out.storage_path));

  return query select (case when v_intentos >= 12 then 'ABANDONADO' else 'PENDIENTE' end)::text,
                      v_intentos, v_next;
end
$fn$;

comment on function public.legal_archive_fail(uuid, text) is
  '051: registra un fallo de subida y deja la reserva reintentable (backoff exponencial, ABANDONADO a los 12 intentos).';

-- Auditoría de lectura (signed URL emitida, export, verificación, drill de restore).
create or replace function public.legal_archive_log_access(
  p_store_id      uuid,
  p_document_id   uuid,
  p_event_type    text,
  p_actor_user_id uuid,
  p_actor_role    text,
  p_ip_hash       text,
  p_request_id    text default null,
  p_detalle       jsonb default '{}'::jsonb
) returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id bigint;
begin
  if p_event_type not in ('READ_URL_ISSUED', 'EXPORT', 'VERIFY_OK', 'VERIFY_FAIL',
                          'RESTORE_DRILL', 'LEGAL_HOLD') then
    raise exception 'legal_archive_log_access: event_type no permitido (%)', p_event_type
      using errcode = '22023';
  end if;
  if p_actor_user_id is null then
    raise exception 'legal_archive_log_access: actor obligatorio' using errcode = '22023';
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'legal_archive_log_access: ip_hash obligatorio (64 hex)' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.legal_documents d
     where d.id = p_document_id and d.store_id = p_store_id
  ) then
    raise exception 'legal_archive_log_access: el documento no pertenece a la tienda' using errcode = '23503';
  end if;

  insert into public.legal_archive_events
    (store_id, document_id, event_type, actor_user_id, actor_role, ip_hash, request_id, detalle)
  values (p_store_id, p_document_id, p_event_type, p_actor_user_id, p_actor_role,
          p_ip_hash, p_request_id, coalesce(p_detalle, '{}'::jsonb))
  returning id into v_id;

  return v_id;
end
$fn$;

comment on function public.legal_archive_log_access(uuid, uuid, text, uuid, text, text, text, jsonb) is
  '051: auditoría de acceso a la evidencia (quién/cuándo/IP hasheada). Solo eventos de lectura/verificación.';

revoke all on function public.legal_archive_prepare(uuid, text, integer, text, date, text, bigint, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.legal_archive_confirm(uuid, text, bigint, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.legal_archive_fail(uuid, text) from public, anon, authenticated;
revoke all on function public.legal_archive_log_access(uuid, uuid, text, uuid, text, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.legal_archive_prepare(uuid, text, integer, text, date, text, bigint, text, text, text, uuid) to service_role;
grant execute on function public.legal_archive_confirm(uuid, text, bigint, uuid, text, text, text) to service_role;
grant execute on function public.legal_archive_fail(uuid, text) to service_role;
grant execute on function public.legal_archive_log_access(uuid, uuid, text, uuid, text, text, text, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 8. Bucket privado + retiro de la escritura por authenticated (R-17)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'legal-archive', 'legal-archive', false, 16777216,
  array['application/xml', 'text/xml', 'application/pdf']::text[]
)
on conflict (id) do update
  set public = false,                                    -- converge drift: jamás público
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Ninguna policy sobre legal-archive: service_role (BYPASSRLS) escribe y el owner
-- lee por signed URL emitida en el servidor. Sin INSERT/DELETE para authenticated.

-- 044 §3.3 daba FOR ALL (incluye DELETE) a authenticated sobre el XML legal.
drop policy if exists "tenant_manage_sii_xml" on storage.objects;

-- ---------------------------------------------------------------------------
-- 9. RLS fail-closed + privilegios
-- ---------------------------------------------------------------------------
alter table public.legal_documents enable row level security;
alter table public.legal_documents force row level security;

alter table public.legal_archive_outbox enable row level security;
alter table public.legal_archive_outbox force row level security;

alter table public.legal_archive_events enable row level security;
alter table public.legal_archive_events force row level security;

-- Supabase concede ALL a las tablas NUEVAS de public para anon, authenticated **y
-- service_role** (alter default privileges for role postgres in schema public). Con
-- el modelo de default privileges, revocar sólo a public/anon/authenticated deja
-- UPDATE/DELETE/TRUNCATE en service_role y la post-condición §10.3 aborta la
-- migración COMPLETA (051 es una sola transacción: no queda tabla ni bucket).
-- Revocar el ALL de service_role y re-otorgar explícito es el patrón de 050:170-171.
revoke all on table public.legal_documents from public, anon, authenticated, service_role;
revoke all on table public.legal_archive_outbox from public, anon, authenticated, service_role;
revoke all on table public.legal_archive_events from public, anon, authenticated, service_role;

-- Sin UPDATE/DELETE en legal_documents: el borrado no existe como operación de la app.
grant select, insert on table public.legal_documents to service_role;
-- outbox: la cola SÍ muta a propósito (pending → uploaded/failed, reintentos), por eso
-- conserva select/insert/update/delete. No es una tabla de evidencia.
grant select, insert, update, delete on table public.legal_archive_outbox to service_role;
-- events: append-only, igual que legal_documents (la auditoría no se corrige ni se borra).
grant select, insert on table public.legal_archive_events to service_role;

-- ---------------------------------------------------------------------------
-- 10. Post-condiciones fail-closed
-- ---------------------------------------------------------------------------
do $post$
declare
  r record;
  v_def text;
begin
  -- 10.1 Las tres tablas existen con RLS forzada.
  for r in select unnest(array['legal_documents', 'legal_archive_outbox', 'legal_archive_events']) as t
  loop
    if to_regclass('public.' || r.t) is null then
      raise exception '051 POST: falta public.%', r.t;
    end if;
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = r.t
         and c.relrowsecurity and c.relforcerowsecurity
    ) then
      raise exception '051 POST: RLS no habilitada y forzada en public.%', r.t;
    end if;
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = r.t) then
      raise exception '051 POST: public.% tiene policies; debe ser fail-closed', r.t;
    end if;
  end loop;

  -- 10.2 anon/authenticated sin ningún privilegio (TRUNCATE incluido: el default
  -- privilege de Supabase también lo concede, y vaciar la evidencia es un borrado).
  for r in select unnest(array['legal_documents', 'legal_archive_outbox', 'legal_archive_events']) as t
  loop
    if has_table_privilege('anon', 'public.' || r.t, 'select')
       or has_table_privilege('anon', 'public.' || r.t, 'insert')
       or has_table_privilege('anon', 'public.' || r.t, 'update')
       or has_table_privilege('anon', 'public.' || r.t, 'delete')
       or has_table_privilege('anon', 'public.' || r.t, 'truncate')
       or has_table_privilege('authenticated', 'public.' || r.t, 'select')
       or has_table_privilege('authenticated', 'public.' || r.t, 'insert')
       or has_table_privilege('authenticated', 'public.' || r.t, 'update')
       or has_table_privilege('authenticated', 'public.' || r.t, 'delete')
       or has_table_privilege('authenticated', 'public.' || r.t, 'truncate') then
      raise exception '051 POST: anon/authenticated conservan privilegios sobre public.%', r.t;
    end if;
  end loop;

  -- 10.3 service_role: escribe evidencia, no la borra. Se verifica tabla por tabla
  -- porque el default privilege de Supabase le da ALL a cada tabla nueva; lo que
  -- hace pasar esta comprobación es el REVOKE ALL explícito de §9 (con sólo
  -- public/anon/authenticated, service_role conserva UPDATE/DELETE y esto aborta).
  if not has_table_privilege('service_role', 'public.legal_documents', 'insert')
     or not has_table_privilege('service_role', 'public.legal_documents', 'select') then
    raise exception '051 POST: service_role no puede leer/insertar legal_documents';
  end if;
  if has_table_privilege('service_role', 'public.legal_documents', 'update')
     or has_table_privilege('service_role', 'public.legal_documents', 'delete')
     or has_table_privilege('service_role', 'public.legal_documents', 'truncate') then
    raise exception '051 POST: service_role conserva UPDATE/DELETE/TRUNCATE sobre legal_documents';
  end if;

  -- legal_archive_events: append-only, misma regla que legal_documents.
  if not has_table_privilege('service_role', 'public.legal_archive_events', 'insert')
     or not has_table_privilege('service_role', 'public.legal_archive_events', 'select') then
    raise exception '051 POST: service_role no puede leer/insertar legal_archive_events';
  end if;
  if has_table_privilege('service_role', 'public.legal_archive_events', 'update')
     or has_table_privilege('service_role', 'public.legal_archive_events', 'delete')
     or has_table_privilege('service_role', 'public.legal_archive_events', 'truncate') then
    raise exception '051 POST: service_role conserva UPDATE/DELETE/TRUNCATE sobre legal_archive_events';
  end if;

  -- legal_archive_outbox: la cola muta a propósito (select/insert/update/delete);
  -- TRUNCATE no, porque perder la cola es perder escrituras pendientes.
  if not (has_table_privilege('service_role', 'public.legal_archive_outbox', 'select')
          and has_table_privilege('service_role', 'public.legal_archive_outbox', 'insert')
          and has_table_privilege('service_role', 'public.legal_archive_outbox', 'update')
          and has_table_privilege('service_role', 'public.legal_archive_outbox', 'delete')) then
    raise exception '051 POST: service_role sin select/insert/update/delete sobre legal_archive_outbox';
  end if;
  if has_table_privilege('service_role', 'public.legal_archive_outbox', 'truncate') then
    raise exception '051 POST: service_role conserva TRUNCATE sobre legal_archive_outbox';
  end if;

  -- 10.4 Triggers de inmutabilidad presentes.
  for r in select unnest(array['legal_documents_append_only', 'legal_documents_no_truncate',
                               'legal_archive_events_append_only', 'legal_archive_events_no_truncate']) as t
  loop
    if not exists (
      select 1 from pg_trigger where tgname = r.t and not tgisinternal
    ) then
      raise exception '051 POST: falta el trigger %', r.t;
    end if;
  end loop;

  -- 10.5 Funciones: SECURITY DEFINER y sin EXECUTE para anon/authenticated.
  for r in select unnest(array[
      'public.legal_archive_prepare(uuid,text,integer,text,date,text,bigint,text,text,text,uuid)',
      'public.legal_archive_confirm(uuid,text,bigint,uuid,text,text,text)',
      'public.legal_archive_fail(uuid,text)',
      'public.legal_archive_log_access(uuid,uuid,text,uuid,text,text,text,jsonb)'
    ]) as sig
  loop
    if to_regprocedure(r.sig) is null then
      raise exception '051 POST: falta la función %', r.sig;
    end if;
    if not (select p.prosecdef from pg_proc p where p.oid = to_regprocedure(r.sig)) then
      raise exception '051 POST: % no es SECURITY DEFINER', r.sig;
    end if;
    if has_function_privilege('anon', r.sig, 'execute')
       or has_function_privilege('authenticated', r.sig, 'execute') then
      raise exception '051 POST: anon/authenticated pueden ejecutar %', r.sig;
    end if;
    if not has_function_privilege('service_role', r.sig, 'execute') then
      raise exception '051 POST: service_role perdió EXECUTE sobre %', r.sig;
    end if;
  end loop;

  -- 10.6 La ruta canónica calculada coincide con el contrato del bucket.
  if public.legal_archive_object_path(
       '11111111-0000-4000-8000-000000000001'::uuid, date '2026-03-07', '39', 123, 'XML', 1,
       repeat('a', 64))
     <> 'legal/11111111-0000-4000-8000-000000000001/2026/03/39/123.xml' then
    raise exception '051 POST: legal_archive_object_path no produce el path canónico del contrato';
  end if;
  if public.legal_archive_object_path(
       '11111111-0000-4000-8000-000000000001'::uuid, date '2026-03-07', '39', 123, 'XML', 2,
       'abcdef0123456789' || repeat('0', 48))
     <> 'legal/11111111-0000-4000-8000-000000000001/2026/03/39/123.v2-abcdef01.xml' then
    raise exception '051 POST: la versión >1 no produce el path versionado esperado';
  end if;

  -- 10.7 Piso de retención: nunca menos de 6 años.
  if public.legal_archive_retention_until(date '2026-12-31') < date '2026-12-31' + interval '6 years' then
    raise exception '051 POST: la retención calculada no cumple el piso de 6 años';
  end if;

  -- 10.8 Bucket privado, sin policies y con límites.
  select * into r from storage.buckets b where b.id = 'legal-archive';
  if not found then
    raise exception '051 POST: falta el bucket legal-archive';
  end if;
  if r.public then
    raise exception '051 POST: legal-archive es público; debe ser privado';
  end if;
  if r.file_size_limit is distinct from 16777216 then
    raise exception '051 POST: legal-archive.file_size_limit = % (esperado 16777216)', r.file_size_limit;
  end if;
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) like '%''legal-archive''%'
  ) then
    raise exception '051 POST: legal-archive tiene policies; debe ser solo service_role';
  end if;

  -- 10.9 La escritura de authenticated sobre el XML legal quedó retirada.
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname = 'tenant_manage_sii_xml'
  ) then
    raise exception '051 POST: tenant_manage_sii_xml sigue viva (44 §3.3)';
  end if;

  raise notice '051 §10: post-condiciones OK (3 tablas append-only, 4 RPC, bucket privado sin policies, R-17 cerrado)';
end
$post$;

commit;

-- ---------------------------------------------------------------------------
-- Verificación sugerida (service_role / SQL Editor):
--   -- ruta canónica y versión vigente:
--   select * from public.legal_documents_current limit 20;
--   -- cola viva (R-16):
--   select estado, count(*) from public.legal_archive_outbox group by 1;
--   -- auditoría reciente:
--   select created_at, event_type, actor_role, left(coalesce(ip_hash,''), 8) from public.legal_archive_events order by id desc limit 20;
--   -- negativos (deben fallar con 42501 insufficient_privilege):
--   set role anon;          select count(*) from public.legal_documents; reset role;
--   set role authenticated; select count(*) from public.legal_documents; reset role;
--   -- inmutabilidad (debe fallar con 0A000):
--   update public.legal_documents set sha256 = repeat('0',64);
--   delete from public.legal_documents;   -- sin ticket
--   -- purga autorizada (DBA, con ticket y auditoría):
--   begin; set local legal.purge_ticket = 'TICKET-2027-001';
--   delete from public.legal_documents where false; commit;
-- ---------------------------------------------------------------------------

insert into supabase_migrations.schema_migrations (version, name)
values ('051', 'legal_archive')
on conflict (version) do nothing;


-- ---------------------------------------------------------------------------
-- Verificación final fail-closed: versiones trackeadas + tablas del baseline + cache
-- ---------------------------------------------------------------------------
do $post$
declare
  v_missing_versions text;
  v_missing_tables   text;
  v_n_versions       integer;
begin
  select string_agg(v, ', ' order by v) into v_missing_versions
    from unnest(array['000', '001', '002', '003', '004', '005', '006', '007', '008', '009', '010', '011', '012', '013', '014', '015', '017', '018', '019', '020', '021', '022', '023', '024', '025', '026', '027', '028', '029', '030', '031', '032', '033', '034', '035', '036', '037', '038', '039', '040', '041', '042', '043', '044', '045', '046', '047', '048', '049', '050', '051']) as v
   where not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v);

  select string_agg(t, ', ' order by t) into v_missing_tables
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

  select count(*) into v_n_versions from supabase_migrations.schema_migrations;

  if v_missing_versions is not null or v_missing_tables is not null then
    raise exception 'POST: bundle incompleto. Versiones sin trackear: [%]. Tablas del baseline ausentes: [%]',
      coalesce(v_missing_versions, '-'), coalesce(v_missing_tables, '-');
  end if;
  raise notice 'POST OK: % versiones trackeadas, % tablas del baseline presentes', v_n_versions, 39;
end
$post$;

-- PostgREST: recargar el cache de esquema para que la API vea las tablas nuevas.
notify pgrst, 'reload schema';
