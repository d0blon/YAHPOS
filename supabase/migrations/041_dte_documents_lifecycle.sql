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
