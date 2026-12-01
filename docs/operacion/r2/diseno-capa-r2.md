# Diseño de la capa Cloudflare R2 para media pública de YAHPOS

**Tarjeta:** `t_7db3daf4` · **Perfil:** infra · **Fecha:** 2026-12-01
**Estado:** propuesta de diseño. **No se creó ningún bucket, token, registro DNS ni regla de caché.** Solo se ejecutaron lecturas (`nslookup`, `vercel dns ls`, lectura de repo) y ninguna llamada de escritura a Cloudflare.
**Alcance:** media pública (catálogo, logos, CMS) y un bucket privado para archivos de trabajo sin retención legal. SII/DTE/CAF y documentos con retención legal quedan **fuera** (ver §6).

**Verificado en solo-lectura para este documento**

- `nslookup -type=NS yahpos.cl` → `ns1.vercel-dns.com`, `ns2.vercel-dns.com` (la zona **no** está en Cloudflare hoy).
- `vercel dns ls yahpos.cl` → CAA `pki.goog`, `sectigo.com`, `letsencrypt.org`; ALIAS del apex y `*` → `c1c76342f148882c.vercel-dns-017.com`.
- `src/proxy.ts:88-104` → admin, POS y shop **no** son subdominios separados: son rutas (`/admin`, `/pos`, `/vender`, `/`) sobre `<tienda>.yahpos.cl`; el dominio raíz bloquea esas rutas.
- `src/proxy.ts:18-36` → la CSP se emite por request y hoy no permite el host de media ni el endpoint S3 de R2.
- `next.config.ts` → `images.remotePatterns` no incluye el host de media.
- `next.config.ts` (reglas PWA) → `static-image-assets` cachea imágenes por extensión, incluidas las de otro origen, hasta 30 días (`maxAgeSeconds: 2592000`).

> **Regla de oro:** este documento se puede ejecutar de arriba a abajo, pero **cada fase tiene su propio rollback** y las fases 0, 1 y 7 requieren autorización del dueño (DNS, CSP en `proxy.ts`, variables de producción).

---

## 0. Resumen para decidir

| # | Decisión propuesta | Por qué |
|---|---|---|
| D-01 | **Dos buckets por entorno**: `yahpos-media-{env}` (público) y `yahpos-private-{env}` (privado). No un bucket único con prefijos. | El acceso público en R2 es **por bucket**, no por prefijo; un prefijo “privado” dentro de un bucket público es legible por cualquiera que adivine la key. Además, tokens, CORS, caché y lifecycle se configuran por bucket.[2][3] |
| D-02 | Host público **`media.yahpos.cl`** conectado como *custom domain* del bucket público. `r2.dev` **desactivado** en producción. | El custom domain habilita caché, WAF, reglas y TLS; `r2.dev` está limitado por rate limit y pensado para pruebas.[2][4] |
| D-03 | **Migrar la zona `yahpos.cl` a Cloudflare DNS** (full setup, registros de la app en *DNS only*). | R2 exige que el hostname sea una zona de la **misma cuenta** Cloudflare.[2] Las alternativas sin migrar la zona son Enterprise (subdomain setup) o Business/Enterprise (CNAME partial setup).[23][24][25] |
| D-04 | CORS de producción: `https://*.yahpos.cl` + apex y `app.yahpos.cl` explícitos; **nunca** `*`, `http://` ni `*.vercel.app`. | Un solo `*` cubre todos los subdominios presentes y futuros (admin/POS/shop), pero no el apex.[1] |
| D-05 | **Keys inmutables versionadas** (`…/{uuid}.webp`) y TTL largo; purga solo para nombres fijos. | Evita cache stale en CDN **y** en la cache del service worker (30 días), que una purga de Cloudflare no toca.[9][22] |
| D-06 | Tokens R2 **Account-owned**, uno por entorno y bucket, permiso `Object Read & Write`; token admin solo *break-glass* humano. | Mínimo privilegio y radio de daño acotado; el token admin puede crear/borrar buckets y editar configuración.[3] |
| D-07 | SII/DTE/CAF, certificados, facturas de proveedor y cualquier documento con retención legal **no se replican en R2**. | R2 no tiene Object Lock por objeto ni versionado; las reglas de bucket lock son removibles por un administrador.[10][14] |

**Costo operativo del cambio:** el almacenamiento de 174 MB entra en el free tier de R2 (10 GB-mes) y el egress es gratis; el costo real es la migración de DNS y el trabajo de integración, no la factura de R2.[6] El tamaño de 174 MB es el dato de la tarjeta; el inventario exacto y el modelo de costos los produce `t_3ac07f3b`.

---

## 1. Topología de buckets

### 1.1 Buckets propuestos

| Bucket | Entorno | Acceso público | Custom domain | Token de runtime | Contenido |
|---|---|---|---|---|---|
| `yahpos-media-prod` | Producción | Sí (solo lectura) | `media.yahpos.cl` | `r2-media-prod-rw` | Fotos de producto, logos, banners, imágenes de CMS **publicadas** |
| `yahpos-private-prod` | Producción | No | Ninguno | `r2-private-prod-rw` | Archivos de trabajo sin retención legal (imports, exports regenerables, previsualizaciones) |
| `yahpos-media-staging` | Staging | Sí (solo lectura) | `media-staging.yahpos.cl` | `r2-media-staging-rw` | Copia de staging; datos de prueba |
| `yahpos-private-staging` | Staging | No | Ninguno | `r2-private-staging-rw` | Archivos de trabajo de staging |
| `yahpos-media-dev` | Desarrollo | Opcional | Ninguno (Miniflare local) | `r2-media-dev-rw` | Assets de desarrollo; nunca datos reales |
| `yahpos-private-dev` | Desarrollo | No | Ninguno | `r2-private-dev-rw` | Opcional; se puede omitir y usar el de staging |

**Nombres:** R2 exige 3–63 caracteres, solo minúsculas, números y guiones, sin guion al inicio/fin, y únicos dentro de la cuenta.[15][30] Los nombres propuestos cumplen.

**¿Por qué no un bucket único con prefijos?**

1. **El acceso público es bucket-level.** Al conectar un custom domain, *todas* las keys del bucket quedan servidas por ese host; no existe una ACL por prefijo. Un prefijo `private/` dentro del bucket público sería público de facto.[2]
2. **Tokens por bucket.** Un token `Object Read & Write` se puede acotar a un bucket; separar buckets permite que el token de media **no pueda** escribir en el privado.[3]
3. **Políticas distintas.** El bucket público necesita CORS amplio, caché larga y lifecycle de basura; el privado necesita CORS vacío, `no-store` y retención corta.
4. **Radio de daño.** Un bug de upload o una key mal sanitizada no puede exponer ni borrar archivos del otro dominio de datos.

**Costo:** los primeros 100.000 buckets de la cuenta están incluidos; seis buckets no tienen costo adicional.[4][6]

### 1.2 Esquema de keys

Convención (alineada con el diseño de presigned uploads de `t_1bb98457`):

```
stores/{store_id}/{asset_type}/{uuid}.{ext}
```

| `asset_type` | Bucket | Ejemplo | Notas |
|---|---|---|---|
| `products` | media | `stores/8f3…/products/0192f3a1-….webp` | Una imagen por producto; variantes con sufijo `@2x` si se generan |
| `logos` | media | `stores/8f3…/logos/0192f3a1-….webp` | Logo del tenant; reemplazo = nueva key |
| `cms` | media | `stores/8f3…/cms/0192f3a1-….webp` | Imágenes del editor de contenido |
| `categories` | media | `stores/8f3…/categories/0192f3a1-….webp` | Opcional, si el catálogo lo usa |
| `work` | private | `work/8f3…/0192f3a1-….csv` | El bucket privado usa `work/{store_id}/…`; imports/exports sin retención legal |

Reglas:

- `store_id` es UUID validado contra la sesión; **nunca** se toma del cliente sin verificar pertenencia.
- `uuid` lo genera el backend (UUIDv7 o `crypto.randomUUID()`); el nombre original **no** forma parte de la key.
- `ext` se deriva del MIME validado, no del filename.
- Prohibido `..`, `/` inicial, doble slash, `%2e`, caracteres de control y keys de más de 1.024 bytes.[4]
- **Prefijos reservados y prohibidos en R2:** `sii/`, `dte/`, `caf/`, `certificados/`, `facturas/`, `contabilidad/`, `legal/`, `backups/`. El endpoint de upload rechaza cualquier `asset_type` fuera de la allowlist; un test de CI verifica que el código no construya esas keys (§6.3).

### 1.3 Configuración de bucket

| Ajuste | Media (público) | Privado |
|---|---|---|
| Public access (`r2.dev`) | **Deshabilitado** en prod y staging | Deshabilitado |
| Custom domain | `media.yahpos.cl` / `media-staging.yahpos.cl` | Ninguno |
| CORS | Política de §2 | **Sin reglas** (acceso solo server-side o presigned GET; si el navegador necesita leer el archivo con `fetch`, usar un proxy server-side y no abrir CORS en el privado) |
| Lifecycle | Abortar multipart > 7 días (default); borrar `tmp/` > 7 días; opcional transición a IA > 180 días | Abortar multipart > 7 días; borrar `work/` > 30 días |
| Bucket lock | No | No (no es archivo legal) |
| Versionado | No disponible en R2 | No disponible |

El lifecycle por defecto ya aborta multipart uploads a los 7 días; se puede endurecer con reglas por prefijo (máximo 1.000 reglas por bucket).[12] **No** se configura transición a Infrequent Access para media activa: el mínimo de 30 días y el costo de retrieval no compensan con 174 MB.[6][12]

---

## 2. CORS exacto para `*.yahpos.cl`

### 2.1 Qué orígenes existen hoy (y qué cubre el wildcard)

