-- 10_seed.sql — datos con la forma de los reales: montos CLP enteros.
-- 3 filas (el vivo tiene 73 al 2026-11-28); una con el desglose NULL, que es el
-- caso normal de un DTE sin datos de 041 todavía (los documentos previos).

insert into public.stores (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Tienda lab');

insert into public.sii_documents
  (store_id, folio, tipo_dte, monto_total, xml_content, mnt_neto, mnt_exe, mnt_iva)
values
  ('11111111-0000-4000-8000-000000000001', 1, 39, 1190, '<DTE folio="1"/>', 1000, 0, 190),
  ('11111111-0000-4000-8000-000000000001', 2, 39, 5230, '<DTE folio="2"/>', 4395, 0, 835),
  ('11111111-0000-4000-8000-000000000001', 3, 33,    0, '<DTE folio="3"/>', null, null, null);

insert into public.products (price, price_per_kg) values (1990, 1290);
