# Decisión: media pública en Cloudflare R2

> **Estado: SPIKE — propuesta para decisión del dueño. NO implementar todavía.**
> No se creó ningún bucket, token, registro DNS ni regla de caché. No se movió ningún archivo. No se aplicó ninguna migración. No se tocó código de producción.

| Campo | Valor |
|---|---|
| Tarjeta | `t_684cef1f` — Síntesis del spike R2 |
| Spike raíz | `t_b2a0fb8d` — R2 media storage con presigned uploads |
| Documentos que consolida | `t_1bb98457` (presigned uploads, 980 líneas) · `t_7db3daf4` (capa R2/CDN/CORS, 912 líneas) · `t_3ac07f3b` (costos y migración, 641 líneas) |
| Fecha | 2026-12-01 |
| Base de código verificada | `a919f63` para los documentos hijos; los chequeos de §11.2 se hicieron sobre el árbol actual (`backend/t_c409b21f`) |
| Alcance | Documento de decisión. **No ejecuta nada.** |
| Audiencia | Dueño del producto. Se lee solo, sin los tres documentos hijos. |

**Regla de lectura.** Lo que dice "medido" salió de leer el repositorio, el sistema de archivos, producción o un price list público. Lo que dice "estimado" es una estimación gruesa de esfuerzo, no una medición. Lo que dice "no verificado" requiere una prueba real en staging antes de implementar. Los IDs `U-xx` remiten al registro de decisiones (§6); los `R-xx` a riesgos (§7); los `X-xx` a contradicciones resueltas (§9).

**Fuentes y copia local.** Los documentos hijos viven en:

- `docs/operacion/futuro/diseno-presigned-uploads-r2.md` (flujo de subida y contrato de API)
- `docs/operacion/r2/costos-y-plan-migracion.md` (inventario, costos, fases de migración)
- `docs/operacion/r2/diseno-capa-r2.md` (topología, CORS, CDN, credenciales) — copia textual del adjunto de `t_7db3daf4`, con su SHA-256 registrado en §11

---

## 1. Resumen ejecutivo (10 líneas)

1. Se propone mover la media pública de YAHPOS —**1.742 fotos de producto + 74 assets = 199.068.037 B (0,1991 GB)** *(medido)*— de `public/` en Vercel a **Cloudflare R2**, servida por `media.yahpos.cl`, y reemplazar las tres vías de escritura actuales por un único flujo de **presigned PUT** con confirmación en el servidor.
2. **Por qué R2:** el set entra en el free tier (10 GB-mes) y el egress es **USD 0,00** en todas las clases, así que el costo mensual es **USD 0,00** a 1x, 3x y 10x; el mismo set en S3 cuesta USD 0,94–9,44/mes, dominado por egress.
3. **El valor no es el ahorro de hoy** (todo es ~USD 0): es quitar el precipicio del plan Vercel **Hobby** —100 GB/mes de Fast Data Transfer, sin overage, y al excederlo el proyecto se **pausa 30 días**— y sacar la media de cada deploy (~197 MiB) y del historial de git (196,63 MiB).
4. Se agrega capacidad que hoy no existe: **subir imágenes desde admin/POS sin redeploy**, con validación de MIME real, tamaño y pertenencia a tienda, y keys inmutables por asset.
5. **Arquitectura:** dos buckets de producción —`yahpos-media-prod` (público, solo lectura vía `media.yahpos.cl`) y `yahpos-uploads-prod` (privado, subidas sin confirmar, lifecycle 1 día)— replicados por entorno, con tokens Account-owned por bucket y permiso `Object Read & Write`.
6. **Flujo:** el navegador pide la URL firmada a `/api/media/uploads`, hace `PUT` contra el **endpoint S3** de R2 (nunca contra el CDN) y el backend confirma con `HeadObject` + magic bytes + `CopyObject` al bucket público; el objeto nace con `Cache-Control: immutable` y key UUID.
7. **Bloqueante #1 — DNS:** `yahpos.cl` está en Vercel DNS y el custom domain de R2 exige una zona Cloudflare de la misma cuenta; hay que **migrar la zona** (Free, registros de la app en DNS-only) o usar un dominio dedicado (~USD 10–13/año). Sin esto no hay host público de producción: `r2.dev` no sirve para producción.
8. **Bloqueante #2 — aplicación:** la CSP de `src/proxy.ts` y `images.remotePatterns` de `next.config.ts` no conocen el host de media ni el endpoint S3; sin esos cambios el navegador **bloquea el PUT por CSP** (no por CORS) y las imágenes no renderizan (400 del optimizador).
9. **Lo que NO se mueve:** SII/DTE/CAF, XML firmados, PDF de facturas, archivos de proveedor y todo documento con retención legal siguen en **Supabase/S3 con Object Lock**; R2 no tiene Object Lock ni versionado, y el contrato de upload rechaza los prefijos legales por allowlist + `CHECK`.
10. **Qué se pide:** aprobar el spike y firmar las **6 decisiones bloqueantes** de §6.1; la implementación son **~11–17 persona-días estimadas** en dos rieles paralelos, con rollback por flag en ~2 minutos y 30 días de convivencia antes de retirar nada.

---

## 2. Qué se decide hoy (y qué no)

### 2.1 Decisión recomendada

**APROBAR el spike y firmar §6.1. No ejecutar todavía.** La implementación empieza recién cuando existan: (a) la cuenta Cloudflare de la empresa con 2FA y dos owners, (b) la decisión de DNS, y (c) la autorización explícita del dueño para tocar `src/proxy.ts` y `next.config.ts` (zonas rojas).

### 2.2 Las cuatro firmas que desbloquean todo

| # | Firma | Qué habilita | Sin esto |
|---|---|---|---|
| 1 | Arquitectura objetivo: 2 buckets + `media.yahpos.cl` + keys inmutables | Fases 2–7 y riel U | No hay destino ni contrato |
| 2 | DNS: migrar `yahpos.cl` a Cloudflare **o** comprar dominio dedicado | Fase 1 | No hay host público de producción |
| 3 | Cuenta Cloudflare empresa (billing, 2 owners, 2FA) + autorización de tokens | Fase 2 | No se pueden crear buckets |
| 4 | Optimizar antes de migrar (WebP q80 + 800 px, −79,1 %) | Fase 3 | Se migran 169 MiB en vez de ~35 MiB |

### 2.3 Lo que este documento NO decide

No decide el diseño de UI del panel de media, no decide el pipeline de variantes (thumbnails), no decide la purga del historial de git (U-18) y no decide la migración de `catalog.json` (U-17). Todo eso está en §8.

---

## 3. Arquitectura consolidada

### 3.1 Diagrama

```mermaid
flowchart LR
  subgraph B["Navegador — admin / POS / shop"]
    U["Usuario autenticado"]
    IMG["Imagen renderizada"]
  end

  subgraph V["Vercel — Next.js"]
    API["API /api/media/*<br/>uploads · complete · assets · cron"]
    DB[("Postgres<br/>media_assets")]
    FLAG{{"R2_MEDIA_BASE_URL<br/>vacío = legacy local"}}
  end

  subgraph CF["Cloudflare — cuenta empresa"]
    UP["R2 yahpos-uploads-prod<br/>PRIVADO · lifecycle 1 día"]
    MED["R2 yahpos-media-prod<br/>PÚBLICO solo lectura"]
    CDN["CDN + Cache Rules<br/>media.yahpos.cl"]
  end

  subgraph L["Archivo legal — NO se mueve"]
    LEG["Supabase Storage / S3<br/>Object Lock · DTE · CAF · XML · PDF"]
  end

  U -->|"1 POST presign"| API
  API -->|"2 INSERT pending"| DB
  API -->|"3 URL firmada 300 s"| U
  U -->|"4 PUT al endpoint S3 (no al CDN)"| UP
  U -->|"5 POST complete"| API
  API -->|"6 HeadObject + magic bytes"| UP
  API -->|"7 CopyObject REPLACE"| MED
  API -->|"8 UPDATE active"| DB
  IMG -->|"GET"| CDN
  CDN -->|"cache miss"| MED
  FLAG -.-> IMG
  LEG -.->|"PROHIBIDO: no se replica"| MED
```

