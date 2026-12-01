-- 00_baseline.sql — forma del esquema que necesita 054 para aplicar.
--
-- Mezcla dos estados verificados:
--   1. Esquema VIVO de public.sii_documents al 2026-11-28 (OpenAPI de PostgREST,
--      proyecto bddpzqayurvhgpllykku): 15 columnas, `monto_total` int32 NOT NULL,
--      73 filas. Es la forma que hoy revienta con 22003.
--   2. Las columnas que agrega `041_dte_documents_lifecycle.sql` (mnt_neto,
--      mnt_exe, mnt_iva integer; y el resto del ciclo de vida). En el proyecto
--      vivo 041 NO está aplicada, así que 054 aborta hoy por columnas ausentes
--      (escenario G del lab). El baseline las incluye para poder probar el DDL.
--
-- No crea roles: eso es a nivel de cluster y lo hace run_local.mjs una vez.

create schema if not exists public;

create table public.stores (
  id uuid primary key,
  name text
);

-- 006_consolidate_schema.sql:98 + columnas sueltas que el vivo tiene de más
-- (storage_path, metadata) + bloque de 041:44-59 (no aplicado en vivo).
create table public.sii_documents (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  folio integer not null,
  tipo_dte integer not null,
  monto_total integer not null,          -- 006:103  (vivo: int32 NOT NULL)
  xml_content text not null,
  xml_envio text,
  track_id text,
  estado text default 'FIRMADO',
  estado_sii varchar default 'PENDIENTE',
  sii_response text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  storage_path text,
  metadata jsonb,
  -- 041:44-59
  rut_emisor varchar(20),
  rut_receptor varchar(20),
  razon_social_receptor varchar(200),
  fecha_emision date,
  mnt_neto integer,
  mnt_exe integer,
  mnt_iva integer,
  ted_xml text,
  ambiente varchar(20),
  idempotency_key text,
  intentos_envio integer not null default 0,
  enviado_at timestamptz,
  aceptado_at timestamptz,
  sii_glosa text
);

-- 030_sii_documents_folio_unique.sql: índice único parcial sobre la MISMA tabla
-- que 054 altera. Se incluye a propósito: prueba que el ALTER COLUMN TYPE convive
-- con un índice cuyo predicado vive en otra columna (metadata). Las filas de
-- prueba del lab entran con metadata {"test":true}, que el índice excluye.
create unique index sii_documents_store_folio_key
  on public.sii_documents (store_id, tipo_dte, folio)
  where (metadata->>'test') is distinct from 'true';

-- Control negativo: la tabla NO la toca 054 (es la prueba de que el DDL no se
-- lleva puesto el tipo de otras columnas con montos).
create table public.products (
  id bigint generated always as identity primary key,
  price numeric,
  price_per_kg integer
);

-- Demostración de por qué NO se usa bigint (el motivo del tipo elegido):
-- una columna bigint acepta 0.5 y lo guarda como 1, sin error.
create table public.demo_tipo_entero (
  v_bigint bigint
);
