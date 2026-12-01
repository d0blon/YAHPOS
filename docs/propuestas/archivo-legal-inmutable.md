# Archivo legal inmutable: DTE XML, PDF y acuses

**Estado:** PROPUESTA — la ratifica el dueño · **Origen:** `t_c409b21f` (backend) · **Fecha:** 2026-12-01
**Estructura en base:** `supabase/migrations/051_legal_archive.sql` · **Rollback:** `supabase/rollbacks/051_legal_archive.down.sql`
**Lab (PostgreSQL real, 74 aserciones):** `supabase/verify/051/run_local.mjs`
**ADR:** ADR-014 (texto listo para `docs/arquitectura/DECISIONES.md`, §13 — ese archivo hoy **no está versionado** en este worktree, así que no se toca desde acá)

---

## 0. Resumen

Hoy el XML de un DTE se archiva en Supabase Storage con **`upsert: true`** (`src/lib/sii/engine.ts:600`),
**`storage_path` se escribe antes de subir** (`:547`), un fallo de subida **no bloquea ni reintenta**
(`:604`), **cualquier usuario de la tienda puede borrar el archivo** (`044:237-242`, policy
`tenant_manage_sii_xml FOR ALL TO authenticated`), el PDF **no se archiva** (se genera on-demand), no hay
**hash**, ni **auditoría de acceso**, ni **verificación de integridad**, y los **backups de Supabase no
incluyen Storage**. Para un documento con retención legal de 6 años
(`docs/legal/POLITICA_DE_PRIVACIDAD.md:135`) eso no es una mejora pendiente: es evidencia que se puede
perder o destruir.

`051_legal_archive.sql` establece el archivo legal:

| Pieza | Implementación |
|---|---|
| Ruta | `legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.{xml\|pdf}` (v1); `…{folio}.v{n}-{sha8}.{ext}` (v2+) |
| Hash | `sha256` hex-64 de los bytes exactos subidos, columna con `CHECK` de formato |
| Versionado | `unique (store_id,tipo,folio,formato,version)` + rutas distintas + `UPDATE` prohibido ⇒ nunca se sobrescribe |
| Metadata | `legal_documents` (append-only) + vista `legal_documents_current` |
| Auditoría | `legal_archive_events`: quién / cuándo / IP **hasheada** (HMAC-SHA256) |
| Retención | `retencion_hasta` = 31-dic del año de emisión + 7 (piso, no vencimiento) y **cero jobs de purga** |
| Acceso | `anon`/`authenticated` **sin ningún privilegio** (RLS forzada, 0 policies); solo `service_role`; el dueño lee por signed URL auditada |
| Borrado | No existe como operación de la app: `service_role` no tiene `DELETE` y el trigger exige un GUC de sesión (`legal.purge_ticket`) que solo un humano con acceso directo a la base puede fijar |
| Durable | `legal_archive_outbox`: prepare → subir con `upsert:false` → confirm; sin objeto en el bucket **no se puede registrar** y un fallo queda reintentable |

---

## 1. Hallazgos que cierra (verificados en el código, 2026-12-01)

| # | Hallazgo | Evidencia | Consecuencia |
|---|---|---|---|
| H-1 | El archivo legal se sobrescribe | `src/lib/sii/engine.ts:600` `upsert: true` | Un reintento o una reemisión del mismo folio destruye la evidencia de lo que realmente se envió |
| H-2 | `storage_path` se persiste antes de subir y el fallo no se propaga | `engine.ts:547` y `:604` (`// No bloqueamos la emisión si el storage falla`) | DTE `FIRMADO` apuntando a un objeto inexistente; nadie reintenta |
| H-3 | Escritura amplia sobre el XML legal | `044:237-242` (`tenant_manage_sii_xml FOR ALL TO authenticated`) | Cualquier usuario de la tienda puede `DELETE`/`UPDATE` el XML desde el navegador con la anon key |
| H-4 | El PDF no se archiva | `src/app/api/sii/documentos/[id]/pdf/route.ts:72` lo genera en cada request | Si cambian plantilla o datos, la representación impresa de un DTE ya emitido deja de ser reproducible |
| H-5 | No hay hash ni verificación | No existe columna de digest en `sii_documents` | No se puede demostrar que el objeto es el que se envió, ni detectar corrupción |
| H-6 | `sii_documents` es borrable por `authenticated` | `041:357` (`grant … update, delete … to authenticated`) | La fila operativa puede desaparecer; la evidencia no puede depender de ella |
| H-7 | Sin retención ni respaldo de objetos | No hay job ni copia externa; los backups de Supabase **no** incluyen Storage (ver §8.1) | Pérdida total e irreversible al borrar el proyecto o el bucket |