**Lectura del diagrama.** El camino de **escritura** (1–8) es el flujo nuevo de `t_1bb98457` y pasa por el endpoint S3, no por el CDN. El camino de **lectura** es el CDN. La media ya migrada (`catalog/{sku}.{ext}`) usa solo el camino de lectura. El archivo legal no toca R2 en ningún punto.

### 3.2 Componentes y responsable

| Componente | Qué es | Responsable | Estado |
|---|---|---|---|
| Cuenta Cloudflare (billing, 2 owners, 2FA) | Cuenta de la empresa, no personal | Dueño | Decisión U-25 |
| Zona DNS `yahpos.cl` | Nameservers, registros, `_acme-challenge` | Infra | Decisión U-01 |
| Bucket `yahpos-media-{env}` | Público, solo lectura, custom domain | Infra | Decisión U-02/U-03 |
| Bucket `yahpos-uploads-{env}` | Privado, subidas sin confirmar, lifecycle 1 día | Infra | Decisión U-03 |
| CORS del bucket público | Orígenes `*.yahpos.cl` + apex + app; PUT con `If-None-Match`/`Content-Length` | Infra | Decisión U-06 |
| Custom domain + TLS | `media.yahpos.cl` (no `r2.dev`) | Infra | Fase 2 |
| Cache Rules + Transform Headers | 1 año para keys inmutables; `nosniff` + CSP sandbox | Infra | Fase 2 |
| Tokens R2 y variables de entorno | Account-owned, uno por bucket/entorno, rotación 90 días | Infra (valores) + Backend (`env.ts`) | Fase 2 |
| API de presigned uploads | 5 endpoints (`uploads`, `complete`, `assets`, `DELETE`, `cron`) | Backend | Riel U, U-05…U-09 |
| Migración `media_assets` (053 o siguiente libre) | Tabla, CHECKs, índices, RLS | Infra/Backend (ADR-003) | Riel U |
| Librerías `keys/limits/urls/r2` | Construcción de keys, límites, firma SigV4 | Backend | Riel U |
| CSP en `src/proxy.ts` | `img-src` + `connect-src` con CDN y endpoint S3 | Infra + dueño (zona roja) | Decisión U-15 |
| `images.remotePatterns` y versión del SW | Host del CDN; bump de caché del service worker en el cutover | Infra/Frontend | Decisión U-15 |
| Normalización de referencias + `R2_MEDIA_BASE_URL` | Keys en DB, flag de lectura, rewrite de compatibilidad | Backend | Decisión U-19 |
| Migración de los 1.814 objetos | Manifiesto, optimización, carga, verificación por hash | Infra | Riel M, fases 3–5 |
| Monitoreo | Sintético `/health.txt`, hit ratio, 5xx, Class A/B, 403 | Infra | Fase 2 |
| Boundary legal SII/DTE/CAF | Nada legal entra a R2; prefijos prohibidos + CI | Dueño/Legal + Backend | Vigente, no se toca |
| Documentación | Este documento + los tres hijos + `docs/env.md` | Docs | Esta tarea |

### 3.3 Topología final (resuelve X-01, X-02)

| Bucket | Entorno | Público | Custom domain | Contenido | Lifecycle |
|---|---|---|---|---|---|
| `yahpos-media-prod` | Producción | Sí (solo lectura) | `media.yahpos.cl` | `stores/…`, `catalog/…`, `platform/…` | basura 30–90 días |
| `yahpos-uploads-prod` | Producción | **No** | Ninguno | `staging/{store_id}/{uuid}.{ext}` | borrar a **1 día** |
| `yahpos-media-staging` | Staging | Sí | `media-staging.yahpos.cl` | copia de staging | `tmp/` 7 días |
| `yahpos-uploads-staging` | Staging | **No** | Ninguno | subidas de staging | 1 día |
| `yahpos-media-dev` | Desarrollo | Opcional | Ninguno (Miniflare) | assets de dev | — |
| `yahpos-private-{env}` | Cualquiera | No | Ninguno | archivos de trabajo sin retención legal | **diferido** (U-04) |

**Por qué no un bucket único con prefijos.** El acceso público en R2 es **por bucket**, no por prefijo: conectar un custom domain publica *todas* las keys del bucket. Un prefijo `private/` dentro del bucket público sería público de facto. Además, los tokens se acotan por bucket, de modo que el token de media no puede escribir en el de subidas. Costo de los buckets extra: **USD 0** (los primeros 100.000 son gratuitos). El documento de costos proponía un bucket con prefijos (`B-D2`); se descarta por esta razón — ver X-01.

**Por qué dos buckets de "staging" distintos.** El documento de costos llamó "staging" al área de subidas sin confirmar y el documento de capa llamó "staging" al *entorno* de staging. Son cosas distintas: el primero es `yahpos-uploads-{env}` (privado, lifecycle 1 día); el segundo es `yahpos-media-staging` (entorno). Ver X-02.

### 3.4 Esquema de keys (resuelve X-05, X-06)

```text
# Bucket público — objetos publicados
stores/{store_id}/{segmento}/{uuid}.{ext}      # media de una tienda (inmutable)
catalog/{sku}.{ext}                            # catálogo maestro cross-tenant (migrado, sin uploads)
platform/cms/{uuid}.{ext}                      # CMS de plataforma / compartido entre tiendas

# Bucket privado de subidas
staging/{store_id}/{uuid}.{ext}                # subida sin confirmar; lifecycle 1 día
```

| `kind` (DB) | `segmento` (key) | Bucket | Ejemplo |
|---|---|---|---|
| `product_image` | `products` | media | `stores/8f1c…/products/0192f3a1-….webp` |
| `store_logo` | `logos` | media | `stores/8f1c…/logos/0192f3a1-….webp` |
| `site_asset` | `cms` | media | `stores/8f1c…/cms/0192f3a1-….webp` |
| `category_image` (opcional) | `categories` | media | `stores/8f1c…/categories/0192f3a1-….webp` |
| — (migración) | `catalog` | media | `catalog/7804454001506.webp` |
| — (plataforma) | `platform/cms` | media | `platform/cms/0192f3a1-….webp` |

**Por qué el segmento es plural y el `kind` no.** El `kind` es el enum de la base (`product_image`, `store_logo`, `site_asset`); el segmento de la key es lo que ve el CDN y lo que matchea la Cache Rule `C-1` (`products|logos|cms|categories`). Si la key usara `product_image`, la regla de caché no aplicaría y los assets de tienda perderían el TTL de un año. El mapeo es una tabla, no una convención implícita, y el `CHECK` de `object_key` debe implementarlo. Ver X-05.

**Reglas de la key:** `store_id` y `uuid` los genera o valida el servidor (nunca vienen del cliente); la extensión se deriva del MIME validado, no del `filename`; prohibidos `..`, `/` inicial, doble slash, `%2e`, caracteres de control y keys > 1.024 B; el nombre original solo se guarda para *display* y auditoría. El `catalog/{sku}.{ext}` usa el SKU/EAN del catálogo maestro y **no** es un namespace de subida: no se firma nunca.

### 3.5 Flujo de subida (contrato, no código)

