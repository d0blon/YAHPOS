-- 033_update_sii_config_emisor.sql
--
-- Actualiza sii_config del store master con los datos reales del emisor
-- para emisin de boletas electrnicas contra ambiente de certificacin (maullin.sii.cl).
--
-- Datos del emisor real:
--   RUT: 21012281-8
--   Razn social: RODRIGO ALEJANDRO NUNEZ CHAURA
--   Acteco: 620200 (Servicios de contabilidad/asesora tributaria)
--
-- Ejecutar en Supabase SQL Editor.

BEGIN;

-- Asegurar columnas necesarias (idempotente)
ALTER TABLE public.sii_config
    ADD COLUMN IF NOT EXISTS acteco INTEGER,
    ADD COLUMN IF NOT EXISTS fch_resol DATE,
    ADD COLUMN IF NOT EXISTS nro_resol INTEGER;

-- Actualizar fila del store master
-- [infra/t_7eb8ff02] El comentario de abajo era falso: un UPDATE sobre una columna que no
-- existe NO se ignora, aborta con 42703. En el esquema vivo faltan `dv_emisor` y también
-- `updated_at`, así que 033 nunca se pudo aplicar tal cual. El SET se arma según lo que exista.
DO $emisor$
DECLARE
    v_sets text := $q$rut_emisor = '21012281-8',
            razon_social = 'RODRIGO ALEJANDRO NUNEZ CHAURA',
            acteco = 620200,
            nro_resol = 0,
            fch_resol = '2024-01-01',
            environment = 'certification'$q$;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'sii_config' AND column_name = 'dv_emisor') THEN
        v_sets := v_sets || $q$, dv_emisor = '8'$q$;
    ELSE
        RAISE NOTICE '033: sii_config.dv_emisor no existe (esquema vivo); UPDATE sin esa columna';
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'sii_config' AND column_name = 'updated_at') THEN
        v_sets := v_sets || $q$, updated_at = now()$q$;
    ELSE
        RAISE NOTICE '033: sii_config.updated_at no existe (esquema vivo); UPDATE sin esa columna';
    END IF;

    EXECUTE format('update public.sii_config set %s where store_id = %L',
                   v_sets, 'c828f16e-4572-4700-97e6-66b6180d6a9d');
END
$emisor$;

-- Nota: dv_emisor es una columna adicional que algunos endpoints esperan.
-- NO se crea acá: en la DB viva no existe y agregarla cambiaría el esquema.
-- Si un día se necesita: ALTER TABLE public.sii_config ADD COLUMN IF NOT EXISTS dv_emisor VARCHAR(1);

COMMIT;