Riesgos del análisis previo que esto cierra: **R-15, R-16, R-17, R-18** y la mitad de **R-19**
(`docs/operacion/sii-spike-riesgos-integracion.md` §3.4). R-19 se completa con el job de verificación (§8.5).

---

## 2. Decisiones de diseño

**D-1 · Bucket nuevo, no reutilizar `sii-xml-archive`.**
`legal-archive` (privado, 16 MiB, `application/xml|text/xml|application/pdf`) nace **sin ninguna policy**.
Reutilizar el bucket viejo habría dejado el path `legal/…` conviviendo con `{store}/{year}/{month}/…` y con
una policy que hay que desactivar igual. `sii-xml-archive` queda **legacy congelado**: 051 retira
`tenant_manage_sii_xml` y no se escribe nada nuevo ahí. El inventario de 044 (§inventario) queda
desactualizado a propósito: se documenta en el header de 051 en vez de reescribir una migración ya aplicada.

**D-2 · La ruta es el contrato, y la base lo verifica.**
`legal_archive_object_path()` es `IMMUTABLE` y el `CHECK legal_documents_path_check` exige que
`storage_path` sea **exactamente** la función de (`store_id`, `fecha_emision`, `tipo`, `folio`, `formato`,
`version`, `sha256`). Una fila no puede describir un path que no le corresponde: si alguien inserta
"folio 100" apuntando al objeto de folio 101, la fila se rechaza (`23514`). La función queda **congelada**:
cambiarla invalidaría el `CHECK` de las filas existentes.

**D-3 · v1 ocupa la ruta del contrato; v2+ llevan el hash.**
La tarjeta pide `legal/{store_id}/{año}/{mes}/{tipo}/{folio}.xml|pdf`. Esa es la ruta de la **v1**, el caso
normal. Si llegan bytes distintos para el mismo folio (reemisión real, no reintento), la v2 va a
`{folio}.v2-{sha8}.{ext}`: nunca se escribe sobre un objeto existente y la ruta sola ya dice qué versión es.
El `sha8` evita además que dos escrituras concurrentes (misma versión, bytes distintos) colisionen en la ruta.

**D-4 · Idempotencia por contenido, no por intención.**
`prepare` busca primero si **esos bytes** ya están registrados (`YA_EXISTE`), luego si hay una reserva viva
con el mismo sha (`SUBIR`/`CONFIRMAR`), y solo entonces abre una versión nueva. El reintento de la emisión
no crea v2: devuelve la v1. `unique (store_id,tipo,folio,formato,sha256)` hace imposible duplicar el mismo
payload y `legal_documents_payload_key` lo garantiza a nivel de tabla.

**D-5 · Sin flag `is_current`.**
Un flag exigiría `UPDATE` (y por tanto romper la inmutabilidad). La versión vigente es
`max(version)` por documento, expuesta en la vista `legal_documents_current`.

**D-6 · Inmutabilidad en la base, no en la app.**
Trigger `BEFORE UPDATE` ⇒ `0A000` para todos (incluido `postgres`: la evidencia no se corrige, se agrega un
evento o una versión). `BEFORE DELETE`/`TRUNCATE` ⇒ `0A000` salvo que la sesión fije
`set local legal.purge_ticket = '<ticket>'`; en ese caso el borrado **deja evento** `DELETE_AUTORIZADO` con
el ticket. `service_role` **no tiene** `DELETE` sobre `legal_documents`: no hay camino de borrado en la app
ni con la clave de servicio.

**D-7 · Retención = piso, no vencimiento.**
`retencion_hasta = make_date(año(fecha_emision)+7, 12, 31)` con `CHECK` de igualdad (no se puede acortar) y
`CHECK` de que cumple ≥ 6 años desde la emisión. Para un DTE de 2026 ⇒ 2033-12-31, que cubre los 6 años
desde el vencimiento del F22 (abril 2027) del art. 17/200 del Código Tributario. **No existe ningún job de
purga por antigüedad** y no debe existir: cumplir años no autoriza a borrar.

**D-8 · IP hasheada, nunca en claro.**
`ip_hash` = HMAC-SHA256 hex-64 de `ip:<ip>` con `LEGAL_HASH_SECRET`. Mismo criterio y mismo motivo que
`050_cookie_consents` (Ley 21.719): la columna **no admite** otro formato y no existe columna `ip`. Para
correlacionar accesos repetidos alcanza; para citar la IP textual en un juicio no, y eso es una decisión
deliberada que el dueño puede revertir agregando `ip_inet inet` (ver §11).