1. `POST /api/media/uploads` con `{store_id?, kind, filename, content_type, size_bytes, checksum_sha256?}`. El servidor valida sesión → rol → pertenencia a tienda → Zod `.strict()` → límites por `kind`, inserta `media_assets` en `pending` y devuelve una URL firmada de **300 s** (techo 900 s).
2. El navegador hace `PUT` a esa URL contra `https://<account>.r2.cloudflarestorage.com` con `Content-Type`, `If-None-Match: *` y, si U-07 se aprueba, `Content-Length`. **Nunca** contra `media.yahpos.cl`.
3. `POST /api/media/uploads/{asset_id}/complete`: el servidor hace `HeadObject` en el bucket privado, compara tamaño exacto, lee los primeros 32 bytes (magic bytes) para validar el MIME real, verifica checksum si vino, copia con `CopyObject` + `MetadataDirective: REPLACE` (fija `Content-Type` y `Cache-Control: public, max-age=31536000, immutable`), borra el objeto de staging y marca la fila `active`.
4. `GET /api/media/assets` lista por tienda; `DELETE /api/media/assets/{id}` es *soft delete* con verificación de referencias (409 si está en uso); `/api/cron/media-sweep` marca `expired` y reconcilia huérfanos con `CRON_SECRET` fail-closed.
5. Los objetos `pending` **nunca** son visibles en el catálogo: la URL final no existe hasta el `CopyObject`.

**Estados:** `pending → active → superseded`; `pending → rejected | expired`; `active → deleted`. Sin transiciones hacia atrás. Un asset no cambia de contenido jamás: el reemplazo es un asset nuevo con key nueva.

### 3.6 Flujo de lectura y cutover

- La DB guarda **keys** (`catalog/…`, `stores/…`), no URLs absolutas. El render resuelve `url = R2_MEDIA_BASE_URL ? base + '/' + key : ruta legacy`.
- `R2_MEDIA_BASE_URL` vacío ⇒ todo sigue leyéndose de `public/data/images` como hoy. Es el rollback de nivel 0 (~2 minutos).
- `NEXT_PUBLIC_MEDIA_BASE_URL` es el espejo para componentes cliente; ambos con el mismo valor.
- Para URLs viejas cacheadas en navegadores y PWA, un `rewrite` de `/data/images/:path*` al CDN durante 30 días, más un bump de la versión de caché del service worker en el deploy del cutover.

---

## 4. Costos

### 4.1 Inventario medido

| Ítem | Objetos | Bytes | Equivalencia |
|---|---:|---:|---|
| Fotos de producto (`public/data/images`) | 1.742 | 177.430.296 | 169,21 MiB · 0,1774 GB |
| Resto de `public/` (logos, POS, CMS, iconos, raíz) — excluye `public/data/catalog.json` | 74 | 21.637.741 | 20,64 MiB · 0,0216 GB |
| **Total físico** (ver nota: 2 artefactos de build no se migran) | **1.816** | **199.068.037** | **189,85 MiB · 199,07 MB · 0,1991 GB** |
| Duplicados exactos | 11 | 2,20 MiB | recuperables con dedupe |

Distribución de las fotos: `png` 655 (129,21 MiB, 76,3 %), `jpg` 650 (31,60 MiB), `webp` 437 (8,40 MiB). Promedio 101.854 B; mediana 48.374 B; p99 532.978 B; máximo 1.155.494 B. Verificación referencial contra producción: **1.742 referencias = 1.742 archivos, 0 huérfanas, 0 faltantes**.

**Nota de inventario (re-medido al cerrar el spike).** Tres correcciones de alcance que el implementador necesita antes de armar el manifiesto:

- `public/data/catalog.json` (**7.885.801 B**) queda **fuera** del inventario por U-17: no se migra. Si se moviera, el total sería 206.953.838 B.
- `public/sw.js` (173.495 B) y `public/workbox-1a01e641.js` (22.764 B) son **artefactos de build** versionados en git que se regeneran en cada `npm run build`, y `src/components/pos/PwaManager.tsx:23` registra `/sw.js` **same-origin**: mover el service worker a `media.yahpos.cl` rompe el scope de la PWA. **No se migran.**
- Set real a mover: **1.814 objetos / 198.871.778 B** (189,66 MiB · 0,1852 GiB). Los 1.816 de la tabla son el total físico de `public/` menos `catalog.json`.

### 4.2 Comparación con el estado actual

| Opción | Costo marginal de la media | Límite operativo | Riesgo |
|---|---:|---|---|
| **Hoy:** `public/` en Vercel Hobby | **USD 0** | 100 GB FDT/mes; 5.000 transformaciones de imagen | **Pausa de 30 días** al exceder; cada deploy sube ~197 MiB |
| **R2 + Cloudflare** | **USD 0** | 10 GB-mes; 10 M Class B/mes; egress gratis | DNS a resolver una vez |
| S3 + egress | USD 0,94–9,44/mes | — | egress escala lineal (USD 0,09/GB) |
| Supabase Storage (Pro) | USD 0 marginal | 100 GB storage; 250 GB cached egress | +USD 10/mes por custom domain |
| Supabase Free | forzaría Pro = **USD 25/mes** | 5 GB egress | upgrade obligado |
| Vercel Pro | USD 20/mes | 1 TB Flat Rate CDN | sin ahorro frente a R2 |

Escenarios (mismo factor aplicado a bytes y tráfico; supuesto de trabajo, no medición):

| Escenario | Almacenado | Egress/mes | R2 | S3 | Vercel |
|---|---:|---:|---:|---:|---|
| 1x (hoy) | 0,1991 GB | 10 GB | **USD 0,00** | USD 0,94 | USD 0 (riesgo de pausa) |
| 3x | 0,5972 GB | 30 GB | **USD 0,00** | USD 2,83 | USD 0 (riesgo de pausa) |
| 10x | 1,9907 GB | 100 GB | **USD 0,00** | USD 9,44 | Pro USD 20 o pausa |

**Migración:** 1.814 `PUT` = USD 0,0082, por debajo del free tier de 1 M Class A ⇒ **USD 0,00**. Los `DELETE` son gratuitos. CDN, Cache Rules (10 en plan Free), TLS y custom domain: USD 0. Si se elige dominio dedicado: ~USD 10–13/año.

**Veredicto económico:** R2 no gana por precio hoy (todo es ~USD 0); gana por **techo**. Es la única opción donde el costo marginal del próximo TB de imágenes sigue siendo cero y donde la media deja de viajar en cada deploy.

### 4.3 El costo real es el esfuerzo, no la factura

La factura de R2 es USD 0,00/mes. El costo es trabajo de ingeniería (**~11–17 persona-días estimados**, §5.4) más el riesgo operativo del corte de DNS. Esa es la comparación honesta: no se migra para ahorrar USD 0,94/mes, se migra para no quedar pausado 30 días y para habilitar subidas sin redeploy.

### 4.4 Optimización antes de migrar (medida sobre 60 archivos)

| Muestra | Antes | Después | Ahorro |
|---|---:|---:|---:|
| 40 PNG → WebP q80 | 8.098.905 B | 1.551.722 B | 80,8 % |
| 20 JPG → WebP q80 | 819.092 B | 537.360 B | 34,4 % |
| 40 PNG → WebP q80 + 800 px | 8.098.905 B | 830.100 B | 89,8 % |
| 20 JPG → WebP q80 + 800 px | 819.092 B | 355.512 B | 56,6 % |
| **Proyección al set completo** | 169,21 MiB | **35,36 MiB** | **−79,1 %** |

Los PNG miden en promedio 978 × 978 px y se pintan en tarjetas de ~170 px; el resize no pierde calidad visible en catálogo. **Supuesto A5:** la proyección extrapola la muestra; exige muestreo visual antes de aplicar (criterio de salida de F3). Impacto: el volumen facturable baja de 0,1774 GB a **0,0371 GB** y el egress por visita cae ~79 %.

---

## 5. Plan por fases

### 5.1 Dos rieles que comparten solo el principio

El spike mezcla dos trabajos que **no dependen uno del otro**:

- **Riel M — Migración de la media existente.** Mueve los 1.814 objetos y cambia la forma de leerlos. No necesita la API de subida. Es el que quita el precipicio de Vercel.
- **Riel U — Nuevo flujo de subida.** Construye el presigned upload, `media_assets` y el panel. No necesita que la migración haya terminado.

