-- 013_migrate_tier_names.sql
-- Migrar nombres heredados al estándar comercial (plus, elite)

BEGIN;

-- 1. Agregar columna slug si no existe (CRÍTICO para el código)
ALTER TABLE public.subscription_tiers ADD COLUMN IF NOT EXISTS slug TEXT UNIQUE;

-- 2. Actualizar datos en subscription_tiers (según migración 012)
UPDATE public.subscription_tiers SET name = 'plus', slug = 'plus' WHERE name = 'Pro';
UPDATE public.subscription_tiers SET name = 'elite', slug = 'elite' WHERE name = 'Enterprise';
UPDATE public.subscription_tiers SET slug = 'basico' WHERE name = 'Básico';

-- 3. Actualizar tiendas si tienen el texto antiguo
UPDATE public.stores SET tier = 'plus' WHERE tier = 'pro' OR tier = 'Pro';
UPDATE public.stores SET tier = 'elite' WHERE tier = 'enterprise' OR tier = 'Enterprise';

-- 4. Verificación de integridad (Lanza error si quedan nombres inválidos)
--    Vocabulario aceptado: el de esta migración (basico/plus/elite) MÁS el que fija
--    015 (austral/archipielago/patagonia). Sin el segundo conjunto, re-ejecutar 013
--    sobre un esquema ya estandarizado por 015 aborta — y 013 va antes que 015.
--    El mensaje se arma con string_agg: una subconsulta escalar con >1 fila aborta
--    con 21000 ("more than one row returned...") y esconde el diagnóstico real.
DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(DISTINCT slug, ', ' ORDER BY slug) INTO v_bad
    FROM public.subscription_tiers
   WHERE slug NOT IN ('basico', 'plus', 'elite', 'austral', 'archipielago', 'patagonia');

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Tiers inválidos en subscription_tiers: %', v_bad;
  END IF;

  SELECT string_agg(DISTINCT tier, ', ' ORDER BY tier) INTO v_bad
    FROM public.stores
   WHERE tier NOT IN ('basico', 'plus', 'elite', 'austral', 'archipielago', 'patagonia');

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Tiers inválidos en stores: %', v_bad;
  END IF;
END $$;

COMMIT;