**D-9 · Vínculo blando con `sii_documents`.**
`legal_documents.document_id` **sin FK**: la fila operativa es borrable por `authenticated` (H-6) y la
evidencia no puede caerse con ella ni bloquear su borrado. La identidad legal es
(store, tipo, folio, formato, versión, sha256), no el uuid operativo.

**D-10 · El PDF se archiva en el mismo acto que el XML.**
`formato ∈ ('XML','PDF')` y el `CHECK` de MIME impide un PDF declarado como XML. La ruta y la versión son
independientes por formato: un PDF que se regenera no pisa el XML y viceversa. Si el PDF no se puede generar
al emitir, se archiva cuando se genere (misma cola, `prepare` idempotente) — pero **se archiva**.

---

## 3. Contrato de ruta

```
legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.xml          v1 XML   (ej. 39 → boleta)
legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.pdf          v1 PDF
legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.v2-1a2b3c4d.xml
legal/{store_id}/{YYYY}/{MM}/{ACUSE}/{folio}.xml
legal/{store_id}/{YYYY}/{MM}/{ENVIO}/{folio}.xml
```

* `{store_id}`: uuid en minúsculas (36 chars).
* `{YYYY}`/`{MM}`: año y mes de **`fecha_emision`** (no de `created_at`): el archivo se agrupa por período
  tributario, que es como lo busca una fiscalización.
* `{tipo}`: código SII del DTE (`33`, `34`, `39`, `41`, `52`, `56`, `61`, futuros) o `ENVIO`/`ACUSE`.
* `{folio}`: entero 1..999.999.999 sin ceros a la izquierda.
* Extensión: `xml` | `pdf` (minúsculas).

El objeto completo es `storage://legal-archive/legal/…`. El prefijo `legal/` de la tarjeta se conserva como
primer segmento de la clave del bucket.

---

## 4. Modelo de datos

La fuente de verdad es `051_legal_archive.sql`; esto es el mapa.

### 4.1 `public.legal_documents` — append-only

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `store_id` | uuid NOT NULL | FK `stores(id) ON DELETE RESTRICT` (ver §7) |
| `tipo`, `folio`, `formato`, `version` | text/int/text/int | identidad; `CHECK` de forma |
| `storage_path` | text NOT NULL | `CHECK` = función de ruta; `UNIQUE` |
| `sha256` | text NOT NULL | `CHECK ^[0-9a-f]{64}$` |
| `size_bytes` | bigint NOT NULL | `CHECK 1..16777216` (= límite del bucket) |
| `content_type` | text NOT NULL | `CHECK` coherente con `formato` |
| `fecha_emision` | date NOT NULL | `FchEmis`; define año/mes de la ruta y la retención |
| `retencion_hasta` | date NOT NULL | `CHECK` = fórmula; no se puede acortar |
| `ambiente` | text NULL | `certification` \| `production` |
| `rut_emisor` | varchar(20) NULL | copia del emisor |
| `document_id` | uuid NULL | vínculo blando a `sii_documents.id` (sin FK, D-9) |
| `created_at` | timestamptz | `now()` |

Constraints: `UNIQUE (store_id,tipo,folio,formato,version)`, `UNIQUE (store_id,tipo,folio,formato,sha256)`,
`UNIQUE (storage_path)`. Índices por identidad, por `(store_id,fecha_emision desc)` y por `sha256`.

### 4.2 `public.legal_archive_outbox` — cola durable

Misma identidad + `sha256/size/path` + `estado ∈ (PENDIENTE, SUBIDO, REGISTRADO, ABANDONADO)` + `intentos` +
`ultimo_error` + `next_retry_at` + `confirmed_at`. Índice único parcial
`(store_id,tipo,folio,formato,sha256) WHERE estado IN ('PENDIENTE','SUBIDO')`: el reintento reutiliza la
reserva en vez de abrir otra versión. Es la única tabla mutable (es una cola, no evidencia) y solo la tocan
las RPC con `service_role`.

### 4.3 `public.legal_archive_events` — auditoría append-only

`event_type ∈ (ARCHIVE_PREPARED, ARCHIVE_COMMITTED, ARCHIVE_DUPLICATE, VERSION_APPENDED, ARCHIVE_FAILED,
ARCHIVE_ABANDONED, READ_URL_ISSUED, EXPORT, VERIFY_OK, VERIFY_FAIL, RESTORE_DRILL, LEGAL_HOLD,
DELETE_AUTORIZADO)` + `actor_user_id` + `actor_role` + `ip_hash` + `user_agent_hash` + `request_id` +
`detalle jsonb`. `CHECK (actor_user_id IS NULL OR ip_hash IS NOT NULL)`: **toda acción humana deja IP
hasheada**.