Comparten **F0 (decisiones), F1 (DNS) y F2 (buckets/CORS/CDN)**. Después pueden correr en paralelo con dos responsables distintos. El catálogo maestro migrado **no** crea filas en `media_assets`: es un espejo estático con su propio `key-map`, y eso es lo que permite que el riel M no espere al riel U (ver X-06).

### 5.2 Fases del riel M — migración

| Fase | Objetivo | Esfuerzo *(estimado)* | Depende de | Criterio de go-live | Rollback |
|---|---|---|---|---|---|
| **F0** | Firmar decisiones y crear la cuenta Cloudflare | 0,5 d | — | U-01…U-06 firmadas; cuenta con 2 owners, 2FA y billing | n/a |
| **F1** | Migrar DNS a Cloudflare (o dominio dedicado) | 0,5 d + ventana 24–48 h | F0 (U-01, U-25) | `dig NS` = Cloudflare; apex y `*` resuelven a Vercel; app y una tienda responden 200/307; `_acme-challenge` delegado a Vercel; certificado wildcard vigente | Volver NS a `ns1/ns2.vercel-dns.com`; no borrar la zona de Vercel por 30 días |
| **F2** | Buckets, CORS, tokens, custom domain, cache rules y headers | 0,5–1 d | F1, U-02/U-03/U-06, U-24 | `media.yahpos.cl` en estado Active; 3 pruebas de CORS OK; el token de media **no** puede leer el bucket de subidas (403); `r2.dev` desactivado; `curl -I` devuelve el `Cache-Control` esperado; `nosniff` + CSP sandbox activos | Desactivar el custom domain (~2 min); borrar buckets si no hay datos |
| **F3** | Manifiesto, optimización y `key-map` | 1,5–2,5 d | F0 (U-05, U-16) | 1.814 líneas de manifiesto (1.816 físicos − `sw.js`/`workbox`); suma de bytes = 198.871.778 (o el set optimizado); `key-map.csv` con 0 colisiones y 0 keys inválidas; set optimizado ≤ 40 MiB con QA visual de 20 imágenes | Borrar el directorio de staging; `public/` intacto |
| **F4** | Carga a R2 y verificación de integridad | 0,5–1 d | F2, F3 | 1.814 objetos y 198.871.778 B exactos; hash 100 % coincidente; 200/200 `HEAD` con 200 OK y `Content-Type` correcto; header de caché correcto; factura R2 = USD 0,00 | `rclone delete` solo tras 90 días; el original sigue en `public/` |
| **F5** | Normalizar referencias, activar flag y cutover canario | 1–1,5 d | F4, U-15, U-19 | 0 filas con `image like '/data/images/%'` en `products` y `master_catalog_products`; tienda canario 24 h con 0 404 nuevos, hit ratio ≥ 95 %, p95 TTFB ≤ 150 ms; simulacro de rollback < 5 min | Rollback nivel 0: vaciar `R2_MEDIA_BASE_URL` (~2 min); nivel 1: revertir desde `_bak_products_image_*` (~5 min) |
| **F6** | Convivencia | 0 d activos (30 días de espera) | F5 | 30 días sin requests a `/data/images/*` en logs de Vercel | Cualquiera de los niveles anteriores |
| **F7** | Retiro | 0,5 d | F6; U-18 es decisión aparte | Deploy de Vercel baja ≥ 150 MiB; `.git` no crece; R2 estable | Restaurar desde el commit anterior (los archivos siguen en git) |

**Nota de F3:** `scripts/media-manifest.mjs` **no existe** en el repositorio. El documento de costos incluye solo el extracto; escribirlo y probarlo es parte del esfuerzo de esta fase. *(verificado: `ls scripts/media-manifest.mjs` → no existe)*

### 5.3 Fases del riel U — presigned uploads

| Fase | Objetivo | Esfuerzo *(estimado)* | Depende de | Criterio de go-live | Rollback |
|---|---|---|---|---|---|
| **FU1** | Librerías, migración `media_assets` y 5 endpoints | 3–5 d | F2, U-05/U-07/U-08/U-09/U-11/U-12/U-21/U-22 | Definition of done de 12 ítems completo; `tsc --noEmit` y eslint sin errores nuevos; migración aplicada y revertida en lab Postgres; 26 casos de prueba (positivos y negativos) en verde; T-1…T-6 documentados | Revertir la migración; los endpoints quedan detrás de `503 media_not_configured` si falta configuración |
| **FU2** | Consumidores, panel mínimo y endurecimiento | 1,5–2 d | FU1 | Ningún write de media desde el navegador fuera del flujo; `products.image` valida host/owner; H-6 (guardar branding borra `site_content`) corregido con test de regresión | Revertir el commit; el flujo viejo sigue existiendo hasta el retiro |
| **FU3** | Pruebas de mecanismos R2 y E2E en staging | 1–1,5 d | FU1, FU2 | Matriz Chrome/Edge/Safari/iOS Safari/Firefox para `Content-Length`; `CopyObject` cross-bucket confirmado; `If-None-Match` ⇒ 412; lifecycle borra a 1 día; `Range` funciona; preflight con `If-None-Match` OK | n/a (solo staging) |
| **FU4** | Go-live por tienda | 0,5–1 d + 7 días de observación | FU3 | 1 tienda durante 7 días: ≥ 99 % de subidas exitosas, 0 incidentes cross-tenant, 5xx < 1 %, alertas de storage sin disparar | Apagar el flag de la tienda; el flujo viejo sigue disponible |

### 5.4 Esfuerzo y calendario

| Riel | Persona-días *(estimado)* | Calendario |
|---|---|---|
| Compartido (F0–F2) | 1,5–2,5 | Semana 1 |
| Riel M (F3–F7) | 3,5–5,5 | Semanas 1–2 + 30 días de convivencia |
| Riel U (FU1–FU4) | 6–9,5 | Semanas 2–4 (paralelo al riel M) |
| **Total** | **11–17** | **4–6 semanas de trabajo activo + 30 días de soak** |

La estimación es **gruesa y no medida**: se basa en la lista de 12 ítems del DoD, 26 casos de prueba, 5 endpoints, 4 librerías, 1 migración, 1 script de manifiesto y 1 migración de DNS. No incluye tiempo de revisión del dueño ni la ventana de propagación DNS. **No está valorizada en dinero** porque no hay tarifa definida.

---

## 6. Registro de decisiones

> Cada decisión tiene **una recomendación por defecto** para que el implementador no se bloquee. Cambiarla exige que el aprobador indicado la firme en el Kanban o en un ADR. La columna "Origen" traza al ID del documento hijo (`A-D*` = presigned, `B-D*` = costos, `C-D*` = capa R2).

### 6.1 Bloqueantes — sin estas no se empieza

| ID | Decisión | Recomendación (default) | Aprueba | Bloquea | Origen |
|---|---|---|---|---|---|
| **U-01** | ¿Cómo se consigue un host en Cloudflare: migrar `yahpos.cl` o dominio dedicado? | **Migrar la zona** `yahpos.cl` a Cloudflare Free, con los registros de la app en **DNS only** y `_acme-challenge` delegado a Vercel. Fallback: dominio dedicado (~USD 10–13/año) si el dueño no acepta tocar los NS | Dueño | F1 | B-D1, C-D01 |
| **U-02** | Nombre del host público | **`media.yahpos.cl`** (no `cdn.` ni `assets.`; `r2.dev` desactivado en producción) | Dueño | F2 | C-D02 |
| **U-03** | Topología de buckets | **Dos buckets por entorno**: `yahpos-media-{env}` (público) + `yahpos-uploads-{env}` (privado, lifecycle 1 día). **No** un bucket único con prefijos | Dueño + Infra | F2 | A-D1, B-D2, C-D01 |
| **U-04** | ¿Crear el bucket privado de archivos de trabajo (`yahpos-private-*`) ahora? | **Diferir** hasta que exista un caso de uso confirmado sin retención legal | Dueño | — | C-D03 |
| **U-05** | Esquema de keys definitivo | `stores/{store_id}/{segmento}/{uuid}.{ext}` + `catalog/{sku}.{ext}` + `platform/cms/{uuid}.{ext}`; segmento plural mapeado desde `kind` (§3.4) | Backend + Infra | F3, FU1 | A §4.1, B-D3, C §1.2 |
| **U-06** | Política CORS exacta | La de C §2.2 **más** `If-None-Match` y `Content-Length` en `AllowedHeaders` del `PUT`; `ExposeHeaders: ETag`; nunca `*`, nunca `http://`, nunca `*.vercel.app` | Infra | F2, FU1 | C §2.2 + A DEP-3 |

