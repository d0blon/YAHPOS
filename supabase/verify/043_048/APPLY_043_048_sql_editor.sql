-- ============================================================================
-- APPLY_043_048_sql_editor.sql — GENERADO por build_bundle.mjs, NO editar a mano.
-- Generado: 2026-11-26T04:57:59.624Z
--
-- Aplica, en este orden y en una sola pasada por el SQL Editor de Supabase:
--   1. bootstrap de supabase_migrations.schema_migrations (misma tabla que el CLI)
--   2. 043_rls_role_scoped_policies.sql
--   3. registro de la versión 043
--   4. 048_stores_supervisor_pin_hash.sql
--   5. registro de la versión 048
--   6. recarga del schema cache de PostgREST (columnas y RPCs nuevas)
--   7. verificaciones de sólo lectura
--
-- PRERREQUISITOS (tarjeta t_2f0116c2 / docs/operacion/DEPLOY.md §7):
--   * Respaldo o PITR confirmado.
--   * Autorización explícita del dueño para migrar producción.
--   * Producción con 025/038/039/040/041 aplicadas (get_store_id + base RLS).
--     El preflight de 043 falla explícito si falta profiles/stores/get_store_id()
--     o el rol authenticated. NO requiere 042/045/046/047: 043/048 no tocan sus
--     columnas (verificado en PostgreSQL 18 sin ellas).
--
-- NOTAS:
--   * 043 y 048 traen su propio begin/commit: si una falla, su transacción se
--     revierte entera y el editor detiene la ejecución en ese punto.
--   * Si 048 falla después de que 043 commiteó, 043 queda aplicada y registrada
--     (es una mejora de seguridad por sí sola). Corregir 048 y volver a correr
--     este bundle: ambas migraciones son idempotentes.
--   * Rollbacks: supabase/rollbacks/043_*.down.sql y 048_*.down.sql.
--
-- sha256 de las fuentes:
--   043_rls_role_scoped_policies.sql: 4151a2d8d9523ed32bf1f699b515fdd44f9adec7b6c4eea44c9a5ec26dae446e
--   048_stores_supervisor_pin_hash.sql: f81294053dd9b5cfcd0aeda6de6f898f7300b5351f02314637b28387423e71a1

-- ============================================================================
-- 1. Bootstrap del historial de migraciones (idempotente)
-- ============================================================================
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text,
  inserted_at timestamptz not null default now()
);

-- ============================================================================
-- 043. 043_rls_role_scoped_policies.sql
-- ============================================================================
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


-- ----------------------------------------------------------------------------
-- Tracking 043
-- ----------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('043', '043_rls_role_scoped_policies.sql')
on conflict (version) do nothing;

-- ============================================================================
-- 048. 048_stores_supervisor_pin_hash.sql
-- ============================================================================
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


-- ----------------------------------------------------------------------------
-- Tracking 048
-- ----------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('048', '048_stores_supervisor_pin_hash.sql')
on conflict (version) do nothing;


-- ============================================================================
-- 6. Recargar el schema cache de PostgREST (columna y RPCs nuevas)
-- ============================================================================
notify pgrst, 'reload schema';


-- ============================================================================
-- 7. Verificaciones de sólo lectura (no modifican nada)
-- ============================================================================
select version, name, inserted_at
  from supabase_migrations.schema_migrations
 where version in ('043', '048')
 order by version;

select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'stores'
   and column_name = 'supervisor_pin_hash';

select p.proname as rpc
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('set_store_supervisor_pin', 'verify_store_supervisor_pin', 'store_has_supervisor_pin')
 order by 1;

select policyname, tablename, cmd
  from pg_policies
 where schemaname = 'public'
   and policyname like 'rls043\_%'
 order by tablename, policyname;

select id, name,
       config ? 'supervisorPin' as plaintext_pin,
       supervisor_pin_hash is not null as has_hash
  from public.stores
 order by name;
