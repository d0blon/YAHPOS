-- ============================================================================
-- 057_store_floor_plans.sql
--
-- Capa de datos del MVP "editor 2D de planos de sala de ventas".
-- Contrato y modelo: docs/operacion/futuro/floor-plan-2d-mvp-spec.md
--   * §3.1  DDL de la tabla (adaptado: ver notas de esta cabecera)
--   * §3.3  FK compuesta (branch_id, store_id) -> branches(id, store_id)
--   * §3.5  DEFAULT de layout válido 10x10 m (C-04: el de la tarjeta no lo era)
--   * §3.6  version optimista (trigger)
--   * §3.7  RPC de publicación atómica SECURITY INVOKER
--   * §4.3  policies RLS, §4.4 grants + post-condición
--   * §3.9  idempotencia, post-condición de estructura y rollback manual
--
-- Dueño único del número (ADR-003, docs/arquitectura/DECISIONES.md:55-76):
--   053/054/055 están reclamadas por infra/t_3d7b93c0 (dinero_clp_escala,
--   dinero_dte_numeric, dinero_columnas_sin_contrato) y 056 por
--   sii/t_3bad983e (get_next_folio_membership_guard) — verificadas con
--   `git ls-tree` en todas las ramas locales y remotas el 2026-12-01.
--   057 es el siguiente número libre; el spec (§3.1) dejaba 053 como tentativo.
--   Ninguna otra tarjeta debe escribir un archivo 057.
--
-- Helpers y patrones reutilizados (no se inventa ninguno):
--   * public.get_store_id()          supabase/migrations/025_fix_get_store_id_live_lookup.sql:10-18
--   * public.has_store_role(text[])  supabase/migrations/043_rls_role_scoped_policies.sql:78-92
--   * preflight fail-closed          supabase/migrations/043_...:42-54
--   * policy FOR ALL de escritura    supabase/migrations/043_...:595-602 (misma matriz que branches)
--   * post-condición RLS/grants      supabase/migrations/043_...:817-903
--   * `(select public.get_store_id())` para auth_rls_initplan (043:16, H-10)
--
-- Cambia UNA tabla existente (declarado en §3.3 del spec y en NOTAS_EJECUCION):
--   * agrega `public.branches` constraint `branches_id_store_id_key unique (id, store_id)`.
--     `id` ya es PK, así que no puede rechazar filas existentes.
--
-- NO se aplica a staging ni producción sin autorización escrita del dueño.
-- No hay deploy asociado a esta tarjeta.
-- Idempotente: re-aplicar el up completo no falla (if not exists / drop ... if exists /
-- create or replace) y la post-condición aborta si la tabla existiera con otra forma.
-- Rollback manual: supabase/rollbacks/057_store_floor_plans.down.sql
-- ============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ----------------------------------------------------------------------------
-- 0. Preflight fail-closed (patrón 043:42-54)
--    stores/branches no tienen CREATE TABLE en migraciones (P0-6): en una base
--    limpia esta migración debe abortar, no crear un esquema a medias.
-- ----------------------------------------------------------------------------
do $pre$
begin
  if to_regclass('public.stores') is null or to_regclass('public.branches') is null then
    raise exception '057 PREFLIGHT: faltan public.stores/public.branches (ver P0-6, docs/operacion/multitenancy-analysis.md)';
  end if;
  if to_regclass('auth.users') is null then
    raise exception '057 PREFLIGHT: falta auth.users (entorno Supabase) para las FK de auditoría';
  end if;
  if to_regprocedure('public.get_store_id()') is null
     or to_regprocedure('public.has_store_role(text[])') is null then
    raise exception '057 PREFLIGHT: faltan los helpers de 025/043 (get_store_id, has_store_role)';
  end if;
  if (select count(*) from pg_roles where rolname in ('anon', 'authenticated', 'service_role')) <> 3 then
    raise exception '057 PREFLIGHT: faltan roles de Supabase (anon/authenticated/service_role) para policies y grants';
  end if;
end
$pre$;

