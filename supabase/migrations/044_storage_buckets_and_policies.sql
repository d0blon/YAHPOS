-- 044_storage_buckets_and_policies.sql
-- Propiedad: backend · tarjeta t_aadbf4ee · rango 044 (ADR-003: 043 = RLS por rol,
-- 044 = Storage, 045+ ocupadas). Ver docs/arquitectura/DECISIONES.md.
--
-- PROBLEMA (control 16 de docs/seguridad/CHECKLIST_SEGURIDAD.md en ⚠️)
--   Los buckets y las policies de Supabase Storage no estaban versionados: sólo
--   `store-logos` se creaba en el repo (038 §7) y el resto existía únicamente en
--   vivo. Un proyecto recreado desde `supabase/migrations/` quedaba sin buckets
--   y `invoice-files` perdía su límite de 5 MB y su allowlist de MIME. Además,
--   038 creaba `public_read_store_logos` (SELECT sin `TO` ⇒ PUBLIC, incluido
--   anon) sobre el bucket público `store-logos`; 040 §4 debía retirarla pero 040
--   no está aplicada.
--
-- INVENTARIO bucket → uso → prefijo de path (verificado en el código 2026-11-26)
--   | bucket            | uso real (archivo:línea)                                              | path                          | store_id |
--   |-------------------|-----------------------------------------------------------------------|-------------------------------|----------|
--   | store-logos       | src/app/api/settings/upload-logo/route.ts:45 (upload) y :57 (getPublicUrl) | `{storeId}/{ts}-{base}.{ext}` | folder[1] |
--   | invoice-files     | src/app/api/admin/inventory/adjustments/upload/route.ts:34 (upload) y :47 (signed URL) | `stores/{storeId}/invoices/{ts}-{name}` | folder[2] |
--   | sii-xml-archive   | src/lib/sii/engine.ts:523 (archivo del DTE)                            | `{storeId}/{year}/{month}/{file}` | folder[1] |
--   | site-assets       | src/providers/EditorProvider.tsx:466 (upload) y :475 (getPublicUrl)    | `hero/{ts}-{rand}.{ext}`      | NINGUNO  |
--   | sii_files         | sin consumidor en src/ (bucket huérfano; sólo policies de 038)         | (no aplica)                   | folder[1] |
--
--   Escritores: store-logos (createAdminClient: service_role), invoice-files
--   (createAdminClient), sii-xml-archive (SiiEngine con SERVICE_ROLE_KEY) y
--   site-assets (cliente browser `@/lib/supabase` ⇒ sesión del usuario, RLS sí
--   aplica). Por eso site-assets es el único bucket donde la policy es la única
--   barrera real.
--
-- ESTADO EN VIVO re-verificado 2026-11-26 (Storage API, service_role, solo lectura)
--   sii_files       public=false  file_size_limit=null     mime=null
--   site-assets     public=true   file_size_limit=null     mime=null
--   sii-xml-archive public=false  file_size_limit=null     mime=null
--   invoice-files   public=false  file_size_limit=5242880  mime={application/pdf,image/png,image/jpeg,image/webp}
--   store-logos     public=true   file_size_limit=null     mime=null
--   anon listando (POST /storage/v1/object/list/<bucket>) ⇒ 200 [] en los 5.
--   SONDA DE POLICY (2026-11-26): se subió UN objeto temporal a store-logos con
--   service_role y se borró tras la prueba (conteo final 0 verificado). Con la
--   anon key, GET /storage/v1/object/authenticated/store-logos/<probe> ⇒ 200 y
--   el listado devolvió el objeto ⇒ `public_read_store_logos` SIGUE VIVA en
--   producción. Es exactamente el agujero que esta migración cierra.
--   La migración converge a ese estado: `on conflict (id) do update` corrige
--   drift sin duplicar nada.
--
-- DECISIONES
--   * `store-logos` y `site-assets` quedan `public=true` porque el código sirve
--     las imágenes con `getPublicUrl()` (URL pública, no pasa por RLS). La
--     lectura pública queda así limitada a esos dos buckets de branding; los
--     tres buckets de documentos son privados.
--   * `store-logos` retira `public_read_store_logos` (SELECT sin `TO` ⇒ anon y
--     cualquier autenticado podían listar los objetos de TODAS las tiendas por
--     la API de Storage) y la reemplaza por `tenant_select_store_logos`,
--     acotada a la tienda. La URL pública del bucket `public=true` no evalúa
--     RLS; la policy acotada además es necesaria para que el DELETE funcione,
--     porque PostgreSQL aplica las policies SELECT al ejecutar DELETE. Con esto
--     se cierra lo que 040 §4 intentaba y nunca se aplicó.
--   * `invoice-files` usa `stores/{store_id}/invoices/...`: el store_id está en
--     folder[2], no en folder[1]. La policy lo exige explícitamente (folder[1]
--     debe ser literalmente `stores`) — una policy copiada de 038 con folder[1]
--     habría dejado el aislamiento por tienda inerte.
--   * `site-assets` sube a `hero/...` sin store_id, así que no hay forma de
--     acotarlo por tienda: se acota a `public.is_platform_role()`
--     (developer/superadmin). Las policies de 038
--     (`tenant_upload_site_assets`/`tenant_delete_site_assets`, folder[1] =
--     get_store_id()) nunca podían matchear `hero/...` y se retiran.
--   * `sii_files` se versiona aunque no tenga consumidor (existe en vivo con 0
--     objetos): sin crearlo, las policies de 038 apuntaban a un bucket que sólo
--     existía en producción. Se marca como legacy; su retiro necesita decisión
--     del dueño.
--   * Se recrean todas las policies de estos 5 buckets en cada corrida
--     (drop if exists + create) para que 044 sea autoritativa y auto-reparable:
--     aplicarla dos veces es idempotente y restaura una policy borrada a mano.
--   * NO se agregan límites de MIME/tamaño nuevos a store-logos ni site-assets:
--     se versiona el estado vivo. El app ya restringe (logoUploadSchema:
--     PNG/WebP ≤ 2 MB) y el editor de site-assets acepta cualquier archivo, por
--     lo que un allowlist por bucket ahí podría romper subidas legítimas.
--     Queda como recomendación, no como cambio silencioso.
--
-- QUÉ NO SE PUDO VERIFICAR (residual explícito)
--   * `public_read_store_logos` en vivo: VERIFICADO con sonda real el
--     2026-11-26 ⇒ sigue viva (anon lee y lista por /object/authenticated).
--     Cerrarla depende de aplicar esta migración en producción.
--   * El texto exacto del resto de `pg_policies` en vivo: sin PAT ni password de
--     base no hay acceso a `pg_policies`; se deriva de las migraciones. Las
--     post-condiciones §4 abortan si el catálogo no queda como se define.
--   * Que no existan policies de escritura amplias con nombres desconocidos en
--     otros buckets: el barrido (§2) sólo actúa sobre los 5 buckets de este
--     inventario y la post-condición (§4) falla si alguna policy de escritura
--     de storage.objects tiene el predicado literal `true`.
--
-- Requiere: 038 (helpers is_platform_role(), get_store_id()) y 039 (grants).
-- Idempotente. Ejecutar en el SQL Editor o `npm run db:migrate`.
-- Rollback: supabase/rollbacks/044_storage_buckets_and_policies.down.sql

