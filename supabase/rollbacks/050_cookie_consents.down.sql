-- 050_cookie_consents.down.sql — rollback manual de 050_cookie_consents.sql
--
-- Deja la base como estaba antes de 050. No toca 048/049 ni stores.
-- Los datos de consentimiento se pierden (es un registro append-only): exportar
-- antes si se necesita evidencia. Idempotente.

begin;

drop function if exists public.purge_expired_cookie_consents(integer);

drop trigger if exists cookie_consents_validate_categories on public.cookie_consents;
drop function if exists public.validate_cookie_consent_categories();

drop table if exists public.cookie_consents;

commit;