-- ----------------------------------------------------------------------------
-- 1. Soporte de la FK compuesta (spec §3.3)
--    Una sucursal solo puede recibir planos de su propia tienda. Sin esto un
--    cliente podría mandar branch_id de otra tienda: la RLS filtra por store_id,
--    no por la relación con branches.
-- ----------------------------------------------------------------------------
do $branch_uk$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.branches'::regclass
       and conname = 'branches_id_store_id_key'
  ) then
    alter table public.branches
      add constraint branches_id_store_id_key unique (id, store_id);
    raise notice '057: constraint branches_id_store_id_key creada (id ya es PK: no rechaza datos existentes)';
  else
    raise notice '057: branches_id_store_id_key ya existía; se omite';
  end if;
end
$branch_uk$;

-- ----------------------------------------------------------------------------
-- 2. Tabla (spec §3.1 / §3.2)
--    DEFAULT de layout = plano válido de 10x10 m (spec §3.5, contradicción C-04).
-- ----------------------------------------------------------------------------
create table if not exists public.store_floor_plans (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references public.stores(id) on delete cascade,
  branch_id     uuid not null,
  name          text not null default 'Plano principal',
  layout        jsonb not null default
    '{"version":1,"room":{"ancho_cm":1000,"alto_cm":1000},"fixtures":[]}'::jsonb,
  status        text not null default 'draft',
  version       integer not null default 1,
  created_by    uuid references auth.users(id) on delete set null,
  updated_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  published_at  timestamptz,
  published_by  uuid references auth.users(id) on delete set null,

  constraint store_floor_plans_branch_fk
    foreign key (branch_id, store_id)
    references public.branches (id, store_id) on delete cascade,

  constraint store_floor_plans_name_len
    check (char_length(name) between 1 and 80),

  constraint store_floor_plans_status_chk
    check (status in ('draft', 'published')),

  constraint store_floor_plans_version_chk
    check (version > 0),

  -- publicado <=> published_at (lo escribe la RPC en la misma sentencia)
  constraint store_floor_plans_publish_consistency
    check ((status = 'published') = (published_at is not null)),

  -- backstop barato del contrato §2: la validación principal es zod (§2.9)
  constraint store_floor_plans_layout_shape
    check (
      jsonb_typeof(layout) = 'object'
      and layout ? 'version'
      and layout ? 'room'
      and layout ? 'fixtures'
      and (layout->>'version') = '1'
      and jsonb_typeof(layout->'room') = 'object'
      and jsonb_typeof(layout->'fixtures') = 'array'
      and case
            when jsonb_typeof(layout->'fixtures') = 'array'
              then jsonb_array_length(layout->'fixtures') <= 300
            else true
          end
      and octet_length(layout::text) <= 1048576
    ),

  constraint store_floor_plans_name_unique unique (store_id, branch_id, name)
);

-- ----------------------------------------------------------------------------
-- 3. Post-condición de columnas (spec §3.9, primera mitad)
--    Va ANTES de crear índices/trigger: si la tabla ya existía con otra forma,
--    `create table if not exists` la dejó intacta y hay que abortar acá con un
--    mensaje propio (si no, el índice fallaría con un 42703 críptico).
-- ----------------------------------------------------------------------------
do $shape_cols$
declare
  v_bad     text;
  v_default text;
begin
  -- 3.1 columnas y nulabilidad
  select string_agg(e.col || ' (' || e.typ || ')', ', ' order by e.col) into v_bad
    from (values
      ('id',           'uuid',                     true),
      ('store_id',     'uuid',                     true),
      ('branch_id',    'uuid',                     true),
      ('name',         'text',                     true),
      ('layout',       'jsonb',                    true),
      ('status',       'text',                     true),
      ('version',      'integer',                  true),
      ('created_by',   'uuid',                     false),
      ('updated_by',   'uuid',                     false),
      ('created_at',   'timestamp with time zone', true),
      ('updated_at',   'timestamp with time zone', true),
      ('published_at', 'timestamp with time zone', false),
      ('published_by', 'uuid',                     false)
    ) as e(col, typ, req)
   where not exists (
     select 1
       from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name   = 'store_floor_plans'
        and c.column_name  = e.col
        and c.data_type    = e.typ
        and (c.is_nullable = 'NO') = e.req
   );
  if v_bad is not null then
    raise exception '057 POST estructura: store_floor_plans existe con otra forma (columnas: %)', v_bad;
  end if;

  -- 3.2 DEFAULT del layout: debe ser el plano válido de 10x10 m (C-04)
  select pg_get_expr(d.adbin, d.adrelid) into v_default
    from pg_attrdef d
    join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
   where d.adrelid = 'public.store_floor_plans'::regclass
     and a.attname = 'layout';
  if v_default is null or position('"room"' in v_default) = 0 then
    raise exception '057 POST estructura: DEFAULT de layout sin room (viola el contrato §2.2)';
  end if;