begin;

-- ---------------------------------------------------------------------------
-- 0. Preflight fail-closed: el schema de Storage debe existir con la forma que
--    esta migración asume (Supabase Storage). Sin esto, no hay nada que hacer.
-- ---------------------------------------------------------------------------
do $pre$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception '044 FAIL-CLOSED: storage.buckets/storage.objects no existen; ¿proyecto sin Supabase Storage?';
  end if;
  if to_regprocedure('storage.foldername(text)') is null then
    raise exception '044 FAIL-CLOSED: falta storage.foldername(text); las policies no pueden acotar por carpeta';
  end if;
  if to_regprocedure('public.get_store_id()') is null then
    raise exception '044 FAIL-CLOSED: falta public.get_store_id(); aplicar 025/038/039 antes';
  end if;
  if to_regprocedure('public.is_platform_role()') is null then
    raise exception '044 FAIL-CLOSED: falta public.is_platform_role(); aplicar 038 antes';
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Buckets (estado deseado = estado vivo verificado 2026-11-26)
--    `on conflict do update` converge el drift (p. ej. si alguien puso
--    invoice-files public=true desde el dashboard, vuelve a privado) y mantiene
--    la migración idempotente.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('store-logos',     'store-logos',     true,  null,      null::text[]),
  ('site-assets',     'site-assets',     true,  null,      null::text[]),
  ('sii-xml-archive', 'sii-xml-archive', false, null,      null::text[]),
  ('invoice-files',   'invoice-files',   false, 5242880,   array['application/pdf','image/png','image/jpeg','image/webp']::text[]),
  ('sii_files',       'sii_files',       false, null,      null::text[])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Retirar policies heredadas de escritura que no acotan por tienda.
