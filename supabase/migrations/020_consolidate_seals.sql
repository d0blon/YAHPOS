-- 020_consolidate_seals.sql
-- Migración para consolidar sellos nutricionales y eliminar redundancia

-- 1. Migrar datos de sellos_count a nutritional_seals si este último está en 0
-- [infra/t_7eb8ff02] `sellos_count` no existe en el esquema vivo (020 la dropea, pero en la
-- DB viva nunca existió): el UPDATE abortaba con 42703 al reconstruir desde cero.
DO $seals$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'sellos_count') THEN
        RAISE NOTICE '020: products.sellos_count no existe (esquema vivo); no hay nada que consolidar';
        RETURN;
    END IF;

    UPDATE public.products 
    SET nutritional_seals = sellos_count 
    WHERE (nutritional_seals IS NULL OR nutritional_seals = 0) 
    AND (sellos_count IS NOT NULL AND sellos_count > 0);
END
$seals$;

-- 2. Eliminar la columna redundante sellos_count
ALTER TABLE public.products 
DROP COLUMN IF EXISTS sellos_count;

-- 3. Asegurar que los índices para SKU y Barcode existan (por si acaso no se corrió la 019 correctamente)
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode);

-- 4. Actualizar comentario para mayor claridad
COMMENT ON COLUMN public.products.nutritional_seals IS 'Cantidad de sellos de advertencia (0-4). Reemplaza a sellos_count.';