### 6.2 Resto de las decisiones (producto, seguridad, operación y plataforma)

| ID | Decisión | Recomendación (default) | Aprueba | Bloquea | Origen |
|---|---|---|---|---|---|
| **U-07** | ¿Firmar `Content-Length` en el presigned PUT? | **Sí**, tras la matriz de 5 navegadores. Es la única forma de que R2 rechace un objeto antes de almacenarlo; si un navegador lo omite, volver a no firmarlo + byte cap diario | Backend | FU1 | A-D2 |
| **U-08** | ¿Checksum obligatorio? ¿SHA-256 o MD5? | **SHA-256 opcional** verificado por el servidor en `complete`; sin dependencias nuevas en cliente. No usar `x-amz-checksum-sha256` (soporte no verificado en R2) | Backend | FU1 | A-D3 |
| **U-09** | ¿Quién puede subir `site_asset`? | **Solo `developer` (plataforma)** en v1, igual que la policy vigente. Ampliar a tenants es un cambio de modelo de permisos que requiere aprobación explícita | Dueño del producto | FU1 | A-D4 |
| **U-10** | ¿Cuota por tienda? | **Cap blando**: sin bloqueo, alerta al superar 1 GB de activos por tienda; el byte cap diario (200 MiB/tienda) ya frena el abuso agudo | Dueño | FU4 | A-D5 |
| **U-11** | ¿AVIF, GIF y SVG? | **Solo PNG/JPEG/WebP** en v1. GIF prohibido permanentemente; AVIF se evalúa cuando haya consumidores que lo decodifiquen; SVG **no** (si algún día se necesita, sanitizar server-side y servir con CSP sandbox) | Frontend + Seguridad | FU1 | A-D6, C-D04 |
| **U-12** | ¿Deduplicación por contenido? | **No**: una key por subida. El ahorro no paga el refcount ni el riesgo de privacidad entre tiendas (hay 11 duplicados exactos, 2,20 MiB) | Backend | FU1 | A-D7 |
| **U-13** | ¿Qué se hace con `site-assets` legacy sin `store_id` y con el catálogo maestro? | CMS: atribuir por referencia en `site_content`; los compartidos o de plataforma van a `platform/cms/`; los no referenciados se descartan a los 90 días. Catálogo maestro: se migra como `catalog/{sku}.{ext}` **sin** filas en `media_assets` | Infra + Dueño | F3 | A-D8, B-D3 |
| **U-14** | ¿FK `products.image_asset_id`? | **Sí, en fase 2**, después de la migración y de corregir H-6. Mientras tanto, la API valida host/owner en el write | Infra | Posterior a F5 | A-D9 |
| **U-15** | ¿Actualizar CSP y `remotePatterns`? | **Obligatorio, no opcional**: `img-src` + `connect-src` con `media.yahpos.cl` y `https://<account>.r2.cloudflarestorage.com`; `remotePatterns` con el host de media; bump de versión del service worker en el cutover | Infra + Dueño (zona roja) | F5, FU4 | B-D4, A DEP-1/2, C §3.7 |
| **U-16** | ¿Optimizar antes de migrar? | **Sí**: WebP q80 + lado mayor 800 px a un directorio nuevo, con QA visual de 20 imágenes. Reduce el set 79,1 % y no cambia el esquema de keys | Dueño | F3 | B-D5 |
| **U-17** | ¿`catalog.json` (7,5 MiB) fuera del deploy? | **No ahora**: dejarlo en la app; evaluar R2 + `Cache-Control` en otra tarjeta | Infra | — | B-D6 |
| **U-18** | ¿Purgar el historial de git (`filter-repo`)? | **Decisión separada**, nunca en la misma ventana del cutover; exige coordinar a todos los perfiles y a GitHub | Dueño | F7 | B-D7 |
| **U-19** | ¿Flag `R2_MEDIA_BASE_URL`? | **Sí**: key en DB, URL resuelta en render; `R2_MEDIA_BASE_URL` vacío = modo legacy local; `NEXT_PUBLIC_MEDIA_BASE_URL` como espejo de cliente | Backend | F5 | B-D8 |
| **U-20** | ¿Automatizar la purga de caché? | **Solo para nombres fijos** (`og.png`, health). Las keys inmutables no la necesitan y no se debe poner la API de purga en el camino crítico | Infra | — | C-D05 |
| **U-21** | ¿Permitir uploads desde previews de Vercel? | **No** en producción, o mediante un host estable `preview.yahpos.cl`; **nunca** `*.vercel.app` en la allowlist de prod | Dueño | FU1 | C-D06 |
| **U-22** | Uploads desde custom domains de tenants | **Canonical host** para el panel en fase 1 (el upload se hace siempre desde `<tienda>.yahpos.cl`); allowlist dinámica en fase 2 | Backend + Dueño | FU1 | C-D07 |
| **U-23** | TTL de logos | **1 año inmutable** con keys versionadas; el reemplazo es una key nueva, no una purga | Frontend + Infra | F3 | C-D10 |
| **U-24** | ¿Aceptar jurisdicción R2 sin Sudamérica? | **Sí para media pública; no para PII ni legal.** Ninguna imagen con personas identificables sin consentimiento | Dueño + Legal | F2 | C-D08 |
| **U-25** | Dueño de la cuenta Cloudflare, billing y 2FA | **Cuenta de la empresa**, con al menos dos owners y 2FA obligatorio; el token admin es *break-glass* humano, nunca de runtime | Dueño | F0 | C-D09 |
| **U-26** | Estrategia de `next/image` para la media en R2 | **`unoptimized` o loader propio** para las imágenes ya dimensionadas: el plan Hobby tiene 5.000 transformaciones/mes y el CDN ya entrega el tamaño correcto | Frontend | F5 | B-R7 *(nueva)* |

**Total: 26 decisiones.** Las 6 de §6.1 son las únicas que bloquean el arranque; las demás se pueden firmar durante la fase que indican. Ninguna quedó sin aprobador.

### 6.3 Decisiones ya tomadas (no reabrir sin motivo)

| Decisión | Valor | Fundamento |
|---|---|---|
| Boundary legal | SII/DTE/CAF/XML/PDF/legal **no** van a R2 | R2 no tiene Object Lock ni versionado; los bucket locks son removibles (C §6.2) |
| Keys inmutables por UUID | Sí | Elimina invalidación de CDN y el cache stale del service worker (30 días) |
| Tokens Account-owned por bucket | Sí | Radio de daño acotado y supervivencia a la rotación de personas |
| `r2.dev` | Desactivado en producción | Rate limit variable; sin WAF ni cache rules |
| POST multipart con `content-length-range` | Descartado | R2 no soporta POST Object; el tamaño se valida en `complete` |
| Object Lock en R2 | Descartado para media | Solo bucket locks removibles; no califica como archivo legal |

---

## 7. Riesgos priorizados

> Ordenados por criticidad para el arranque (impacto y capacidad de bloquear el proyecto), no por un producto aritmético de probabilidad × impacto. Los cinco primeros son los que pueden hacer fallar el proyecto en la primera semana; los últimos son deuda con la que se puede convivir.