### 4.4 `public.legal_documents_current` (vista, `security_invoker`)

`WHERE version = (SELECT max(version) …)` por documento. Nunca se guarda un flag.

---

## 5. Flujo de escritura (contrato para el motor SII)

```
1. bytes = XML firmado (ISO-8859-1) | PDF generado | acuse del SII
   sha256 = sha256(bytes)            ← sobre el MISMO buffer que se sube
2. rpc('legal_archive_prepare', {store_id, tipo, folio, formato, fecha_emision,
                                 sha256, size_bytes, content_type, ambiente, rut_emisor, document_id})
   → YA_EXISTE   ⇒ no subir nada (idempotente, mismo documento ya archivado)
   → SUBIR       ⇒ path/version reservados
   → CONFIRMAR   ⇒ el objeto ya estaba subido y falta confirmar
3. storage.from('legal-archive').upload(storage_path, bytes,
     { contentType, upsert: false })        ← upsert:false SIEMPRE
   - 409 Duplicate ⇒ bajar el objeto y comparar sha256:
       igual     ⇒ paso 4
       distinto  ⇒ rpc('legal_archive_prepare') de nuevo (abrirá v+1)
4. rpc('legal_archive_confirm', {outbox_id, sha256, size_bytes})
   - falla 23503 (objeto ausente) o 22000 (hash/size distintos) ⇒ no se registró nada
5. si (3) o (4) fallaron ⇒ rpc('legal_archive_fail', {outbox_id, error})
   backoff exponencial; a los 12 intentos queda ABANDONADO (alguien lo ve, no se descarta)
```

Pseudo-código TypeScript del escritor (a implementar en `src/lib/sii/` por el dueño de esa zona):

```ts
const bytes = new Uint8Array(...)                 // bytes exactos, no el string
const sha256 = createHash('sha256').update(bytes).digest('hex')

const { data } = await admin.rpc('legal_archive_prepare', {
  p_store_id: storeId, p_tipo: String(tipoDte), p_folio: folio,
  p_formato: 'XML', p_fecha_emision: fechaEmision, p_sha256: sha256,
  p_size_bytes: bytes.byteLength, p_content_type: 'application/xml',
  p_ambiente: ambiente, p_rut_emisor: rutEmisor, p_document_id: docId,
})
if (data.accion === 'YA_EXISTE') return data.document_id

if (data.accion === 'SUBIR') {
  const { error } = await admin.storage.from('legal-archive')
    .upload(data.storage_path, bytes, { contentType: 'application/xml', upsert: false })
  if (error) { await admin.rpc('legal_archive_fail', { p_outbox_id: data.outbox_id, p_error: error.message }); throw error }
}
const { data: doc, error } = await admin.rpc('legal_archive_confirm', {
  p_outbox_id: data.outbox_id, p_sha256: sha256, p_size_bytes: bytes.byteLength,
})
if (error) { await admin.rpc('legal_archive_fail', { p_outbox_id: data.outbox_id, p_error: error.message }); throw error }
```

**Regla dura:** `storage_path` operativo solo se actualiza **después** de `legal_archive_confirm`, nunca
antes (H-2). La emisión puede continuar si el archivo falla —el DTE ya se envió— pero la reserva queda
`PENDIENTE` y el job de reintento la retoma; lo que no puede pasar es que la fila diga que está archivado
cuando no lo está.

---

## 6. Flujo de lectura y matriz de acceso

| Rol | `legal_documents` / `events` | Bucket `legal-archive` | Cómo lee |
|---|---|---|---|
| `anon` | `42501` (sin grants, sin policies) | sin policies ⇒ `42501` | nada |
| `authenticated` (cualquier rol de tienda) | `42501` | sin policies ⇒ `42501` | **nada directo** |
| `owner` (rol de tienda, vía servidor) | indirecto | indirecto | `GET /api/legal/{documentId}/url` → signed URL 60 s |
| `service_role` | SELECT/INSERT (sin UPDATE/DELETE en `legal_documents`) | escribe/lee (BYPASSRLS) | motor SII, ruta de lectura, jobs |

Ruta de lectura a implementar (backend, tarjeta hija F3):

