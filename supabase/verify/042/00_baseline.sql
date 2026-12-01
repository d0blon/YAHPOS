-- 00_baseline.sql — forma VIVA mínima de `public.stores` ANTES de 042.
--
-- Sólo las columnas que el rollback necesita para verificar y las que usa el
-- código que lee `domain_verified` (developer/actions/stores.ts). El punto del
-- lab es la columna: no se replica el resto del esquema de stores.
--
-- NO crea `supabase_migrations.schema_migrations`: el lab la crea cuando quiere
-- probar el borrado de tracking, para poder probar también la guarda
-- `to_regclass(...) is not null`.

create table if not exists public.stores (
  id            uuid primary key default gen_random_uuid(),
  merchant_id   uuid,
  name          text not null,
  subdomain     text unique,
  custom_domain text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

-- Control negativo: otra columna boolean para probar que el rollback no la toca.
alter table public.stores
  add column if not exists domain_pending boolean not null default false;
