-- Semilla del laboratorio: dos tiendas de la MISMA empresa (mismo RUT emisor),
-- dos usuarios, y un documento legacy para probar el backfill.
begin;

insert into public.stores (id, name, slug) values
  ('11111111-1111-1111-1111-111111111111', 'Tienda A', 'tienda-a'),
  ('22222222-2222-2222-2222-222222222222', 'Tienda B', 'tienda-b')
on conflict (id) do nothing;

insert into public.profiles (id, email, role, store_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test', 'admin', '11111111-1111-1111-1111-111111111111'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test', 'admin', '22222222-2222-2222-2222-222222222222')
on conflict (id) do nothing;

insert into public.sii_config (store_id, rut_emisor, razon_social) values
  ('11111111-1111-1111-1111-111111111111', '76123456-7', 'Empresa Demo SpA'),
  ('22222222-2222-2222-2222-222222222222', '76123456-7', 'Empresa Demo SpA')
on conflict do nothing;

-- Documento legacy (sin rut_emisor, sin desglose): 041 debe backfillearlo.
insert into public.sii_documents (id, store_id, folio, tipo_dte, monto_total, xml_content, estado, metadata)
values (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  '11111111-1111-1111-1111-111111111111',
  100, 39, 1190, '<DTE><Documento ID="F100T39"/></DTE>', 'FIRMADO',
  '{"mnt_neto":"1000","mnt_exe":"0","mnt_iva":"190"}'::jsonb
)
on conflict (id) do nothing;

insert into public.sii_logs (store_id, tipo_dte, folio, event_type, payload)
values ('11111111-1111-1111-1111-111111111111', 39, 100, 'EMISSION_REQUEST', '{"legacy":true}'::jsonb)
on conflict do nothing;

commit;
