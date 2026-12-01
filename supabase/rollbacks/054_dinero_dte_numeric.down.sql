-- 054_dinero_dte_numeric.down.sql
--
-- RENUMERADA (t_3d7b93c0, 2026-12-01): era `051_dinero_dte_numeric.down.sql`
--   (mapeo de la pila: 050 -> 053, 051 -> 054, 052 -> 055). DDL sin cambios.
--
-- Rollback manual de 054. Deja la base en el estado exacto pre-054:
--   * Dropea los 4 CHECK `chk_sii_documents_<col>_clp`
--     (monto_total, mnt_neto, mnt_exe, mnt_iva).
--   * Vuelve las 4 columnas de `numeric` (sin escala) a `integer`.
--   * No toca datos, RLS, índices ni defaults (054 no los cambió).
--
-- GUARDA OBLIGATORIA (por columna, sólo si está en numeric):
--   ABORTA si existe alguna fila con decimales (`col <> trunc(col)`) o con
--   `col > 2147483647`. El cast de asignación numeric -> int4:
--     - 1490.5 -> 1491/1490: REDONDEA en silencio (pierde el dato sin avisar);
--     - 3000000000 -> 22003 numeric value out of range.
--   Ninguna de las dos es aceptable en un rollback, así que se corta antes de
--   tocar el tipo y el mensaje dice qué columnas y cuántas filas hay que exportar
--   o corregir. Los CHECK se dropean DESPUÉS de la guarda: así, si el rollback
--   aborta, la base queda igual que antes de intentarlo.
--
-- ADVERTENCIA: al revertir, `monto_total` vuelve a int32 y un DTE con MntTotal
-- en (2_147_483_647, 9_999_999_999] vuelve a fallar con 22003 después de firmarse
-- (el bug que 054 arregla). El borde HTTP (f913812) lo sigue aceptando con 200
-- hasta el INSERT. Ejecutar sólo si el DDL rompe un flujo.

begin;

-- ----------------------------------------------------------------------------
-- 1. Guarda: ninguna fila que no quepa exacta en int4
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
  v_tipo text;
  v_mal text := '';
  v_cnt bigint;
begin
  for c in
    select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
      as v(columna)
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = 'public.sii_documents'::regclass
       and a.attname = c.columna
       and a.attnum > 0
       and not a.attisdropped;

    -- Sólo se revisan las que este rollback convertiría (numeric). Si ya está en
    -- integer, no hay nada que perder y el rollback es idempotente.
    if v_tipo = 'numeric' then
      execute format(
        'select count(*) from public.sii_documents where %I is not null and (%I > 2147483647 or %I <> trunc(%I))',
        c.columna, c.columna, c.columna, c.columna) into v_cnt;
      if v_cnt > 0 then
        v_mal := v_mal || format('%s=%s; ', c.columna, v_cnt);
      end if;
    end if;
  end loop;

  if v_mal <> '' then
    raise exception
      'ROLLBACK 054 ABORTADO: hay filas que no caben exactas en integer (decimales o > 2147483647) en: %. El cast numeric -> int4 redondea en silencio o falla con 22003: exportar/corregir esas filas antes de revertir. No se tocó nada (los CHECK siguen puestos).',
      v_mal;
  end if;

  raise notice 'rollback 054: guarda OK, ninguna fila con decimales ni > 2147483647';
end
$$;

-- ----------------------------------------------------------------------------
-- 2. Dropea los CHECK CLP de 054
-- ----------------------------------------------------------------------------
alter table public.sii_documents drop constraint if exists chk_sii_documents_monto_total_clp;
alter table public.sii_documents drop constraint if exists chk_sii_documents_mnt_neto_clp;
alter table public.sii_documents drop constraint if exists chk_sii_documents_mnt_exe_clp;
alter table public.sii_documents drop constraint if exists chk_sii_documents_mnt_iva_clp;

-- ----------------------------------------------------------------------------
-- 3. Vuelve a integer (sólo si está en numeric)
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
  v_tipo text;
begin
  for c in
    select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
      as v(columna)
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = 'public.sii_documents'::regclass
       and a.attname = c.columna
       and a.attnum > 0
       and not a.attisdropped;

    if v_tipo = 'integer' then
      raise notice 'rollback 054: public.sii_documents.% ya es integer (no-op)', c.columna;
    elsif v_tipo = 'numeric' then
      execute format('alter table public.sii_documents alter column %I type integer', c.columna);
      raise notice 'rollback 054: public.sii_documents.% numeric -> integer', c.columna;
    else
      raise exception 'rollback 054: public.sii_documents.% está en % (se esperaba numeric o integer) — se aborta sin cambios', c.columna, v_tipo;
    end if;
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 4. POST: 4 en integer y 0 CHECK chk_sii_documents_*_clp
-- ----------------------------------------------------------------------------
do $$
declare
  c record;
  v_tipo text;
  v_n int := 0;
  v_checks int;
begin
  for c in
    select * from (values ('monto_total'), ('mnt_neto'), ('mnt_exe'), ('mnt_iva'))
      as v(columna)
  loop
    select format_type(a.atttypid, a.atttypmod)
      into v_tipo
      from pg_attribute a
     where a.attrelid = 'public.sii_documents'::regclass
       and a.attname = c.columna
       and a.attnum > 0
       and not a.attisdropped;

    if v_tipo <> 'integer' then
      raise exception 'ROLLBACK 054 INCOMPLETO: public.sii_documents.% quedó en % (se esperaba integer)', c.columna, v_tipo;
    end if;
    v_n := v_n + 1;
  end loop;

  select count(*) into v_checks
    from pg_constraint
   where conrelid = 'public.sii_documents'::regclass
     and conname like 'chk\_sii\_documents\_%\_clp';

  if v_checks <> 0 then
    raise exception 'ROLLBACK 054 INCOMPLETO: quedan % CHECK chk_sii_documents_*_clp', v_checks;
  end if;

  raise notice 'rollback 054 OK: % columnas en integer, 0 CHECK chk_sii_documents_*_clp', v_n;
end
$$;

-- ----------------------------------------------------------------------------
-- 5. Borra el tracking: si queda la fila, db:migrate cree que sigue aplicada
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '054';
    raise notice 'rollback 054: tracking version=054 borrado (si existía)';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