end
$shape_cols$;

-- ----------------------------------------------------------------------------
-- 4. Índices (spec §3.4)
--    El único parcial es la garantía dura: ni SQL directo puede dejar dos
--    publicados en la misma sucursal.
-- ----------------------------------------------------------------------------
create index if not exists store_floor_plans_branch_idx
  on public.store_floor_plans (store_id, branch_id, updated_at desc);

create unique index if not exists store_floor_plans_one_published_per_branch
  on public.store_floor_plans (store_id, branch_id)
  where status = 'published';

-- ----------------------------------------------------------------------------
-- 4. updated_at + version automáticos (spec §3.6)
--    `version` es la revisión de la FILA (control optimista), no la versión del
--    esquema del layout (`layout.version`, que sigue siendo 1 y no la toca nadie).
-- ----------------------------------------------------------------------------
create or replace function public.touch_store_floor_plan()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
begin
  new.updated_at := now();
  new.version    := old.version + 1;
  return new;
end
$fn$;

revoke all on function public.touch_store_floor_plan() from public, anon;
grant execute on function public.touch_store_floor_plan() to authenticated, service_role;

drop trigger if exists trg_touch_store_floor_plan on public.store_floor_plans;
create trigger trg_touch_store_floor_plan
  before update on public.store_floor_plans
  for each row execute function public.touch_store_floor_plan();

-- ----------------------------------------------------------------------------
-- 5. Post-condición de constraints/índices/trigger (spec §3.9, segunda mitad)
--    `create table if not exists` NO repara una tabla pre-existente con otra
--    forma: si falta una constraint/índice/trigger, se aborta y la transacción
--    revierte (las columnas ya se validaron en §3).
-- ----------------------------------------------------------------------------
do $shape$
declare
  v_bad     text;
  v_conkey  smallint[];
begin
  -- 5.1 las 7 constraints, validadas (spec §3.9)
  select string_agg(x.conname, ', ' order by x.conname) into v_bad
    from (values
      ('store_floor_plans_branch_fk',           'f'),
      ('store_floor_plans_name_len',            'c'),
      ('store_floor_plans_status_chk',          'c'),
      ('store_floor_plans_version_chk',         'c'),
      ('store_floor_plans_publish_consistency', 'c'),
      ('store_floor_plans_layout_shape',        'c'),
      ('store_floor_plans_name_unique',         'u')
    ) as x(conname, contype)
   where not exists (
     select 1 from pg_constraint c
      where c.conrelid    = 'public.store_floor_plans'::regclass
        and c.conname     = x.conname
        and c.contype     = x.contype
        and c.convalidated
   );
  if v_bad is not null then
    raise exception '057 POST estructura: faltan constraints (¿tabla pre-existente con otra forma?): %', v_bad;
  end if;

  -- 5.2 la FK es compuesta (branch_id + store_id)
  select c.conkey into v_conkey
    from pg_constraint c
   where c.conrelid = 'public.store_floor_plans'::regclass
     and c.conname  = 'store_floor_plans_branch_fk';
  if coalesce(array_length(v_conkey, 1), 0) <> 2 then
    raise exception '057 POST estructura: store_floor_plans_branch_fk no es compuesta (branch_id, store_id)';
  end if;

  -- 5.3 índices resultantes
  if to_regclass('public.store_floor_plans_pkey') is null
     or to_regclass('public.store_floor_plans_branch_idx') is null
     or to_regclass('public.store_floor_plans_one_published_per_branch') is null
     or to_regclass('public.store_floor_plans_name_unique') is null then
    raise exception '057 POST estructura: faltan índices (pkey/branch_idx/one_published_per_branch/name_unique)';
  end if;
  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public'
       and indexname  = 'store_floor_plans_one_published_per_branch'
       and indexdef ~ 'WHERE .*status.*published'
  ) then
    raise exception '057 POST estructura: el índice parcial no filtra status = published';
  end if;

  -- 5.4 trigger habilitado
  if not exists (
    select 1 from pg_trigger
     where tgrelid   = 'public.store_floor_plans'::regclass
       and tgname    = 'trg_touch_store_floor_plan'
       and tgenabled <> 'D'
  ) then
    raise exception '057 POST estructura: falta (o está deshabilitado) trg_touch_store_floor_plan';
  end if;
