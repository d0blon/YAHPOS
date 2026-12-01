-- 042_stores_domain_verified.down.sql
--
-- Rollback manual de `042_stores_domain_verified.sql`. Deja la base en el estado
-- exacto pre-042: `public.stores` sin la columna `domain_verified`.
--
-- Qué hace:
--   * `alter table if exists ... drop column if exists public.stores.domain_verified`
--     (idempotente: correrlo dos veces, o sobre una base donde 042 nunca se aplicó,
--     no falla).
--   * Verificación POST: aborta si la columna sigue existiendo.
--   * Borra la fila de tracking (`supabase_migrations.schema_migrations`,
--     version = '042') si la tabla existe. Sin eso, `scripts/db-migrate.mjs` cree
--     que la versión sigue aplicada y la saltea en el próximo `db:migrate`.
--   * `notify pgrst, 'reload schema'` para que PostgREST suelte la columna.
--
-- Qué NO toca:
--   * Ninguna otra columna de `public.stores`, ni RLS/policies/índices/triggers
--     (042 no los creó ni los modificó).
--
-- ADVERTENCIA (pérdida de dato): `domain_verified` guarda el resultado de la
-- verificación DNS del `custom_domain` de cada tienda. Al dropear la columna se
-- pierde ese estado y, al re-aplicar 042, TODAS las tiendas quedan en `false`
-- hasta que `verifyDnsAction()` vuelva a marcar cada una. Exportar antes si hace
-- falta conservarlo:
--   select id, subdomain, custom_domain, domain_verified from public.stores;
--
-- Contexto del efecto en el código: `src/app/developer/actions/stores.ts:194`
-- resetea el flag al cambiar el dominio y `:235` lo marca en true cuando la
-- verificación DNS valida; sin la columna esos UPDATE fallan con 42703 y el panel
-- de developer no puede persistir ni resetear la verificación (el bug que 042
-- arregla). Ejecutar sólo si la columna rompe algo.

begin;

-- ----------------------------------------------------------------------------
-- 1. Columna (con guardas dobles: tabla y columna)
-- ----------------------------------------------------------------------------
alter table if exists public.stores
  drop column if exists domain_verified;

-- ----------------------------------------------------------------------------
-- 2. POST: la columna no debe existir
-- ----------------------------------------------------------------------------
do $$
declare
  v_n int;
begin
  if to_regclass('public.stores') is null then
    raise notice 'rollback 042: public.stores no existe — nada que verificar';
    return;
  end if;

  select count(*) into v_n
    from pg_attribute
   where attrelid = 'public.stores'::regclass
     and attname = 'domain_verified'
     and attnum > 0
     and not attisdropped;

  if v_n <> 0 then
    raise exception 'ROLLBACK 042 INCOMPLETO: public.stores.domain_verified sigue existiendo';
  end if;

  raise notice 'rollback 042 OK: public.stores.domain_verified no existe';
end
$$;

-- ----------------------------------------------------------------------------
-- 3. Borra el tracking: si queda la fila, db:migrate cree que sigue aplicada
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '042';
    raise notice 'rollback 042: tracking version=042 borrado (si existía)';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
