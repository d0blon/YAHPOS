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
