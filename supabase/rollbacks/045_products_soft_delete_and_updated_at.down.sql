-- 045_products_soft_delete_and_updated_at.down.sql
-- Rollback de supabase/migrations/045_products_soft_delete_and_updated_at.sql.
--
-- Revierte EXACTAMENTE lo que agregó 045: el trigger, la función y las dos
-- columnas. No toca ninguna columna previa de `products`.
--
-- ADVERTENCIA: al dropear `products.is_active` se pierde qué productos estaban
-- desactivados (soft-deleted). Antes de aplicarlo en un entorno con datos:
--   psql "$SUPABASE_DB_URL" -Atc \
--     "select id, name from public.products where is_active is false" > desactivados.tsv
-- y, si se quiere conservar el borrado lógico, decidir explícitamente si se
-- reactivan o se borran (ojo: el DELETE real falla si hay filas en
-- `inventory`/`order_items` — ver CONTRATO-PRODUCTS.md §4).
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/rollbacks/045_products_soft_delete_and_updated_at.down.sql

begin;

-- 1. Trigger y función propias de 045
drop trigger if exists trg_products_touch_updated_at on public.products;
drop function if exists public.products_touch_updated_at();

-- 2. Columnas
alter table public.products
  drop column if exists updated_at,
  drop column if exists is_active;

commit;
