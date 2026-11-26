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
