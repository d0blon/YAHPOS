-- 045_products_soft_delete_and_updated_at.sql
-- Propiedad: infra · tarjeta t_36f8d1f7 · rango 045+ según ADR-003
-- (043 = RLS por rol, 044 = Storage; no se toca la numeración reservada).
--
-- QUÉ HACE (y por qué)
--   `products` es la tabla que más drift acumuló contra el código: el admin y
--   /api/products pedían `is_active` y `updated_at`, que NO existen en la base
--   real (PostgREST 42703, verificado 2026-11-23 vía
--   `GET /rest/v1/products?select=is_active`). El legado
--   `scripts/database_master_init.sql` sí las tenía (esquema single-tenant); la
--   reescritura multi-tenant creó la tabla nueva sin ellas y quedaron campos
--   fantasma en la UI.
--
--   Esta migración agrega SOLO las dos columnas que tienen una semántica real y
--   un consumidor legítimo:
--     * `is_active`   → soft-delete del catálogo. Necesario porque el DELETE real
--                       del admin falla por FKs sin ON DELETE (`inventory.product_id`
--                       en 006 y `order_items.product_id`), y borrar de verdad
--                       rompe /api/admin/reports, que joinea order_items→products.
--     * `updated_at`  → fecha real de última modificación de la fila. Hoy la API
--                       devuelve `created_at` como updatedAt, que es una mentira
--                       para cualquier producto editado después de crearse.
--
--   NO agrega `low_stock_threshold`: el umbral es un dato OPERATIVO POR SUCURSAL
--   y ya vive en `inventory.min_stock` (único por product_id+branch_id, default 5).
--   `settings.pos_low_stock_threshold` es el DEFAULT de tienda para esa columna.
--   Tres fuentes de verdad para el mismo número fue exactamente el origen del bug.
--   Contrato completo: docs/arquitectura/CONTRATO-PRODUCTS.md
--
-- COMPATIBILIDAD
--   La migración es NEUTRAL en comportamiento: todas las filas existentes quedan
--   `is_active = true` (lo que hoy se deriva en código) y `updated_at = created_at`
--   (lo que hoy se deriva en código). Ningún lector cambia de resultado hasta que
--   backend/frontend adopten los filtros (tarjetas hijas de t_36f8d1f7).
--
-- IDEMPOTENCIA
--   Segura de re-ejecutar: ADD COLUMN IF NOT EXISTS, UPDATE sólo sobre NULL,
--   CREATE OR REPLACE FUNCTION, DROP TRIGGER IF EXISTS antes de crear.
--
-- FAIL-CLOSED
--   Bloque final de post-condiciones: si algo no quedó como se esperaba, RAISE
--   EXCEPTION y el COMMIT no ocurre (todo el archivo es una transacción).
--   `lock_timeout` corto: si la tabla está bloqueada, falla en vez de encolarse
--   detrás de una transacción larga en producción.
--
-- ROLLBACK
--   supabase/rollbacks/045_products_soft_delete_and_updated_at.down.sql
--   (dropear `is_active` PIERDE qué productos estaban desactivados: exportar antes).
--
-- ADVERTENCIA: no se ha aplicado a ninguna base. Aplicar con autorización del
-- dueño y respaldo/PITR confirmado (docs/operacion/DEPLOY.md §7).

begin;

set local lock_timeout = '5s';

-- ===========================================================================
-- 1. Soft-delete: is_active
-- ===========================================================================
-- ADD COLUMN con DEFAULT constante no reescribe la tabla (PG >= 11).
alter table public.products
  add column if not exists is_active boolean not null default true;

comment on column public.products.is_active is
  'Soft-delete del catálogo. false = producto retirado: invisible en tienda, POS y bot, pero conserva historial de ventas (order_items). El admin lo escribe vía PATCH /api/products/[id]; nunca se borra la fila si tiene inventario o ventas.';

-- ===========================================================================
-- 2. updated_at + backfill
-- ===========================================================================
-- Se agrega nullable, se rellena y recién después se pone NOT NULL: si alguna
-- fila tuviera created_at NULL, el COALESCE evita que el SET NOT NULL falle.
alter table public.products
  add column if not exists updated_at timestamptz;

update public.products
   set updated_at = coalesce(created_at, now())
 where updated_at is null;

alter table public.products
  alter column updated_at set default now();

do $$
begin
  if not exists (select 1 from public.products where updated_at is null) then
    alter table public.products alter column updated_at set not null;
  else
    raise exception '045: quedaron filas con products.updated_at NULL tras el backfill';
  end if;
end $$;

comment on column public.products.updated_at is
  'Última modificación de la fila (la mantiene el trigger trg_products_touch_updated_at, incluidos cambios de stock). Para "cuándo se creó" usar created_at.';

-- ===========================================================================
-- 3. Trigger que mantiene updated_at
-- ===========================================================================
-- Mismo patrón que 041 (sii_documents_touch_updated_at): función por tabla con
-- search_path fijo para no disparar el lint function_search_path_mutable.
create or replace function public.products_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_products_touch_updated_at on public.products;
create trigger trg_products_touch_updated_at
  before update on public.products
  for each row
  execute function public.products_touch_updated_at();

-- Sin índice nuevo a propósito: el catálogo más grande hoy son 1742 filas y el
-- filtro por (store_id, is_active) lo resuelve el planner sin ayuda. Agregar un
-- índice parcial acá sólo sumaría lints de "unused index" (ver 040).

-- ===========================================================================
-- 4. Post-condiciones (fail-closed)
-- ===========================================================================
do $$
declare
  fallos text[] := array[]::text[];
  n_inactivos integer;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'is_active'
  ) then
    fallos := fallos || 'falta la columna products.is_active'::text;
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'updated_at'
       and is_nullable = 'NO'
  ) then
    fallos := fallos || 'products.updated_at no quedó NOT NULL'::text;
  end if;

  if exists (select 1 from public.products where updated_at is null) then
    fallos := fallos || 'hay filas con updated_at NULL'::text;
  end if;

  if not exists (
    select 1
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'products'
       and t.tgname = 'trg_products_touch_updated_at'
       and not t.tgisinternal
       and t.tgenabled <> 'D'
  ) then
    fallos := fallos || 'falta el trigger trg_products_touch_updated_at'::text;
  end if;

  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'products_touch_updated_at'
  ) then
    fallos := fallos || 'falta la función public.products_touch_updated_at()'::text;
  end if;

  -- Invariante de negocio: ninguna fila puede quedar sin estado explícito.
  select count(*) into n_inactivos from public.products where is_active is null;
  if n_inactivos > 0 then
    fallos := fallos || format('hay %s filas con is_active NULL', n_inactivos);
  end if;

  if array_length(fallos, 1) > 0 then
    raise exception '045 post-condición fallida: %', array_to_string(fallos, ' | ');
  end if;

  raise notice '045 OK: products.is_active + products.updated_at + trigger aplicados.';
end $$;

commit;
