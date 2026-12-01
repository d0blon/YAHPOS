-- ============================================================================
-- 048_stores_supervisor_pin_hash.down.sql — ROLLBACK MANUAL
--
-- Revierte lo que agregó supabase/migrations/048_stores_supervisor_pin_hash.sql:
--   * RPCs set/verify/store_has_supervisor_pin
--   * trigger strip_store_supervisor_pin (+ su función)
--   * grants de SELECT a nivel de tabla en public.stores (vuelve al estado
--     pre-048; RLS sigue limitando las filas con las policies de 038/043)
--
-- DECISIONES:
--   * NO dropea la columna `stores.supervisor_pin_hash`. Los hashes bcrypt no
--     se pueden convertir de vuelta a PIN; conservarlos permite re-aplicar 048
--     sin perder los PINs ya configurados (el backfill sólo toca `config`).
--   * El backfill de 048 borró `config->>'supervisorPin'`. Al hacer rollback, el
--     frontend pre-048 deja de ver el PIN y no podrá setear uno nuevo hasta que
--     se reponga a mano (ver bloque comentado al final). Los supervisores deben
--     reconfigurar el PIN; no hay forma de recuperar el texto plano original.
--
-- Uso:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/rollbacks/048_stores_supervisor_pin_hash.down.sql
--
-- ADVERTENCIA: degrada seguridad (vuelve a permitir supervisorPin en claro en
-- config). Usar sólo si 048 rompe el POS y no hay fix hacia adelante. Requiere
-- autorización del dueño.
-- ============================================================================

begin;

-- 1. RPCs de PIN
drop function if exists public.set_store_supervisor_pin(text);
drop function if exists public.verify_store_supervisor_pin(text);
drop function if exists public.store_has_supervisor_pin();

-- 2. Trigger que prohíbe el PIN en claro en config
drop trigger if exists strip_store_supervisor_pin on public.stores;
drop function if exists public.strip_store_supervisor_pin();

-- 3. Grants de tabla pre-048 (043 no los tocó; 048 los revocó para hacer
--    column-level grants). RLS sigue aplicando: tenant_select_own_store (038)
--    restringe las filas a la tienda del usuario.
grant select on public.stores to authenticated;
grant select on public.stores to anon;

commit;

-- ----------------------------------------------------------------------------
-- OPCIONAL (sólo si se vuelve al frontend pre-048 y hace falta un PIN en claro
-- para que el supervisor pueda borrar ventas). Elegir un PIN NUEVO, no reusar
-- el que estuvo expuesto:
--
-- update public.stores
--    set config = jsonb_set(coalesce(config, '{}'::jsonb),
--                           '{supervisorPin}', to_jsonb('<PIN-NUEVO>'::text))
--  where id = 'c828f16e-4572-4700-97e6-66b6180d6a9d';
-- ----------------------------------------------------------------------------
