-- 044_storage_buckets_and_policies.down.sql
--
-- Rollback manual de 044. Deja storage.objects en el estado post-038 (el que
-- tenía la base antes de esta migración):
--   * Se retiran las policies nuevas de 044 (`platform_manage_site_assets`,
--     `tenant_manage_invoice_files`).
--   * Se restauran las policies de 038, incluida `public_read_store_logos`
--     sobre `store-logos`.
--   * Los buckets NO se borran: sus filas son aditivas y `storage.objects`
--     tiene FK a `storage.buckets`, así que borrar un bucket con objetos falla
--     (y borrarlo vacío perdería la configuración versionada). Si de verdad hay
--     que eliminar buckets, hacerlo a mano tras vaciarlos.
--
-- ADVERTENCIA DE SEGURIDAD: al revertir se reabre el hallazgo que 040 §4 y 044
-- cierran — `public_read_store_logos` vuelve a permitir que anon/PUBLIC liste
-- los objetos de `store-logos` por la API de Storage (la URL pública no cambia:
-- el bucket sigue siendo public=true). Ejecutar sólo si 044 rompe algo y se va
-- a re-aplicar corregida.

begin;

-- 1. Policies nuevas de 044.
drop policy if exists "platform_manage_site_assets" on storage.objects;
drop policy if exists "tenant_manage_invoice_files" on storage.objects;
drop policy if exists "tenant_select_store_logos" on storage.objects;
drop policy if exists "tenant_insert_store_logos" on storage.objects;
drop policy if exists "tenant_delete_store_logos" on storage.objects;
drop policy if exists "tenant_manage_sii_xml" on storage.objects;
drop policy if exists "tenant_manage_sii_files" on storage.objects;

-- 2. Policies de 038 (estado previo), verbatim de 038_multi_tenant_hardening.sql §7.
create policy "tenant_upload_site_assets" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-assets'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_delete_site_assets" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-assets'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_manage_sii_xml" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii-xml-archive'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii-xml-archive'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_manage_sii_files" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii_files'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii_files'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "public_read_store_logos" on storage.objects
  for select using (bucket_id = 'store-logos');

create policy "tenant_upload_store_logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'store-logos'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_delete_store_logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'store-logos'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

commit;