end
$shape$;

-- ----------------------------------------------------------------------------
-- 6. RLS forzada + policies (spec §4.2 / §4.3)
--    Lectura: staff de la tienda activa (misma matriz que branches/043).
--    Escritura: owner/admin (decidido por el dueño el 2026-12-01, D-02; más
--    estricta que MANAGEMENT_ROLES de src/lib/api-utils.ts:10, que incluye manager).
--    anon no tiene policy ni grant. service_role bypassea por atributo (como en
--    el resto del repo: 043:805).
-- ----------------------------------------------------------------------------
alter table public.store_floor_plans enable row level security;
alter table public.store_floor_plans force row level security;

drop policy if exists rls_store_floor_plans_select_staff on public.store_floor_plans;
drop policy if exists rls_store_floor_plans_write_management on public.store_floor_plans;

create policy rls_store_floor_plans_select_staff
  on public.store_floor_plans
  for select to authenticated
  using (
    store_id = (select public.get_store_id())
    and public.has_store_role(array['owner', 'admin', 'manager', 'cashier', 'warehouse', 'developer'])
  );

-- Una sola policy FOR ALL para escritura (patrón branches, 043:595-602): tres
-- policies separadas podrían combinarse con OR y reabrir la escritura.
create policy rls_store_floor_plans_write_management
  on public.store_floor_plans
  for all to authenticated
  using (
    store_id = (select public.get_store_id())
    and public.has_store_role(array['owner', 'admin'])
  )
  with check (
    store_id = (select public.get_store_id())
    and public.has_store_role(array['owner', 'admin'])
  );

-- Grants (spec §4.4): en Supabase las default privileges dan ALL a anon en toda
-- tabla nueva, así que el REVOKE a anon es obligatorio, no decorativo.
revoke all on table public.store_floor_plans from anon;
grant select, insert, update, delete on table public.store_floor_plans to authenticated;
grant all on table public.store_floor_plans to service_role;

-- ----------------------------------------------------------------------------
-- 7. Publicación atómica (spec §3.7)
--    SECURITY INVOKER: la RLS se aplica igual. Con DEFINER cualquier miembro
--    podría publicar en otra tienda.
-- ----------------------------------------------------------------------------
create or replace function public.publish_store_floor_plan(
  p_plan_id uuid,
  p_expected_version integer default null
)
returns public.store_floor_plans
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
declare
  v_plan public.store_floor_plans;