| # | Riesgo | Prob. | Impacto | Mitigación | Dueño |
|---|---|---|---|---|---|
| **R-01** | **El corte de DNS rompe el sitio, el correo o el certificado wildcard** de los tenants | Media | Alto | Exportar la zona; TTL 300; registros de la app en **DNS only**; delegar `_acme-challenge` a Vercel; ventana de mantenimiento; rollback de NS; no borrar la zona de Vercel por 30 días | Infra |
| **R-02** | **CSP o `remotePatterns` sin el host nuevo** ⇒ el navegador bloquea el PUT (CSP, no CORS) y `/_next/image` devuelve **400**, no 404 | Alta si se olvida | Alto | U-15 como criterio de go-live; probar `/_next/image?url=<cdn>` = 200 y el preflight del PUT antes del cutover | Infra |
| **R-03** | **CORS demasiado angosto**: falta `If-None-Match` o `Content-Length` en `AllowedHeaders` y el preflight falla; el upload nunca sale y el error parece del cliente | Alta (la política del documento de capa no los incluye) | Alto | U-06 con la lista exacta; 3 pruebas de CORS en staging; test de preflight en CI | Infra + Backend |
| **R-04** | **Abuso de la URL presignada**: sin POST policy, un usuario autenticado puede subir hasta 5 GiB declarando 5 MiB | Media | Alto (costo) | Firmar `Content-Length` (U-07); comparar tamaño exacto en `complete` y borrar si no coincide; lifecycle de 1 día; byte cap diario + rate limit | Backend |
| **R-05** | **Contenido no validado servido desde el CDN público** (HTML/SVG/polyglot) | Media | Alto (XSS/phishing en `media.yahpos.cl`) | Bucket de subidas privado con lifecycle; MIME + magic bytes; SVG prohibido; `X-Content-Type-Options: nosniff` + `Content-Security-Policy: sandbox` en el host de media; `CopyObject` solo tras validar | Backend + Infra |
| **R-06** | **Cache stale** al reemplazar un asset (CDN, navegador o service worker de 30 días) | Media | Medio | Keys inmutables por UUID; nunca sobrescribir; bump de versión del SW en el cutover; purga solo para nombres fijos | Infra + Frontend |
| **R-07** | **Pérdida o corrupción de assets** durante la migración | Baja | Alto | Copia, nunca `mv`; manifiesto SHA-256; `rclone check`; 200 `HEAD`; QA visual; originales 30 días en `public/` y objetos 90 días en R2 | Infra |
| **R-08** | **Fuga de credenciales R2** (token en bundle, log, repo o captura) | Media | Alto | Tokens Account-owned por bucket; nunca `NEXT_PUBLIC_*`; redactar URLs firmadas en logs; rotación 90 días; runbook "revocar primero" | Infra |
| **R-09** | **Violación del boundary legal**: alguien sube un DTE, un CAF o una factura a R2 | Baja | Alto | Allowlist de `asset_type`; prefijos `sii/`, `dte/`, `caf/`, `legal/` prohibidos; test de CI que busca strings prohibidos; tokens por bucket; checklist de PR | Backend + Legal |
| **R-10** | **Cruce de tiendas**: un usuario confirma o borra un asset de otra tienda | Baja | Alto | `store_id` de la sesión, nunca del body; `WHERE id AND store_id` en toda query; test negativo obligatorio; RLS | Backend |
| **R-11** | **Huérfanos y drift DB↔R2** (subida sin confirmar, `CopyObject` ok + `UPDATE` fallido) | Alta | Medio | Lifecycle de staging; sweeper con `CRON_SECRET`; reconciliación por listado; los `pending` son visibles y auditables | Backend + Infra |
| **R-12** | **Precipicio de Vercel Hobby** (100 GB FDT ⇒ pausa de 30 días) y cuota de 5.000 transformaciones de imagen | Media a 10x | Alto | Migrar antes de crecer; monitorear FDT; `unoptimized` o loader propio para la media ya dimensionada (U-26) | Infra + Frontend |
| **R-13** | **Upload roto para tenants con custom domain** (`mitienda.cl` no matchea `*.yahpos.cl`) | Alta | Medio | Canonical host para el panel (U-22); documentar el comportamiento; allowlist dinámica en fase 2 | Backend |
| **R-14** | **Un tenant reclama un subdominio reservado** (`admin`, `pos`, `shop`, `media`) | Media | Medio | Migración para reservar slugs en `stores.subdomain` (hoy solo hay `UNIQUE`, no hay lista); validar en el registro | Backend |
| **R-15** | **Guardar branding borra `site_content`** (bug H-6: el Server Action reemplaza el JSONB completo) | Alta (bug existente) | Medio (assets huérfanos + CMS vacío) | Corregir el merge **antes** de migrar el CMS (FU2); test de regresión; no es de esta tarea pero bloquea la fase de CMS | Backend |
| **R-16** | **Caída de R2 o del CDN**: las páginas cargan sin imágenes | Baja | Medio | `stale-if-error` en nombres fijos; monitor sintético; fallback a Supabase durante la transición; status page | Infra |
| **R-17** | **Reloj desfasado** invalida la firma (`403` en todos los PUT) | Baja | Medio | NTP en Vercel; runbook de dev; log del `403` con `r2_request_id` | Backend |

**Riesgo que no es riesgo:** el "deploy de 197 MiB en un plan con límite de 100 MB" es una **contradicción documental** no resuelta (§10, N-10), no un hecho. No se usa como argumento de nada.

---

## 8. Fuera de alcance / no ejecutar aún

**Esto es un spike.** El entregable es una decisión, no una implementación. En consecuencia:

- **No se crea ningún bucket, token, registro DNS, regla de caché ni custom domain.** No se tocó Cloudflare.
- **No se aplica ninguna migración** de base de datos. `media_assets` (053 o el siguiente libre) y `media_key_map` son propuestas.
- **No se modifica código**: ni `src/proxy.ts`, ni `next.config.ts`, ni `package.json`, ni `src/lib/sii/**`, ni `supabase/migrations/**`.
- **No se mueve ni se borra ningún archivo** de `public/`. Los 1.816 objetos siguen donde están.
- **No se toca el archivo legal**: SII/DTE/CAF, XML firmados, PDF de facturas, `invoice-files`, `sii-xml-archive` y todo documento con retención siguen en Supabase/S3 con Object Lock. Este documento **no cambia** la decisión de `t_f3c79142`.
- **No se implementa transformación de imágenes en runtime** (thumbnails/variantes): la optimización propuesta es un paso *de migración*, no un pipeline. Un pipeline de variantes es otro spike.
- **No se define la UI del panel de media**; solo el contrato de API.
- **No se purga el historial de git** (U-18) ni se mueve `catalog.json` (U-17).
- **No se habilita R2 para PII**: ninguna imagen con personas identificables, ningún dato personal, ninguna base legal nueva.
- **No se autoriza producción**: cualquier ejecución requiere las firmas de §6.1 y la autorización explícita del dueño para las zonas rojas.

Lo único que este documento autoriza es **leerlo y decidir**.

---

## 9. Contradicciones entre los documentos hijos (y cómo se resolvieron)

> Los tres documentos se escribieron en paralelo y no se leyeron entre sí. Estas son las diferencias reales que un implementador habría encontrado. Ninguna queda abierta: cada una tiene una resolución única y un lugar en este documento.