```
1. auth.getUser() ANTES de leer el body/params  (regla de la casa)
2. rol desde DB: owner/admin/manager/contador + developer
3. legal_documents por id, comparando store_id con el del perfil
4. createSignedUrl(storage_path, 60)               ← TTL corto, no URL pública
5. rpc('legal_archive_log_access', {READ_URL_ISSUED, actor, ip_hash, request_id})
6. si log_access falla ⇒ 500 y NO se entrega la URL (fail-closed)
```

El "solo service_role/owner" de la tarjeta se cumple así: **nadie** tiene acceso directo al bucket; el dueño
recibe una URL de 60 s emitida por el servidor y cada emisión queda auditada con quién y desde qué IP.

---

## 7. Borrado, retención y holds

* **No hay borrado desde la app.** `service_role` no tiene `DELETE` sobre `legal_documents` ni
  `legal_archive_events`; 051 lo verifica en su post-condición (`has_table_privilege(... 'delete') = false`).
* **Purga extraordinaria** (orden judicial, error de folio):

  ```sql
  begin;
  set local legal.purge_ticket = 'TICKET-2027-001';   -- solo un humano con acceso directo
  delete from public.legal_documents where id = '…';
  commit;                                              -- deja evento DELETE_AUTORIZADO
  ```

  El GUC es de sesión y no transaccional: no se puede fijar desde PostgREST (no hay forma de enviar `set
  local` por la API REST), así que la app **no puede** dispararlo ni por error.
* **`ON DELETE RESTRICT` sobre `stores`:** una tienda con evidencia legal **no se puede borrar**. Hoy
  `delete_store()` (031) borra en cascada; con documentos archivados fallará con `23503`. Es deliberado: una
  tienda que emitió DTEs no se elimina, se desactiva (`stores.status`). Queda anotado para el dueño porque
  cambia el comportamiento de una función existente.
* **Retención:** `retencion_hasta` es un piso; no hay job que borre por antigüedad. Si una revisión del SII
  extiende el plazo, se registra un evento `LEGAL_HOLD` con el nuevo plazo en `detalle` (la fila no se toca).
  Un `legal_retention_holds` con fecha propia es la evolución natural si el dueño lo pide; hoy no hace falta.
* **Objetos:** el bucket no tiene policies de `DELETE`; aun así `service_role` puede borrar objetos por API
  (BYPASSRLS). Mitigaciones: (a) **Object Versioning del bucket en `ENABLED`** — en un bucket versionado un
  `upsert` guarda la versión anterior y un borrado se puede deshacer (requisito de Infra, §8.2);
  (b) la copia externa inmutable (§8.3); (c) el manifiesto mensual con hash chain (§8.4).

---

## 8. Plan de respaldo (el tercer entregable)

### 8.1 Punto de partida: el backup de la base NO respalda la evidencia

Verificado en la documentación de Supabase (`Database Backups`, 2026-12-01):

> "Database backups do not include objects you store via the Storage API, as the database only includes
> metadata about these objects. Restoring an old backup does not restore objects you deleted after that
> backup."
> "When you delete a project, we permanently remove all associated data, including any backups stored in S3."

Traducción operativa: **`legal_documents` (metadatos) se recupera con PITR; los XML/PDF no.** Si el bucket
se vacía o el proyecto se borra, no hay vuelta atrás. El plan de abajo es el único que cumple "6 años".

### 8.2 Capa 0 — primaria (Supabase)

| Ítem | Valor |
|---|---|
| Bucket | `legal-archive`, privado, 16 MiB, MIME allowlist, **0 policies** |
| Object Versioning | **ENABLED** en el bucket (dashboard/API). No se puede fijar desde SQL: el schema `storage` es de solo lectura para el proyecto. Verificación manual en §10 |
| Backups de base | Plan Pro+ con PITR ≥ 7 días: cubre `legal_documents`, `legal_archive_events` y `legal_archive_outbox` |
| RPO / RTO metadatos | ≤ 5 min (PITR) / ≤ 2 h |

### 8.3 Capa 1 — copia externa inmutable (obligatoria)

| Ítem | Valor |
|---|---|
| Destino | Bucket S3 (o Backblaze B2) **con Object Lock en modo COMPLIANCE** y versioning. Supabase Storage **no** soporta Object Lock (su endpoint S3 lo rechaza: `x-amz-object-lock-*` ❌), así que el destino tiene que ser un proveedor S3 real |
| Retención del lock | **2.555 días (~7 años)**, superior al piso de 6 años de cada documento |
| Frecuencia | Diaria, incremental. Copia exactamente lo que falta: `legal_documents WHERE created_at > last_run` |
| Verificación al copiar | `sha256(objeto)` == `legal_documents.sha256`; si no coincide, **aborta y alerta** (no copia basura) |
| Credenciales | Usuario IAM dedicado **write-only**: `PutObject` + `ListBucket`, sin `DeleteObject`, sin `PutBucketPolicy`, sin `PutObjectLockConfiguration`. Rotación 90 días. Fuera del repo |
| Cifrado | SSE-S3 o SSE-KMS con clave del dueño; TLS obligatorio |
| Ciclo de vida | Transición a Glacier Deep Archive a los 90 días. **Nunca** expiración por antigüedad |
| Borrado | Requiere la cuenta root del dueño + MFA Delete. Ninguna credencial de la app puede acortar el lock |