| Origen | Qué se sirve ahí | ¿Lo cubre `https://*.yahpos.cl`? |
|---|---|---|
| `https://app.yahpos.cl` | Plataforma raíz: login/SSO, panel developer; **no** admin/POS de tienda | Sí (además se lista explícito) |
| `https://<tienda>.yahpos.cl` | Shop (`/`), admin (`/admin`), POS (`/pos`, `/vender`) | Sí |
| `https://admin.yahpos.cl` (futuro) | Si se separa el admin en un subdominio | Sí (el `*` abarca puntos) |
| `https://pos.yahpos.cl` (futuro) | Si se separa el POS | Sí |
| `https://shop.yahpos.cl` (futuro) | Si se separa el shop | Sí |
| `https://yahpos.cl` | Apex: landing/redirect | **No**; se lista explícito |
| `https://www.yahpos.cl` | Apex con `www` | Sí, pero se lista explícito |
| `https://<tienda>.staging.yahpos.cl` | Staging multi-tenant | Sí (el wildcard abarca puntos), pero staging usa bucket y token separados |
| `https://mitienda.cl` (custom domain de un tenant) | Shop/admin/POS de ese tenant | **No**; ver §2.5 |
| `http://localhost:3000`, `http://<tienda>.localhost:3000`, `http://<tienda>.localtest.me:3000` | Desarrollo local | Solo bucket dev |

**Verificación de código:** `src/proxy.ts:88-104` bloquea `/admin`, `/pos`, `/vender` y `/login` en el dominio raíz y los sirve en el host de tienda; por eso el wildcard de tenant cubre los tres roles. Si mañana se crean `admin.yahpos.cl`, `pos.yahpos.cl` o `shop.yahpos.cl`, **no hay que cambiar CORS**: el mismo `https://*.yahpos.cl` los cubre.[1]

> **Nuance del wildcard:** `https://*.yahpos.cl` también matchea `https://staging.yahpos.cl` y `https://tienda.staging.yahpos.cl` porque el `*` abarca puntos.[1] No se puede excluir un subdominio de un wildcard en R2. La separación real entre prod y staging es el **bucket y el token**, no el origen CORS: una URL presignada de prod solo la emite el backend de prod, y su TTL es corto. Si se exige aislamiento estricto por origen, la única vía es un Worker/proxy que valide el host antes de firmar.

### 2.2 Política de producción (bucket `yahpos-media-prod`)

Pegar tal cual en **R2 → bucket → Settings → CORS Policy → JSON**:

```json
[
  {
    "AllowedOrigins": [
      "https://yahpos.cl",
      "https://www.yahpos.cl",
      "https://app.yahpos.cl",
      "https://*.yahpos.cl"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": [
      "Range",
      "If-None-Match",
      "If-Modified-Since",
      "Accept"
    ],
    "ExposeHeaders": [
      "ETag",
      "Content-Length",
      "Content-Range",
      "Accept-Ranges",
      "Cache-Control",
      "Last-Modified",
      "cf-cache-status"
    ],
    "MaxAgeSeconds": 86400
  },
  {
    "AllowedOrigins": [
      "https://app.yahpos.cl",
      "https://*.yahpos.cl"
    ],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": [
      "Content-Type",
      "Cache-Control",
      "Content-MD5",
      "x-amz-checksum-crc32",
      "x-amz-checksum-sha256",
      "x-amz-sdk-checksum-algorithm"
    ],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Notas de diseño:

- **Dos reglas, no una.** La regla GET/HEAD es amplia (lectura pública); la regla PUT solo permite los orígenes que pueden subir (`app` y tenants). El apex no puede hacer PUT porque el proxy bloquea admin/POS en el dominio raíz.
- **`PUT` solamente.** El flujo de `t_1bb98457` usa presigned PUT; R2 no soporta presigned POST multipart por formulario.[5] Si se agrega borrado desde el navegador, evaluar `DELETE` por separado; la recomendación es borrar server-side.
- **`Content-Type` es obligatorio en `AllowedHeaders`.** Sin él, el preflight de cualquier upload de imagen falla aunque la URL presignada sea válida.[1]
- **Checksums.** AWS SDK v3 puede añadir `x-amz-checksum-crc32` y `x-amz-sdk-checksum-algorithm`; si el cliente usa `fetch` puro no los manda. Se listan para que el contrato funcione con ambos, o se configura `requestChecksumCalculation: "WHEN_REQUIRED"` en el cliente (§3.7).
- **`Cache-Control`** se lista porque el contrato de upload puede firmarlo para que el objeto nazca con la cabecera correcta (§3.4).
- **`ETag` expuesto** para que el frontend verifique la subida.[1]

### 2.3 Política de staging (bucket `yahpos-media-staging`)

```json
[
  {
    "AllowedOrigins": [
      "https://staging.yahpos.cl",
      "https://*.staging.yahpos.cl"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range", "If-None-Match", "If-Modified-Since", "Accept"],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control", "Last-Modified", "cf-cache-status"],
    "MaxAgeSeconds": 86400
  },
  {
    "AllowedOrigins": [
      "https://staging.yahpos.cl",
      "https://*.staging.yahpos.cl"
    ],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type", "Cache-Control", "Content-MD5", "x-amz-checksum-crc32", "x-amz-checksum-sha256", "x-amz-sdk-checksum-algorithm"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

- `https://*.staging.yahpos.cl` cubre `<tienda>.staging.yahpos.cl`, `admin.staging…`, `pos.staging…` y `shop.staging…`; **no** cubre `https://staging.yahpos.cl`, por eso va explícito.[1]
- **No** se incluye `https://*.vercel.app` en staging por defecto. Si se necesita probar uploads desde previews, la decisión D-06 de §9 propone un host estable (`preview.yahpos.cl`) en vez de abrir todo Vercel.

### 2.4 Política de desarrollo (bucket `yahpos-media-dev`)

```json
[
  {
    "AllowedOrigins": [
      "http://localhost:3000",
      "http://*.localhost:3000",
      "http://*.localtest.me:3000"
    ],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": [
      "Range",
      "If-None-Match",
      "If-Modified-Since",
      "Accept",
      "Content-Type",
      "Cache-Control",
      "Content-MD5",
      "x-amz-checksum-crc32",
      "x-amz-checksum-sha256",
      "x-amz-sdk-checksum-algorithm"
    ],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control", "Last-Modified"],
    "MaxAgeSeconds": 600
  }
]
```

En Windows el dev server resuelve `<tienda>.localhost` con el preload de `npm run dev`, y `<tienda>.localtest.me:3000` es la alternativa pública; ambos orígenes deben estar si se usan las dos formas.[internal: `docs/operacion/DEV_LOCALHOST_WINDOWS.md`]

### 2.5 El caso que el wildcard **no** cubre: custom domains de tenants

El modelo soporta `stores.custom_domain` (con `domain_verified`): un tenant puede servir su shop/admin en `https://mitienda.cl`. Ese origen **no** matchea `https://*.yahpos.cl` y su upload fallará por CORS.

Opciones, en orden de recomendación:

1. **Canonical host para el panel (fase 1).** El admin/POS de un tenant con custom domain redirige a `https://<slug>.yahpos.cl/admin` para subir media; el shop sigue en el dominio propio. Cero cambios de CORS, pero requiere un cambio de routing en la app (fuera de este documento).
2. **Allowlist dinámica.** Al verificar un `custom_domain`, un job agrega `https://mitienda.cl` a la política CORS vía API (`PUT /accounts/{account_id}/r2/buckets/{bucket}/cors`).[28] Requiere límite de orígenes/reglas y propagación de hasta 30 s.[1] Es la opción “correcta” a largo plazo, pero agrega un job y estado.
3. **Proxy de uploads en el backend** para orígenes no canónicos: el navegador sube a `/api/media/upload` (mismo origen) y el servidor hace el PUT a R2. Pierde la ventaja de presigned directo, pero elimina CORS para esos tenants.

**Decisión abierta D-07 (§9).** Mientras no se resuelva, el bucket de producción **no** debe listar custom domains: es preferible un fallo visible de upload en el panel de un tenant con dominio propio que una política CORS que se vuelve inmantenible.

### 2.6 Advertencias sobre wildcards (leer antes de tocar la política)

- **`*` solo jamás en producción.** `AllowedOrigins: ["*"]` permite que cualquier sitio del mundo lea respuestas CORS y que use una URL presignada filtrada desde cualquier origen. No es un atajo aceptable.[1]
- **`https://*.yahpos.cl` es un wildcard de conveniencia, no de seguridad.** Matchea cualquier subdominio, incluido uno que un tenant pueda reclamar (`admin`, `pos`, `shop`) o uno abandonado. Mitigaciones: reservar esos slugs en `stores.subdomain` (hoy solo hay `UNIQUE`, no lista de reservados), y no permitir que un tenant elija un slug que colisione con roles de plataforma.
- **El wildcard no matchea el apex.** `https://yahpos.cl` va explícito; si no, la landing no puede leer media por `fetch` (las etiquetas `<img>` no necesitan CORS).
- **Un solo `*` por origen y no hay wildcard de puerto.** `https://*.yahpos.cl:443` es inválido; los puertos se listan exactos (`http://localhost:3000`).[1]
- **No hay `Allow-Credentials` en la política CORS de R2.** No diseñar autenticación por cookies contra `media.yahpos.cl`; la credencial es la URL presignada (bearer token).[1][5]
- **CORS no es autenticación.** Una URL presignada funciona desde cualquier cliente que la tenga; CORS solo impide que el *navegador* la use desde un origen no listado. La defensa real es TTL corto, key exacta y `Content-Type` firmado.[5]
- **Propagación:** los cambios de CORS pueden tardar hasta 30 s; los cambios de permisos de token, hasta 1 min.[1][9]
- **Caché:** si se cambia CORS con objetos ya cacheados, las respuestas cacheadas no llevan los headers nuevos hasta que se purgan; purgar el host después del cambio.[1]

### 2.7 Verificación de CORS (copiar y pegar)

```bash
# 1) Preflight de lectura contra el custom domain
curl -sS -D - -o /dev/null -X OPTIONS \
  "https://media.yahpos.cl/stores/00000000-0000-4000-8000-000000000000/products/00000000-0000-4000-8000-000000000000.webp" \
  -H "Origin: https://tienda.yahpos.cl" \
  -H "Access-Control-Request-Method: GET"

# 2) Preflight de subida contra el endpoint S3 (path-style, ver §3.7)
curl -sS -D - -o /dev/null -X OPTIONS \
  "https://<ACCOUNT_ID>.r2.cloudflarestorage.com/yahpos-media-prod/stores/00000000-0000-4000-8000-000000000000/products/00000000-0000-4000-8000-000000000000.webp" \
  -H "Origin: https://tienda.yahpos.cl" \
  -H "Access-Control-Request-Method: PUT" \
  -H "Access-Control-Request-Headers: content-type"

# 3) Origen no permitido: NO debe devolver access-control-allow-origin
curl -sS -D - -o /dev/null -X OPTIONS \
  "https://media.yahpos.cl/stores/x/products/y.webp" \
  -H "Origin: https://evil.example" \
  -H "Access-Control-Request-Method: GET"
```

Criterio de aceptación: (1) y (2) devuelven `access-control-allow-origin` con el origen exacto y los métodos/headers pedidos; (3) no devuelve `access-control-allow-origin`. Sin `Origin`, R2 no devuelve headers CORS (no es un fallo).[1] Para el caso (1), usar una key que exista: un 404 también puede devolver headers CORS, pero el criterio fuerte es con un objeto real.

---

## 3. Exposición pública: custom domain, CDN y caché

### 3.1 Prerrequisito que decide todo: DNS

R2 solo puede conectar un custom domain si el hostname pertenece a una **zona de la misma cuenta Cloudflare** que el bucket.[2] Hoy `yahpos.cl` está delegado a Vercel (`ns1/ns2.vercel-dns.com`, medido) y **no** existe una zona `media.yahpos.cl` en Cloudflare.

Las alternativas para conseguir `media.yahpos.cl` sin mover toda la zona están bloqueadas por plan:

| Camino | Requisito | Veredicto |
|---|---|---|
| **Migrar `yahpos.cl` a Cloudflare (full setup)** | Plan Free o superior | **Recomendado.** La zona actual tiene pocos registros (CAA + apex + `*`), así que la migración es acotada |
| Añadir `media.yahpos.cl` como zona hija (subdomain setup) | **Enterprise** | Descartado por costo.[24][25] |
| CNAME setup (partial) de `media.yahpos.cl` | **Business o Enterprise** | Descartado: ~US$200–250/mes para servir 174 MB.[23] |
| Dominio dedicado `yahpos-media.cl` en Cloudflare | Registro de dominio + zona Free | **Alternativa válida** si el dueño no quiere tocar `yahpos.cl` |
| Proxy de media a través de Next (`/media/*` → R2) | Ninguno | Solo *stopgap*: pierde CDN, suma latencia y costo de funciones |

**Recomendación:** migrar la zona `yahpos.cl` a Cloudflare en una ventana de mantenimiento, dejando **todos los registros de la app en DNS only (nube gris)**. El objetivo es que Cloudflare sea autoritativo solo para DNS; el tráfico de la app sigue entrando directo a Vercel. Proxy naranja en `@` o `*` puede romper la validación/certificados de Vercel (doble proxy) y cambia la IP del cliente, lo que afecta `TRUSTED_PROXY_HOPS`.

#### Runbook de migración DNS (fase 1, requiere aprobación del dueño)

1. **Congelar y respaldar.** Exportar la zona actual:
   ```bash
   vercel dns ls yahpos.cl > dns-backup-$(date +%F).txt
   ```
   Verificar que no haya MX/TXT/otros registros fuera de la salida (hoy la salida muestra CAA ×3, ALIAS del apex y ALIAS `*`).
2. **Crear la zona** `yahpos.cl` en Cloudflare (plan Free). Cloudflare asigna dos nameservers.
3. **Recrear los registros** (todos DNS only salvo `media`, que se crea solo al conectar R2):

   | Tipo | Nombre | Valor | Proxy |
   |---|---|---|---|
   | `A` o `CNAME` | `@` | El valor exacto que muestra **Vercel → Project → Settings → Domains** para el apex (hoy el ALIAS apunta a `c1c76342f148882c.vercel-dns-017.com`; Vercel documenta A `76.76.21.21` o la IP que muestre el panel)[32] | DNS only |
   | `CNAME` | `*` | El target exacto del proyecto en Vercel (hoy `c1c76342f148882c.vercel-dns-017.com`)[31][32] | DNS only |
   | `NS` | `_acme-challenge` | `ns1.vercel-dns.com` y `ns2.vercel-dns.com` | DNS only |
   | `CAA` | `@` | `0 issue "pki.goog"`, `0 issue "sectigo.com"`, `0 issue "letsencrypt.org"` | DNS only |
   | `CNAME` | `www` | El target de Vercel para `www` (si el panel lo pide) | DNS only |

   Si al conectar `media.yahpos.cl` la emisión del certificado falla por CAA, revisar en el dashboard de Cloudflare qué CA intentó emitir y agregarlo a la lista; los CAA actuales cubren Google Trust Services y Let's Encrypt, que son los que Cloudflare usa habitualmente.

   **Por qué `_acme-challenge`:** al dejar de usar los nameservers de Vercel, Vercel pierde el DNS-01 para el certificado wildcard; hay que delegarle ese subdominio para que pueda emitir y renovar `*.yahpos.cl`.[31] Sin esto, el wildcard de tenants puede quedar sin renovar.
4. **Bajar el TTL** de los registros nuevos a 300 s y esperar la propagación antes del corte.
5. **Cambiar los nameservers en NIC Chile** a los que asigna Cloudflare.
6. **Verificar** (no avanzar si algo falla):
   ```bash
   dig +short NS yahpos.cl @1.1.1.1
   dig +short app.yahpos.cl @1.1.1.1
   dig +short tienda.yahpos.cl @1.1.1.1
   curl -sS -o /dev/null -w '%{http_code}\n' https://app.yahpos.cl/
   curl -sS -o /dev/null -w '%{http_code}\n' https://<tienda>.yahpos.cl/
   dig +short NS _acme-challenge.yahpos.cl @1.1.1.1
   ```
   Criterios: NS = Cloudflare; apex y wildcard resuelven a Vercel; app y un tenant responden 200/307 esperados; `_acme-challenge` está delegado a `ns1/ns2.vercel-dns.com`; el certificado wildcard sigue vigente.
7. **Rollback:** volver a poner `ns1/ns2.vercel-dns.com` en NIC Chile. **No borrar la zona de Vercel** durante al menos 30 días.

**Riesgos del corte:** certificado wildcard de Vercel (mitigado con `_acme-challenge`), registros que no estén en `vercel dns ls` (verificar correo/verificaciones), y confusión de proxy naranja (mitigado dejando `@` y `*` en DNS only). Si el dueño no acepta tocar DNS, usar la alternativa del dominio dedicado.

### 3.2 Conectar el bucket al host público

1. Cloudflare Dashboard → **R2 object storage** → `yahpos-media-prod` → **Settings** → **Custom Domains** → **Add**.
2. Escribir `media.yahpos.cl` → **Continue** → revisar el registro CNAME que Cloudflare va a crear → **Connect Domain**.
3. Esperar el estado **Active** (minutos; el certificado Universal SSL cubre `yahpos.cl` y `*.yahpos.cl`, por lo que `media.yahpos.cl` es primer nivel y queda cubierto).[26]
4. **No habilitar** el *Public Development URL* (`r2.dev`) en producción: tiene rate limit variable (cientos de req/s) y no permite WAF, cache rules ni control fino.[2][4]
5. Opcional: fijar TLS mínimo 1.2 con la API de settings del custom domain.[2]
6. Repetir para staging con `media-staging.yahpos.cl` (primer nivel, cubierto por Universal SSL). **No** usar `media.staging.yahpos.cl`: es segundo nivel y Universal SSL no lo cubre.[26]

**Headers de respuesta del host de media.** Crear una regla de Transform Response Headers para `http.host eq "media.yahpos.cl"`:

```
X-Content-Type-Options: nosniff
Content-Security-Policy: default-src 'none'; sandbox
Cross-Origin-Resource-Policy: cross-origin
Referrer-Policy: strict-origin-when-cross-origin
```

Motivo: el bucket público sirve bytes subidos por usuarios; aunque el upload solo acepte raster, `nosniff` + CSP sandbox evitan que un archivo con `Content-Type` manipulado se interprete como HTML/script. `Cross-Origin-Resource-Policy: cross-origin` permite incrustar las imágenes desde `*.yahpos.cl` y desde custom domains de tenants.

### 3.3 Reglas de caché

**Comportamiento por defecto de Cloudflare delante de R2** (sin reglas):

- Respeta `Cache-Control` del origen; no cachea `private`, `no-store`, `no-cache`, `max-age=0`, respuestas con `Set-Cookie` ni métodos distintos de GET.[8]
- Si no hay `Cache-Control`, el Edge TTL por defecto para 200/206/301 es **120 minutos**; 404/410 se cachean **3 minutos**.[8]
- Solo cachea por extensión: las imágenes (png/jpg/webp/avif/gif/svg…) sí; HTML y JSON no.[8]
- El objeto reemplazado se sigue sirviendo hasta que expire el TTL o se purgue; un 404 cacheado puede tapar un objeto recién subido.[9]

**Reglas propuestas** (zona `yahpos.cl`, fase `http_request_cache_settings`):

| # | Nombre | Expresión | Acción |
|---|---|---|---|
| C-1 | `media-immutable` | `(http.host eq "media.yahpos.cl" and http.request.uri.path matches "^/stores/[0-9a-f-]{36}/(products\|logos\|cms\|categories)/[0-9a-f-]{36}\.(webp\|avif\|png\|jpe?g)$")` | Cache eligible; Edge TTL **override_origin 31536000**; Browser TTL **override_origin 31536000**; Cache Key: *Ignore query string* |
| C-2 | `media-fixed-names` | `(http.host eq "media.yahpos.cl" and not http.request.uri.path matches "^/stores/[0-9a-f-]{36}/(products\|logos\|cms\|categories)/[0-9a-f-]{36}\.(webp\|avif\|png\|jpe?g)$")` | Cache eligible; Edge TTL **respect_origin**; Browser TTL **respect_origin** (el objeto trae `max-age=300, stale-if-error=86400`) |
| C-3 | `media-health` | `(http.host eq "media.yahpos.cl" and http.request.uri.path eq "/health.txt")` | Cache eligible; Edge TTL override 60; Browser TTL override 60 |
| C-4 | `media-bypass-nonGET` | No hace falta: Cloudflare solo cachea GET.[8] | — |

Detalles que evitan errores:

- **`override_origin` desactiva las directivas de revalidación** (`stale-if-error`, `stale-while-revalidate`). Por eso C-1 (inmutable) puede overridear, pero C-2 debe usar `respect_origin` para conservar el `stale-if-error` del objeto.[22]
- **`immutable` no afecta a Cloudflare**, solo al navegador; el Edge TTL lo fija la regla.[22]
- **Cache Key “Ignore query string”** está disponible para planes pay-as-you-go; evita que un parámetro de analytics (`?v=…`, `?utm=…`) genere una entrada nueva por URL.[17] No aplica al bucket privado (no tiene host público).
- **La API de Cache Rules reemplaza todas las reglas de la fase** si se hace `PUT` sobre el entrypoint; listar primero las reglas existentes y hacer merge, no copiar el ejemplo a ciegas.[21]
- Permisos del token que administra reglas: **Zone → Cache Rules → Edit**, **Account Rulesets → Edit**, **Account Filter Lists → Edit**.[21]

**Payload de ejemplo para C-1 y C-2** (adaptar; no ejecutar sin listar antes):

```bash
# Exportar antes: CF_ZONE_ID y CF_AUTH (token con Cache Rules Edit)
curl -X PUT "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/rulesets/phases/http_request_cache_settings/entrypoint" \
  -H "Authorization: Bearer $CF_AUTH" \
  -H "Content-Type: application/json" \
  --data '{
    "rules": [
      {
        "description": "media-immutable",
        "expression": "(http.host eq \"media.yahpos.cl\" and http.request.uri.path matches \"^/stores/[0-9a-f-]{36}/(products|logos|cms|categories)/[0-9a-f-]{36}\\.(webp|avif|png|jpe?g)$\")",
        "action": "set_cache_settings",
        "action_parameters": {
          "cache": true,
          "edge_ttl": { "mode": "override_origin", "default": 31536000 },
          "browser_ttl": { "mode": "override_origin", "default": 31536000 }
        }
      },
      {
        "description": "media-fixed-names",
        "expression": "(http.host eq \"media.yahpos.cl\" and not http.request.uri.path matches \"^/stores/[0-9a-f-]{36}/(products|logos|cms|categories)/[0-9a-f-]{36}\\.(webp|avif|png|jpe?g)$\")",
        "action": "set_cache_settings",
        "action_parameters": {
          "cache": true,
          "edge_ttl": { "mode": "respect_origin" },
          "browser_ttl": { "mode": "respect_origin" }
        }
      }
    ]
  }'
```

> El campo de Cache Key no se incluye en este payload para no inventar su forma exacta; se configura en el dashboard (**Cache Key → Ignore query string**) o se consulta la API de Cache Rules antes de agregarlo.

### 3.4 `Cache-Control` recomendado por tipo de asset

| Asset | Key | `Cache-Control` del objeto | Edge TTL | Browser TTL | Invalidación |
|---|---|---|---|---|---|
| Foto de producto | `stores/{id}/products/{uuid}.webp` | `public, max-age=31536000, immutable` | 1 año | 1 año | Ninguna: reemplazo = nueva key |
| Logo del tenant | `stores/{id}/logos/{uuid}.webp` | `public, max-age=31536000, immutable` | 1 año | 1 año | Ninguna: nueva key + pointer en DB |
| Imagen de CMS | `stores/{id}/cms/{uuid}.webp` | `public, max-age=31536000, immutable` | 1 año | 1 año | Ninguna |
| Imagen de categoría | `stores/{id}/categories/{uuid}.webp` | `public, max-age=31536000, immutable` | 1 año | 1 año | Ninguna |
| OG/fallback de nombre fijo | `stores/{id}/logos/og.png` | `public, max-age=300, stale-while-revalidate=60, stale-if-error=86400` | 300 s | 300 s | Purga por URL al reemplazar |
| Health check | `/health.txt` | `public, max-age=60` | 60 s | 0 | No |
| Archivo privado | `work/{id}/{uuid}.pdf` | `no-store` | — | — | No se sirve por CDN |

**Cómo se fija la cabecera:** el contrato de presigned upload de `t_1bb98457` debe firmar `Cache-Control` en el `PutObjectCommand` (y el cliente enviar la misma cabecera), o el backend debe hacer un `CopyObject` con `MetadataDirective: REPLACE` después de la subida. Si ninguna de las dos se implementa, C-1/C-2 igual fijan el TTL en el edge, pero el objeto no es portable si mañana se cambia de CDN. **Recomendación:** firmar `Cache-Control` en el upload; es una cabecera hoisteable del presigned URL.

**Sobre el `immutable`:** Cloudflare lo ignora para el cache de edge; su valor es para el navegador (evita revalidaciones). No sustituye al TTL del edge.[22]

### 3.5 Invalidación al reemplazar un asset

**Estrategia preferida: no invalidar nunca.** Cada reemplazo sube una key nueva (`uuid`) y la base de datos actualiza el puntero. La key vieja se puede borrar por lifecycle a los 30–90 días. Esto evita:

- cache stale en Cloudflare,
- cache stale en el navegador,
- cache stale en el service worker de la PWA (30 días, ver abajo),
- dependencia de la API de purga en el camino crítico.

**Si el asset tiene nombre fijo** (por ejemplo `logos/og.png`), purgar por URL después de reemplazar:

```bash
# Exportar antes: CF_ZONE_ID y CF_AUTH (token con Cache Purge)
curl -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
  -H "Authorization: Bearer $CF_AUTH" \
  -H "Content-Type: application/json" \
  --data '{"files":["https://media.yahpos.cl/stores/<store_id>/logos/og.png"]}'
```

La API de purga es `POST /zones/{zone_id}/purge_cache` y acepta `files`, `tags`, `hosts`, `prefixes` o `purge_everything`; el permiso mínimo es `Cache Purge`.[29]

Límites y advertencias:

- Purga por URL: hasta **800 URLs/s** en Free, **100 URLs por request**; no acepta wildcards.[7][18]
- Purga por hostname/tag/prefix: **5 requests/min** en Free; no usarla para assets individuales.[7]
- La purga es global (“Instant Purge”).[7] No borra la copia del navegador ni la del service worker; esta última es una cache de Workbox, no de Cloudflare.
- **404 negativo:** Cloudflare cachea 404 durante 3 minutos por defecto; si se sirvió un 404 antes de subir el objeto, purgar después del upload.[8][9]
- **Cambio de CORS:** purgar el host después de cambiar la política, o los objetos ya cacheados seguirán sin los headers nuevos.[1]
- **PWA:** la regla `static-image-assets` de `next-pwa` cachea imágenes por extensión (incluidas cross-origin) con `maxAgeSeconds: 2592000` y `maxEntries: 64`. Una purga de Cloudflare **no** limpia esa cache; solo una key nueva (o un cambio de versión del SW) fuerza el reemplazo. Es la razón principal para usar keys versionadas.

### 3.6 Headers del objeto y del host

| Header | Dónde | Valor |
|---|---|---|
| `Content-Type` | metadata del objeto | MIME real validado (`image/webp`, `image/avif`, `image/png`, `image/jpeg`) |
| `Cache-Control` | metadata del objeto | Ver §3.4 |
| `Content-Disposition` | metadata del objeto | `inline` para imágenes públicas; `attachment` para el bucket privado |
| `ETag` | R2 | Se expone vía CORS para verificar la subida |
| `X-Content-Type-Options` | Transform Rule del host | `nosniff` |
| `Content-Security-Policy` | Transform Rule del host | `default-src 'none'; sandbox` |
| `Cross-Origin-Resource-Policy` | Transform Rule del host | `cross-origin` |
| `Set-Cookie` | — | **Nunca**; Cloudflare no cachea respuestas con `Set-Cookie`.[8] |

### 3.7 Integración con la app (cambios exactos, no ejecutados)

1. **`next.config.ts` — `images.remotePatterns`:** agregar el host de media (exacto, sin wildcard):
   ```ts
   ...(process.env.R2_MEDIA_BASE_URL
     ? [{ protocol: 'https' as const, hostname: new URL(process.env.R2_MEDIA_BASE_URL).hostname }]
     : []),
   ```
   Sin esto, `next/image` devuelve 400 para las imágenes de R2 (el optimizador solo acepta hosts listados).
2. **`src/proxy.ts` — CSP (zona roja, requiere autorización del dueño):**
   - `img-src`: agregar `https://media.yahpos.cl` (y `https://media-staging.yahpos.cl` en staging si se prueba desde el mismo código).
   - `connect-src`: agregar `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` **exacto**. Sin esto, el navegador bloquea el PUT presignado por CSP antes de que CORS opine; el síntoma es un error de CSP en consola, no un error de CORS.
   - Si se sirve video, agregar `media-src https://media.yahpos.cl`.
3. **Cliente S3: `forcePathStyle: true`.** Con endpoint custom, el SDK puede generar URLs *virtual-hosted* (`https://<bucket>.<account>.r2.cloudflarestorage.com/...`). Eso obliga a un CSP con `https://*.r2.cloudflarestorage.com` (más amplio). Con path-style, el host es siempre `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` y el CSP puede ser exacto.[5] Los presigned URLs **no** funcionan contra `media.yahpos.cl`: solo contra el endpoint S3.[5]
4. **`next/image`:** si las imágenes se suben ya redimensionadas a WebP/AVIF, evaluar `unoptimized` para las de R2 y evitar una segunda transformación en Vercel; si se usa el optimizador, el host debe estar en `remotePatterns` y el `minimumCacheTTL` debe ser coherente con §3.4.
5. **PWA:** no hace falta tocar `next.config.ts` para que funcione, pero sí tener presente la cache de 30 días al elegir keys inmutables (§3.5).
6. **URLs:** guardar en la base de datos la **key** (o `store_id` + key), no la URL absoluta. La URL pública se construye con `R2_MEDIA_BASE_URL`; así un cambio de host o de proveedor no requiere migrar datos.

---

## 4. Credenciales y secretos

### 4.1 Matriz de tokens

| Token | Tipo | Permiso | Alcance | Quién lo usa | Dónde vive | Rotación |
|---|---|---|---|---|---|---|
| `r2-media-prod-rw` | Account API token | **Object Read & Write** | bucket `yahpos-media-prod` | Backend de producción (presign, HEAD, delete) | Vercel env **Production** | 90 días |
| `r2-private-prod-rw` | Account API token | **Object Read & Write** | bucket `yahpos-private-prod` | Backend de producción | Vercel env **Production** | 90 días |
| `r2-media-staging-rw` | Account API token | **Object Read & Write** | bucket `yahpos-media-staging` | Backend de staging/preview | Vercel env **Preview** | 90 días |
| `r2-private-staging-rw` | Account API token | **Object Read & Write** | bucket `yahpos-private-staging` | Backend de staging | Vercel env **Preview** | 90 días |
| `r2-media-dev-rw` | Account API token | **Object Read & Write** | bucket `yahpos-media-dev` | Desarrollo local | `.env.local` (gitignored) | 90 días |
| `r2-private-dev-rw` (opcional) | Account API token | **Object Read & Write** | bucket `yahpos-private-dev` | Desarrollo local, solo si se crea el bucket | `.env.local` (gitignored) | 90 días |
| `r2-admin-breakglass` | Account API token | **Admin Read & Write** | todos los buckets de la cuenta | Humano con Wrangler/dashboard, solo para CORS, lifecycle, custom domains | Gestor de contraseñas + 2FA | 180 días o tras cada uso |
| `cf-cache-purge-prod` | Account API token | **Zone → Cache Purge** | zona `yahpos.cl` | Job de purga | Vercel env **Production** | 180 días |
| `cf-cache-rules-deploy` | Account API token | **Zone → Cache Rules Edit** + **Account Rulesets Edit** + **Account Filter Lists Edit** | zona `yahpos.cl` | CI/manual para reglas de caché | Gestor de contraseñas/CI secret | 180 días |

**Reglas de mínimo privilegio:**

- El runtime **nunca** usa `Admin Read & Write`: ese permiso crea/borra buckets y edita configuración; un RCE en la app podría destruir la capa completa.[3]
- Cada token de runtime está **scoped a un bucket**; el token de media no puede leer ni escribir el privado.[3]
- No se necesita token `Object Read only` mientras la lectura pública vaya por el custom domain; si se agrega un verificador server-side, crear un token read-only separado en vez de reutilizar el RW.
- Los tokens son **Account-owned**, no User-owned: sobreviven a la salida de una persona y se revocan desde la cuenta.[3]
- `cf-cache-rules-deploy` y `r2-admin-breakglass` no se guardan en Vercel: son credenciales humanas/de despliegue, no de runtime.

### 4.2 Crear los tokens (procedimiento)

1. Dashboard → **R2 object storage** → **Account Details** → **Manage** junto a **API Tokens**.[3]
2. **Create Account API token**.
3. Permissions:
   - Runtime media: **Object Read & Write** → *Only apply to specific buckets* → `yahpos-media-prod`.[3]
   - Runtime private: **Object Read & Write** → `yahpos-private-prod`.
   - Break-glass: **Admin Read & Write** (sin scope de bucket o con todos; es humano).
4. Guardar **Access Key ID** y **Secret Access Key** en el gestor de secretos. El secret se muestra una vez; si se pierde, se rota.
5. Configurar el endpoint del cliente S3: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, `region: "auto"`.[3]
6. Para cache purge/rules, crear tokens **de zona** (no R2) con los permisos de §4.1; el permiso `Cache Purge` es de zona.[27]

**Alternativa para credenciales efímeras:** si en el futuro se necesita delegar varias operaciones S3 (no una sola URL), R2 ofrece *temporary credentials* derivadas de un token padre, con expiración y scope por bucket/prefijo; no reemplazan al presigned URL para el caso de una única subida.[13]

### 4.3 Dónde viven y dónde no

| Lugar | Permitido | Notas |
|---|---|---|
| Vercel Environment Variables (Production/Preview/Development) | Sí | Almacenadas en Vercel, separadas por entorno |
| Gestor de contraseñas (1Password/Bitwarden) | Sí | Break-glass, purge, cache rules; con 2FA |
| `.env.local` | Solo dev | Gitignored; nunca se commitea; jamás credenciales de prod |
| `NEXT_PUBLIC_*` | **No** | Se inlinea en el bundle del navegador |
| Repo, issues, Slack, correo, capturas | **No** | Incluye el `Secret Access Key` y las URLs presignadas |
| Logs de la app | **No** | Redactar `Authorization`, `X-Amz-Signature`, `X-Amz-Credential` y la URL completa del presigned |

**Redacción obligatoria:** el mensaje de error de un fallo de upload no debe incluir la URL presignada (contiene la firma). Loguear `bucket`, `key`, `status` y `requestId`, nunca la query string completa.

### 4.4 Rotación sin downtime

1. Crear el token nuevo con el mismo permiso y alcance; anotar `Access Key ID`/`Secret`.
2. Cargarlo como `R2_ACCESS_KEY_ID_NEXT` / `R2_SECRET_ACCESS_KEY_NEXT` (o directamente en un deployment de preview).
3. Probar en preview: presign → PUT → HEAD → GET público.
4. Promover a producción; monitorear 24 h (403, `SignatureDoesNotMatch`, tasa de uploads).
5. Revocar el token viejo en el dashboard.[3]
6. Borrar las variables `_NEXT` y registrar fecha, dueño y motivo en el registro de secretos.

**Emergencia (fuga):** revocar el token **primero** (los uploads fallan cerrado, no abren un agujero), crear el nuevo, desplegar, revisar objetos inesperados en el bucket y el audit log de Cloudflare. Si la fuga fue del token de purga, rotarlo también; si fue de un presigned URL, esperar su TTL (máximo 7 días) y rotar la credencial que lo firmó si hay sospecha de compromiso del backend.[5]

### 4.5 Variables de entorno requeridas

Nombres propuestos para `src/lib/env.ts` (`ENV_SPEC`), `scripts/lib/env-schema.mjs` (paridad del gate `env:check`), `.env.example` y `docs/env.md`. **Mismos nombres en los tres entornos**; cambian los valores.

| Variable | Alcance | Secreta | L | S | P | Ejemplo | Propósito / validación |
|---|---|:-:|:-:|:-:|:-:|---|---|
| `R2_ACCOUNT_ID` | server | no | ○ | ● | ● | `4793d734c0b8e484dfc37ec392b5fa8a` | ID de cuenta; 32 hex |
| `R2_ACCESS_KEY_ID` | server | **sí** | ○ | ● | ● | `CFEXAMPLEKEY12345` | Access Key ID del token de runtime |
| `R2_SECRET_ACCESS_KEY` | server | **sí** | ○ | ● | ● | `(secreto)` | Secret Access Key; mínimo 32 chars |
| `R2_BUCKET_MEDIA` | server | no | ○ | ● | ● | `yahpos-media-prod` | Bucket público del entorno |
| `R2_BUCKET_PRIVATE` | server | no | ○ | ○ | ● | `yahpos-private-prod` | Bucket privado; si no se crea, dejar vacío y deshabilitar la función |
| `R2_MEDIA_BASE_URL` | server/build | no | ○ | ● | ● | `https://media.yahpos.cl` | Base pública; se usa en `next.config.ts` y para construir URLs. Validar `https://` sin path |
| `R2_S3_ENDPOINT` | server | no | ○ | ○ | ○ | `https://<account>.r2.cloudflarestorage.com` | Override para Miniflare/local; si falta, se deriva de `R2_ACCOUNT_ID` |
| `R2_UPLOAD_URL_TTL_SECONDS` | server | no | ○ | ○ | ● | `300` | TTL del presigned PUT; entero 60–3600 |
| `R2_MAX_UPLOAD_BYTES` | server | no | ○ | ○ | ● | `10485760` | Tope de subida (10 MiB para producto; 25 MiB para CMS); entero positivo |
| `CF_ZONE_ID` | server | no | ○ | ○ | ● | `023e105f4ecef8ad9ca31a8372d0c353` | Zona `yahpos.cl`; 32 hex |
| `CF_CACHE_PURGE_TOKEN` | server | **sí** | ○ | ○ | ● | `(secreto)` | Token Zone → Cache Purge; solo si se automatiza la purga |

**Requisitos por fase del gate:**

- `R2_MEDIA_BASE_URL` se necesita en **build** de producción para `next.config.ts`; marcar `build: true` solo si el build de Vercel siempre tiene la variable (recomendado). En local, si falta, `next.config.ts` simplemente no agrega el remotePattern.
- Las secretas (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `CF_CACHE_PURGE_TOKEN`) se exigen en **runtime** de producción (`src/instrumentation.ts`), no en build.
- `R2_BUCKET_PRIVATE` es opcional en staging si no se crea el bucket privado de staging; en producción es obligatoria solo si la función privada está habilitada.
- **No hardcodear** ninguno de estos valores en `src/**`; el gate `env:check` y `assertEnv` deben fallar cerrado si faltan en producción.

**Desarrollo local:** usar Miniflare/R2 local (`wrangler dev`) con credenciales dummy y el mismo endpoint S3, o el bucket `yahpos-media-dev`. Nunca usar credenciales de producción en la máquina de un dev.

---

## 5. Límites operativos y comportamiento ante fallos

### 5.1 Límites que condicionan el diseño

| Límite | Valor | Implicación para YAHPOS |
|---|---|---|
| Tamaño máximo de objeto | 5 TiB | Muy por encima de 174 MB; no es un riesgo |
| Subida simple (`PUT`) | 5 GiB | Suficiente para imágenes y PDFs; no para video largo |
| Subida multipart | 4,995 TiB, hasta 10.000 partes de 5 MiB–5 GiB | Solo si se sube video/backup; el flujo de imágenes no lo necesita.[4][11] |
| Longitud de key | 1.024 bytes | Holgado para `stores/{uuid}/…/{uuid}.webp`.[4] |
| Metadata por objeto | 8.192 bytes | No abusar de metadata custom; usar la DB para el resto.[4] |
| Escrituras concurrentes a la misma key | 1 por segundo | No usar una key fija como “última imagen”; versionar.[4] |
| Operaciones de management por bucket | 50/s | Irrelevante para el runtime; sí para scripts de migración.[4] |
| API REST de Cloudflare (R2) | 1.200 req / 5 min | No usar la API REST para subir objetos; usar S3 API.[4] |
| Buckets por cuenta | 100.000 por defecto | Seis buckets no tienen impacto.[4] |
| Custom domains por bucket | 100 | Suficiente; un solo host público por entorno.[4] |
| Objeto cacheable en Cloudflare | 512 MB (Free/Pro/Business) | Las imágenes quedan muy por debajo; un video grande no se cachea.[8] |
| Subida a través del edge (zona) | 100 MB (Free/Pro), 200 MB (Business) | **No subir por `media.yahpos.cl`**; el presigned PUT va al endpoint S3, no al CDN.[8] |
| `r2.dev` | Rate limit variable; cientos de req/s → 429 | No usar en producción.[4] |
| Propagación de CORS | Hasta 30 s | Esperar antes de probar un cambio.[1] |
| Propagación de permisos IAM | Hasta 1 min | Un token nuevo puede tardar en funcionar.[9] |
| Purga por URL | 800 URLs/s Free; 100 por request | Suficiente para reemplazos puntuales.[7][18] |
| Purga por hostname/tag/prefix | 5 req/min Free | No usar para assets individuales.[7] |
| Lifecycle rules | 1.000 por bucket | Sobra.[12] |
| Retención mínima IA | 30 días + retrieval fee | No usar IA para media activa.[6][12] |

### 5.2 Consistencia y caché

- **R2 es fuertemente consistente** para lectura tras escritura, metadata, borrado y listado, fuera de la caché.[9]
- **La caché relaja la consistencia:** un objeto borrado o reemplazado se sigue sirviendo hasta que expire el TTL o se purgue; un 404 se cachea 3 minutos.[9]
- **No hay versionado:** dos escrituras a la misma key, gana la última; un overwrite destruye la versión anterior. Esto es aceptable para media versionada, **inaceptable** para documentos legales.[10]
- **No hay Object Lock por objeto:** solo bucket locks por prefijo, y las reglas se pueden quitar; por eso R2 no es archivo de registro.[10][14]
- **Disponibilidad:** Cloudflare publica un SLO de 99.9% mensual en el SLA de R2; el documento está redactado para suscripción Enterprise, así que en un plan self-serve debe tratarse como objetivo de diseño, no como crédito contractual.[19][20]

### 5.3 Comportamiento ante fallos

| Fallo | Síntoma | Mitigación / decisión |
|---|---|---|
| **CDN/custom domain caído** | `https://media.yahpos.cl/...` devuelve 5xx o timeout; las páginas cargan sin imágenes | `stale-if-error` en objetos de nombre fijo; monitor sintético; durante la transición, guardar además el `storage_path`/URL de Supabase en la DB para el fallback; runbook para cambiar `R2_MEDIA_BASE_URL` a Supabase y purgar |
| **R2 caído (5xx)** | Subidas fallan; lecturas pueden servirse de caché stale | La API de upload devuelve 503 con `Retry-After`; el cliente reintenta; la confirmación es idempotente y no deja registro huérfano; `stale-if-error` cubre lecturas |
| **DNS/TLS mal configurado** | `media.yahpos.cl` no resuelve o certificado inválido | Verificación post-cambio (§3.1); rollback de NS; Universal SSL; monitorear expiración |
| **Caché stale tras reemplazo** | Se sigue viendo la imagen vieja | Keys inmutables; purga por URL para nombres fijos; recordar la cache de 30 días del SW |
| **Purga falla** | El asset nuevo no se ve | Reintentar con backoff; alertar; no bloquear la subida; la key nueva no depende de la purga |
| **Token revocado/expirado** | 403 en presign/upload | Alerta; fail closed; rotación documentada; monitoreo de 403 |
| **CORS mal configurado** | Preflight falla; el upload no sale del navegador | Probar los 3 curls de §2.7 en CI/staging; revisar `Access-Control-Request-Headers` reales |
| **CSP bloquea el PUT** | Error de CSP en consola, no de CORS | Agregar el endpoint S3 exacto a `connect-src` (§3.7); usar path-style |
| **Rate limit (`429`)** | Subidas o lecturas throttled | Backoff exponencial; no usar `r2.dev`; cachear lecturas |
| **Borrado accidental** | Objeto perdido sin versionado | Keys inmutables; lifecycle de basura; backup de originales en Supabase durante la transición; opcional bucket lock para prefijos críticos (no para media) |
| **Costo inesperado** | Class A/B o storage por encima del free tier | Alertas de billing; cache hit ratio; el egress es gratis.[6] |

### 5.4 Monitoreo mínimo

- **Sintético:** `GET https://media.yahpos.cl/health.txt` cada 1–5 min desde 2 regiones; alerta si 5xx o latencia > 2 s.
- **Cloudflare Analytics:** requests, cache hit ratio, 4xx/5xx, bandwidth. Alerta si hit ratio < 80% o 5xx > 1% en 5 min.
- **R2 metrics:** storage, Class A/B, errores; alerta si las Class A se disparan (posible bucle de uploads).
- **App:** tasa de presign, tasa de confirmación, 403/`SignatureDoesNotMatch`, latencia del endpoint de upload.
- **Seguridad:** picos de 403, objetos fuera de los prefijos permitidos, tamaño fuera de rango.
- **Certificado:** expiración de `media.yahpos.cl` (Universal SSL se renueva solo, pero monitorear).

---

## 6. Boundary legal: SII/DTE/CAF **no** van a R2

### 6.1 Mapa de datos

| Dato | Sistema de registro | Retención | ¿R2? |
|---|---|---|---|
| XML/PDF de DTE, acuses, libros | Supabase Storage hoy → **AWS S3 Object Lock COMPLIANCE** (recomendación `t_f3c79142`) | 6 años legales + 1 de margen | **No** |
| CAF, certificados, llaves de emisor | Supabase/secret manager + respaldo cifrado | Mientras el emisor opere | **No** |
| Facturas de proveedor, contabilidad, documentos tributarios | Supabase/S3 con retención | 6 años (mismo plazo tributario; confirmar con contador) | **No** |
| Registros de consentimiento (`cookie_consents`) | Supabase | 730 días | **No** |
| Fotos de producto, logos, banners, CMS publicado | **R2 media** | Mientras el asset esté publicado | **Sí** |
| Imports/exports de trabajo, previsualizaciones sin valor legal | **R2 private** | 30 días | **Sí, solo si no hay PII ni retención** |

### 6.2 Por qué R2 no califica para el archivo legal

1. **No hay Object Lock por objeto.** La tabla de compatibilidad S3 marca ❌ `x-amz-object-lock-mode`, ❌ `x-amz-object-lock-retain-until-date` y ❌ `x-amz-object-lock-legal-hold`.[10]
2. **No hay versionado.** `PutBucketVersioning` está ❌; un overwrite destruye la versión anterior.[10]
3. **Los bucket locks son removibles.** La propia documentación tiene “Remove bucket lock rules”; un administrador o un token con permiso de editar configuración puede desarmar la protección y borrar.[14]
4. **La durabilidad no impide el borrado.** R2 promete 11 nueves de durabilidad y lo dice: “Durability does not prevent intentional or accidental deletion of data”.[20]
5. **No hay región en Sudamérica.** Los location hints y jurisdicciones documentados no incluyen Chile; para un archivo legal con discusión de residencia, es un punto en contra.[16]
6. **La inmutabilidad no es obligación legal, pero es la mitigación de los riesgos que sí lo son** (que el archivo desaparezca o se altere). El informe `t_f3c79142` concluye S3 Object Lock en modo `COMPLIANCE`, lifecycle a Glacier Instant Retrieval y CRR a una segunda cuenta; este documento **no** cambia esa decisión.

### 6.3 Cómo se hace cumplir el boundary

1. **Buckets y tokens separados.** El token `r2-media-prod-rw` solo puede escribir `yahpos-media-prod`; no ve el bucket privado ni ningún bucket legal.[3]
2. **Allowlist de `asset_type`.** El endpoint de presign solo acepta `products`, `logos`, `cms`, `categories` (público) y `work` (privado). No hay `prefix` libre.
3. **Prefijos reservados.** `sii/`, `dte/`, `caf/`, `certificados/`, `facturas/`, `contabilidad/`, `legal/`, `backups/` se rechazan en el backend y en un test de CI que busca strings prohibidos en el código de media.
4. **Sin lifecycle que pueda tocar legales.** No hay documentos legales en R2, así que ninguna regla de expiración puede destruirlos; la retención legal se gobierna en S3/Supabase.
5. **Revisión de PR.** Cualquier cambio que agregue un bucket, un prefijo o un token nuevo pasa por Infra; el boundary está en el checklist de la tarjeta.
6. **Bucket privado no es “cajón de sastre”.** Si un archivo tiene retención legal o PII, no entra: se queda en Supabase/S3. El bucket privado es para archivos de trabajo regenerables.

### 6.4 PII y residencia

- La media pública **no debe contener PII**: fotos de producto, logos y marketing. Si una imagen incluye personas identificables, requiere consentimiento y no es “media pública” por defecto.
- R2 no ofrece región en Chile.[16] Cualquier dato personal en R2 exige revisión legal (Ley 21.719) y una base de licitud; la recomendación es **no** usarlo para PII.
- El bucket privado debe tener lifecycle corto y acceso auditado; si se necesita PII, usar Supabase (con RLS) o S3 con la región/controles que correspondan.

---

## 7. Runbook de ejecución (copiar y pegar)

> **No ejecutar todavía.** Cada fase requiere la aprobación indicada. Los comandos asumen `wrangler` autenticado con el token break-glass y `CF_*` exportadas.

### Fase 0 — Aprobaciones y prerequisites

- [ ] Dueño aprueba: migración DNS, cambio de CSP en `src/proxy.ts`, creación de buckets/tokens, variables de producción.
- [ ] Cuenta Cloudflare con R2 habilitado; zona `yahpos.cl` creada (fase 1).
- [ ] Plan confirmado (Free/Pro; **no** se necesita Business).
- [ ] Ventana de mantenimiento para el cambio de NS.

### Fase 1 — DNS (detalle en §3.1)

- [ ] Exportar `vercel dns ls yahpos.cl`.
- [ ] Crear zona y registros (apex, `*`, `_acme-challenge` NS, CAA).
- [ ] Cambiar NS en NIC Chile.
- [ ] Verificar `dig` + `curl` + certificado wildcard.
- [ ] Rollback listo (NS de Vercel).

### Fase 2 — Buckets

```bash
# Requiere un token con Admin Read & Write (break-glass), no el de runtime.
npx wrangler r2 bucket create yahpos-media-prod
npx wrangler r2 bucket create yahpos-private-prod
npx wrangler r2 bucket create yahpos-media-staging
npx wrangler r2 bucket create yahpos-private-staging
npx wrangler r2 bucket create yahpos-media-dev
npx wrangler r2 bucket list
```

- [ ] Los cinco buckets existen.
- [ ] En cada bucket: **Public Development URL deshabilitado** (prod/staging).
- [ ] Lifecycle: abortar multipart > 7 días (default); `tmp/` > 7 días; `work/` > 30 días (dashboard → Object Lifecycle Rules).
- [ ] No crear bucket lock en media.

### Fase 3 — CORS

```bash
# Guardar la política de §2.2 en cors.prod.json
npx wrangler r2 bucket cors set yahpos-media-prod --file cors.prod.json
npx wrangler r2 bucket cors list yahpos-media-prod

# Staging y dev: mismos pasos con sus JSON
npx wrangler r2 bucket cors set yahpos-media-staging --file cors.staging.json
npx wrangler r2 bucket cors set yahpos-media-dev --file cors.dev.json
```

> El JSON de `wrangler` usa el esquema de la API (`{"rules":[{"allowed":{"origins":[],"methods":[],"headers":[]},"exposeHeaders":[],"maxAgeSeconds":…}]}`), no el esquema PascalCase del dashboard.[28] Si el CLI rechaza un campo, usar el dashboard (JSON de §2.2) y verificar con `cors list`.

- [ ] Preflight GET/PUT de §2.7 pasa.
- [ ] Origen no permitido no recibe `access-control-allow-origin`.
- [ ] Repetir después de 30 s si el cambio no se refleja.

### Fase 4 — Tokens y variables

- [ ] Crear `r2-media-prod-rw`, `r2-private-prod-rw`, `r2-media-staging-rw`, `r2-private-staging-rw`, `r2-media-dev-rw` (Object Read & Write, scoped).
- [ ] Crear `cf-cache-purge-prod` (Zone → Cache Purge).
- [ ] Crear `cf-cache-rules-deploy` (Cache Rules Edit + Account Rulesets Edit + Account Filter Lists Edit).
- [ ] Crear `r2-admin-breakglass` (Admin Read & Write) y guardarlo en el gestor de contraseñas.
- [ ] Cargar las variables de §4.5 en Vercel (Production/Preview/Development) y en `.env.local` solo las de dev.
- [ ] Verificar que ninguna variable R2 esté en `NEXT_PUBLIC_*`.
- [ ] Actualizar `src/lib/env.ts`, `scripts/lib/env-schema.mjs`, `.env.example` y `docs/env.md` (tarea de follow-up; el gate `env:check` debe quedar en paridad).

### Fase 5 — Custom domain y caché

- [ ] R2 → `yahpos-media-prod` → Settings → Custom Domains → Add `media.yahpos.cl` → Connect → estado **Active**.
- [ ] Repetir `media-staging.yahpos.cl` para staging.
- [ ] `r2.dev` deshabilitado en prod/staging.
- [ ] Transform Rule de headers de §3.2.
- [ ] Cache Rules C-1/C-2/C-3 de §3.3 (dashboard o API, listando antes las reglas existentes).
- [ ] Subir `health.txt` y verificar `cf-cache-status: HIT` en la segunda request.

### Fase 6 — App

- [ ] `next.config.ts`: `remotePatterns` con el host de media.
- [ ] `src/proxy.ts`: `img-src` + `connect-src` (aprobación del dueño; zona roja).
- [ ] Cliente S3 con `forcePathStyle: true` y `region: "auto"`.
- [ ] Endpoint de presign y confirmación de `t_1bb98457` desplegados.
- [ ] `npm run lint`, `npx tsc --noEmit`, `npm run build` (gates de infra).
- [ ] Deploy a staging; smoke test de upload/lectura.

### Fase 7 — Migración de assets

- [ ] Ejecutar el plan de `t_3ac07f3b` (inventario, checksums, cutover, rollback).
- [ ] Mantener las URLs viejas de Supabase durante la convivencia.
- [ ] Actualizar punteros en la DB; no borrar los originales hasta 30 días después.

### Fase 8 — Verificación final

```bash
# 1) CORS (tres casos de §2.7)
# 2) Cache headers
curl -sSI "https://media.yahpos.cl/stores/<id>/products/<uuid>.webp" | grep -Ei 'cache-control|cf-cache-status|content-type|etag'
# 3) Upload real con AWS CLI (usa un token de dev/staging, no prod)
AWS_DEFAULT_REGION=auto AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
  aws s3 cp ./test.webp "s3://yahpos-media-staging/stores/<id>/products/<uuid>.webp" \
  --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" \
  --content-type image/webp
# 4) Lectura pública
curl -sSI "https://media-staging.yahpos.cl/stores/<id>/products/<uuid>.webp" | head -20
# 5) Scope del token: el token de media NO debe poder leer el bucket privado
AWS_DEFAULT_REGION=auto AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
  aws s3 ls "s3://yahpos-private-prod" --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"
# Esperado: AccessDenied (403)
```

- [ ] Los tres casos de CORS pasan.
- [ ] `cache-control` y `cf-cache-status` presentes; segunda request = HIT.
- [ ] Upload y lectura pública funcionan.
- [ ] Token de media recibe 403 en el bucket privado.
- [ ] Consola del navegador sin violaciones de CSP.
- [ ] PWA: hard reload y verificar que una key nueva se ve.
- [ ] Rollback probado en staging: desactivar custom domain, volver `R2_MEDIA_BASE_URL` a Supabase, purgar.

---

## 8. Riesgos

| # | Riesgo | Prob. | Impacto | Mitigación | Dueño |
|---|---|---|---|---|---|
| R-01 | **Cache stale** tras reemplazar un asset (CDN, navegador o SW de 30 días) | Alta | Medio | Keys inmutables; purga por URL solo para nombres fijos; TTL table §3.4; hard reload en QA | Infra |
| R-02 | **CORS demasiado amplio** (`*` o wildcard de subdominio) | Media | Alto | Nunca `*`; `https://*.yahpos.cl` + slugs reservados; TTL corto; Content-Type firmado; monitoreo | Infra/Seguridad |
| R-03 | **CORS demasiado angosto**: falta `Content-Type`, checksum o `Cache-Control` en `AllowedHeaders` | Alta | Medio | Lista exacta §2.2; preflight tests en CI; staging con la misma política | Backend |
| R-04 | **Fuga de credenciales** (token en bundle, log, repo o captura) | Media | Alto | Server-only, secret scanning, redacción de presigned, permisos por bucket, rotación 90 días, revocación inmediata | Infra |
| R-05 | **Contenido privado en el bucket público** (drafts, facturas, PII) | Media | Alto | Buckets separados; allowlist de `asset_type`; prefijos reservados; CI; revisión de PR | Backend/Infra |
| R-06 | **Corte de DNS** al migrar `yahpos.cl` | Media | Alto | Exportar zona; `_acme-challenge`; TTL 300; ventana; rollback NS; no borrar Vercel | Infra |
| R-07 | **Doble proxy** Cloudflare→Vercel (nube naranja en `@`/`*`) | Media | Medio | DNS only en app; solo `media` proxied; monitorear IPs y `TRUSTED_PROXY_HOPS` | Infra |
| R-08 | **Caída de R2/CDN**: media no disponible | Baja | Medio | `stale-if-error`; monitor sintético; fallback a Supabase durante transición; status page | Infra |
| R-09 | **Borrado accidental** (sin versionado) | Media | Medio | Keys inmutables; lifecycle de basura; originales en Supabase 30 días; opcional bucket lock para prefijos críticos | Infra |
| R-10 | **Violación del boundary legal** (alguien sube un DTE a R2) | Baja | Alto | Tokens por bucket; prefijos prohibidos; CI; checklist de PR; bucket privado solo para archivos de trabajo | Infra/Backend |
| R-11 | **Upload roto para tenants con custom domain** | Alta | Medio | Decisión D-07: canonical host o allowlist dinámica; documentar el comportamiento | Backend |
| R-12 | **Subdominio de rol reclamado por un tenant** (`admin`, `pos`, `shop`) | Media | Medio | Reservar slugs en `stores.subdomain` (migración); validar en el registro | Backend |
| R-13 | **Costo/operación**: Class A/B o storage fuera de free tier | Baja | Bajo | Alertas de billing; cache hit ratio; 174 MB entra en free tier.[6] | Infra |
| R-14 | **Lock-in**: URLs/keys atadas a R2 | Baja | Bajo | Guardar keys, no URLs; S3 API estándar; presigned URLs portables | Backend |
| R-15 | **PWA muestra imagen vieja** aunque Cloudflare se purge | Media | Bajo | Keys inmutables; versión de SW; documentar “hard reload” en soporte | Frontend |

---

## 9. Decisiones abiertas

| ID | Decisión | Recomendación | Aprobador | Bloquea |
|---|---|---|---|---|
| D-01 | ¿Migrar `yahpos.cl` a Cloudflare o usar un dominio dedicado? | Migrar la zona (Free); la zona actual es pequeña y habilita `media.yahpos.cl` sin costo extra | Dueño | Fase 1 |
| D-02 | Host público: `media.yahpos.cl` vs `cdn.yahpos.cl` vs `assets.yahpos.cl` | `media.yahpos.cl` (claro y consistente con “media”) | Dueño | Fase 5 |
| D-03 | ¿Crear `yahpos-private-*` ahora o diferir? | Crear solo producción si hay un caso de uso confirmado sin retención legal; si no, diferir | Dueño/Backend | Fase 2 |
| D-04 | ¿Permitir SVG en el bucket público? | **No** en fase 1: solo raster (WebP/AVIF/PNG/JPEG). Si se necesita SVG, sanitizarlo server-side y servirlo con CSP sandbox | Frontend/Seguridad | Fase 6 |
| D-05 | ¿Automatizar la purga? | Solo para nombres fijos; las keys inmutables no la necesitan | Infra | Fase 6 |
| D-06 | ¿Permitir uploads desde previews de Vercel? | Host estable `preview.yahpos.cl` o no permitir; **nunca** `*.vercel.app` en prod | Dueño | Fase 3 |
| D-07 | Uploads desde custom domains de tenants | Canonical host para el panel en fase 1; allowlist dinámica en fase 2 | Backend/Dueño | Fase 6 |
| D-08 | ¿Aceptar jurisdicción R2 sin Sudamérica? | Sí para media pública; no para PII ni legal | Dueño/Legal | Fase 2 |
| D-09 | Dueño de la cuenta Cloudflare, billing y 2FA | Una cuenta de la empresa, con al menos dos owners y 2FA obligatorio | Dueño | Fase 0 |
| D-10 | TTL de logos: 1 año vs 30 días | 1 año con keys versionadas; el reemplazo es una key nueva | Frontend/Infra | Fase 3 |

---

## 10. Checklist de aceptación de este documento

- [x] Topología de buckets con nombres, entornos, separación público/privado y justificación.
- [x] CORS exacto para `*.yahpos.cl`, con apex, `app`, staging, dev y la advertencia de wildcards; cubre shop/admin/POS (rutas y futuros subdominios).
- [x] Exposición pública con custom domain, reglas de caché por tipo de asset, `Cache-Control`, invalidación y límites de purga.
- [x] Credenciales con permisos mínimos, separación dev/staging/prod, rotación y tabla de variables de entorno.
- [x] Límites operativos, consistencia y comportamiento ante fallos.
- [x] Boundary legal explícito: SII/DTE/CAF y retención legal **no** se replican en R2.
- [x] Riesgos listados (cache stale, CORS mal configurado, fuga de credenciales, DNS, boundary legal).
- [x] Runbook ejecutable con verificación y rollback por fase.
- [ ] Aprobación del dueño para ejecutar (fuera del alcance de este documento).

---

## Fuentes internas

- `src/proxy.ts` (CSP por request; bloqueo de `/admin`, `/pos`, `/vender` en el dominio raíz).
- `next.config.ts` (`images.remotePatterns`, reglas PWA `static-image-assets`).
- `docs/operacion/DEV_LOCALHOST_WINDOWS.md` (`*.localhost` y `*.localtest.me:3000` en dev).
- `docs/operacion/multitenancy-analysis.md` (resolución de tenant, `custom_domain`, P1-13/P1-14).
- `supabase/migrations/017_domain_management.sql` (`subdomain UNIQUE`; no hay lista de slugs reservados).
- Informe `t_f3c79142` — retención DTE: R2 bucket locks vs S3 Object Lock.
- Diseños hermanos: `t_1bb98457` (presigned uploads) y `t_3ac07f3b` (inventario/costos/migración).

---

## Sources

[1] https://developers.cloudflare.com/r2/buckets/cors — Cloudflare R2 - Configure CORS
[2] https://developers.cloudflare.com/r2/buckets/public-buckets — Cloudflare R2 - Public buckets
[3] https://developers.cloudflare.com/r2/api/tokens — Cloudflare R2 - Authentication (API tokens)
[4] https://developers.cloudflare.com/r2/platform/limits — Cloudflare R2 - Limits
[5] https://developers.cloudflare.com/r2/api/s3/presigned-urls — Cloudflare R2 - Presigned URLs
[6] https://developers.cloudflare.com/r2/pricing — Cloudflare R2 - Pricing
[7] https://developers.cloudflare.com/cache/how-to/purge-cache — Cloudflare - Purge cache (limits)
[8] https://developers.cloudflare.com/cache/concepts/default-cache-behavior — Cloudflare - Default cache behavior
[9] https://developers.cloudflare.com/r2/reference/consistency — Cloudflare R2 - Consistency model
[10] https://developers.cloudflare.com/r2/api/s3/api — Cloudflare R2 - S3 API compatibility
[11] https://developers.cloudflare.com/r2/objects/upload-objects — Cloudflare R2 - Upload objects
[12] https://developers.cloudflare.com/r2/buckets/object-lifecycles — Cloudflare R2 - Object lifecycles
[13] https://developers.cloudflare.com/r2/api/s3/temporary-credentials — Cloudflare R2 - Temporary credentials
[14] https://developers.cloudflare.com/r2/buckets/bucket-locks — Cloudflare R2 - Bucket locks
[15] https://developers.cloudflare.com/r2/buckets/create-buckets — Cloudflare R2 - Create new buckets
[16] https://developers.cloudflare.com/r2/reference/data-location — Cloudflare R2 - Data location
[17] https://developers.cloudflare.com/cache/how-to/cache-rules/settings — Cloudflare - Cache Rules settings (Edge/Browser TTL)
[18] https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file — Cloudflare - Purge by single-file
[19] https://www.cloudflare.com/r2-service-level-agreement — Cloudflare R2 - Service Level Agreement
[20] https://developers.cloudflare.com/r2/reference/durability — Cloudflare R2 - Durability
[21] https://developers.cloudflare.com/cache/how-to/cache-rules/create-api — Cloudflare - Create a cache rule via API
[22] https://developers.cloudflare.com/cache/concepts/cache-control — Cloudflare - Origin Cache Control
[23] https://developers.cloudflare.com/dns/zone-setups/partial-setup/setup — Cloudflare - CNAME setup (partial), plan availability
[24] https://developers.cloudflare.com/dns/zone-setups/subdomain-setup — Cloudflare - Subdomain setup (availability)
[25] https://developers.cloudflare.com/dns/zone-setups/subdomain-setup/setup — Cloudflare - Subdomain delegation and setups
[26] https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl — Cloudflare - Universal SSL
[27] https://developers.cloudflare.com/fundamentals/api/reference/permissions — Cloudflare - API token permissions
[28] https://developers.cloudflare.com/api/resources/r2/subresources/buckets/subresources/cors/methods/update — Cloudflare API - Set Bucket CORS Policy
[29] https://developers.cloudflare.com/api/resources/cache/methods/purge — Cloudflare API - Purge Cached Content
[30] https://developers.cloudflare.com/r2/api/error-codes — Cloudflare R2 - Error codes (bucket uniqueness)
[31] https://vercel.com/docs/domains/working-with-domains/add-a-domain — Vercel - Adding & Configuring a Custom Domain
[32] https://vercel.com/docs/domains/troubleshooting — Vercel - Troubleshooting domains (A/CNAME values)
