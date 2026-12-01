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
