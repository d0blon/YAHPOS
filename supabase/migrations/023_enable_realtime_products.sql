-- ======================================================================
-- 023: Habilitar Supabase Realtime para la tabla products
-- El componente RealTimeStockBadge.tsx ya suscribe a postgres_changes
-- sobre 'products', pero la tabla nunca fue añadida a la publicación
-- supabase_realtime, por lo que las suscripciones no reciben eventos
-- en producción.
--
-- Idempotente: `ALTER PUBLICATION ... ADD TABLE` aborta con 42710
-- ("relation products is already member of publication") en la segunda
-- pasada, así que se consulta pg_publication_tables antes de añadir.
--   * publicación ausente (entorno sin Supabase Realtime): WARNING y skip.
--     No hay realtime que configurar y no se aborta un replay/`db reset`.
--   * tabla ya miembro (o publicación FOR ALL TABLES): no-op.
-- ======================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise warning '023: no existe la publicación supabase_realtime; se omite ADD TABLE public.products';
    return;
  end if;

  if exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'products'
  ) then
    raise notice '023: public.products ya es miembro de supabase_realtime; sin cambios';
    return;
  end if;

  alter publication supabase_realtime add table public.products;
  raise notice '023: public.products añadida a supabase_realtime';
end $$;