### 8.4 Capa 2 — manifiesto mensual con hash chain

El 1.º de cada mes, un job genera `manifest/legal-YYYYMM.jsonl`:

```json
{"store_id":"…","tipo":"39","folio":123,"formato":"XML","version":1,"storage_path":"legal/…/123.xml","sha256":"…","size_bytes":1000,"retencion_hasta":"2033-12-31"}
{"…":"…","prev_manifest_sha256":"<sha256 del manifiesto del mes anterior>"}
```

Se sube al bucket inmutable (queda con lock) y su `sha256` se publica **fuera del alcance de la app**
(correo al dueño / gestor de contraseñas). Propiedades:

* **Completitud demostrable** a una fecha: "estos N documentos existían el 2026-12-01".
* **Tamper-evident**: borrar una fila de `legal_documents` no borra el manifiesto del mes, y el mes
  siguiente encadena el hash anterior; la cadena se rompe si alguien intenta reescribir la historia.
* Es el control que convierte "creemos que están" en "podemos probar cuáles eran".

### 8.5 Capa 3 — verificación de integridad (mensual)

Job `legal_verify` (RPC `legal_archive_log_access` con `VERIFY_OK`/`VERIFY_FAIL`):

1. Lista `storage.objects` del bucket (service_role) y `legal_documents`.
2. `MISSING`: fila sin objeto ⇒ **alerta roja** (pérdida de evidencia).
3. `EXTRA`: objeto sin fila ⇒ reserva abandonada o subida huérfana ⇒ re-`confirm` si el sha coincide, si no
   alerta (nunca se borra).
4. `HASH_MISMATCH`: descarga por muestreo (10 al azar/mes) y compara `sha256` con la fila. Si falla en uno,
   se extiende a todos los del período.
5. Deja evento `VERIFY_OK`/`VERIFY_FAIL` con el conteo y los ids problemáticos.

### 8.6 Drill de restauración (trimestral)

1. Elegir 10 documentos al azar (mínimo uno de cada formato y uno de cada año).
2. Restaurar desde la **copia externa** (no desde Supabase) a un directorio temporal.
3. Verificar `sha256` contra `legal_documents`.
4. Regenerar el PDF desde el XML y verificar que el PDF archivado y el regenerado representan el mismo DTE.
5. Registrar `RESTORE_DRILL` con el resultado. Un drill fallido es un incidente, no una nota.

### 8.7 RPO / RTO objetivo

| Escenario | RPO | RTO |
|---|---|---|
| Borrado accidental de un objeto | 24 h (copia diaria) | 1 h |
| Corrupción de un objeto | 24 h | 4 h |
| Pérdida del proyecto Supabase | 24 h | 24 h (restaurar bucket + base; la base sola no alcanza) |
| Borrado de la copia externa | 0 (Object Lock COMPLIANCE) | no aplica |

---

## 9. Verificación ejecutada (evidencia)

```
node supabase/verify/051/run_local.mjs
→ 74 PASS · 0 FAIL · exit 0
```

Cubre, sobre PostgreSQL real (embedded) con la forma de Supabase y **044 ya aplicada**:

* post-condiciones de 051 (RLS forzada, 0 policies, grants, 4 triggers, RPC `SECURITY DEFINER` sin EXECUTE
  para `anon`/`authenticated`, bucket privado sin policies, `tenant_manage_sii_xml` retirada);
* ruta canónica v1 y v2 (`…/39/123.xml`, `…/39/123.v2-3aba15d8.xml`);
* flujo `prepare → subir → confirm`, **confirm sin objeto ⇒ `23503`** (R-16), `confirm` idempotente,
  `prepare` del sha ya archivado ⇒ `YA_EXISTE`;
* versionado: bytes distintos ⇒ v2, v1 intacta, vista `current` en la última, evento `VERSION_APPENDED`;
* inmutabilidad: `UPDATE`/`DELETE`/`TRUNCATE` ⇒ `0A000`; `DELETE` con `legal.purge_ticket` pasa y deja
  `DELETE_AUTORIZADO` con el ticket;
