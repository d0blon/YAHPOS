-- 046_products_search_indexes.sql
-- Propiedad: infra · tarjeta t_fce43491 (origen: t_8bf011cc, commit 0d202bf)
--
-- QUÉ HACE
--   Índices para los tres accesos que hace GET /api/products desde el fix de
--   t_8bf011cc (donde el filtrado dejó de hacerse en JS):
--
--     a) listado paginado  -> where store_id = $1 order by name, id limit/offset
--     b) búsqueda          -> where store_id = $1 and (name|sku|barcode ilike '%term%')
--     c) categoría         -> where store_id = $1 and category in (...) order by name, id
--
--   Hoy `public.products` sólo tiene idx_products_sku e idx_products_barcode
--   (migraciones 019/020, ambos btree sobre columnas sueltas): no hay ningún
--   índice que empiece por store_id, así que todo listado es Seq Scan + Sort.
--   Un ILIKE '%term%' además no puede usar un btree: necesita trigramas (pg_trgm).
--
-- ÍNDICES Y POR QUÉ CADA UNO
--   idx_products_store_name      btree (store_id, name, id)
--       Sirve el listado de una tienda ya ordenado por (name, id); el `id` está
--       incluido porque el route pagina con (name, id) como clave estable.
--   idx_products_store_category  btree (store_id, category, name, id)
--       Filtro por categoría + orden; el sufijo (name, id) permite entregar el
--       orden sin Sort, también con `category in (a, b)` (MergeAppend).
--   idx_products_{name,sku,barcode}_trgm  gin (... gin_trgm_ops)
--       Los tres son necesarios aunque sku/barcode estén casi vacíos hoy: el
--       route usa un OR de tres columnas y PostgreSQL sólo puede resolver un OR
--       con índices si TODAS las ramas son indexables (BitmapOr). Quitar el de
--       sku o el de barcode degrada la búsqueda completa a Seq Scan y deja el
--       índice de name inservible para esa consulta. Evidencia: REPORTE.
--
-- TRANSACCIÓN / CONCURRENCIA
--   El runner del repo (scripts/db-migrate.mjs) aplica cada archivo con
--   `psql --single-transaction`, y `CREATE INDEX CONCURRENTLY` no puede correr
--   dentro de un bloque de transacción. Por eso acá se usa CREATE INDEX normal:
--   con 1.764 filas (y ~100k) el build completo tarda < 1 s y el ACCESS EXCLUSIVE
--   se mantiene sólo durante el build. Si la tabla ya está en tráfico alto,
--   aplicar a mano el bloque CONCURRENTLY comentado al final (fuera de BEGIN) y
--   registrar la versión 046 en supabase_migrations.schema_migrations.
--
-- IDEMPOTENTE: `create extension if not exists` + `create index if not exists`.
-- ROLLBACK: supabase/rollbacks/046_products_search_indexes.down.sql
--
-- EXPLAIN de referencia (antes/después) y mediciones: REPORTE_t_fce43491.md

-- 1) Trigramas para los ILIKE '%term%'. En Supabase la extensión suele vivir en
--    `extensions`; acá se crea si falta y, si ya existía en un schema que no está
--    en el search_path, se agrega SÓLO a esta sesión para que `gin_trgm_ops`
--    resuelva. Sin esto, la migración aborta con:
--      ERROR: operator class "gin_trgm_ops" does not exist for access method "gin"
create extension if not exists pg_trgm;

do $$
declare
  trgm_schema text;
begin
  select n.nspname into trgm_schema
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm';

  if trgm_schema is null then
    raise exception '046: pg_trgm no quedó instalada (revisar permisos del rol que aplica la migración)';
  end if;

  if not exists (select 1 from unnest(current_schemas(false)) as cs where cs = trgm_schema) then
    perform set_config('search_path',
                       current_setting('search_path') || ', ' || quote_ident(trgm_schema),
                       false);
    raise notice '046: pg_trgm vive en "%"; agregado al search_path de esta sesión', trgm_schema;
  end if;

  raise notice '046: pg_trgm schema = %', trgm_schema;
end $$;

-- 2) Listado paginado: filtro por tienda + orden estable (name, id).
create index if not exists idx_products_store_name
  on public.products (store_id, name, id);

-- 3) Categoría: el route filtra con igualdad exacta sobre los valores reales de
--    la columna (ej. 'Lácteos') y ordena por (name, id).
create index if not exists idx_products_store_category
  on public.products (store_id, category, name, id);

-- 4) Búsqueda por ILIKE '%term%' sobre las tres columnas del OR.
create index if not exists idx_products_name_trgm
  on public.products using gin (name gin_trgm_ops);
create index if not exists idx_products_sku_trgm
  on public.products using gin (sku gin_trgm_ops);
create index if not exists idx_products_barcode_trgm
  on public.products using gin (barcode gin_trgm_ops);

-- ─────────────────────────────────────────────────────────────────────────────
-- VARIANTE PARA TABLA GRANDE / EN VIVO (aplicar a mano, NO dentro de BEGIN y
-- NO con `psql --single-transaction`). Idempotente, se puede cortar y repetir;
-- un índice que quedó INVALID se borra y se vuelve a crear.
--
--   create extension if not exists pg_trgm;
--   create index concurrently if not exists idx_products_store_name
--     on public.products (store_id, name, id);
--   create index concurrently if not exists idx_products_store_category
--     on public.products (store_id, category, name, id);
--   create index concurrently if not exists idx_products_name_trgm
--     on public.products using gin (name gin_trgm_ops);
--   create index concurrently if not exists idx_products_sku_trgm
--     on public.products using gin (sku gin_trgm_ops);
--   create index concurrently if not exists idx_products_barcode_trgm
--     on public.products using gin (barcode gin_trgm_ops);
--   insert into supabase_migrations.schema_migrations (version, name)
--     values ('046', '046_products_search_indexes.sql') on conflict (version) do nothing;
-- ─────────────────────────────────────────────────────────────────────────────