--    a) nombres conocidos de 038/040 (borrado explícito y auditado);
--    b) barrido genérico: cualquier policy de escritura visible a
--       public/anon/authenticated que mencione uno de estos 5 buckets y NO
--       acote por `foldername(...)=get_store_id()` ni por `is_platform_role()`
--       se retira. Así un nombre desconocido con escritura amplia no sobrevive.
-- ---------------------------------------------------------------------------
drop policy if exists "public_read_store_logos" on storage.objects;

drop policy if exists "tenant_upload_store_logos" on storage.objects;
drop policy if exists "tenant_delete_store_logos" on storage.objects;
drop policy if exists "tenant_select_store_logos" on storage.objects;
drop policy if exists "tenant_insert_store_logos" on storage.objects;

drop policy if exists "tenant_upload_site_assets" on storage.objects;
drop policy if exists "tenant_delete_site_assets" on storage.objects;
drop policy if exists "platform_manage_site_assets" on storage.objects;

drop policy if exists "tenant_manage_sii_xml" on storage.objects;
drop policy if exists "tenant_manage_sii_files" on storage.objects;

drop policy if exists "tenant_manage_invoice_files" on storage.objects;

do $cleanup$
declare
  v_buckets constant text[] := array['store-logos','site-assets','sii-xml-archive','invoice-files','sii_files'];
  r record;
  v_pred text;
  v_ok boolean;
  v_dropped int := 0;
