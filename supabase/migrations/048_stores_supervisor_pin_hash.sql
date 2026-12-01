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
