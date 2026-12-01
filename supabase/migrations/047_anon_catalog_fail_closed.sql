-- 047_anon_catalog_fail_closed.sql
-- Propiedad: infra · tarjeta t_c7315633 · rango 047+ según ADR-003
-- (043 = RLS por rol y 044 = Storage están reservados: no se tocan).
--
-- PROBLEMA (verificado en vivo 2026-11-23, PostgREST contra la base real)
--   Cualquier SELECT con la anon key devuelve
--     401 {"code":"42501","message":"permission denied for function get_store_id"}
--   en TODAS las tablas de tienda: 23/23 probadas. `stores` es la única que
--   responde 200 [] porque no tiene store_isolation_policy. No es un filtro de
--   filas: la sentencia ABORTA.
--   Causa: las policies de 025/026/034 se crearon sin `TO`, o sea para PUBLIC
--   (que incluye anon), y su expresión llama a public.get_store_id(), función
--   que 039/040 revocaron de PUBLIC y anon (es SECURITY DEFINER). PostgreSQL
--   evalúa la policy para anon, no puede ejecutar la función y falla la query
--   completa en vez de filtrar filas.
--
-- DECISIÓN DE MODELO (el enunciado pedía elegir uno de los dos caminos)
--   Elegido: (A) el catálogo NO se lee con la anon key por PostgREST.
--   Fundamento, en orden de peso:
--     1. La doctrina del proyecto ya lo decidió: 038 eliminó
--        "Allow public read for products/categories" y
--        docs/seguridad/CHECKLIST_SEGURIDAD.md §0.1 T6 exige que el storefront
--        lea con AdminClient + `.eq('store_id')` resuelto por Host, mientras
--        T1 prohíbe `USING(true)` sobre datos de tienda.
--     2. Con RLS no existe forma de acotar anon "a su tienda" por fila: anon no
--        tiene auth.uid(), get_store_id() le devuelve NULL, y el filtro
--        `?store_id=eq.X` de la URL es un WHERE que se aplica DESPUÉS de RLS:
--        no puede autorizar nada. Las dos alternativas reales eran
--        `USING(true)` (= catálogo de todas las tiendas, viola T1 y el caso
--        negativo pedido) o un header de request (= spoofeable desde el
--        navegador y no llega a Realtime, que evalúa RLS sin
--        request.headers).
--     3. No hay consumidor anónimo legítimo: el storefront SSR lee
--        /api/products con service_role y el único consumidor anónimo de
--        `products` es RealTimeStockBadge, que hoy NO se activa (0 productos
--        con is_realtime_tracked=true, verificado en vivo).
--   Rechazado: (B) devolver EXECUTE de get_store_id() a anon. No aporta nada
--   (con auth.uid() NULL la función devuelve NULL → 0 filas), vuelve a abrir el
--   lint `anon-definer` que 040 cerró y deja una función SECURITY DEFINER
--   invocable como RPC pública.
--
-- QUÉ HACE
--   1. Reescribe TODA policy que (a) sea visible para PUBLIC/anon y (b) evalúe
--      get_store_id() — hoy 26: las 23 store_isolation_policy de 025/026 más
--      admin_total y manager_profile_access (profiles) y "System can insert
--      logs" (sii_logs) de 034 — conservando el MISMO cmd, qual y with_check,
--      pero `to authenticated`. No cambia la semántica para authenticated: solo
--      saca a anon de la evaluación. Idempotente (a la segunda pasada no
--      encuentra nada que reescribir).
--   2. Revoca a anon en las dos tablas del storefront (products, categories).
--      Motivo: sin grant la respuesta es 401 42501 "permission denied for
--      table" — explícita y diagnosticable — en vez de 200 [] silencioso, que
--      haría que la home SSR sirva un catálogo VACÍO sin disparar su fallback
--      (src/app/(shop)/page.tsx reintenta sólo con 42501/42703). Mismo criterio
--      que 041 ya aplicó a sii_document_events.
--   3. Fail-closed: aborta la transacción si queda alguna policy con
--      get_store_id() visible para PUBLIC/anon, si anon conserva EXECUTE de
--      get_store_id(), o si anon conserva SELECT en products/categories.
--
-- NO TOCA
--   get_store_id() ni sus grants (039/040 quedan intactos), nada de
--   authenticated/service_role, ninguna fila de datos, ni las policies que no
--   referencian get_store_id() (auth.uid() con anon devuelve NULL y filtra sin
--   error, no rompe nada).
--
-- ORDEN / PRERREQUISITO
--   No depende de 045/046. Aplicar con SQL Editor o
--   `psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f <este archivo>`.
--
-- VERIFICACIÓN
--   Lab reproducible (PostgreSQL real, sin credenciales):
--     node supabase/verify/047/run.mjs
--   Contra el proyecto real, después de aplicar:
--     node --env-file=.env.local supabase/verify/047/run-live.mjs
--
-- ROLLBACK
--   supabase/rollbacks/047_anon_catalog_fail_closed.down.sql

begin;