begin
  for r in
    select policyname, cmd, roles, qual, with_check
      from pg_policies
     where schemaname = 'storage'
       and tablename  = 'objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and roles && array['public','anon','authenticated']::name[]
     order by policyname
  loop
    v_pred := coalesce(r.qual, '') || ' ' || coalesce(r.with_check, '');

    -- ¿la policy habla de alguno de nuestros buckets? Si no, no es de 044.
    if not exists (
      select 1 from unnest(v_buckets) as b
       where v_pred like '%''' || b || '''%'
    ) then
      continue;
    end if;

    v_ok := (v_pred like '%is_platform_role%')
         or (v_pred like '%foldername%' and v_pred like '%get_store_id%');

    if v_ok then
      continue;
    end if;

    raise notice '044 §2: se retira policy heredada sin acotar por tienda: % (cmd=%, roles=%)',
      r.policyname, r.cmd, array_to_string(r.roles, ',');
    execute format('drop policy %I on storage.objects', r.policyname);
    v_dropped := v_dropped + 1;
  end loop;

  raise notice '044 §2: policies heredadas retiradas = % (además de las 6 nominales)', v_dropped;
end
$cleanup$;

-- ---------------------------------------------------------------------------
-- 3. Policies explícitas
--    Regla: toda escritura es `to authenticated` y acota por tienda en el path,
--    salvo site-assets (sin store_id en el path) que se acota por rol de
--    plataforma. Ninguna policy de escritura usa `USING (true)`/`true`.
-- ---------------------------------------------------------------------------

-- 3.1 store-logos: escritura del propio prefijo {storeId}/. La lectura pública
--     va por la URL pública del bucket (public=true) y NO necesita policy, pero
--     SÍ hace falta una policy SELECT acotada por tienda: PostgreSQL aplica las
--     policies SELECT también al ejecutar DELETE (el row tiene que ser visible),
--     así que sin ella `tenant_delete_store_logos` afectaría 0 filas.
create policy "tenant_select_store_logos" on storage.objects
  for select to authenticated
  using (bucket_id = 'store-logos'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_insert_store_logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'store-logos'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

create policy "tenant_delete_store_logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'store-logos'
         and (storage.foldername(name))[1] = public.get_store_id()::text);

-- 3.2 site-assets: path `hero/...` sin store_id ⇒ sólo plataforma (editor).
create policy "platform_manage_site_assets" on storage.objects
  for all to authenticated
  using (bucket_id = 'site-assets' and public.is_platform_role())
  with check (bucket_id = 'site-assets' and public.is_platform_role());

-- 3.3 sii-xml-archive: {storeId}/{year}/{month}/{file}
create policy "tenant_manage_sii_xml" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii-xml-archive'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii-xml-archive'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

-- 3.4 invoice-files: stores/{storeId}/invoices/...  ⇒ store_id en folder[2]
create policy "tenant_manage_invoice_files" on storage.objects
  for all to authenticated
  using (bucket_id = 'invoice-files'
         and (storage.foldername(name))[1] = 'stores'
         and (storage.foldername(name))[2] = public.get_store_id()::text)
  with check (bucket_id = 'invoice-files'
              and (storage.foldername(name))[1] = 'stores'
              and (storage.foldername(name))[2] = public.get_store_id()::text);

-- 3.5 sii_files: legacy/huérfano, se mantiene la forma de 038 ({storeId}/...)
create policy "tenant_manage_sii_files" on storage.objects
  for all to authenticated
  using (bucket_id = 'sii_files'
         and (storage.foldername(name))[1] = public.get_store_id()::text)
  with check (bucket_id = 'sii_files'
              and (storage.foldername(name))[1] = public.get_store_id()::text);

-- ---------------------------------------------------------------------------
-- 4. Post-condiciones fail-closed
-- ---------------------------------------------------------------------------
do $post$
declare
  r record;
  v_actual boolean;
begin
  -- 4.1 Los 5 buckets existen con el flag `public` esperado.
  for r in
    select * from (values
      ('store-logos',     true),
      ('site-assets',     true),
      ('sii-xml-archive', false),
      ('invoice-files',   false),
      ('sii_files',       false)
    ) as t(id, pub)
  loop
    select b.public into v_actual from storage.buckets b where b.id = r.id;
    if not found then
      raise exception '044 FAIL-CLOSED: bucket % no existe tras §1', r.id;
    end if;
    if v_actual is distinct from r.pub then
      raise exception '044 FAIL-CLOSED: bucket % tiene public=% (esperado %)', r.id, v_actual, r.pub;
    end if;
  end loop;

  -- 4.2 La policy de lectura pública heredada no existe.
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname = 'public_read_store_logos'
  ) then
    raise exception '044 FAIL-CLOSED: public_read_store_logos sigue en storage.objects';
  end if;

  -- 4.3 Ninguna policy de storage.objects con predicado literal `true`.
  for r in
    select policyname, cmd from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and (btrim(coalesce(with_check, '')) in ('true','(true)')
            or btrim(coalesce(qual, '')) in ('true','(true)'))
  loop
    raise exception '044 FAIL-CLOSED: policy de escritura sin restricción: % (cmd=%)', r.policyname, r.cmd;
  end loop;

  -- 4.4 Toda escritura sobre nuestros buckets acota por tienda o por rol de
  --     plataforma, y ninguna es visible a anon/PUBLIC.
  for r in
    select policyname, cmd, roles, qual, with_check
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and cmd in ('INSERT','UPDATE','DELETE','ALL')
       and (   (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''sii_files''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''sii-xml-archive''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''invoice-files''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''store-logos''%'
            or (coalesce(qual,'') || ' ' || coalesce(with_check,'')) like '%''site-assets''%')
  loop
    if r.roles && array['public','anon']::name[] then
      raise exception '044 FAIL-CLOSED: policy de escritura % visible a anon/PUBLIC (roles=%)',
        r.policyname, array_to_string(r.roles, ',');
    end if;
    if not ((coalesce(r.qual,'') || ' ' || coalesce(r.with_check,'')) like '%is_platform_role%')
       and not ((coalesce(r.qual,'') || ' ' || coalesce(r.with_check,'')) like '%foldername%'
                and (coalesce(r.qual,'') || ' ' || coalesce(r.with_check,'')) like '%get_store_id%') then
      raise exception '044 FAIL-CLOSED: policy de escritura % sin acotar por tienda ni por rol', r.policyname;
    end if;
  end loop;

  -- 4.5 Todo bucket con policy DELETE tiene además una policy SELECT/ALL
  --     acotada: PostgreSQL aplica las SELECT policies al borrar, así que un
  --     DELETE sin SELECT visible afectaría 0 filas (letra muerta).
  for r in
    select b.id
      from (values ('store-logos'),('site-assets'),('sii-xml-archive'),('invoice-files'),('sii_files')) as b(id)
     where exists (
             select 1 from pg_policies p
              where p.schemaname = 'storage' and p.tablename = 'objects' and p.cmd = 'DELETE'
                and (coalesce(p.qual,'') || ' ' || coalesce(p.with_check,'')) like '%''' || b.id || '''%')
       and not exists (
             select 1 from pg_policies s
              where s.schemaname = 'storage' and s.tablename = 'objects'
                and s.cmd in ('SELECT','ALL')
                and (coalesce(s.qual,'') || ' ' || coalesce(s.with_check,'')) like '%''' || b.id || '''%')
  loop
    raise exception '044 FAIL-CLOSED: bucket % con policy DELETE pero sin SELECT: el borrado sería inerte', r.id;
  end loop;

  raise notice '044 §4: post-condiciones OK (5 buckets, sin lecturas públicas heredadas, 0 escrituras con true)';
end
$post$;

commit;
