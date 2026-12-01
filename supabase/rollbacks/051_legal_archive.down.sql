-- 051_legal_archive.down.sql — rollback manual de 051_legal_archive.sql
--
-- Deja la base como estaba antes de 051. Idempotente.
--
-- NO borra evidencia: los objetos de `legal-archive` se conservan y, si hay alguno,
-- el bucket NO se elimina (la FK de storage.objects lo impide y el guard de abajo lo
-- evita explícitamente). Exportar `legal_documents` y `legal_archive_events` antes de
-- correr esto si la base ya tiene documentos reales.
--
-- NO reabre R-17: no recrea `tenant_manage_sii_xml` (era escritura DELETE de
-- authenticated sobre el XML legal). Si de verdad se necesita el estado anterior
-- exacto, descomentar el bloque del final a conciencia.

begin;

drop view if exists public.legal_documents_current;

-- Las tablas primero: sus CHECK dependen de legal_archive_object_path().
drop table if exists public.legal_archive_events;
drop table if exists public.legal_archive_outbox;
drop table if exists public.legal_documents;

drop function if exists public.legal_archive_log_access(uuid, uuid, text, uuid, text, text, text, jsonb);
drop function if exists public.legal_archive_fail(uuid, text);
drop function if exists public.legal_archive_confirm(uuid, text, bigint, uuid, text, text, text);
drop function if exists public.legal_archive_prepare(uuid, text, integer, text, date, text, bigint, text, text, text, uuid);

drop function if exists public.legal_archive_guard_append_only();
drop function if exists public.legal_archive_outbox_touch();

drop function if exists public.legal_archive_retention_until(date);
drop function if exists public.legal_archive_object_path(uuid, date, text, integer, text, integer, text);

-- Bucket: solo si quedó vacío. Nunca se borran objetos desde un rollback.
delete from storage.buckets b
 where b.id = 'legal-archive'
   and not exists (select 1 from storage.objects o where o.bucket_id = 'legal-archive');

-- Estado anterior exacto de 044 §3.3 (NO recomendado: reabre R-17).
-- create policy "tenant_manage_sii_xml" on storage.objects
--   for all to authenticated
--   using (bucket_id = 'sii-xml-archive'
--          and (storage.foldername(name))[1] = public.get_store_id()::text)
--   with check (bucket_id = 'sii-xml-archive'
--               and (storage.foldername(name))[1] = public.get_store_id()::text);

commit;
