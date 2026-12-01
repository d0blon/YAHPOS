-- 047_anon_catalog_fail_closed.down.sql
-- Rollback de supabase/migrations/047_anon_catalog_fail_closed.sql.
--
-- QUÉ REVIERTE
--   1. Devuelve a anon los privilegios de tabla en products/categories que 047
--      revocó (el baseline de Supabase: ALL sobre tablas de public; RLS sigue
--      gobernando las filas).
--   2. Devuelve a PUBLIC (= anon incluido) las policies que 047 pasó a
--      `to authenticated`, con el MISMO cmd/qual/with_check que tenían. La lista
--      es explícita (no dinámica) y coincide con el catálogo real de 025/026/034.
--
-- OJO — EL ROLLBACK RESTAURA UN BUG A PROPÓSITO
--   Después de este rollback, cualquier SELECT de anon sobre estas 23 tablas
--   vuelve a abortar con 42501 "permission denied for function get_store_id".
--   Solo se usa si 047 rompió un consumidor anónimo legítimo.
--
-- EXCEPCIÓN DOCUMENTADA (sii_documents / sii_logs → store_isolation_policy)
--   041 ya las había acotado a `to authenticated` en el mismo commit en que
--   creó sii_document_events. Si 041 está aplicada, esas dos policies nunca
--   fueron visibles para anon y el rollback NO las re-expone: volver a abrir
--   tablas fiscales a PUBLIC sería un empeoramiento, no un rollback. Si 041 NO
--   estaba aplicada cuando se aplicó 047, esas dos quedan en authenticated tras
--   el rollback (más restrictivo que antes) — documentado, no accidental.
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/rollbacks/047_anon_catalog_fail_closed.down.sql

begin;

-- ---------------------------------------------------------------------------
-- 1. Privilegios de tabla que tenía anon antes de 047
-- ---------------------------------------------------------------------------
grant select, insert, update, delete, truncate, references, trigger
  on table public.products to anon;
grant select, insert, update, delete, truncate, references, trigger
  on table public.categories to anon;

do $$
begin
  if not has_table_privilege('anon', 'public.products', 'select')
     or not has_table_privilege('anon', 'public.categories', 'select') then
    raise exception '047.down FAIL: no se pudieron restaurar los privilegios de anon en products/categories';
  end if;
  raise notice '047.down §1: anon recupera privilegios de tabla en products/categories';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Policies: volver a visibles para PUBLIC (estado previo a 047)
-- ---------------------------------------------------------------------------
do $$
declare
  t record;
  p record;
  v_sql text;
  v_restored integer := 0;
  v_skipped integer := 0;
begin
  for t in
    select * from (values
      ('ai_usage_logs',               'store_isolation_policy'),
      ('branches',                    'store_isolation_policy'),
      ('cash_movements',              'store_isolation_policy'),
      ('cash_sessions',               'store_isolation_policy'),
      ('categories',                  'store_isolation_policy'),
      ('inventory',                   'store_isolation_policy'),
      ('order_items',                 'store_isolation_policy'),
      ('orders',                      'store_isolation_policy'),
      ('payments',                    'store_isolation_policy'),
      ('pending_inventory_adjustments','store_isolation_policy'),
      ('pos_drafts',                  'store_isolation_policy'),
      ('products',                    'store_isolation_policy'),
      ('profiles',                    'store_isolation_policy'),
      ('settings',                    'store_isolation_policy'),
      ('shifts',                      'store_isolation_policy'),
      ('sii_certification_cases',     'store_isolation_policy'),
      ('sii_config',                  'store_isolation_policy'),
      ('sii_folios',                  'store_isolation_policy'),
      ('store_api_keys',              'store_isolation_policy'),
      ('supplier_product_mappings',   'store_isolation_policy'),
      ('terminals',                   'store_isolation_policy'),
      -- 034 (creadas sin TO → PUBLIC)
      ('profiles',                    'admin_total'),
      ('profiles',                    'manager_profile_access'),
      ('sii_logs',                    'System can insert logs')
      -- No se incluyen a propósito (ver "EXCEPCIÓN DOCUMENTADA" arriba):
      --   ('sii_documents', 'store_isolation_policy')
      --   ('sii_logs',      'store_isolation_policy')
    ) as v(tablename, policyname)
  loop
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
      into p
      from pg_policies
     where schemaname = 'public'
       and tablename = t.tablename
       and policyname = t.policyname;

    if not found then
      raise notice '047.down: no existe %.% (skip)', t.tablename, t.policyname;
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- Solo se revierte lo que 047 tocó: policies ya acotadas a authenticated
    -- que sigan evaluando get_store_id(). Una policy ya PUBLIC se deja igual.
    if not (p.roles = array['authenticated']::name[])
       or (coalesce(p.qual, '') !~* 'get_store_id' and coalesce(p.with_check, '') !~* 'get_store_id') then
      raise notice '047.down: %.% no está en el estado que dejó 047 (roles=%, skip)',
        t.tablename, t.policyname, p.roles;
      v_skipped := v_skipped + 1;
      continue;
    end if;

    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
    v_sql := format(
      'create policy %I on public.%I as %s for %s',
      p.policyname, p.tablename,
      case when p.permissive = 'RESTRICTIVE' then 'restrictive' else 'permissive' end,
      case p.cmd
        when 'ALL' then 'all'
        when 'SELECT' then 'select'
        when 'INSERT' then 'insert'
        when 'UPDATE' then 'update'
        when 'DELETE' then 'delete'
        else lower(p.cmd)
      end
    );
    if p.qual is not null then
      v_sql := v_sql || format(' using (%s)', p.qual);
    end if;
    if p.with_check is not null then
      v_sql := v_sql || format(' with check (%s)', p.with_check);
    end if;
    execute v_sql;
    v_restored := v_restored + 1;
  end loop;

  raise notice '047.down §2: % policies restauradas a PUBLIC, % omitidas', v_restored, v_skipped;

  -- Fail-closed del propio rollback: en las tablas del storefront la policy
  -- tiene que volver a ser visible para anon, o el rollback no hizo su trabajo.
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'products'
       and policyname = 'store_isolation_policy'
       and roles && array['public', 'anon']::name[]
  ) then
    raise exception '047.down FAIL: products.store_isolation_policy no quedó visible para PUBLIC/anon';
  end if;
end $$;

commit;