-- ---------------------------------------------------------------------------
-- 1. Sacar a anon de la evaluación de get_store_id() sin cambiar la semántica
--    para authenticated. El qual/with_check se copian VERBATIM de pg_policies:
--    no se reescriben expresiones (el lint auth_rls_initplan de 040 §8.1 queda
--    pendiente y se atiende aparte, no acá).
-- ---------------------------------------------------------------------------
do $$
declare
  p record;
  v_sql text;
  v_count integer := 0;
  v_ya_auth integer := 0;
  v_tablas text := '';
begin
  for p in
    select schemaname, tablename, policyname, permissive, cmd, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and roles && array['public', 'anon']::name[]
       and (qual ilike '%get_store_id%' or with_check ilike '%get_store_id%')
     order by tablename, policyname
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);

    v_sql := format(
      'create policy %I on %I.%I as %s for %s to authenticated',
      p.policyname, p.schemaname, p.tablename,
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
    v_count := v_count + 1;
    if position(',' || p.tablename || ',' in ',' || v_tablas || ',') = 0 then
      v_tablas := case when v_tablas = '' then p.tablename else v_tablas || ', ' || p.tablename end;
    end if;
  end loop;

  if v_count = 0 then
    -- Re-aplicar 047 sobre una base ya migrada debe ser un no-op exitoso: las
    -- policies siguen con get_store_id() pero ya en authenticated.
    select count(*) into v_ya_auth
      from pg_policies
     where schemaname = 'public'
       and roles = array['authenticated']::name[]
       and (qual ilike '%get_store_id%' or with_check ilike '%get_store_id%');

    if v_ya_auth = 0 then
      raise exception
        '047: no existe ninguna policy con get_store_id() (ni en PUBLIC/anon ni en authenticated). Catálogo inesperado: abortar sin cambios. Revisar pg_policies.';
    end if;

    raise notice '047 §1: ya aplicada — % policies con get_store_id() están en authenticated y ninguna es visible para PUBLIC/anon; no hay nada que reescribir', v_ya_auth;
  end if;

  if v_count > 0 and v_count < 20 then
    raise warning
      '047: se reescribieron % policies (esperado 26 = 23 store_isolation_policy + 3 de 034). Revisar pg_policies: %', v_count, v_tablas;
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and roles && array['public', 'anon']::name[]
       and (qual ilike '%get_store_id%' or with_check ilike '%get_store_id%')
  ) then
    raise exception '047 FAIL-CLOSED: quedan policies con get_store_id() visibles para PUBLIC/anon. Rollback automático.';
  end if;

  if has_function_privilege('anon', 'public.get_store_id()', 'execute') then
    raise exception '047 FAIL-CLOSED: anon conserva EXECUTE en public.get_store_id(). 039/040 deben seguir vigentes; no se re-granta en 047.';
  end if;

  raise notice '047 §1: % policies reescritas a TO authenticated (tablas: %)', v_count, v_tablas;
  raise notice '047 §1: 0 policies con get_store_id() visibles para PUBLIC/anon, verificado en pg_policies';
  raise notice '047 §1: anon NO tiene EXECUTE en public.get_store_id(), verificado';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Nevera de privilegios del storefront: anon no necesita estas tablas.
--    El storefront lee por /api/products (service_role, resuelto por Host).
-- ---------------------------------------------------------------------------
revoke all on table public.products from anon;
revoke all on table public.categories from anon;

do $$
begin
  if has_table_privilege('anon', 'public.products', 'select') then
    raise exception '047 FAIL-CLOSED: anon conserva SELECT en public.products';
  end if;
  if has_table_privilege('anon', 'public.categories', 'select') then
    raise exception '047 FAIL-CLOSED: anon conserva SELECT en public.categories';
  end if;
  raise notice '047 §2: anon sin privilegios en products/categories (401 42501 explícito, no 200 [])';
end $$;

commit;

-- ---------------------------------------------------------------------------
-- VERIFICACIÓN ESPERADA TRAS APLICAR (correr como anon y como service_role)
-- ---------------------------------------------------------------------------
-- anon  GET /rest/v1/products?select=id,name&limit=1
--       → 401 {"code":"42501","message":"permission denied for table products"}
--         (antes: "... for function get_store_id" — la query abortaba con cualquier filtro)
-- anon  GET /rest/v1/categories?...                    → 401 42501 tabla
-- anon  GET /rest/v1/orders?...                        → 200 []   (RLS filtra, ya no aborta)
-- anon  GET /rest/v1/profiles|settings|inventory|sii_* → 200 []   (idem)
-- anon  POST /rest/v1/rpc/get_store_id                 → 401 42501 función (039/040 intactos)
-- anon  POST /rest/v1/rpc/get_store_by_domain          → 200      (branding público sigue vivo)
-- svc   GET /rest/v1/products?store_id=eq.<A>          → 200 con filas (catálogo real intacto)
-- auth  (sesión real) select products                  → solo filas de su tienda, y escritura
--                                                         a otra tienda sigue bloqueada 42501
--
-- Automatizable: node --env-file=.env.local supabase/verify/047/run-live.mjs