begin
  if not public.has_store_role(array['owner', 'admin']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  -- 1. Desmarcar el publicado anterior de la misma sucursal (misma transacción:
  --    con dos statements HTTP el índice único fallaría a mitad de camino).
  update public.store_floor_plans
     set status = 'draft', published_at = null, published_by = null
   where store_id = (select public.get_store_id())
     and branch_id = (select branch_id from public.store_floor_plans where id = p_plan_id)
     and status = 'published'
     and id <> p_plan_id;

  -- 2. Marcar el nuevo verificando la versión esperada en la misma condición.
  update public.store_floor_plans
     set status = 'published', published_at = now(), published_by = auth.uid()
   where id = p_plan_id
     and (p_expected_version is null or version = p_expected_version)
  returning * into v_plan;

  if v_plan.id is null then
    raise exception 'PLAN_NOT_FOUND_OR_CONFLICT' using errcode = 'P0002';
  end if;

  return v_plan;
end
$fn$;

revoke all on function public.publish_store_floor_plan(uuid, integer) from public, anon;
grant execute on function public.publish_store_floor_plan(uuid, integer) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. Post-condición RLS/grants/RPC fail-closed (spec §4.4, patrón 043:817-903)
-- ----------------------------------------------------------------------------
do $post$
declare
  v_bad text;
  v_n   integer;
begin
  -- 8.1 ENABLE + FORCE ROW LEVEL SECURITY
  select count(*) into v_n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'store_floor_plans'
     and c.relrowsecurity
     and c.relforcerowsecurity;
  if v_n <> 1 then
    raise exception '057 POST: store_floor_plans no quedó con ENABLE+FORCE ROW LEVEL SECURITY';
  end if;

  -- 8.2 ninguna policy para anon
  select string_agg(p.policyname, ', ' order by p.policyname) into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename  = 'store_floor_plans'
     and 'anon' = any (p.roles);
  if v_bad is not null then
    raise exception '057 POST: policies para anon: %', v_bad;
  end if;

  -- 8.3 exactamente las 2 policies previstas (PERMISSIVE se combinan con OR)
  select count(*) into v_n
    from pg_policies
   where schemaname = 'public'
     and tablename  = 'store_floor_plans';
  if v_n <> 2 then
    raise exception '057 POST: se esperaban 2 policies en store_floor_plans, hay %', v_n;
  end if;
  select string_agg(p.policyname, ', ' order by p.policyname) into v_bad
    from pg_policies p
   where p.schemaname = 'public'
     and p.tablename  = 'store_floor_plans'
     and p.policyname not in ('rls_store_floor_plans_select_staff',
                              'rls_store_floor_plans_write_management');
  if v_bad is not null then
    raise exception '057 POST: policies no previstas (drift): %', v_bad;
  end if;

  -- 8.4 grants: authenticated con DML, anon sin nada
  if has_table_privilege('anon', 'public.store_floor_plans', 'SELECT')
     or has_table_privilege('anon', 'public.store_floor_plans', 'INSERT')
     or has_table_privilege('anon', 'public.store_floor_plans', 'UPDATE')
     or has_table_privilege('anon', 'public.store_floor_plans', 'DELETE') then
    raise exception '057 POST: anon conserva privilegios sobre store_floor_plans';
  end if;
  if not (has_table_privilege('authenticated', 'public.store_floor_plans', 'SELECT')
          and has_table_privilege('authenticated', 'public.store_floor_plans', 'INSERT')
          and has_table_privilege('authenticated', 'public.store_floor_plans', 'UPDATE')
          and has_table_privilege('authenticated', 'public.store_floor_plans', 'DELETE')) then
    raise exception '057 POST: authenticated no tiene SELECT/INSERT/UPDATE/DELETE';
  end if;
  if not has_table_privilege('service_role', 'public.store_floor_plans', 'SELECT') then
    raise exception '057 POST: service_role sin SELECT';
  end if;

  -- 8.5 RPC: SECURITY INVOKER, search_path fijo, sin EXECUTE para anon
  if exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'publish_store_floor_plan'
       and p.prosecdef
  ) then
    raise exception '057 POST: publish_store_floor_plan es SECURITY DEFINER (debe ser INVOKER)';
  end if;
  if exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'publish_store_floor_plan'
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  ) then
    raise exception '057 POST: publish_store_floor_plan sin search_path fijo';
  end if;
  if has_function_privilege('anon', 'public.publish_store_floor_plan(uuid, integer)', 'EXECUTE') then
    raise exception '057 POST: anon puede ejecutar publish_store_floor_plan';
  end if;
  if not has_function_privilege('authenticated', 'public.publish_store_floor_plan(uuid, integer)', 'EXECUTE') then
    raise exception '057 POST: authenticated no puede ejecutar publish_store_floor_plan';
  end if;

  raise notice '057 OK: store_floor_plans con RLS forzada, 2 policies, grants y RPC verificados.';
end
$post$;

notify pgrst, 'reload schema';

commit;

-- ============================================================================
-- Verificación posterior sugerida (con identidades reales, en staging):
--   1. owner de tienda A       -> GET store_floor_plans = filas de A
--   2. owner de tienda B       -> GET store_floor_plans = 0 filas
--   3. cashier de A            -> INSERT = 403/42501
--   4. anon                    -> GET = 401/42501
--   5. segundo published misma sucursal -> 23505
--   6. publish_store_floor_plan -> el anterior queda draft y hay <= 1 published
-- El laboratorio real de esta migración: supabase/verify/057/run_local.mjs
-- ============================================================================