| # | Punto | Lo que decían los hijos | Resolución | Dónde queda |
|---|---|---|---|---|
| **X-01** | Topología de buckets | Costos: **un** bucket `yahpos-media` con prefijos. Capa R2: **dos** buckets, "nunca un bucket único con prefijos" porque el acceso público es por bucket. Presigned: bucket privado de staging + público | **Dos buckets**: el acceso público es *bucket-level*, un prefijo "privado" en un bucket público es público de facto. La propuesta de un bucket único se **rechaza** | §3.3, U-03 |
| **X-02** | La palabra "staging" | Presigned llama "staging" al área de subidas sin confirmar. Capa R2 llama "staging" al *entorno* de staging | Renombrar: **`yahpos-uploads-{env}`** (privado, sin confirmar) y **`yahpos-media-staging`** (entorno). Se elimina el fallback de un solo bucket | §3.3 |
| **X-03** | Nombres de variables de entorno | Presigned: `R2_MEDIA_BUCKET`, `R2_MEDIA_PUBLIC_BASE_URL`, `R2_STAGING_BUCKET`, `MEDIA_PRESIGN_TTL_SECONDS`. Capa R2: `R2_BUCKET_MEDIA`, `R2_BUCKET_PRIVATE`, `R2_MEDIA_BASE_URL`, `R2_UPLOAD_URL_TTL_SECONDS`, … | **Un set canónico** (tabla 9.1), con los nombres de la capa R2 + `R2_BUCKET_UPLOADS` | Tabla 9.1 |
| **X-04** | Headers del `PUT` en CORS | Capa R2 lista `Content-Type`, `Cache-Control`, `Content-MD5` y checksums, pero **no** `If-None-Match` ni `Content-Length`. Presigned exige ambos para que el preflight no falle | **Agregar `If-None-Match` y `Content-Length`** a `AllowedHeaders` del `PUT` | U-06 |
| **X-05** | Segmento de la key vs `kind` | Presigned: `stores/{id}/product_image/…`. Costos y capa: `stores/{id}/products/…` | Segmento **plural** (`products`, `logos`, `cms`, `categories`) y `kind` como enum de DB; tabla de mapeo explícita. La Cache Rule `C-1` depende del plural | §3.4, U-05 |
| **X-06** | Catálogo maestro | Presigned: "catálogo maestro **fuera de v1**". Costos: migrar las 1.742 imágenes como `catalog/{sku}.{ext}` | **Se migra como espejo estático**, sin filas en `media_assets` y sin flujo de subida. "Fuera de v1" aplica al *modelo de assets*, no a la migración de bytes | U-13 |
| **X-07** | Recomendación de DNS | Costos prefiere **dominio nuevo** (aísla el riesgo). Capa R2 prefiere **migrar la zona** (gratis, runbook probado) | **Migrar la zona** como opción primaria; dominio dedicado como fallback si el dueño no acepta tocar los NS | U-01 |
| **X-08** | Límites de tamaño | Presigned: producto 5 MiB, logo 2 MiB, site 5 MiB, techo global 10 MiB. Capa R2: ejemplo de 10 MiB producto y **25 MiB** CMS | **Límites por `kind` de presigned** (producto 5 / logo 2 / site 5 MiB) y `R2_MAX_UPLOAD_BYTES` = 10 MiB como techo duro. El ejemplo de 25 MiB se descarta | U-05, Tabla 9.1 |
| **X-09** | Techo del TTL del presigned | Presigned: máximo 900 s. Capa R2: rango 60–3600 s | **Default 300 s, techo 900 s** | Tabla 9.1 |
| **X-10** | SVG | Capa R2: no SVG en fase 1. Presigned: solo PNG/JPEG/WebP, AVIF después, GIF nunca. `next.config.ts` tiene `dangerouslyAllowSVG: true` (por los fallbacks de placehold.co, no por R2) | **Solo raster** en el bucket de R2; el flag global de Next no es razón para aceptar SVG en uploads | U-11 |
| **X-11** | `site-assets` legacy sin `store_id` | Presigned: atribuir a la tienda que los referencia; descartar los no referenciados. Costos: `platform/cms/{archivo}` para los globales | **Atribución por referencia**; `platform/cms/` solo para los compartidos entre tiendas o de plataforma | U-13 |
| **X-12** | Optimizar imágenes | Costos: sí, −79,1 %. Presigned: "no implementa transformación de imágenes: se sube el original" | **Sí a la optimización de migración** (una vez, a un directorio nuevo); **no** a transformación en runtime | U-16, §4.4 |
| **X-13** | Cobertura de la Cache Rule | La regla `C-1` solo matchea `/stores/…`; `catalog/…` y `platform/…` caen en `respect_origin` | **Extender la regex de `C-1`** para incluir `catalog/{sku}.{ext}` y `platform/cms/{uuid}.{ext}`; así el TTL de un año no depende de que el objeto traiga el header | Fase 2, U-06 |
| **X-14** | Flag de lectura | Costos: `MEDIA_BASE_URL` + `NEXT_PUBLIC_MEDIA_BASE_URL`. Capa R2: `R2_MEDIA_BASE_URL` | **Una sola** `R2_MEDIA_BASE_URL` (+ espejo público), con **vacío = modo legacy local**, que es lo que el rollback necesita | Tabla 9.1, U-19 |
| **X-15** | Cantidad de buckets | Costos: 1. Capa R2: 6 (3 entornos × 2) | **4 obligatorios** (media/uploads × prod/staging) + dev opcional; el privado de trabajo queda diferido (U-04). Costo: USD 0 | §3.3 |

### Tabla 9.1 — Set canónico de variables de entorno (resuelve X-03, X-08, X-09, X-14)

Mismos nombres en los tres entornos; cambian los valores. Deben declararse igual en `src/lib/env.ts` y `scripts/lib/env-schema.mjs` (paridad del gate `env:check`), en `.env.example` y en `docs/env.md`.

| Variable | Alcance | Secreta | Dev | Staging | Prod | Propósito |
|---|---|:-:|:-:|:-:|:-:|---|
| `R2_ACCOUNT_ID` | server | no | ○ | ● | ● | ID de cuenta (32 hex) |
| `R2_ACCESS_KEY_ID` | server | **sí** | ○ | ● | ● | Access Key del token de runtime |
| `R2_SECRET_ACCESS_KEY` | server | **sí** | ○ | ● | ● | Secret del token de runtime |
| `R2_BUCKET_MEDIA` | server | no | ○ | ● | ● | Bucket público (`yahpos-media-prod`) |
| `R2_BUCKET_UPLOADS` | server | no | ○ | ● | ● | Bucket privado de subidas (`yahpos-uploads-prod`) |
| `R2_BUCKET_PRIVATE` | server | no | ○ | ○ | ○ | Bucket de trabajo; vacío mientras U-04 esté diferido |
| `R2_MEDIA_BASE_URL` | server + build | no | ○ | ● | ● | `https://media.yahpos.cl`; **vacío = modo legacy local** |
| `NEXT_PUBLIC_MEDIA_BASE_URL` | cliente | no | ○ | ● | ● | Espejo de la anterior para componentes cliente |
| `R2_S3_ENDPOINT` | server | no | ○ | ○ | ○ | Override para Miniflare/local; si falta se deriva de `R2_ACCOUNT_ID` |
| `R2_UPLOAD_URL_TTL_SECONDS` | server | no | ○ | ○ | ● | TTL del presigned PUT: default 300, rango 60–900 |
| `R2_MAX_UPLOAD_BYTES` | server | no | ○ | ○ | ● | Techo duro global: 10 MiB (los límites por `kind` viven en `limits.ts`) |
| `CF_ZONE_ID` | server | no | ○ | ○ | ● | Zona `yahpos.cl` (32 hex), solo si se automatiza la purga |
| `CF_CACHE_PURGE_TOKEN` | server | **sí** | ○ | ○ | ● | Token Zone → Cache Purge; opcional |

● obligatoria · ○ opcional o ausente. Las secretas se exigen en **runtime** de producción, no en build. `R2_MEDIA_BASE_URL` se necesita en **build** para `next.config.ts`.

---

## 10. No verificado (requiere prueba real antes de implementar)

