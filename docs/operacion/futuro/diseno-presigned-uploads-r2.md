# Media en Cloudflare R2 — presigned uploads y contrato de API

> **Estado: FUTURO — NO IMPLEMENTAR.** Documento de diseño. No crea buckets, no define migraciones aplicables, no escribe código productivo.
> **Tarea:** `t_1bb98457` (backend) · **Spike raíz:** `t_b2a0fb8d` · **Fecha:** 2026-12-01
> **Hermanos:** `t_7db3daf4` (capa R2: buckets, CORS, CDN, credenciales) · `t_3ac07f3b` (costos y migración de los ~174 MB) · `t_684cef1f` (consolidación)
> **Base de código verificada:** `a919f63` (2026-12-01 06:20, rama `backend/t_c409b21f`). Todas las rutas `archivo:línea` de este documento se leyeron en ese commit; la rama avanzó a `3bc5585` durante la redacción y ese commit sólo agregó documentación de OAuth/SEO, sin tocar ninguno de los archivos citados.
> **No toca:** `src/lib/sii/**`, `src/proxy.ts`, `supabase/migrations/**`, `next.config.ts`, `package.json`. Los cambios fuera de `src/lib/**` y `src/app/api/media/**` se listan como dependencias, no como trabajo de esta tarea.

---

## Mapa del documento

| Sección | Qué resuelve | Criterio de aceptación |
|---|---|---|
| §1 | Estado actual verificado y hallazgos que condicionan el diseño | contexto |
| §2 | Diagrama de secuencia y máquina de estados | (1) |
| §3 | Contrato de endpoints (request/response/errores) | (2) |
| §4 | Esquema de keys, sanitización, colisiones, path traversal | (3) |
| §5 | Auth, pertenencia a tienda, MIME/tamaño, TTL, huérfanos, borrado, boundary SII | (4) y boundary |
| §6 | Modelo de datos mínimo, índices y referencias desde productos/logos/CMS | (5) |
| §7 | Riesgos priorizados | (6) |
| §8 | Decisiones abiertas con recomendación y dueño | (6) |
| §9 | Checklist de implementación y plan de pruebas | implementable sin preguntas |
| §10 | Qué NO hace este diseño | alcance |

**Regla de lectura:** lo marcado ✅ está verificado contra el código o contra documentación de Cloudflare citada. Lo marcado ⚠️ **no verificado** y requiere prueba real en staging antes de implementar (§9.3). No se asume.

---

## 1. Estado actual verificado

### 1.1 Inventario de objetos y escritores

Inventario tomado de `supabase/migrations/044_storage_buckets_and_policies.sql:14-27` (verificado en código el 2026-11-26) y re-leído hoy:

| Bucket | Uso | Escritor | Path actual | `store_id` en path |
|---|---|---|---|---|
| `store-logos` | logo de la tienda | `createAdminClient()` (service_role) desde `src/app/api/settings/upload-logo/route.ts:44-49` | `{storeId}/{ts}-{base}.{ext}` | folder[1] |
| `site-assets` | hero/CMS del editor | **cliente del navegador** con la sesión del usuario (`src/providers/EditorProvider.tsx:460-477`) | `hero/{ts}-{rand}.{ext}` | **ninguno** |
| `invoice-files` | facturas de compra | `createAdminClient()` (`src/app/api/admin/inventory/adjustments/upload/route.ts:33-47`) | `stores/{storeId}/invoices/{ts}-{name}` | folder[2] |
| `sii-xml-archive` | XML firmado del DTE | `SiiEngine` con service_role (`src/lib/sii/engine.ts:523`) | `{storeId}/{year}/{month}/{file}` | folder[1] |
| `sii_files` | legacy, sin consumidor | — | — | folder[1] |

Sólo `store-logos` y `site-assets` son públicos (`044:125-126`). Los tres buckets de documentos son privados y **quedan fuera de este diseño** (§5.10).

### 1.2 Cómo se referencian hoy las imágenes (consumidores reales)

| Consumidor | Columna / campo | Escritura | Validación actual |
|---|---|---|---|
| Productos | `products.image` (TEXT) | `POST/PATCH /api/products` (`src/app/api/products/route.ts:684`, `:92`) | `image: z.string().optional().or(z.literal(''))` — **sin `max`, sin formato, sin host** (`src/lib/validations/products.ts:12`) |
| Logo de tienda | `stores.config->>'store_logo'` | Server Action `updateStoreSettingsAction` (`src/app/developer/actions.ts:118-123`) | ninguna sobre la URL |
| CMS (hero, ofertas, packs, delivery) | `stores.config->'site_content'` (JSONB) | **cliente** `EditorProvider.saveChanges` (`src/providers/EditorProvider.tsx:410-432`) | ninguna; el tipo TS es local (`EditorProvider.tsx:41-70`) |
| Catálogo maestro | `master_catalog_products.image_url`, `master_catalog_submissions.image_url` | `supabase/migrations/024_master_catalog.sql:15,30`; `src/app/api/products/lookup/route.ts` | `max(2000)` y texto libre (`src/lib/validations/api.ts:151`) |

`products.image` acepta hoy: rutas locales (`/images/products/*.png`), URLs de Supabase Storage, URLs externas (`cdn.jumbo.cl`, `cugat.cl`) y strings vacíos. Cualquier endurecimiento debe convivir con esos tres formatos durante la transición (§6.5).

### 1.3 Hallazgos que condicionan el diseño

| # | Hallazgo | Evidencia | Impacto en el diseño |
|---|---|---|---|
| **H-1** | No hay un punto único de validación de media: tres escritores con tres modelos de confianza (service_role, sesión del navegador, Server Action). | `upload-logo/route.ts:44-49`; `EditorProvider.tsx:460-477`; `developer/actions.ts:118-123` | El contrato nuevo debe ser la **única** puerta de escritura de objetos nuevos y los flujos viejos se migran a él (§6.5, fase 2). |
| **H-2** | `store-logos` sube con `upsert: true` y key con `Date.now()`: cada guardado deja un objeto nuevo y **nunca borra el anterior**. | `upload-logo/route.ts:39-49` | Huérfanos por diseño. El diseño nuevo prohíbe sobrescribir y define purga (§5.6, §5.7). |
| **H-3** | `site-assets` es público, **sin límite de tamaño ni allowlist MIME** (`044:72-76,126`), el editor acepta cualquier archivo y el botón está visible para cualquier usuario, pero la policy exige `is_platform_role()` (`044:60-64`). | `044:60-76`; `EditorToggle.tsx` sin gate de rol; `EditorProvider.tsx:460-477` | Hoy un tenant que usa el editor recibe un fallo silencioso; un `developer` puede publicar HTML/SVG en un bucket público. El contrato nuevo exige MIME + magic bytes + tamaño y decide rol explícitamente (D-4). |
| **H-4** | `products.image` es string libre sin `max` ni formato. | `validations/products.ts:12`; `route.ts:684` | Un cliente puede publicar `javascript:`, un host externo arbitrario o un path traversal en el catálogo. El contrato propone validación de host/owner en el write (§6.5). |
| **H-5** | Conviven dos modelos de autorización: `withAuth` usa sólo `profiles.store_id` (`api-utils.ts:48-67`), mientras la app también admite pertenencia por `user_stores` (`developer/actions.ts:104-111`). | `api-utils.ts:41-68`; `actions.ts:104-111` | El endpoint nuevo necesita un helper único de pertenencia; si no, un usuario multi-tienda no puede subir en su segunda tienda (§5.1). |
| **H-6** | `updateStoreSettingsAction` hace `config: settings` → **reemplazo total** del JSONB, mientras el editor hace merge. No se encontró trigger en `stores` que preserve las claves ausentes (`035` sólo audita; `048` sólo limpia el PIN). | `developer/actions.ts:118-123` vs `EditorProvider.tsx:423-431`; `035_audit_triggers.sql:114`, `048_stores_supervisor_pin_hash.sql:79` | Guardar branding **borra `site_content`** y con él las referencias a assets del CMS. Cualquier política de borrado basada en “referenciado” queda ciega si la referencia desaparece por este bug. Se reporta como riesgo R-6. |
| **H-7** | `getPublicUrl()` da una URL estable por path; reemplazar el logo con la misma key sirve caché vieja. | `upload-logo/route.ts:56-60`; `044:45-48` | El esquema de keys nuevo usa un UUID por asset ⇒ la URL cambia en cada reemplazo ⇒ `Cache-Control: immutable` sin invalidación (§4.1, §5.7). |
| **H-8** | El borrado de tienda es un RPC SQL (`supabase/migrations/031_store_delete_and_demo.sql`) que no conoce R2. | `031:34-127` | Un `cascade` silencioso dejaría objetos para siempre. Se propone `on delete restrict` y purga explícita (§6.2, R-5). |
| **H-9** | La CSP no incluye ningún host de assets ni de R2, y `next/image` tampoco. | `src/proxy.ts:27` (`img-src`), `:33` (`connect-src`); `next.config.ts:60-74` | Sin actualizar ambos, el navegador **bloquea el PUT** (`connect-src`) y las imágenes no renderizan. Dependencia externa obligatoria (§1.4). |
| **H-10** | No existe ningún job de storage. El único patrón de cron es `/api/consent/purge` (Bearer + fail-closed 503). | `src/app/api/consent/purge/route.ts:27-56` | El barrido de huérfanos se modela con ese mismo patrón (§3.7). |

### 1.4 Dependencias fuera del alcance de backend (bloqueantes)

