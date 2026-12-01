-- 042_stores_domain_verified.sql
-- Crea `public.stores.domain_verified`, el flag que el panel de developer ya lee y
-- escribe pero que ninguna migración del historial creaba (D-002 / S2).
--
-- QUÉ HACE
--   1. Agrega `domain_verified boolean NOT NULL DEFAULT false` a public.stores.
--   2. Documenta la columna con COMMENT ON COLUMN.
--   3. Post-condición fail-closed: si la columna no quedó con el tipo, NOT NULL y
--      default esperados, la transacción aborta completa.
--
-- POR QUÉ
--   Guarda el estado de verificación DNS del `custom_domain` de cada tienda. Hoy
--   `src/app/developer/actions/stores.ts:194` resetea el flag al cambiar el dominio
--   y `:235` lo marca en true cuando `verifyDnsAction()` valida el CNAME; el tipo ya
--   existe en `src/types/index.ts:275`. Sin la columna, ambos UPDATE fallan con
--   42703 (column "domain_verified" does not exist) contra la base real y el panel
--   no puede persistir ni resetear la verificación.
--
-- CARACTERÍSTICAS
--   - Idempotente: ADD COLUMN IF NOT EXISTS + COMMENT ON COLUMN (reemplaza el
--     comentario, no falla si repite). Verificado aplicándola dos veces seguidas
--     sobre PostgreSQL 18.7 (ver reporte del handoff).
--   - No destructivo: no reescribe filas. En PostgreSQL 11+ un DEFAULT no volátil
--     (`false`) queda en el catálogo sin reescribir la tabla; las filas existentes
--     se leen como false.
--   - No toca RLS, policies ni privilegios (ver §RLS).
--   - Rollback manual (igual de idempotente), versionado desde t_3d7b93c0:
--       supabase/rollbacks/042_stores_domain_verified.down.sql
--     (dropea la columna, verifica que no quede, borra el tracking y notifica a
--     PostgREST; advierte que se pierde el estado de verificación DNS).
--
-- ORDEN DE APLICACIÓN / VENTANA DE DEPLOY
--   Después de 040_lints_hardening.sql. Aplicar en la MISMA ventana de deploy que
--   040 (y que la correctiva de auditoría si entra en esa ventana). No depende del
--   baseline: sólo requiere que `public.stores` exista.
--   Numeración: 041 ya está ocupado por `041_dte_documents_lifecycle.sql` (motor
--   SII); por eso esta migración va como 042. La correctiva de auditoría —hoy
--   propuesta como `041_reproducibilidad_y_rls_fix.sql`— debe renumerarse a 043 o
--   posterior al commitearse, para no duplicar el 041.
--
-- RLS / SECURITY-REVIEW
--   La columna la escribe el panel de developer con createClient() (rol
--   `authenticated`), no con service_role. Esta migración NO crea ni modifica
--   policies: el UPDATE sigue pasando por las policies ya existentes de
--   `public.stores`:
--     * "Merchants manage own stores - update" (026):
--         USING (merchant_id = public.get_merchant_id())
--     * "tenant_select_own_store" (038):
--         SELECT sólo de la tienda de sesión, o rol de plataforma.
--   Una columna nueva no amplía el alcance de ninguna policy (no hay policies por
--   columna), así que no abre camino cross-tenant: un `authenticated` sin merchant
--   no puede escribir ninguna fila y un merchant sólo escribe las tiendas cuyo
--   merchant_id es el suyo (probado en negativo: UPDATE sobre otra tienda afecta 0
--   filas). Pendiente fuera de alcance: la policy legacy
--   "Merchants manage their own stores" (004) llama a `auth.get_merchant_id()`, que
--   no existe y hace fallar toda query de stores para `authenticated` — lo corrige
--   la migración correctiva de la auditoría, no esta.

begin;

-- ===========================================================================
-- 0. Preflight explícito: sin la tabla no tiene sentido seguir
-- ===========================================================================
do $$
begin
  if to_regclass('public.stores') is null then
    raise exception '042 PREFLIGHT: no existe public.stores. Aplicar antes el baseline/001-006.'
      using hint = 'Verificar el search_path o el schema de destino antes de reintentar.';
  end if;
end
$$;

-- ===========================================================================
-- 1. Columna
-- ===========================================================================
alter table public.stores
  add column if not exists domain_verified boolean not null default false;

comment on column public.stores.domain_verified is
  'true cuando la verificación DNS del custom_domain (CNAME al root origin) fue exitosa. Se resetea a false al cambiar subdomain o custom_domain. No aplica a subdominios .yahpos.';

-- ===========================================================================
-- 2. Post-condición fail-closed
-- ===========================================================================
do $$
declare
  v_type    text;
  v_notnull boolean;
  v_default text;
  v_nulls   bigint;
begin
  select format_type(a.atttypid, a.atttypmod),
         a.attnotnull,
         pg_get_expr(d.adbin, d.adrelid)
    into v_type, v_notnull, v_default
    from pg_attribute a
    left join pg_attrdef d
      on d.adrelid = a.attrelid
     and d.adnum = a.attnum
   where a.attrelid = 'public.stores'::regclass
     and a.attname = 'domain_verified'
     and not a.attisdropped;

  if v_type is null then
    raise exception '042 POST-CONDICIÓN: public.stores.domain_verified no quedó creada';
  end if;

  if v_type <> 'boolean' or v_notnull is not true or v_default is distinct from 'false' then
    raise exception
      '042 POST-CONDICIÓN: domain_verified quedó type=%, notnull=%, default=% (esperado boolean/true/false)',
      v_type, v_notnull, v_default;
  end if;

  execute 'select count(*) from public.stores where domain_verified is null' into v_nulls;
  if v_nulls > 0 then
    raise exception '042 POST-CONDICIÓN: % filas de public.stores con domain_verified NULL', v_nulls;
  end if;
end
$$;

commit;