* constraints: path que no corresponde, retención menor al piso, sha no hex, tipo/MIME/tamaño/folio
  inválidos ⇒ `23514`;
* privacidad: IP en claro ⇒ `23514`, `log_access` exige hash ⇒ `22023`, no existe columna `ip`;
* roles: `anon`/`authenticated` ⇒ `42501` en las 3 tablas, en las RPC y en el bucket;
* concurrencia: 6 reservas simultáneas del mismo folio con bytes distintos ⇒ 6 versiones distintas;
* rollback (no borra objetos ni el bucket con contenido) y re-aplicación idempotente (2 veces más).

Gates del repo en esta rama: `npx tsc --noEmit` → 0; `npm run build` → exit 0; `npx eslint src/` → **1
error preexistente ajeno** en `src/components/layout/DevelopmentBanner.tsx` (archivo **untracked** de
Frontend, no tocado por este cambio). 051 no agrega TypeScript.

---

## 10. Checklist de operación (Infra / dueño)

- [ ] Aplicar `051_legal_archive.sql` (staging primero; `npm run db:migrate -- --plan`).
- [ ] Verificar en el dashboard que `legal-archive` tiene **Object Versioning = ENABLED**.
- [ ] Crear el bucket S3/B2 con **Object Lock COMPLIANCE 2.555 días** + versioning + SSE.
- [ ] Crear el usuario IAM write-only y cargar las credenciales fuera del repo.
- [ ] Programar la copia diaria y el manifiesto mensual (§8.3/§8.4).
- [ ] Programar `legal_verify` mensual (§8.5) con alerta al dueño.
- [ ] Agendar el primer drill de restauración (§8.6).
- [ ] **No reaplicar `044`** hasta que su §3.3 se retire (ver §11, R-3): volvería a crear
      `tenant_manage_sii_xml`.

---

## 11. Riesgos residuales y lo que NO está verificado

| # | Riesgo | Estado |
|---|---|---|
| R-1 | **Backfill de lo ya archivado.** Los objetos de `sii-xml-archive` no tienen hash calculable desde SQL (los bytes del archivo son ISO-8859-1; `xml_content` en la base es UTF-8 ⇒ el digest no coincide). Requiere un script que **descargue cada objeto** y calcule el sha256, y luego copie (no mueva) al bucket nuevo. | **No implementado / no verificado.** Tarjeta `t_77c59b0e` (F4) |
| R-2 | **`sii-xml-archive` conserva objetos legacy** con la policy retirada: quedan solo accesibles por `service_role`. No se migran en 051. | Documentado |
| R-3 | **Reaplicar `044` reabre R-17** (§3.3 recrea `tenant_manage_sii_xml`). 051 lo detecta solo en su propia corrida. | Requiere tarjeta `t_a482636b` (F5) para corregir 044 |
| R-4 | `service_role` (y el dashboard) **pueden** borrar objetos: RLS no aplica a service_role. La única defensa real es Object Versioning + copia externa con lock. | Mitigado por §8.2–8.3 |
| R-5 | El **hash lo calcula el cliente**: la base verifica formato, ruta y tamaño, no que el digest corresponda a los bytes. El binding bytes↔hash depende de que el escritor hashee el mismo buffer que sube (contrato §5). Cerrarlo del todo exigiría guardar los bytes en la base (duplicaría almacenamiento). | Aceptado, documentado |
| R-6 | **IP en claro**: no se guarda (D-8). Si el dueño necesita la IP textual para una acción legal, hay que agregar `ip_inet inet` y definir su retención propia. | Decisión del dueño |
| R-7 | `ON DELETE RESTRICT` cambia el comportamiento de `delete_store()` (031): una tienda con DTEs ya no se puede borrar. | Decisión del dueño |
| R-8 | El bucket con versionado **no se verificó en vivo** (no hay credenciales ni dashboard en esta sesión). El lab no simula versionado de Storage. | **No verificado** |
| R-9 | La verificación de `metadata->>'size'` en `confirm` depende de que storage-api escriba ese campo. Si no está, se omite (no bloquea). | Aceptado |

---

## 12. Plan de implementación (fases y tarjetas)

