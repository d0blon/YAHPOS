-- 046_products_search_indexes.down.sql — rollback de 046
--
-- Revierte exactamente lo que crea la migración 046. Los índices se pueden
-- borrar sin lock largo (DROP INDEX toma ACCESS EXCLUSIVE sobre el índice, no
-- sobre la tabla). NO se borra la extensión pg_trgm salvo que se pase
-- --with-extension: otras migraciones/consultas pueden usarla.
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction \
--        -f supabase/rollbacks/046_products_search_indexes.down.sql
--
-- Y para dejar el tracking consistente con el CLI:
--   delete from supabase_migrations.schema_migrations where version = '046';

begin;

drop index if exists public.idx_products_store_name;
drop index if exists public.idx_products_store_category;
drop index if exists public.idx_products_name_trgm;
drop index if exists public.idx_products_sku_trgm;
drop index if exists public.idx_products_barcode_trgm;

-- La extensión se deja instalada a propósito (es inocua y puede estar en uso).
-- Para quitarla en un entorno descartable:
--   drop extension if exists pg_trgm;

commit;