| # | Dependencia | Archivo / sistema | Dueño | Qué debe pasar |
|---|---|---|---|---|
| **DEP-1** | `img-src` y `connect-src` con el host del CDN y el endpoint S3 de R2 | `src/proxy.ts:18-36` (**zona roja**) | Infra + autorización del dueño | Sin esto el navegador no puede hacer el PUT presignado ni pintar la imagen. |
| **DEP-2** | `images.remotePatterns` con el host del CDN | `next.config.ts:60-74` | Infra | Con el optimizador activo, un host no listado devuelve **400** (no 404) y la imagen no aparece (`next.config.ts:47-49`). |
| **DEP-3** | CORS del bucket para `PUT` desde los orígenes de admin/POS/shop | Cloudflare R2 (bucket) | Infra (`t_7db3daf4`) | `AllowedHeaders` debe incluir **`content-type`**, **`if-none-match`** y, si D-2 se aprueba, **`content-length`**; `ExposeHeaders: ETag`. Sin `if-none-match` en la allowlist el preflight falla y el upload nunca sale. |
| **DEP-4** | Bucket(s), dominio público/CDN y reglas de lifecycle | Cloudflare R2 | Infra (`t_7db3daf4`) | Ver §2.1 y D-1: zona de staging con borrado a 1 día. |
| **DEP-5** | SDK S3 en `package.json` | `package.json` | Infra | `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (recomendado) o `aws4fetch`. Sin SDK no hay firma SigV4. |
| **DEP-6** | Variables de entorno y gate | `src/lib/env.ts`, `scripts/lib/env-schema.mjs` | Backend (env.ts) + Infra (gate) | Las dos fuentes deben declarar **las mismas** variables (deriva ya observada en `t_84662846`). Tabla en §3.1.1. |
| **DEP-7** | Migración de `media_assets` | `supabase/migrations/**` | Infra (ADR-003: dueño único por migración) | Número: **053** o el siguiente libre al implementar (052 está tomada por `infra/t_1d2fcde7`). |
| **DEP-8** | Purga de R2 al borrar una tienda | `031_store_delete_and_demo.sql` | Infra | Con `on delete restrict` el RPC falla hasta que exista el paso de purga (§6.2). |
| **DEP-9** | Validación server-side de `site_content` (hoy lo escribe el navegador) | `EditorProvider.tsx:410-432` | Frontend + Backend | Sin mover ese write a una API, el backend no puede validar las URLs del CMS (§6.5). |
| **DEP-10** | Actualización de `docs/arquitectura/CONTRATO-PRODUCTS.md` si se agrega `products.image_asset_id` | `docs/arquitectura/` | Infra (dueño del esquema) | Fase 2 (§6.5). |

---

## 2. Arquitectura del flujo

### 2.1 Dos zonas: staging y publicado

El flujo no escribe directo al prefijo final. Razones concretas:

1. **Aislamiento de contenido no validado.** Un objeto subido pero no confirmado nunca debe quedar en una key que el catálogo pueda referenciar. Se sube a `staging/...` y sólo la confirmación lo copia a `stores/{store_id}/{kind}/...`.
2. **Borrado automático de huérfanos sin depender de la app.** R2 permite reglas de lifecycle por prefijo con expiración en días (`docs/cloudflare/r2/buckets/object-lifecycles`): una regla `Prefix: staging/`, `Expiration.Days: 1` limpia todo lo no confirmado aunque la app esté caída.
3. **Metadatos finales controlados por el servidor.** El `CopyObject` se hace con `MetadataDirective: REPLACE` y fija `Content-Type` y `Cache-Control: public, max-age=31536000, immutable` con los valores que el servidor validó, no con lo que declaró el cliente.

**Topología (ver D-1).** El contrato asume dos variables: `R2_MEDIA_BUCKET` (público, servido por CDN) y `R2_STAGING_BUCKET` (privado). Si Infra decide un solo bucket, `R2_STAGING_BUCKET = R2_MEDIA_BUCKET` y el aislamiento se apoya en el prefijo `staging/` + regla de caché y de headers (§8 D-1). **El código de la API no cambia entre ambos modos.**

### 2.2 Diagrama de secuencia

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin (navegador)
    participant API as API Next /api/media
    participant DB as Postgres (media_assets)
    participant R2 as Cloudflare R2
    participant CDN as CDN assets.yahpos.cl

    A->>API: POST /api/media/uploads<br/>{store_id?, kind, filename, content_type, size_bytes, checksum_sha256?}
    API->>API: withAuth() → rol → pertenencia a tienda → Zod strict → límites por kind
    API->>DB: INSERT media_assets (status='pending', expires_at=now()+15min)
    Note over API: firma SigV4 local (getSignedUrl), sin llamada a R2
    API-->>A: 201 {asset_id, upload:{url, method:'PUT', headers, expires_at}}
    A->>R2: PUT url  body=archivo<br/>Headers exactos: Content-Type, If-None-Match:*, [Content-Length]
    R2-->>A: 200 + ETag
    A->>API: POST /api/media/uploads/{asset_id}/complete {checksum_sha256?}
    API->>DB: SELECT por id (tenant: + store_id) → estado 'pending' y no expirado
    API->>R2: HeadObject(staging_key)
    R2-->>API: ContentLength, ContentType, ETag
    API->>API: valida size exacto = declarado y ≤ límite del kind
    API->>R2: GetObject Range bytes=0-31 (magic bytes)
    R2-->>API: primeros 32 bytes
    API->>API: valida MIME real contra content_type declarado (+ checksum si vino)
    API->>R2: CopyObject staging → stores/{store}/... (MetadataDirective=REPLACE)
    R2-->>API: 200
    API->>R2: DeleteObject(staging_key)
    API->>DB: UPDATE status='active', size_bytes, etag, checksum, confirmed_at
    API-->>A: 200 {asset:{id, url, size_bytes, ...}}
    A->>CDN: GET url (cache inmutable, key única)
```

### 2.3 Máquina de estados de `media_assets`

```text
                  confirm OK
   [pending] ───────────────▶ [active] ──reemplazo──▶ [superseded]
       │                        │
       │ complete inválido      │ DELETE (soft)
       ▼                        ▼
   [rejected]               [deleted] ──purga 30d sin referencias──▶ (objeto borrado, fila queda)
       │
       │ expires_at + 24 h
       ▼
   [expired]
```

Invariantes (se hacen cumplir por `CHECK`, §6.2):

- `pending` ⇒ `confirmed_at IS NULL` y `size_bytes IS NULL`. Un asset no puede “nacer” activo.
- `active` ⇒ `confirmed_at NOT NULL` y `size_bytes NOT NULL` y `size_bytes = declared_size_bytes`.
- `superseded | rejected | expired | deleted` ⇒ nunca vuelven a `active` (sin transiciones hacia atrás).
- `replaced_by` sólo apunta a un asset del **mismo `store_id`** y **mismo `kind`**.

---

## 3. Contrato de endpoints

### 3.1 Convenciones comunes

1. **Base:** `/api/media`. Todos los handlers `runtime = 'nodejs'` y `dynamic = 'force-dynamic'`.
2. **Auth antes del body** (regla del repo): primero `withAuth()`, después `parseBody()`.
3. **IDs:** UUID v4 generados en servidor. El cliente nunca propone `asset_id`.
4. **JSON estricto:** Zod `.strict()` en todos los bodies; campo desconocido ⇒ `400 validation_error`.
5. **Fechas:** ISO-8601 UTC (`toISOString()`).
6. **Respuestas:** `Content-Type: application/json` y **`Cache-Control: no-store`** en `uploads` y `complete` (la URL firmada es una credencial bearer).
7. **Errores:** cuerpo uniforme
   ```json
   { "error": "texto para el operador", "code": "machine_code", "details": [{"path":"size_bytes","message":"..."}] }
   ```
   `details` sólo en `400`. El `code` es estable y el frontend decide con él, nunca con el texto.
8. **Nunca se registra la URL firmada** en logs, analítica ni base de datos. Es equivalente a una contraseña temporal.

#### 3.1.1 Variables de entorno propuestas (DEP-6)

| Variable | Scope | Secreta | Entornos | Formato / ejemplo |
|---|---|---|---|---|
| `R2_ACCOUNT_ID` | server | no | todos | 32 hex |
| `R2_ACCESS_KEY_ID` | server | **sí** | todos | token R2 con permiso sólo `Object Read & Write` sobre el/los buckets de media |
| `R2_SECRET_ACCESS_KEY` | server | **sí** | todos | — |
| `R2_MEDIA_BUCKET` | server | no | todos | `yahpos-media` |
| `R2_MEDIA_PUBLIC_BASE_URL` | server | no | todos | `https://assets.yahpos.cl` (https, sin path) |
| `R2_STAGING_BUCKET` | server | no | opcional | si falta ⇒ igual a `R2_MEDIA_BUCKET` |
| `MEDIA_PRESIGN_TTL_SECONDS` | server | no | opcional | entero `60..900`, default `300` |

Reglas: si falta cualquier variable obligatoria, los endpoints responden **503 `media_not_configured`** y **no** caen a Supabase Storage (fail-closed). En `production` las cinco obligatorias son `required`; en `development/staging`, `optional`. `src/lib/env.ts` y `scripts/lib/env-schema.mjs` deben declarar exactamente lo mismo (deriva ya corregida en `t_84662846`).

### 3.2 Matriz rol → kind → alcance de tienda

| `kind` | Roles permitidos | `store_id` | Notas |
|---|---|---|---|
| `product_image` | `owner`, `admin`, `manager` (`MANAGEMENT_ROLES`, `api-utils.ts:10`) + `developer` (plataforma, con `store_id` explícito) | el de la sesión; plataforma: el del body | mismo gate que `POST /api/products` (`route.ts:654`) |
| `store_logo` | `MANAGEMENT_ROLES` + `developer` (plataforma) | el de la sesión; plataforma: el del body | mismo gate base que `upload-logo` (`route.ts:22`), ampliado al rol de plataforma porque `is_platform_role()` ya es superusuario en RLS |
| `site_asset` | **`developer`** (plataforma) en v1 | body obligatorio | hoy la policy del bucket exige `is_platform_role()` (`044:60-64`); ampliar a tenant es D-4 |

`developer` es el único rol de plataforma alcanzable: `010_roles.sql:8` no admite `superadmin`, aunque `is_platform_role()` lo nombre (`038:20`). No inventar roles nuevos.

**Pertenencia a tienda (H-5).** Helper único `resolveStoreScope(auth, storeIdFromBody)`:

1. `store_id` del body ausente ⇒ se usa `auth.profile.store_id`; si es `NULL` ⇒ `403 store_not_member`.
2. `store_id` presente y distinto del de la sesión ⇒ se acepta **sólo** si el usuario es plataforma, o si tiene membresía activa en `user_stores` para esa tienda (mismo criterio que `developer/actions.ts:104-111`). Si no ⇒ `403 store_mismatch`.
3. Usuario plataforma sin `store_id` ⇒ `400 store_id_required`.
4. Cualquier error consultando `user_stores` ⇒ `503` (fail-closed), nunca se asume pertenencia.

### 3.3 `POST /api/media/uploads` — solicitar URL de subida

**Request**

```jsonc
{
  "store_id": "8f1c9d2e-....",          // opcional; obligatorio para plataforma
  "kind": "product_image",              // product_image | store_logo | site_asset
  "filename": "foto frente.JPG",        // 1..255 chars, nombre original (sólo display)
  "content_type": "image/jpeg",         // image/png | image/jpeg | image/webp
  "size_bytes": 623145,                 // entero exacto, 1..max(kind)
  "checksum_sha256": "9f2c...64hex",    // opcional (recomendado; ver D-3)
  "target": {                           // opcional, metadato de uso
    "type": "product",
    "id": "0b6f..."
  }
}
```

**Validaciones en orden** (cada una devuelve el `code` de §3.8):

1. sesión + rol (§3.2) → `401` / `403`.
2. `store_id` y pertenencia (§3.2) → `403`.
3. Zod `.strict()` → `400 validation_error` con `details[]`.
4. `kind` permitido para el rol → `403 forbidden_role`.
5. `content_type` en la allowlist del `kind` (§5.2) → `415 unsupported_media_type`.
6. `size_bytes` entero `1..max(kind)` → `413 payload_too_large` (o `400` si no es entero).
7. `checksum_sha256` con formato hex-64 minúscula → `400`. **No** se verifica contra el archivo todavía.
8. Rate limit (§5.8) → `429` + `Retry-After`.
9. R2 configurado → `503 media_not_configured`.

**Efectos:** `INSERT` de `media_assets` (`created_by = auth.user.id`, `status='pending'`, `object_key` y `staging_key` derivados del `asset_id`, `declared_size_bytes`, `expires_at = now() + 15 min`), luego firma. Si la firma falla ⇒ `UPDATE status='rejected', error_code='sign_failed'` y `503 storage_error`. **Nunca** se devuelve una URL sin fila.

`target` (opcional) se guarda tal cual en `meta.target` y **no** se valida contra la tabla destino: es informativo para el panel. La autoridad de la referencia es el consumidor (`products.image`, `stores.config`, etc.), que se escribe después de la confirmación.

**Response 201**

```jsonc
{
  "asset_id": "c1a7e0f2-....",
  "upload": {
    "url": "https://<account>.r2.cloudflarestorage.com/yahpos-media/staging/<store>/<asset>.jpg?X-Amz-Algorithm=...",
    "method": "PUT",
    "headers": {
      "Content-Type": "image/jpeg",
      "If-None-Match": "*"
      // "Content-Length": "623145"  ← sólo si D-2 se aprueba
    },
    "expires_at": "2026-12-01T09:15:00.000Z"
  },
  "asset": {
    "id": "c1a7e0f2-....",
    "store_id": "8f1c9d2e-....",
    "kind": "product_image",
    "status": "pending",
    "max_size_bytes": 5242880,
    "expires_at": "2026-12-01T09:25:00.000Z"
  }
}
```

**El cliente DEBE** enviar exactamente los headers de `upload.headers` y un body `Blob`/`File` (nunca un `ReadableStream`: sin longitud conocida no hay `Content-Length` y la firma falla). **NO DEBE** agregar headers propios (`Cache-Control`, `x-amz-*`), porque no están firmados y R2 los ignora o el preflight los rechaza.

**Códigos de transporte:** el PUT va **directo a R2**, no a Vercel. `412 PreconditionFailed` en el PUT significa que ya hay un objeto en esa key: **no es fatal**, el cliente debe llamar a `complete` (pudo haber sido un reintento de red). Cualquier otro `4xx` del PUT ⇒ reintentar una vez con un `uploads` nuevo; `403` ⇒ no reintentar (URL vencida o headers distintos).

### 3.4 `POST /api/media/uploads/{asset_id}/complete` — confirmar subida

**Request** (`asset_id` en path; body opcional)

```jsonc
{ "checksum_sha256": "9f2c...64hex" }   // opcional; si vino en el presign, debe coincidir
```

**Verificación de pertenencia:** el asset se busca por `id`. Si el usuario **no** es plataforma, la consulta agrega `AND store_id = <store de la sesión>`; si es plataforma, puede operar cualquier tienda. Un asset de otra tienda devuelve `404 asset_not_found` para un tenant (no `403`: no se filtra existencia).

**Pasos en servidor (fail-closed, en este orden):**

| # | Paso | Falla ⇒ |
|---|---|---|
| 1 | Fila `status='pending'` y `now() < expires_at` | `409 asset_state_conflict` (`expired`/`aborted`/`deleted`) |
| 2 | `HeadObject(staging_key)` existe. Si **no** existe, se consulta `HeadObject(object_key)`: si el objeto final ya está copiado, se revalidan tamaño y tipo (pasos 3–4) y se salta al paso 9 (recuperación de un `complete` interrumpido entre el copy y el UPDATE) | `409 upload_not_found` sólo si tampoco existe la key final |
| 3 | `HeadObject.ContentLength == declared_size_bytes` y `≤ max(kind)` | `422 upload_size_mismatch` ⇒ borrar objeto + `rejected` |
| 4 | `HeadObject.ContentType == content_type` de la fila | `422 content_type_mismatch` ⇒ ídem |
| 5 | `GetObject Range: bytes=0-31` y magic bytes coinciden con el MIME (tabla §5.2) | `422 content_type_mismatch` ⇒ ídem |
| 6 | Si hay `checksum_sha256`: `GetObject` completo (≤ límite) + SHA-256 y comparar | `422 checksum_mismatch` ⇒ ídem |
| 7 | `CopyObject(staging_key → object_key, MetadataDirective=REPLACE, ContentType, CacheControl)` | `502 storage_error` (fila queda `pending` para reintento; el lifecycle limpia el staging a 1 día) |
| 8 | `DeleteObject(staging_key)` y `staging_key = NULL` en la fila (best-effort; si falla, se loguea y el lifecycle lo limpia) | no bloquea |
| 9 | Si `kind='store_logo'`: marcar el logo anterior como `superseded` con `replaced_by=$new` **antes** de activar el nuevo. El índice único parcial (`kind='store_logo' and status='active'`) se evalúa por sentencia, así que el orden importa: primero el anterior, después el nuevo | `409 logo_conflict` si choca el índice único |
| 10 | `UPDATE status='active', size_bytes, etag, checksum_verified, confirmed_at` (en la **misma transacción** que el paso 9) | `502 storage_error` |

**Idempotencia:** el `asset_id` **es** la clave de idempotencia. Si la fila ya está `active`, responde `200` con el asset existente **sin** volver a copiar ni recalcular. Si está `rejected|expired|deleted`, `409`. No se acepta `Idempotency-Key` adicional.

**Response 200**

```jsonc
{
  "asset": {
    "id": "c1a7e0f2-....",
    "store_id": "8f1c9d2e-....",
    "kind": "product_image",
    "status": "active",
    "object_key": "stores/8f1c9d2e-..../product_image/c1a7e0f2-....jpg",
    "url": "https://assets.yahpos.cl/stores/8f1c9d2e-..../product_image/c1a7e0f2-....jpg",
    "content_type": "image/jpeg",
    "size_bytes": 623145,
    "checksum_sha256": "9f2c...",
    "checksum_verified": true,
    "created_at": "2026-12-01T09:12:03.000Z",
    "confirmed_at": "2026-12-01T09:12:41.000Z"
  }
}
```

`url` **no se persiste**: se calcula como `R2_MEDIA_PUBLIC_BASE_URL + '/' + object_key`. Cambiar de dominio/CDN no requiere migración de datos.

### 3.5 `GET /api/media/assets` — listado para el panel

`?kind=&status=&limit=1..100 (default 50)&cursor=<created_at ISO>|<uuid>`

- Auth: misma matriz que §3.2; `product_image` y `store_logo` legibles por `MANAGEMENT_ROLES` + `developer`; `site_asset` por plataforma.
- Scoping: `store_id` del alcance resuelto (§3.2). **Nunca** se acepta `store_id` de query para usuarios tenant; un usuario **plataforma** sí debe pasarlo (obligatorio, mismo criterio que §3.2, punto 3) porque no tiene tienda propia.
- Orden: `created_at DESC, id DESC`; cursor keyset (nunca `OFFSET`). Columnas explícitas, sin `select('*')`.
- Cada item tiene la forma de `asset` de §3.4 (`id`, `store_id`, `kind`, `status`, `object_key`, `url`, `content_type`, `size_bytes` (null si `pending`), `checksum_sha256`, `created_at`, `confirmed_at`).
- Response: `{ "items": [ ...asset ], "next_cursor": "2026-12-01T09:12:03.000Z|c1a7e0f2-...." | null }`.

### 3.6 `DELETE /api/media/assets/{asset_id}` — borrado

- Soft delete: `status='deleted'`, `deleted_at=now()`. El objeto **no** se borra en el request.
- Un tenant sólo puede borrar assets de su tienda: la búsqueda es por `id` + `store_id` de la sesión (misma regla que §3.4); si no matchea ⇒ `404 asset_not_found`. Plataforma puede operar cualquier tienda.
- Antes de marcar, se verifica uso (§5.7). Si está referenciado ⇒ `409 asset_in_use` con `{ references: [{type, id, field}] }`.
- Si el asset está `pending` ⇒ además se borra el objeto de staging y se marca `deleted` (equivale a cancelar).
- La purga física ocurre en el sweeper a los 30 días y sólo si sigue sin referencias (§5.7).

### 3.7 `POST /api/cron/media-sweep` — barrido de huérfanos

Mismo patrón exacto que `src/app/api/consent/purge/route.ts:27-56`:

- Header `Authorization: Bearer` con el valor de `CRON_SECRET`; comparación en tiempo constante sobre SHA-256; sin secreto configurado ⇒ **503 fail-closed**; token inválido ⇒ `401`.
- `GET` y `POST` comparten handler (Vercel Cron usa `GET`).
- Tareas, en este orden:
  1. `pending` con `expires_at < now() - interval '24 hours'` ⇒ `status='expired'` (máx. 500 por corrida).
  2. `deleted` con `deleted_at < now() - interval '30 days'` y sin referencias ⇒ borrar objeto y marcar `meta.purged_at` (máx. 200 por corrida).
  3. Reconciliación (sólo logging): listar `staging/{store_id}/` por tienda y reportar objetos sin fila `pending` (máx. 1000 por corrida; el lifecycle ya los borra, esto detecta que la regla no está aplicada).
  4. Reporte (sin cambios de estado): contar `active` sin referencias en los consumidores conocidos (`unreferencedActive`, máx. 100 tiendas por corrida) para que el operador decida borrarlas (§5.7).
- Response: `{ "scanned": n, "expired": n, "purged": n, "orphanObjects": n, "unreferencedActive": n, "errors": [] }`.
- Es **idempotente** y no degradea ni borra assets `active`.

### 3.8 Catálogo de errores

| `code` | HTTP | Cuándo | Efecto lateral |
|---|---|---|---|
| `unauthorized` | 401 | sin sesión | — |
| `forbidden_role` | 403 | rol no permite el `kind` | — |
| `store_mismatch` | 403 | `store_id` del body ≠ alcance autorizado | — |
| `store_not_member` | 403 | sin tienda resoluble | — |
| `store_id_required` | 400 | plataforma sin `store_id` | — |
| `validation_error` | 400 | Zod | `details[]` |
| `unsupported_media_type` | 415 | MIME fuera de allowlist | — |
| `payload_too_large` | 413 | `size_bytes` > límite del kind | — |
| `rate_limited` | 429 | límite excedido | `Retry-After` |
| `media_not_configured` | 503 | falta env de R2 | no se crea fila |
| `asset_not_found` | 404 | id inexistente o de otra tienda | — |
| `asset_state_conflict` | 409 | estado ≠ `pending` / expirado | — |
| `upload_not_found` | 409 | no hay objeto en staging | — |
| `upload_size_mismatch` | 422 | tamaño real ≠ declarado o > límite | objeto borrado, fila `rejected` |
| `content_type_mismatch` | 422 | header o magic bytes ≠ MIME | ídem |
| `checksum_mismatch` | 422 | SHA-256 distinto | ídem |
| `asset_in_use` | 409 | DELETE con referencias | — |
| `logo_conflict` | 409 | dos logos activos en paralelo | — |
| `storage_error` | 502 | fallo de R2 (Head/Copy/Delete) | fila queda `pending` (reintentable) |

Regla: los `4xx` **no** filtran detalles de R2; el `502` devuelve un `errorId` opaco como `internalError()` (`api-utils.ts:30-34`) y el detalle queda en el log del servidor.

### 3.9 Contrato TypeScript (referencia para el implementador, no código productivo)

```ts
// src/lib/validations/media.ts  (propuesto)
type MediaKind = 'product_image' | 'store_logo' | 'site_asset'
type MediaStatus = 'pending' | 'active' | 'superseded' | 'rejected' | 'expired' | 'deleted'
type MediaMime = 'image/png' | 'image/jpeg' | 'image/webp'

interface PresignRequest {
  store_id?: string
  kind: MediaKind
  filename: string          // 1..255
  content_type: MediaMime
  size_bytes: number        // 1..max(kind)
  checksum_sha256?: string  // ^[0-9a-f]{64}$
  target?: { type: 'product' | 'store_settings' | 'site_content'; id?: string }
}

interface PresignResponse {
  asset_id: string
  upload: { url: string; method: 'PUT'; headers: Record<string, string>; expires_at: string }
  asset: { id: string; store_id: string; kind: MediaKind; status: 'pending'; max_size_bytes: number; expires_at: string }
}
```

### 3.10 Round-trip completo desde el cliente (pseudo-flujo)

```text
1. file = input.files[0]
2. sha  = hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))   // si D-3
3. r    = await fetch('/api/media/uploads', {method:'POST', body: JSON.stringify({kind, filename:file.name,
             content_type:file.type, size_bytes:file.size, checksum_sha256:sha})})
4. put  = await fetch(r.upload.url, {method:'PUT', headers:r.upload.headers, body:file})
         // 200 ok; 412 ⇒ seguir igual (reintento); 403 ⇒ abortar (URL vencida o headers distintos)
5. c    = await fetch(`/api/media/uploads/${r.asset_id}/complete`, {method:'POST',
             body: JSON.stringify({checksum_sha256: sha})})
6. usar c.asset.url en products.image / store_logo / site_content
```

Ningún paso requiere CORS de Vercel: sólo el bucket (DEP-3).

---

## 4. Esquema de keys, sanitización y colisiones

### 4.1 Formato

```text
staging/{store_id}/{asset_id}.{ext}                       # objeto temporal (privado o prefijo aislado)
stores/{store_id}/{kind}/{asset_id}.{ext}                 # objeto publicado (CDN, inmutable)
```

- `store_id` y `asset_id`: UUID v4 canónicos (36 chars, minúsculas, con guiones).
- `kind`: literal de la columna (`product_image`, `store_logo`, `site_asset`).
- `ext`: derivada del MIME validado, **nunca** del nombre original: `image/png→png`, `image/jpeg→jpg`, `image/webp→webp`.
- Ejemplo: `stores/8f1c9d2e-6a0b-4c1d-9e2f-1a2b3c4d5e6f/product_image/c1a7e0f2-8b3d-4e5f-9a1b-2c3d4e5f6a7b.jpg`

**Por qué la key no lleva fecha ni nombre:** una key inmutable por asset permite `Cache-Control: public, max-age=31536000, immutable`, elimina invalidación de CDN y elimina la colisión por construcción (§4.4). El límite de objetos por bucket es ilimitado (`docs/cloudflare/r2/platform/limits`), así que no se necesita sharding por fecha. Si una tienda superara ~100 000 objetos, se evalúa sharding (`stores/{store}/aa/{kind}/...`) como migración aparte — no hoy.

**Límites duros de R2 que la key respeta:** key ≤ 1024 bytes (`limits`), metadata ≤ 8192 bytes. La key propuesta mide ≤ 100 bytes (`stores/` 7 + UUID 36 + `/` + kind 10–13 + `/` + UUID 36 + `.png|.jpg|.webp` 4–5).

### 4.2 Por qué el nombre del cliente nunca entra en la key

La key se compone **sólo** de tres valores que genera o valida el servidor: UUID de tienda (de la sesión), `kind` (enum Zod) y UUID de asset (generado en el servidor). No hay concatenación de strings del cliente en ningún punto. Consecuencia: la superficie de path traversal, homoglyphs, unicode, `%2e%2e`, `..%2f`, doble URL-encode y namespaces de R2 es **vacía por construcción**, no “sanitizada”.

### 4.3 Sanitización de `filename` (sólo display y auditoría)

Se guarda en `media_assets.original_filename` y se usa en la UI (“logo-2026.png”), nunca para resolver el objeto.

```text
1. Normalizar Unicode NFKC.
2. Eliminar caracteres de control C0/C1 y zero-width (U+200B..U+200D, U+FEFF).
3. Reemplazar separadores de path y reservados de Windows:  /  \  :  *  ?  "  <  >  |  → "_"
4. Colapsar espacios repetidos; recortar espacios y puntos al inicio/fin.
5. Rechazar si queda vacío, "." o ".."  ⇒ usar "archivo".
6. Truncar a 120 code points (sin cortar surrogate pairs).
7. El contrato ya limita `filename` a 255 code points; si llega más o contiene NUL ⇒ `400 validation_error`.
```

`filename` **no** se usa para decidir el MIME ni la extensión: si el nombre dice `.png` y el `content_type` es `image/jpeg`, manda el MIME y los magic bytes. Se puede además advertir en la UI (`filename_ext_mismatch`), pero no bloquea.

### 4.4 Colisiones

| Riesgo | Mecanismo | Resultado |
|---|---|---|
| Dos assets con la misma key | `asset_id` UUID v4 + `UNIQUE (object_key)` en Postgres + `If-None-Match: *` en el PUT | Imposible en la práctica; si ocurre, R2 responde `412` y la fila no se activa |
| Sobrescritura accidental del mismo asset | Nunca se re-firma un `asset_id` ya confirmado (`409 asset_state_conflict`) | Un asset no cambia de contenido jamás |
| Reemplazo de logo | Nuevo `asset_id` ⇒ nueva key ⇒ nueva URL; el anterior pasa a `superseded` | Sin caché stale (H-7) |
| Carrera de dos confirmaciones del mismo asset | `UPDATE ... WHERE status='pending'` con conteo de filas afectadas | La segunda recibe `200` idempotente o `409` |

### 4.5 Path traversal — argumento explícito

- Entrada: el cliente **no** aporta ningún segmento de la key (§4.2).
- Salida: `object_key` y `staging_key` tienen `CHECK` con regex anclada + comparación de segmentos contra `store_id` y `kind` (§6.2), y ambos son `NOT NULL`.
- La URL pública se deriva de `R2_MEDIA_PUBLIC_BASE_URL + '/' + object_key`; `object_key` ya está restringido por `CHECK`.
- R2 normaliza? No se depende de ello: aunque R2 colapsara `..`, no hay `..` posible porque el patrón lo prohíbe y la API nunca lo genera.

### 4.6 Migración de keys legacy (insumo para `t_3ac07f3b`)

| Origen | Key actual | Cómo se atribuye a una tienda | Nota |
|---|---|---|---|
| `store-logos` | `{storeId}/{ts}-{base}.{ext}` (`upload-logo/route.ts:39-40`) | `folder[1]` = `store_id` | Migrable automáticamente |
| `site-assets` | `hero/{ts}-{rand}.{ext}` (`EditorProvider.tsx:461-463`) | **no tiene `store_id`**: sólo por la URL referenciada en `stores.config.site_content` | Objetos sin referencia son **no atribuibles** ⇒ decisión D-8 |
| `products.image` | mezcla de `/images/...`, Supabase, hosts externos | por fila de producto de la tienda | Requiere normalizar referencias (§6.5) |

El plan de migración (hermano `t_3ac07f3b`) debe producir un mapa `old_key → new_key` y mantener las URLs viejas sirviendo durante la ventana de convivencia.

---

## 5. Validaciones y seguridad

### 5.1 Autenticación y pertenencia a la tienda

- **Sesión obligatoria** en todos los endpoints de `/api/media` (`withAuth()`, `api-utils.ts:41-68`). Sin sesión ⇒ `401` antes de leer el body. La única excepción es `/api/cron/media-sweep`, que autentica con `CRON_SECRET` (§3.7).
- **Rol** por `kind` (§3.2), con `roleIn()` normalizado (`src/lib/constants/roles.ts:31-36`). Nunca se confía en `user_metadata`.
- **Pertenencia**: helper único `resolveStoreScope` (§3.2). Cubre el modelo de `profiles.store_id` **y** `user_stores` (H-5). Error de consulta ⇒ 503, no se asume.
- **Plataforma**: `developer`. `superadmin` no es alcanzable por el `CHECK` de `010:8`; si algún día se habilita, entra por el mismo helper.
- **Escritura de objetos y de filas**: siempre con `createAdminClient()` (service_role) desde la API, igual que `upload-logo` hoy. La service_role bypassa RLS a propósito: la autorización ya se hizo en la ruta y la fila queda auditada con `created_by`.

### 5.2 MIME permitido y verificación de contenido

| `kind` | `image/png` | `image/jpeg` | `image/webp` | `image/svg+xml` | `image/gif` | `image/avif` |
|---|---|---|---|---|---|---|
| `product_image` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ (D-6) |
| `store_logo` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `site_asset` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |

- **SVG prohibido**: es un documento ejecutable (XSS almacenado) — mismo criterio ya vigente en `logoUploadSchema` (`src/lib/validations/api.ts:295-297`).
- **GIF prohibido**: animación y tamaño desproporcionado para catálogo; no hay consumidor que lo necesite.
- **HEIC/PDF/Office prohibidos**: no son media pública.

**Magic bytes** (se leen con `Range: bytes=0-31`, paso 5 de §3.4):

| MIME | Firma |
|---|---|
| `image/png` | `89 50 4E 47 0D 0A 1A 0A` |
| `image/jpeg` | `FF D8 FF` |
| `image/webp` | `52 49 46 46` (offset 0) + `57 45 42 50` (offset 8) |

La lógica ya existe para PNG/WebP en `upload-logo/route.ts:7-18`; se extiende a JPEG. El MIME del `Content-Type` **nunca** se usa como prueba: se valida contra los bytes.

### 5.3 Tamaños

| `kind` | Máximo | Fundamento |
|---|---|---|
| `product_image` | **5 MiB** (5 242 880) | las fotos actuales pesan 550–700 KB (`next.config.ts:45-46`); 5 MiB deja margen para 2× de resolución sin alentar originales de cámara |
| `store_logo` | **2 MiB** | mismo límite que hoy (`logoUploadSchema`, `api.ts:298-300`) |
| `site_asset` | **5 MiB** | hero/CMS |
| global (CHECK) | 10 MiB | techo de la columna: ningún `kind` puede superarlo aunque cambie la tabla |

**Cómo se hace cumplir (⚠️ punto crítico):** R2 **no implementa POST Object**, así que no existe `content-length-range` y **un presigned PUT no puede limitar el tamaño en el bucket** (docs de R2: "POST (multipart form uploads via HTML forms) is not currently supported"; `files-sdk.dev` lo documenta explícitamente). Por eso:

1. `size_bytes` es **obligatorio y exacto**; la confirmación compara `HeadObject.ContentLength` contra `size_bytes` (paso 3).
2. Defensa en profundidad opcional: firmar `Content-Length` (D-2). El cliente no puede setearlo a mano (es header prohibido), pero el navegador lo calcula para un body `Blob`; si el archivo cambia de tamaño, la firma falla con `403`.
3. Si un objeto excede el límite, se **borra** y la fila queda `rejected`. El lifecycle `staging/ → 1 día` acota la ventana de abuso.

### 5.4 Checksum

- Formato: **SHA-256 hex-64 minúscula**. El navegador lo calcula con `crypto.subtle.digest` (sin dependencias).
- Opcional en el contrato, **recomendado**; obligatorio para `site_asset` si D-3 se aprueba así.
- Verificación: en `complete`, se descarga el objeto (≤ 5 MiB) y se compara. Costo acotado por el límite de tamaño.
- **No** se usa `x-amz-checksum-sha256`: la tabla de compatibilidad de R2 lista SHA-256 sólo como `COMPOSITE` y para `PutObject` sólo documenta `Content-MD5` como metadata de sistema. ⚠️ No verificado que R2 acepte/devuelva `x-amz-checksum-sha256` en un PUT simple; no se construye el contrato sobre eso.
- Alternativa si el costo de la descarga molesta (D-3): `Content-MD5` firmado en el PUT — R2 sí lo verifica como system metadata — pero exige una librería MD5 en el cliente (~5 KB).

### 5.5 TTL del presigned URL

| Parámetro | Valor | Justificación |
|---|---|---|
| `MEDIA_PRESIGN_TTL_SECONDS` | **300 s** (default), techo 900 s | R2 permite 1 s – 7 días (docs presigned URLs), pero para **subida** no se necesita más: 5 MiB a 1 Mbps ≈ 42 s; a 0,5 Mbps ≈ 84 s. 300 s da 3,5–7× de margen y acota la ventana de una URL filtrada. No cubre “el usuario piensa”: el presign se pide al seleccionar el archivo, inmediatamente antes del PUT. |
| `media_assets.expires_at` | **now() + 15 min** | 300 s de URL + 10 min de gracia para reintentar `complete` (el objeto ya está arriba; la URL ya no se usa). |

- La URL firmada es una **credencial bearer**: no se loguea, no se guarda en DB, no se manda a analítica (§3.1, regla 8).
- Reloj: la firma incluye `X-Amz-Date`; Vercel sincroniza NTP. En local, un reloj desfasado produce `403` — documentarlo en el runbook de dev.
- TTL corto + `If-None-Match: *` + rate limit hacen que una URL filtrada sólo sirva para escribir **un** objeto en **una** key.

### 5.6 Política de huérfanos (subida sin confirmación)

| Mecanismo | Qué cubre | Dónde vive |
|---|---|---|
| Fila `pending` con `expires_at` | trazabilidad: toda URL presignada tiene fila previa | `media_assets` |
| Lifecycle R2 `Prefix: staging/`, `Expiration.Days: 1` | borra objetos no confirmados aunque la app esté caída | Cloudflare (DEP-4) |
| Cron `/api/cron/media-sweep` | marca `expired` (>24 h) y reconcilia objetos sin fila; reporta si el lifecycle no está aplicado | API + `CRON_SECRET` |
| `Cache-Control: no-store` en staging (si D-1 elige prefijo) | evita cachear contenido sin validar | Cloudflare cache rule (DEP-4) |

Un asset `pending` **nunca** puede aparecer en el catálogo: la UI sólo recibe la URL después de `complete` (§3.4), y la URL final no existe hasta el `CopyObject`.

### 5.7 Reemplazo y borrado

**Reemplazo (logo, foto de producto, hero):**
1. Se sube y confirma un asset nuevo (nueva key, nueva URL).
2. La referencia del consumidor se actualiza al nuevo (`stores.config.store_logo`, `products.image`, `site_content...`).
3. `store_logo`: el `complete` marca el anterior como `superseded` en la misma transacción (paso 9 de §3.4). Para `product_image` y `site_asset` **no** hay cambio automático: el anterior queda `active` pero sin referencias, visible en el panel; el operador lo borra explícitamente (§3.6). Se eligió no degradar estados sin acción humana para no perder media que otro consumidor (una página cacheada, un export) todavía pueda estar usando.
4. El objeto anterior **se conserva** hasta que se borre y pasen los 30 días de purga; si el consumidor aún lo referencia (rollback, caché de HTML), sigue sirviendo.

**Assets `active` sin referencias:** no se borran ni se degradan automáticamente. El sweeper los **cuenta y reporta** (`unreferencedActive`) para que el operador decida; el costo de storage de un asset huérfano es despreciable frente al riesgo de borrar media en uso. Si el costo lo exige, D-5 puede convertirlo en purga automática con ventana larga.

**Borrado (`DELETE /api/media/assets/{id}`):**
- Soft delete inmediato; el objeto se conserva 30 días.
- Antes de marcar, se verifica uso con consultas acotadas a la tienda:
  1. `products` where `store_id=$1 and image=$url` (columnas explícitas, `limit 1`).
  2. `stores` where `id=$1 and config->>'store_logo' = $url`.
  3. `stores` where `id=$1 and jsonb_path_exists(config, '$.site_content.** ? (@ == $url)', jsonb_build_object('url',$url))`.
- Si **cualquier** consulta falla ⇒ `503`, no se marca nada (fail-closed).
- Si hay referencias ⇒ `409 asset_in_use` con la lista; el operador debe reemplazar la referencia primero.
- La purga física del sweeper repite la verificación de referencias antes de borrar; si hay referencias, **no borra** y deja el asset en `deleted` (reintenta en la siguiente corrida).

**Nunca:** borrar objetos de un asset `active` desde el request de DELETE; sobrescribir una key; “renombrar” un asset (siempre es un objeto nuevo).

### 5.8 Controles anti-abuso

| Control | Valor propuesto | Implementación |
|---|---|---|
| Presign por usuario | 30 / 10 min | limiter nuevo `media` en `src/lib/ratelimit.ts` (mismo patrón que `operational`, `ratelimit.ts:109-154`) |
| Presign por tienda | 120 / 10 min | ídem, clave compuesta `store:{id}` |
| `complete` por usuario | 120 / 10 min | ídem |
| Byte cap diario por tienda | 200 MiB / 24 h | `SELECT coalesce(sum(declared_size_bytes),0) FROM media_assets WHERE store_id=$1 AND created_at > now()-interval '1 day'` antes del INSERT; si Redis está caído, el limiter falla cerrado en production (`ratelimit.ts:88-104`) |
| Cuota por tienda | ver D-5 | `sum(size_bytes)` de activos |
| Log seguro | `{route, store_id, asset_id, kind, size_bytes, outcome, code, r2_request_id}` | **sin** URL ni checksum completo |

### 5.9 Fail-closed: lo que el implementador no debe hacer

1. No generar URLs sin fila `pending` en DB.
2. No confiar en el `Content-Type` declarado sin magic bytes.
3. No usar `upsert`, `CopyObject` sobre una key existente ni reutilizar `asset_id`.
4. No caer a Supabase Storage si falta configuración de R2: `503`.
5. No tomar `store_id` de la query/body para usuarios tenant sin verificar pertenencia.
6. No borrar objetos cuando falla la verificación de referencias.
7. No devolver la URL firmada en errores ni guardarla en `meta`.
8. No usar `select('*')` ni queries sin `limit` (§3.5, §5.7).

### 5.10 Frontera con SII / legal (explícita)

**R2 aloja únicamente media pública de branding y catálogo.** Nada de esto se mueve ni se replica:

| Dato | Dónde vive hoy | ¿Va a R2? | Por qué |
|---|---|---|---|
| XML/PDF de DTE, acuses | Supabase Storage `sii-xml-archive` + `legal_archive` (051) + S3 con Object Lock para retención | **NO** | integridad legal e inmutabilidad con retención |
| CAF, folios, certificados | DB cifrada / env (`sii_config`, `SII_CERT_*`) | **NO** | secretos y material criptográfico |
| Facturas de compra | Supabase Storage privado `invoice-files` (`044:18`) | **NO** | documento privado del tenant |
| Archivo legal (`legal/{store}/{yyyy}/{mm}/...`) | Supabase/S3 con Object Lock (`051`) | **NO** | retención legal de 6 años |
| Imágenes de producto, logos, assets de CMS | Supabase Storage (`store-logos`, `site-assets`) | **SÍ** | contenido público, reemplazable |

**R2 no soporta Object Lock**: la tabla de compatibilidad S3 de Cloudflare marca `❌ Object Locking` en `PutObject` y en `CreateBucket` (verificado en `docs/cloudflare/r2/api/s3/api`), y el informe de infra `t_f3c79142` concluye que la retención legal va en **AWS S3 Object Lock (COMPLIANCE)**, no en R2. Por lo tanto:

- El `CHECK` de `media_assets.kind` (§6.2) hace **estructuralmente imposible** registrar un asset de tipo legal: no existe `kind` para DTE/CAF/invoice.
- El token de R2 sólo tiene permiso sobre el bucket de media; no puede leer ni escribir en Supabase ni en S3.
- No hay sincronización ni copia R2 ↔ S3 en ninguna dirección.
- Si en el futuro se necesita archivar media “legal” (p. ej. el comprobante de una campaña), se archiva en S3 con Object Lock, **no** en R2; este diseño no lo prevé.

---

## 6. Modelo de datos propuesto

> **NO EJECUTAR.** DDL de referencia para la migración que redacte Infra (DEP-7). Sujeto a ADR-003 (un dueño por migración).

### 6.1 DDL propuesto

```sql
create table if not exists public.media_assets (
  id                  uuid primary key default gen_random_uuid(),
  store_id            uuid not null references public.stores(id) on delete restrict,
  kind                text not null,
  status              text not null default 'pending',

  object_key          text not null,                 -- stores/{store}/kind/{asset}.{ext}
  staging_key         text,                          -- staging/{store}/{asset}.{ext}
  original_filename   text not null,                 -- sólo display
  content_type        text not null,
  size_bytes          bigint,                        -- real, se escribe al confirmar
  declared_size_bytes bigint not null,
  checksum_sha256     text,
  checksum_verified   boolean not null default false,
  etag                text,
  error_code          text,

  created_by          uuid not null,                 -- auth.users.id, sin FK para no bloquear bajas de perfil
  created_at          timestamptz not null default now(),
  confirmed_at        timestamptz,
  expires_at          timestamptz not null,
  deleted_at          timestamptz,
  replaced_by         uuid references public.media_assets(id) on delete set null,
  meta                jsonb not null default '{}'::jsonb,

  constraint media_assets_kind_chk check (kind in ('product_image','store_logo','site_asset')),
  constraint media_assets_status_chk check (status in ('pending','active','superseded','rejected','expired','deleted')),
  constraint media_assets_mime_chk check (content_type in ('image/png','image/jpeg','image/webp')),
  constraint media_assets_declared_size_chk check (declared_size_bytes between 1 and 10485760),
  constraint media_assets_size_chk check (size_bytes is null or size_bytes between 1 and 10485760),
  -- el techo global es 10 MiB; este CHECK fija el límite real por kind (§5.3)
  constraint media_assets_kind_size_chk check (
    declared_size_bytes <= case kind
      when 'store_logo'    then 2097152   -- 2 MiB
      when 'product_image' then 5242880   -- 5 MiB
      when 'site_asset'    then 5242880   -- 5 MiB
    end
  ),
  constraint media_assets_sha_chk check (checksum_sha256 is null or checksum_sha256 ~ '^[0-9a-f]{64}$'),

  -- la key es stores/{store_id}/{kind}/{uuid}.{ext}: segmentos exactos, sin bytes del cliente
  constraint media_assets_object_key_chk check (
    split_part(object_key, '/', 1) = 'stores'
    and split_part(object_key, '/', 2) = store_id::text
    and split_part(object_key, '/', 3) = kind
    and split_part(object_key, '/', 4) ~
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
  ),
  constraint media_assets_staging_key_chk check (
    staging_key is null or (
      split_part(staging_key, '/', 1) = 'staging'
      and split_part(staging_key, '/', 2) = store_id::text
      and split_part(staging_key, '/', 3) ~
          '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
    )
  ),

  -- ciclo de vida coherente: no se puede nacer activo
  constraint media_assets_lifecycle_chk check (
    (status = 'pending'  and confirmed_at is null and size_bytes is null)
    or (status = 'active' and confirmed_at is not null and size_bytes is not null
        and size_bytes = declared_size_bytes)
    or (status in ('superseded','rejected','expired','deleted'))
  )
);
```

### 6.2 Restricciones e invariantes

| Invariante | Mecanismo |
|---|---|
| Key final única y con formato exacto | índice único `media_assets_object_key_uidx` + `media_assets_object_key_chk` |
| Un solo objeto en staging por asset | `create unique index ... on media_assets(staging_key) where staging_key is not null` |
| Un solo logo activo por tienda | `create unique index ... on media_assets(store_id) where kind='store_logo' and status='active'` |
| Tamaño por kind, no sólo global | `media_assets_kind_size_chk` (2 MiB logo / 5 MiB producto y CMS) |
| Ningún asset legal en R2 | `kind_chk` (§5.10) |
| No nacer activo | `lifecycle_chk` |
| Borrado de tienda no silencioso | `on delete restrict` (H-8): el RPC `delete_store` (031) fallará hasta que exista el paso de purga (DEP-8) |
| Trazabilidad | `created_by` obligatorio; `created_at`, `confirmed_at`, `deleted_at` |

### 6.3 Índices

```sql
create unique index media_assets_object_key_uidx on public.media_assets (object_key);
create unique index media_assets_staging_key_uidx on public.media_assets (staging_key)
  where staging_key is not null;
create unique index media_assets_logo_active_uidx on public.media_assets (store_id)
  where kind = 'store_logo' and status = 'active';

create index media_assets_store_kind_idx on public.media_assets (store_id, kind, status, created_at desc);
create index media_assets_store_cursor_idx on public.media_assets (store_id, created_at desc, id desc);
create index media_assets_pending_idx on public.media_assets (expires_at) where status = 'pending';
create index media_assets_checksum_idx on public.media_assets (store_id, checksum_sha256)
  where checksum_sha256 is not null;
```

Todos los listados usan `store_id` como primera columna; el cursor keyset `(created_at desc, id desc)` evita `OFFSET`.

### 6.4 RLS

```sql
alter table public.media_assets enable row level security;
alter table public.media_assets force row level security;
revoke all on public.media_assets from anon, authenticated;
grant select on public.media_assets to authenticated;
grant all on public.media_assets to service_role;   -- escritura de la API (bypassa RLS por atributo del rol)

create policy media_assets_select_tenant on public.media_assets
  for select to authenticated
  using (public.is_platform_role() or store_id = public.get_store_id());
-- Sin policies de INSERT/UPDATE/DELETE: la escritura es sólo service_role (createAdminClient).
```

- `get_store_id()` (025/038) devuelve `NULL` sin tienda ⇒ la comparación es `NULL` ⇒ **false** ⇒ fail-closed.
- `force row level security` se aplica al dueño de la tabla; `service_role` en Supabase tiene `BYPASSRLS`, por eso las escrituras funcionan — intencional y auditado por `created_by`.
- Lectura pública de las imágenes **no** pasa por esta tabla: la hace el CDN con las URLs (bucket público). La tabla es sólo control administrativo.

### 6.5 Cómo referencian productos / logos / CMS

**Fase 1 (v1, sin migrar consumidores):** los consumidores siguen guardando el **string** de la URL. Cambia la validación en el write:

| Consumidor | Write | Regla nueva |
|---|---|---|
| `products.image` | `POST/PATCH /api/products` | aceptar sólo: (a) `R2_MEDIA_PUBLIC_BASE_URL/stores/{store_id}/...` con fila `active` de la tienda; (b) paths legacy `/images/...` mientras dure la migración; (c) URLs de Supabase Storage (`*.supabase.co/storage/v1/object/public/...`); (d) hosts externos explícitos ya listados en `next.config.ts:60-74`; (e) `''`. Cualquier otro host ⇒ `400 invalid_image_url` |
| `stores.config.store_logo` | Server Action `updateStoreSettingsAction` | ídem (a)/(b)/(c) durante la transición; además arreglar H-6 (merge, no reemplazo) |
| `stores.config.site_content` | hoy el **navegador** (`EditorProvider.tsx:410-432`) | mover el write a `PATCH /api/settings/site-content` para poder validar (DEP-9); hasta entonces, la validación de CMS queda **no verificada** |

Helper propuesto: `isStoreMediaUrl(storeId, url)` en `src/lib/media/urls.ts` (dentro de `src/lib/**`, permitido) y `assertOwnedMedia(storeId, url)` que consulta `media_assets` por `object_key` derivado de la URL.

**Fase 2 (post-migración, decisión D-9):** agregar FK real:

```sql
alter table public.products
  add column image_asset_id uuid references public.media_assets(id) on delete restrict;
-- el PATCH acepta image_asset_id y deriva `image`; `image` se mantiene por compatibilidad de lectura.
```

Esto requiere actualizar `docs/arquitectura/CONTRATO-PRODUCTS.md` (DEP-10) y coordinarlo con las lecturas (catálogo, POS, bot). No se implementa en este spike.

**Catálogo maestro:** fuera de v1. `master_catalog_products` es global (sin `store_id`); meterlo en `media_assets` con `store_id NOT NULL` rompería el modelo. Queda como decisión D-8.

### 6.6 Número de migración y rollback

- Número: **053** o el siguiente libre al momento de implementar. La pila local termina en `051_legal_archive.sql`; `052` está tomada por la rama `infra/t_1d2fcde7`. Verificar antes de crear el archivo (ADR-003).
- Rollback (`supabase/rollbacks/053_media_assets.down.sql`): `drop table if exists public.media_assets;` — sin dependencias inversas en fase 1. **Antes** de aplicarlo en producción hay que vaciar los objetos de R2 con el sweeper, o quedarán huérfanos sin fila que los explique.
- Lab: el patrón del repo es `supabase/verify/<NNN>/run_local.mjs` contra Postgres real (ver `supabase/verify/051/`). Casos mínimos: CHECKs de key, lifecycle_chk, índice único de logo, RLS con dos tiendas y `service_role`.

---

## 7. Riesgos priorizados

| # | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| **R-1** | **Costo por upload gigante**: sin POST policy, un usuario autenticado puede subir hasta 5 GiB con un presign de 5 MiB declarados | media | alto (costo/límite) | confirmación compara tamaño real y borra; lifecycle 1 día; rate limit + byte cap diario; D-2 (firmar `Content-Length`) lo cierra del todo |
| **R-2** | **Contenido no validado servido desde el CDN** (HTML/SVG/polyglot) en un bucket público | media | alto (XSS/phishing en `assets.yahpos.cl`) | staging separado con lifecycle; MIME + magic bytes; `X-Content-Type-Options: nosniff` y `Content-Disposition` en el host de staging (DEP-4); nunca servir `staging/*` con cache |
| **R-3** | **Cruce de tiendas**: un usuario confirma un asset de otra tienda | baja | alto (fuga) | `WHERE id AND store_id` en toda query; `store_id` de la sesión, no del body; test negativo obligatorio (§9.2) |
| **R-4** | **Huérfanos y drift DB↔R2** (subida sin confirmar, copy ok + update fallido) | alta | medio (costo, desorden) | lifecycle + sweeper + reconciliación por listado; `pending` es visible y auditable |
| **R-5** | **Borrado de tienda deja objetos** (RPC 031 no conoce R2) | media | medio (costo/datos) | `on delete restrict` (falla ruidosamente) + purga explícita antes del RPC (DEP-8) |
| **R-6** | **`config: settings` borra `site_content`** al guardar branding (H-6) | alta (bug existente) | medio (assets huérfanos + CMS vacío) | arreglar el Server Action (merge) antes de migrar CMS; no es de esta tarea pero bloquea la fase 2 |
| **R-7** | **CSP / next.config sin el host nuevo** ⇒ imágenes rotas y PUT bloqueado | alta si no se hace | alto (feature inutilizable) | DEP-1 y DEP-2 como checklist de go-live |
| **R-8** | **Caché stale** al reemplazar un asset | baja | bajo | keys inmutables por UUID (H-7); nunca sobrescribir |
| **R-9** | **Fuga de credenciales R2** (token con delete) | baja | alto | token mínimo (`Object Read & Write` sólo del bucket), rotación por entorno, secreto en env, nunca en el cliente |
| **R-10** | **Migración de `site-assets` sin `store_id`** deja objetos no atribuibles | alta | medio | ventana de convivencia + decisión D-8 (adoptar huérfanos a una tienda o descartarlos) |
| **R-11** | **Rate limiting ausente en dev sin Redis** permite bucles de presign | media | bajo | el limiter ya falla cerrado en production (`ratelimit.ts:88-104`); en dev, cap por proceso |
| **R-12** | **Reloj desfasado** invalida la firma (`403` en todos los PUT) | baja | medio | NTP en Vercel; runbook de dev; log del `403` con `r2_request_id` |

---

## 8. Decisiones abiertas (con recomendación y dueño)

> Cada decisión tiene **una** recomendación por defecto para que el implementador no bloquee. Cambiarla requiere que el dueño indicado la firme en el Kanban o en un ADR.

### D-1 · Topología de staging: ¿bucket privado o prefijo en el bucket público?

- **Opciones:** (a) bucket privado `yahpos-media-staging` + `CopyObject` al bucket público; (b) prefijo `staging/` en el bucket público + reglas de caché/headers.
- **Recomendación: (a) bucket privado**, porque elimina por completo la exposición de contenido no validado (R-2) y no depende de que las reglas de Cloudflare estén bien puestas para siempre. El contrato ya soporta ambas vía `R2_STAGING_BUCKET`.
- **Riesgo de (a):** ⚠️ no verificado que R2 permita `CopyObject` entre buckets del mismo account con `x-amz-copy-source: /bucket/key`; la doc muestra la sintaxis `--copy-source /bucket/path` pero no afirma explícitamente el caso cross-bucket. **Plan:** probar en staging antes de implementar; si no se soporta, fallback (b) o copia vía `GetObject`+`PutObject` (≤5 MiB, aceptable).
- **Dueño:** Infra (`t_7db3daf4`) + aprobación del dueño del producto.

### D-2 · ¿Firmar `Content-Length` para acotar el tamaño en el PUT?

- **Opciones:** (a) no firmar; el tamaño se valida recién en `complete`; (b) firmar `Content-Length` (header incluido en `SignedHeaders`).
- **Recomendación: (b)**, con prueba en staging de los 4 navegadores objetivo. Es la única forma de que R2 rechace el objeto antes de almacenarlo (R-1). El cliente no puede setear el header (es prohibido), pero el navegador lo calcula para bodies `Blob`; R2 exige `Content-Length` de todos modos (`411 MissingContentLength` en su tabla de errores). Usar siempre `File`/`Blob`, nunca `ReadableStream`.
- **Cómo se cierra:** matriz Chrome/Edge/Safari/iOS Safari/Firefox contra un bucket de staging. Si un navegador omite el header ⇒ (a) + byte cap diario.
- **Dueño:** Backend; valida Infra en el bucket de staging.

### D-3 · ¿Checksum obligatorio? ¿SHA-256 o MD5?

- **Opciones:** (a) opcional SHA-256 verificado por el servidor; (b) obligatorio SHA-256; (c) `Content-MD5` firmado (verificación nativa de R2, requiere librería MD5 en cliente).
- **Recomendación: (a)** en v1: SHA-256 opcional, verificado por el servidor descargando el objeto (≤5 MiB). Sin dependencias nuevas en el cliente (`crypto.subtle`). Elevar a obligatorio para `site_asset`/`store_logo` si el monitoreo muestra corrupción. No usar `x-amz-checksum-sha256` (⚠️ soporte no verificado en PutObject de R2).
- **Dueño:** Backend.

### D-4 · ¿Quién puede subir `site_asset`?

- **Opciones:** (a) sólo plataforma (`developer`), igual que la policy vigente de `site-assets` (`044:60-64`); (b) tenants con `MANAGEMENT_ROLES`.
- **Recomendación: (a) en v1** para no ampliar permisos sin aprobación explícita (fail-closed). Consecuencia: el editor de sitio sigue sin funcionar para tenants, exactamente como hoy (H-3) — no es una regresión. Si el producto quiere que el tenant edite su portada, se aprueba (b) y se documenta el cambio de modelo de permisos.
- **Dueño:** dueño del producto (decisión de permisos) + Infra (policies).

### D-5 · ¿Cuota por tienda / tier?

- **Opciones:** (a) sin cuota, sólo monitoreo; (b) cap duro por tier (p. ej. 1 GB); (c) cap blando con aviso.
- **Recomendación: (c)**: sin bloqueo en v1, alerta cuando `sum(size_bytes)` de activos supere 1 GB por tienda, y cifras por tier cuando `t_3ac07f3b` entregue el modelo de costos. El byte cap diario de §5.8 ya evita el abuso agudo.
- **Dueño:** dueño del producto; números finales de `t_3ac07f3b`.

### D-6 · ¿AVIF y GIF?

- **Opciones:** (a) sólo PNG/JPEG/WebP; (b) sumar AVIF; (c) GIF también.
- **Recomendación: (a) en v1.** AVIF exige verificar decodificación en todos los consumidores (Next/Image, POS, bot) y no hay hoy ningún asset en ese formato. GIF queda prohibido permanentemente (animación, tamaño, no hay caso de uso).
- **Dueño:** Frontend (consumidores) + Backend.

### D-7 · ¿Deduplicación por contenido?

- **Opciones:** (a) sin dedupe (una key por subida); (b) content-addressed (`sha256` como key) con refcount.
- **Recomendación: (a)**. A 174 MB y <100 k objetos, el ahorro no paga la complejidad (refcount, borrado, privacidad entre tiendas). Revisar si el inventario de `t_3ac07f3b` muestra >30 % de duplicados.
- **Dueño:** Backend + Infra (costos).

### D-8 · ¿Qué hacemos con `site-assets` legacy sin `store_id` y con el catálogo maestro?

- **Opciones:** (a) atribuir los objetos huérfanos a la tienda que los referencia en `site_content`; los no referenciados se descartan tras 90 días; (b) mantener `site-assets` en Supabase para siempre; (c) mover todo a una tienda “plataforma”.
- **Recomendación: (a)** para el CMS; **catálogo maestro fuera de v1** (es global, 40 k SKU, y tiene su propio pipeline de imágenes self-hosted, `024:15`). Cualquier solución que meta assets globales en `media_assets` exige cambiar el modelo (`store_id NULL` + `scope`), lo que no se justifica hoy.
- **Dueño:** Infra (`t_3ac07f3b` es quien migra) + dueño del producto.

### D-9 · ¿Fase 2 con FK `products.image_asset_id`?

- **Opciones:** (a) quedarse en TEXT para siempre; (b) FK con `on delete restrict` y URL derivada.
- **Recomendación: (b) después** de la migración y de arreglar H-6. Mientras tanto, la API valida el host/owner en el write (§6.5) para no perder la garantía.
- **Dueño:** Infra (dueño del esquema) + actualización de `CONTRATO-PRODUCTS.md`.

---

## 9. Checklist de implementación y plan de pruebas

### 9.1 Definition of done (para el dev que implemente)

- [ ] `src/lib/validations/media.ts`: schemas Zod `.strict()` de §3.3/§3.4/§3.5 + matriz MIME por kind.
- [ ] `src/lib/media/keys.ts`: `buildObjectKey`, `buildStagingKey`, `extFromMime`, `sanitizeFilename` (§4).
- [ ] `src/lib/media/r2.ts`: cliente S3 (endpoint `https://<account>.r2.cloudflarestorage.com`, `region: 'auto'`), `presignPut`, `head`, `getRange`, `copyToFinal`, `deleteObject`. El presign debe fijar en `SignedHeaders` `content-type` e `if-none-match` (y `content-length` si D-2) usando las opciones del presigner (`signableHeaders`/`unhoistableHeaders`) y devolver esos mismos headers al cliente.
- [ ] `src/lib/media/limits.ts`: límites por kind y `resolveStoreScope`.
- [ ] `src/lib/media/urls.ts`: `buildPublicUrl`, `objectKeyFromUrl`, `isStoreMediaUrl`.
- [ ] `src/app/api/media/uploads/route.ts` (§3.3).
- [ ] `src/app/api/media/uploads/[asset_id]/complete/route.ts` (§3.4).
- [ ] `src/app/api/media/assets/route.ts` (§3.5).
- [ ] `src/app/api/media/assets/[asset_id]/route.ts` (DELETE, §3.6).
- [ ] `src/app/api/cron/media-sweep/route.ts` (§3.7, copiar patrón de `consent/purge`).
- [ ] `src/lib/ratelimit.ts`: limiter `media` (§5.8).
- [ ] `src/lib/env.ts`: 5 variables obligatorias + 2 opcionales (§3.1.1) **y** su espejo en `scripts/lib/env-schema.mjs`.
- [ ] Migración + rollback + lab Postgres (DEP-7).
- [ ] Endurecer `productSchema.image` y el Server Action de branding (§6.5).
- [ ] DEP-1, DEP-2, DEP-3, DEP-4 aplicadas en staging y verificadas.
- [ ] Logs sin URL firmada; alertas de `storage_error`.

### 9.2 Casos de prueba (positivos y **negativos**)

| # | Caso | Esperado |
|---|---|---|
| 1 | Sin sesión, `POST /api/media/uploads` | `401 unauthorized`, sin crear fila |
| 2 | Rol `cashier`, `kind=product_image` | `403 forbidden_role` |
| 3 | Usuario de tienda A, body `store_id` de tienda B | `403 store_mismatch` |
| 4 | Usuario de tienda A, `complete` de un asset de tienda B | `404 asset_not_found` (no filtra) |
| 5 | `content_type: image/svg+xml` | `415 unsupported_media_type` |
| 6 | `size_bytes: 6 MiB` en `product_image` | `413 payload_too_large` |
| 7 | `size_bytes: 1.5` o negativo | `400 validation_error` |
| 8 | `filename: "../../etc/passwd"` | `201`; `original_filename` saneado; key sin rastro del nombre |
| 9 | PUT con header `Content-Type` distinto al firmado | `403` de R2; `complete` no se intenta |
| 10 | PUT de 6 MiB declarando 5 MiB (sin D-2) | PUT ok; `complete` ⇒ `422 upload_size_mismatch` y objeto borrado |
| 11 | PUT de bytes HTML con `Content-Type: image/png` | `complete` ⇒ `422 content_type_mismatch` |
| 12 | `complete` sin objeto en staging | `409 upload_not_found` |
| 13 | `complete` después de `expires_at` | `409 asset_state_conflict` |
| 14 | `complete` repetido tras `active` | `200` idempotente, sin segundo `CopyObject` |
| 15 | Checksum declarado distinto al del archivo | `422 checksum_mismatch`, fila `rejected` |
| 16 | Dos `complete` concurrentes del mismo asset | 1 activa + 1 `200` idempotente |
| 17 | Dos logos activos en paralelo | 1 gana; el otro `409 logo_conflict` |
| 18 | `DELETE` de asset referenciado por `products.image` | `409 asset_in_use` con `references` |
| 19 | `DELETE` de asset no referenciado | `200`; fila `deleted`; objeto sigue hasta 30 días |
| 20 | Sweep con `pending` de hace 25 h | fila `expired`; objeto borrado/reportado |
| 21 | `/api/cron/media-sweep` sin `CRON_SECRET` configurado | `503` fail-closed |
| 22 | `/api/cron/media-sweep` con bearer incorrecto | `401` |
| 23 | RLS: usuario de tienda A lee `GET /api/media/assets` | sólo filas de A |
| 24 | `service_role` intenta leer sin filtro (test de laboratorio) | permitido por diseño (BYPASSRLS) — documentar |
| 25 | `GET /api/media/assets?limit=1000` | `400`; máximo 100 |
| 26 | Falta `R2_MEDIA_BUCKET` | `503 media_not_configured`, sin fila |

### 9.3 Pruebas de mecanismos R2 ⚠️ (obligatorias antes de codificar)

| # | Qué probar | Cómo se cierra |
|---|---|---|
| T-1 | `Content-Length` firmado en presigned PUT | 4 navegadores + `curl`; ver D-2 |
| T-2 | `CopyObject` cross-bucket (staging privado → público) | `aws s3api copy-object --copy-source /staging/key`; ver D-1 |
| T-3 | `If-None-Match: *` en presigned PUT | repetir PUT ⇒ `412`; CORS con `if-none-match` en `AllowedHeaders` |
| T-4 | `HeadObject` devuelve `ContentType` y `ContentLength` correctos tras PUT presignado | `curl -I` |
| T-5 | `GetObject Range: bytes=0-31` en R2 | `curl -r 0-31` |
| T-6 | Lifecycle `Prefix: staging/` borra a 1 día | objeto de prueba + esperar o simular |
| T-7 | ETag de PUT simple (¿MD5?) | ⚠️ no se usa en el contrato; sólo informativo |

### 9.4 Gates del repo aplicables

Este entregable es **sólo documentación**: no toca `src/**`, migraciones ni configuración, por lo que `npm run lint`, `npx tsc --noEmit` y `npm test` no cambian por su causa y no se usan como evidencia de este documento. El estado del árbol compartido no se modifica; los gates reales se reportan en el cierre de la tarea (§Kanban `t_1bb98457`).

---

## 10. Qué NO hace este diseño

- No crea buckets, tokens, dominios ni reglas de Cloudflare (eso es `t_7db3daf4`).
- No mueve ni migra los ~174 MB (eso es `t_3ac07f3b`).
- No crea la migración `media_assets` ni toca migraciones existentes (DEP-7, ADR-003).
- No modifica `src/proxy.ts`, `next.config.ts`, `package.json` ni `src/lib/sii/**`.
- No cambia el flujo de SII: DTE/CAF/XML/PDF siguen exactamente donde están (§5.10).
- No implementa transformación de imágenes (resize/optimize): se sube el original validado y Next/Image optimiza en lectura. Un pipeline de variantes (thumbnails) es otro spike.
- No define la UI del panel de media; sólo su contrato.
- No autoriza tocar producción: cualquier implementación requiere aprobación del dueño y las DEP aplicadas.

---

## Evidencia

**Verificado contra el código (leído en `a919f63`):**

- Inventario de buckets y escritores: `supabase/migrations/044_storage_buckets_and_policies.sql:14-27`, `:60-76`, `:125-133`.
- Escritores: `src/app/api/settings/upload-logo/route.ts:7-18,39-60`; `src/providers/EditorProvider.tsx:410-432,460-477`; `src/app/api/admin/inventory/adjustments/upload/route.ts:33-55`; `src/app/developer/actions.ts:104-123`.
- Consumidores: `src/app/api/products/route.ts:92,684`; `src/lib/validations/products.ts:12`; `src/providers/SaaSProvider.tsx:104`; `src/providers/EditorProvider.tsx:41-70`.
- Auth y roles: `src/lib/api-utils.ts:10,41-68`; `src/lib/constants/roles.ts:31-36`; `supabase/migrations/010_roles.sql:8`; `supabase/migrations/038_multi_tenant_hardening.sql:11-22`.
- Rate limit y cron: `src/lib/ratelimit.ts:109-154`; `src/app/api/consent/purge/route.ts:23-56`.
- Frontend/plataforma: `src/proxy.ts:18-36`; `next.config.ts:43-75`.
- Borrado de tienda: `supabase/migrations/031_store_delete_and_demo.sql:34-127`.
- Catálogo maestro: `supabase/migrations/024_master_catalog.sql:8-41`.

**Verificado contra documentación de Cloudflare (2026-12-01):**

- Presigned URLs: métodos soportados (GET/PUT/HEAD/DELETE), expiración 1 s–7 días, firma de `Content-Type` ⇒ `403 SignatureDoesNotMatch` si difiere — `developers.cloudflare.com/r2/api/s3/presigned-urls/`.
- `POST` (multipart form / `content-length-range`) **no soportado** — `developers.cloudflare.com/r2/llms-full.txt` ("`POST` (multipart form uploads via HTML forms) is not currently supported").
- Límites: key ≤ 1024 bytes, metadata ≤ 8192 bytes, single PUT ≤ 5 GiB, objetos ilimitados — `developers.cloudflare.com/r2/platform/limits/`.
- CORS: `AllowedOrigins/Methods/Headers/ExposeHeaders/MaxAgeSeconds`; obligatorio para presigned desde navegador — `developers.cloudflare.com/r2/buckets/cors/`.
- `PutObject`: soporta `Content-MD5` y operaciones condicionales (`If-None-Match`), y **no** soporta Object Lock; en la tabla de compatibilidad **no documenta** `x-amz-checksum-*` para `PutObject` (sólo `Content-MD5` como metadata de sistema) y SHA-256 aparece únicamente como `COMPOSITE` — `developers.cloudflare.com/r2/api/s3/api/`.
- Lifecycle por prefijo con `Expiration.Days` y `AbortIncompleteMultipartUpload` — `developers.cloudflare.com/r2/buckets/object-lifecycles/`.
- `r2.dev` no es para producción (rate limit); custom domain recomendado — `developers.cloudflare.com/r2/platform/limits/`.

**No verificado (⚠️, requiere staging):**

- `Content-Length` firmado en un presigned PUT de R2 y su comportamiento en Safari/iOS (T-1).
- `CopyObject` cross-bucket en R2 (T-2).
- Que R2 acepte/devuelva `x-amz-checksum-sha256` en un PUT simple (por eso el contrato no depende de eso).
- Que el ETag de un PUT simple sea el MD5 del objeto (T-7).
- Que el preflight CORS de R2 acepte `If-None-Match` sólo agregándolo a `AllowedHeaders` (T-3) — se asume por la spec CORS, no medido.
