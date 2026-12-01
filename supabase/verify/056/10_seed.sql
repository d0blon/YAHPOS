-- Datos mínimos para el arnés de 056: dos tiendas con CAF propio y tres perfiles
-- (A, B y uno sin tienda). Los CAF son marcadores con el prefijo cifrado real `02:`
-- para que el arnés nunca maneje XML de CAF en claro.
begin;

insert into public.stores (id, name, slug) values
  ('11111111-1111-1111-1111-111111111111', 'Tienda A', 'tienda-a'),
  ('22222222-2222-2222-2222-222222222222', 'Tienda B', 'tienda-b')
on conflict (id) do nothing;

insert into public.profiles (id, email, role, store_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@tienda-a.test', 'owner',
   '11111111-1111-1111-1111-111111111111'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@tienda-b.test', 'owner',
   '22222222-2222-2222-2222-222222222222'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'sin-tienda@test', 'cashier', null)
on conflict (id) do nothing;

insert into public.sii_folios
  (store_id, tipo_dte, folio_desde, folio_hasta, folio_actual, caf_xml, activo)
values
  ('11111111-1111-1111-1111-111111111111', 39, 1, 100, 1, '02:caf-a-39', true),
  ('11111111-1111-1111-1111-111111111111', 61, 500, 520, 500, '02:caf-a-61', true),
  ('22222222-2222-2222-2222-222222222222', 39, 1, 100, 7, '02:caf-b-39', true),
  ('22222222-2222-2222-2222-222222222222', 61, 900, 910, 900, '02:caf-b-61', true)
on conflict do nothing;

commit;