| # | Qué no está verificado | Por qué importa | Cómo se cierra |
|---|---|---|---|
| **N-01** | Que un presigned PUT de R2 firme **`Content-Length`** en los 5 navegadores objetivo | Es la única defensa previa al almacenamiento contra subidas gigantes (R-04) | Matriz Chrome/Edge/Safari/iOS Safari/Firefox contra bucket de staging (T-1) |
| **N-02** | Que R2 permita **`CopyObject` cross-bucket** (privado → público) | Si no, hay que copiar con `GetObject` + `PutObject` (≤ 5 MiB) o usar un prefijo aislado | `aws s3api copy-object --copy-source /bucket/key` en staging (T-2) |
| **N-03** | Que R2 acepte/devuelva **`x-amz-checksum-sha256`** en un `PutObject` simple | Por eso el contrato **no depende** de eso: el checksum se verifica descargando el objeto | PUT de prueba + `HeadObject` |
| **N-04** | Que el **ETag** de un PUT simple sea el MD5 del objeto | Solo informativo; no se usa en el contrato | `curl -I` + `md5sum` (T-7) |
| **N-05** | Que el **preflight CORS** de R2 acepte `If-None-Match` solo agregándolo a `AllowedHeaders` | Si no, el upload falla aunque la URL sea válida (R-03) | `curl -X OPTIONS` con `Access-Control-Request-Headers: if-none-match` (T-3) |
| **N-06** | Que exista un entorno **`staging.yahpos.cl`** | La política CORS de staging del documento de capa lo asume | `dig` + `curl`; si no existe, el bucket de staging no se necesita todavía |
| **N-07** | El **plan de Supabase** (Free vs Pro) | En Pro el storage es marginal USD 0; en Free forzaría Pro (USD 25/mes) | Dashboard o Management API |
| **N-08** | El **tráfico real** (Fast Data Transfer de Vercel) | `vercel billing usage` no devuelve datos; 1x/3x/10x son supuestos | Usage del dashboard con una suscripción activa |
| **N-09** | Cuántas filas de `products` (no demo) referencian `/data/images` | Solo se verificó el catálogo demo (1.742 = 1.742) | Query de conteo por tienda antes de la normalización |
| **N-10** | Por qué un deploy de **~197 MiB** funciona en Hobby si la doc limita el upload CLI a **100 MB** | Es una contradicción documental; no se usa como argumento | `vercel inspect` del deploy real; no bloquea |
| **N-11** | El **SLO 99,9 %** de R2 aplica a contratos Enterprise | En self-serve es objetivo de diseño, no crédito contractual | Revisar el SLA al contratar |
| **N-12** | Que el **certificado wildcard de Vercel** sobreviva a la migración de NS con `_acme-challenge` delegado | Si falla, los tenants quedan sin TLS | Runbook F1 en staging; verificar `dig NS _acme-challenge.yahpos.cl` y la renovación |
| **N-13** | Inventario real de objetos en `site-assets` | El perfil no tiene `service_role` (`.env.local` prohibido) | Consulta con credenciales de staging |
| **N-14** | Residencia: R2 **no tiene región en Sudamérica** | Aceptable para media pública; no para PII | Revisión legal ya cubierta por U-24 |

---

## 11. Trazabilidad y supuestos

### 11.1 Documentos fuente

| Documento | Ruta | Líneas | Qué aportó |
|---|---|---:|---|
| Presigned uploads y contrato de API | `docs/operacion/futuro/diseno-presigned-uploads-r2.md` | 980 | Flujo, endpoints, keys, validaciones, `media_assets`, 12 riesgos, 9 decisiones |
| Costos y plan de migración | `docs/operacion/r2/costos-y-plan-migracion.md` | 641 | Inventario medido, precios, escenarios, 10 fases, rollback por flag |
| Capa R2 / CDN / CORS | `docs/operacion/r2/diseno-capa-r2.md` | 912 | Topología, CORS, custom domain, cache rules, tokens, límites, boundary legal |

Los tres documentos hijos siguen siendo la fuente de detalle. Este documento manda cuando hay conflicto: las diferencias están listadas en §9 y resueltas con una sola respuesta.

**SHA-256 de las fuentes** (verificables con `sha256sum`):

```text
6affcd10fe76d517459b25c20184b290dd65b4be1bb410fed68c50b478daada9  docs/operacion/futuro/diseno-presigned-uploads-r2.md
c7cbb903311fa11b9f2ceb4868eb0642cddcbd685030d42173cfdd8d16573c1e  docs/operacion/r2/costos-y-plan-migracion.md
9fa069bc297368b290af7500ea5d4daf542c0a1b70e4d189cfec3d11cebb008b  docs/operacion/r2/diseno-capa-r2.md  (original: adjunto de t_7db3daf4)
```

### 11.2 Verificación hecha para esta consolidación

- `src/proxy.ts:28,34` — `img-src` y `connect-src` **no** incluyen el host de media ni el endpoint S3 (confirmado en el árbol actual).
- `next.config.ts:60-74` — `images.remotePatterns` no incluye el host de media; el optimizador devuelve 400 si el host falta (comentario en el propio archivo). `dangerouslyAllowSVG: true` es global y existe por los fallbacks de `placehold.co`.
- `package.json` — **no** hay `@aws-sdk/client-s3` ni `aws4fetch`: hay que agregarlos (DEP-5).
- `supabase/migrations/017_domain_management.sql:6` — `subdomain TEXT UNIQUE`, sin lista de slugs reservados.
- `supabase/migrations/044_storage_buckets_and_policies.sql:125-126` — `store-logos` y `site-assets` son públicos, con `file_size_limit = null` y sin allowlist MIME.
- `scripts/media-manifest.mjs` — **no existe**; hay que escribirlo (F3).
- Aritmética del inventario y de los escenarios recalculada en esta sesión (`awk`): 177.430.296 + 21.637.741 = **199.068.037 B**; 0,1991 GB; promedio 101.854 B; optimización 0,0371 GB (−79,1 %).
- **Re-medición al cerrar el spike (`t_b2a0fb8d`, `find` + `awk` sobre el árbol actual):** `public/data/images` = 1.742 / 177.430.296 B; todo `public/` menos imágenes = 75 / 29.523.542 B, de los cuales `public/data/catalog.json` aporta 7.885.801 B y queda fuera del alcance (U-17) ⇒ 74 / 21.637.741 B. Reproduce exacto la tabla de §4.1.
- **Corrección de alcance aplicada al cerrar el spike** (§4.1 nota, §4.3, §5.2 F3/F4): `public/sw.js` (173.495 B) y `public/workbox-1a01e641.js` (22.764 B) son artefactos de build que se regeneran en cada `npm run build`, y `src/components/pos/PwaManager.tsx:23` registra `/sw.js` **same-origin**; no se migran. El set real a mover es **1.814 / 198.871.778 B**. Por eso el `sha256` que `t_684cef1f` registró (`5e712cbf…`) corresponde a la versión previa a esta corrección; el actual está en el handoff de `t_b2a0fb8d`.

### 11.3 Supuestos declarados (heredados del documento de costos)

| # | Supuesto |
|---|---|
| A1 | `site-assets` ocupa < 50 MB |
| A2 | `image_url` del catálogo maestro es `/data/images/{sku}.{ext}` |
| A3 | Subidas mensuales ≤ 2.000 incluso a 10x |
| A4 | Dominio nuevo ~USD 10–13/año |
| A5 | La proyección de optimización (−79,1 %) extrapola una muestra de 60 archivos |

### 11.4 Qué cambia si el dueño dice "no"

| Si se rechaza… | Consecuencia |
|---|---|
| Todo el spike | Se mantiene el estado actual: media en Vercel Hobby, riesgo de pausa de 30 días al cruzar 100 GB FDT, media en cada deploy y sin subidas sin redeploy |
| Solo el DNS | No hay host público de producción; se puede avanzar en el riel U contra un bucket de staging con `r2.dev`, pero **no** en el riel M |
| Solo la optimización | Se migran 169,21 MiB en vez de 35,36 MiB: más tiempo de cutover, más storage, más egress; el esquema de keys no cambia |
| Solo el flujo de subida | El riel M igual quita el precipicio de Vercel; el panel sigue con las tres vías actuales (y sus huérfanos) |

---

*Fin del documento. Este spike no ejecutó ningún cambio de infraestructura; la decisión y las firmas de §6.1 son del dueño.*
