-- ============================================================================
-- 057_store_floor_plans.down.sql — rollback de la migración 057
-- ============================================================================
-- Deja la base en el estado pre-057:
--   * dropea el trigger trg_touch_store_floor_plan y su función;
--   * dropea la RPC publish_store_floor_plan;
--   * dropea la tabla store_floor_plans (y con ella sus 7 constraints, el
--     índice PK, branch_idx, el único parcial y el implícito de name_unique);
--   * dropea la constraint branches_id_store_id_key que agregó la 057;
--   * borra la fila de tracking `057` en supabase_migrations.schema_migrations
--     (si la tabla existe) para que db:migrate no la considere aplicada;
--   * recarga el schema cache de PostgREST.
--
-- Sin CASCADE a propósito: si una vista u otro objeto depende de la tabla, el
-- rollback ABORTA en vez de arrastrar dependientes en silencio. La base queda
-- igual que antes del intento (una sola transacción).
--
-- Idempotente: `if exists` en todo; correrlo dos veces, o sobre una base donde
-- la 057 nunca se aplicó, no falla.
--
-- OJO: es destructivo (dropea layouts). En un entorno con datos exige respaldo
-- previo y autorización del dueño (DEPLOY.md §7). En el MVP la tabla nace vacía;
-- no hay datos que preservar en producción porque la 057 NO se aplicó.
-- ============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ----------------------------------------------------------------------------
-- 1. Trigger antes que la función de la que depende
-- ----------------------------------------------------------------------------
do $trg$
begin
  if to_regclass('public.store_floor_plans') is not null then
    execute 'drop trigger if exists trg_touch_store_floor_plan on public.store_floor_plans';
  end if;
end
$trg$;

-- ----------------------------------------------------------------------------
-- 2. Funciones (RPC y trigger)
-- ----------------------------------------------------------------------------
drop function if exists public.publish_store_floor_plan(uuid, integer);
drop function if exists public.touch_store_floor_plan();

-- ----------------------------------------------------------------------------
-- 3. Tabla (sin cascade: si hay dependientes, aborta)
-- ----------------------------------------------------------------------------
drop table if exists public.store_floor_plans;

-- ----------------------------------------------------------------------------
-- 4. Constraint agregada a branches (solo si branches existe)
-- ----------------------------------------------------------------------------
do $branch_uk$
begin
  if to_regclass('public.branches') is not null then
    execute 'alter table public.branches drop constraint if exists branches_id_store_id_key';
  end if;
end
$branch_uk$;

-- ----------------------------------------------------------------------------
-- 5. Tracking de migraciones
-- ----------------------------------------------------------------------------
do $tracking$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'delete from supabase_migrations.schema_migrations where version = ''057''';
  end if;
end
$tracking$;

notify pgrst, 'reload schema';

commit;