| Fase | Qué | Dueño | Tarjeta | Estado |
|---|---|---|---|---|
| **F1** | Diseño + `051` + rollback + lab | backend | `t_c409b21f` | **hecho** (74 PASS) |
| **F2** | `engine.ts`: `upsert:false`, `prepare/confirm/fail`, archivar PDF y acuses, `storage_path` solo post-confirm | **Sii** (`src/lib/sii/**` es su zona) | `t_8e3ae6be` | pendiente |
| **F3** | `GET /api/legal/[documentId]/url` (signed URL 60 s + `log_access`) **y** job de reintento del outbox | backend | `t_2a72dc5d` | pendiente |
| **F4** | Copia externa inmutable + manifiesto + `legal_verify` + drill **y** backfill de `sii-xml-archive` | Infra | `t_77c59b0e` | pendiente |
| **F5** | Retirar §3.3 de `044` para que reaplicarla no reabra R-17 | backend (dueño de 044) | `t_a482636b` | pendiente |

Las cinco tarjetas nacen con `parents=[t_c409b21f]`: no se despachan hasta que el dueño ratifique este
diseño (la tarjeta madre queda en `review`).

Hasta que F2 aterrice, el motor sigue archivando como antes: `051` crea la estructura y cierra el agujero de
escritura (`tenant_manage_sii_xml`), pero **no cambia el comportamiento de `engine.ts`** (esa zona no es de
backend).

---

## 13. Anexo — ADR-014 (para pegar en `docs/arquitectura/DECISIONES.md`)

> `docs/arquitectura/DECISIONES.md` **no está versionado** en este worktree (es un archivo local sin
> commit). Este anexo es el texto exacto del ADR para que el dueño lo incorpore cuando ese registro se
> versione; no se editó ese archivo para no arrastrar trabajo ajeno a este commit.

```markdown
## ADR-014 — El archivo legal es un bucket nuevo con registro append-only en la base, no un `upsert` al bucket SII

**Fecha:** 2026-12-01 · **Estado:** PROPUESTA (la ratifica el dueño) · **Origen:** `t_c409b21f`

**Contexto.** El XML de un DTE se archiva con `upsert: true` (`engine.ts:600`), el `storage_path` se escribe
antes de subir (`:547`) y un fallo de subida no bloquea ni reintenta (`:604`); la policy
`tenant_manage_sii_xml` (`044:237-242`) da `FOR ALL` a `authenticated`, así que cualquier usuario de la tienda
puede borrar el archivo legal. No hay hash, no se archiva el PDF y los backups de Supabase no incluyen
Storage. Son R-15..R-19 del spike SII y es incompatible con la retención de 6 años
(`docs/legal/POLITICA_DE_PRIVACIDAD.md:135`).

**Decisión.** `051_legal_archive.sql`:

1. Bucket **nuevo** `legal-archive`, privado y **sin policies** (solo `service_role`); `sii-xml-archive` queda
   legacy congelado y 051 retira su policy de escritura.
2. Ruta canónica `legal/{store_id}/{YYYY}/{MM}/{tipo}/{folio}.{xml|pdf}` para la v1 y
   `{folio}.v{n}-{sha8}.{ext}` para la v2+, con `CHECK` que obliga a que el path sea exactamente la función
   de (`store_id`,`fecha_emision`,`tipo`,`folio`,`formato`,`version`,`sha256`).
3. `legal_documents` **append-only** (sin `UPDATE`; `DELETE` solo con GUC `legal.purge_ticket` y deja evento),
   `service_role` **sin** `DELETE`, `sha256` hex-64 obligatorio, `retencion_hasta` con piso de 6 años y
   **cero jobs de purga**.
4. `legal_archive_outbox` (prepare → subir con `upsert:false` → confirm) para que un fallo de subida no deje
   evidencia fantasma ni se pierda en silencio, y `legal_archive_events` para quién/cuándo/**IP hasheada**.
5. El dueño lee por `signed URL` de 60 s emitida en el servidor, auditada; nunca por policy directa.

**Por qué un bucket nuevo y no arreglar el viejo.** El path de la tarjeta (`legal/…`) no comparte prefijo con
`{storeId}/{year}/{month}/…`, así que las policies existentes no lo cubren ni se pueden reapuntar sin
reescribir 044. Un bucket sin policies es además la única configuración que se puede verificar de un vistazo:
"no hay policy" no admite interpretación.

**Consecuencias.** `ON DELETE RESTRICT` sobre `stores`: una tienda con DTEs ya no se puede borrar con
`delete_store()` (031); se desactiva. Reaplicar 044 reabre R-17 hasta que su §3.3 se retire (tarjeta `t_a482636b`).
El backfill de `sii-xml-archive` requiere descargar los bytes (el digest no se calcula desde SQL porque el
archivo es ISO-8859-1 y `xml_content` es UTF-8). Diseño completo y plan de respaldo:
`docs/propuestas/archivo-legal-inmutable.md`.
```
