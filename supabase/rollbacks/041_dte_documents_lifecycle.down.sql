-- 041_dte_documents_lifecycle.down.sql
-- Rollback de supabase/migrations/041_dte_documents_lifecycle.sql.
--
-- Revierte EXACTAMENTE lo que agregó 041: columnas, tablas, índices, constraints,
-- triggers, funciones y políticas. No toca columnas previas (`metadata`,
-- `storage_path`, `xml_content`, `estado_sii`, `track_id`, etc.).
--
-- ADVERTENCIA: al dropear `sii_document_events` y las columnas nuevas se pierde el
-- historial de eventos y la trazabilidad de llamadas al SII registrada por la API.
-- Exportar antes si el entorno es productivo:
--   pg_dump --data-only --table=public.sii_document_events "$SUPABASE_DB_URL" > eventos.sql
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/rollbacks/041_dte_documents_lifecycle.down.sql

begin;

-- 1. Triggers y funciones propias de 041
drop trigger if exists trg_sii_document_log_transition on public.sii_documents;
drop function if exists public.sii_document_log_transition();

drop trigger if exists trg_sii_documents_touch_updated_at on public.sii_documents;
drop function if exists public.sii_documents_touch_updated_at();

-- 2. Tabla de eventos
drop table if exists public.sii_document_events;

-- 3. Índices
drop index if exists public.sii_documents_rut_tipo_folio_key;
drop index if exists public.sii_documents_idempotency_key;
drop index if exists public.idx_sii_documents_tipo_folio;
drop index if exists public.idx_sii_documents_rut_receptor;
drop index if exists public.idx_sii_documents_store_estado;
drop index if exists public.idx_sii_documents_store_fecha;

drop index if exists public.idx_sii_logs_document;
drop index if exists public.idx_sii_logs_store_operacion;
drop index if exists public.idx_sii_logs_resultado;

-- 4. Constraints
alter table public.sii_documents
  drop constraint if exists sii_documents_estado_check;
alter table public.sii_documents
  drop constraint if exists sii_documents_estado_sii_check;

alter table public.sii_logs
  drop constraint if exists sii_logs_resultado_check;
alter table public.sii_logs
  drop constraint if exists sii_logs_operacion_check;

-- 5. Columnas de auditoría en sii_logs
alter table public.sii_logs
  drop column if exists document_id,
  drop column if exists operacion,
  drop column if exists endpoint,
  drop column if exists request_resumen,
  drop column if exists response_resumen,
  drop column if exists resultado,
  drop column if exists http_status,
  drop column if exists duracion_ms,
  drop column if exists ambiente;

-- 6. Columnas de ciclo de vida en sii_documents
alter table public.sii_documents
  drop column if exists rut_emisor,
  drop column if exists rut_receptor,
  drop column if exists razon_social_receptor,
  drop column if exists fecha_emision,
  drop column if exists mnt_neto,
  drop column if exists mnt_exe,
  drop column if exists mnt_iva,
  drop column if exists ted_xml,
  drop column if exists ambiente,
  drop column if exists idempotency_key,
  drop column if exists intentos_envio,
  drop column if exists enviado_at,
  drop column if exists aceptado_at,
  drop column if exists sii_glosa;

-- 7. Políticas: se restauran las de 025 para sii_documents y sii_logs.
drop policy if exists store_isolation_policy on public.sii_documents;
create policy store_isolation_policy on public.sii_documents
  for all using (store_id = public.get_store_id());

drop policy if exists store_isolation_policy on public.sii_logs;
create policy store_isolation_policy on public.sii_logs
  for all using (store_id = public.get_store_id());

alter table public.sii_documents no force row level security;
alter table public.sii_logs no force row level security;

commit;
