-- ============================================================================
-- 043_rls_role_scoped_policies.down.sql — ROLLBACK MANUAL
--
-- ADVERTENCIA: este script DEGRADA la seguridad a la línea base anterior
-- (store_isolation_policy FOR ALL sin rol). Usarlo solo si 043 rompe el POS en
-- producción y no hay tiempo de corregir hacia adelante. Requiere autorización
-- del dueño y una transacción.
--
-- NO se ejecuta automáticamente.
-- ============================================================================

begin;

-- 1. Quitar todas las policies creadas por 043
do $down$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname = 'public' and policyname like 'rls043\_%'
  loop
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end
$down$;

-- 2. Restaurar la policy histórica por tabla (estado pre-043)
do $restore$
declare
  t text;
  tablas text[] := array[
    'orders', 'order_items', 'payments', 'profiles', 'settings', 'store_api_keys',
    'sii_config', 'sii_folios', 'sii_documents', 'sii_certification_cases',
    'sii_logs', 'products', 'categories', 'inventory', 'terminals', 'branches',
    'supplier_product_mappings', 'pending_inventory_adjustments', 'cash_sessions',
    'cash_movements', 'shifts', 'ai_usage_logs', 'pos_drafts'
  ];
begin
  foreach t in array tablas loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('drop policy if exists store_isolation_policy on public.%I', t);
    execute format(
      'create policy store_isolation_policy on public.%I for all to authenticated
         using (store_id = (select public.get_store_id()))
         with check (store_id = (select public.get_store_id()))', t);
  end loop;
end
$restore$;

-- 3. subscriptions: devolver DML a authenticated (comportamiento previo de Supabase)
do $subs$
begin
  if to_regclass('public.subscriptions') is not null then
    execute 'grant insert, update, delete on public.subscriptions to authenticated';
  end if;
end
$subs$;

-- 4. Helpers de 043 (dejar is_store_member si otra migración lo usa en el futuro)
drop function if exists public.has_store_role(text[]);
drop function if exists public.current_store_role();

commit;

-- NOTA: no se restauran las policies rotas de 004 ("Merchants manage their own
-- stores" llamando auth.get_merchant_id()) ni la recursiva de user_stores (42P17):
-- volver a crearlas reintroduce bugs confirmados en vivo.
