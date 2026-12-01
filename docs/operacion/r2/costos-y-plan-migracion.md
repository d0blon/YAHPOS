# Costos y plan de migración de media a Cloudflare R2 (174 MB)

| Campo | Valor |
|---|---|
| Tarjeta | `t_3ac07f3b` — Modelo de costos R2 y plan de migración de 174MB |
| Perfil | infra |
| Fecha del análisis | 2026-12-01 06:37 -03 |
| Alcance | Análisis económico + plan. **No se ejecutó ninguna migración, no se movieron archivos ni se cambió configuración.** |
| Repo observado | `austral-market-next` @ `3bc5585` (rama `backend/t_c409b21f`, árbol compartido con 132 archivos modificados por otros perfiles) |
| Estado | Propuesta para decisión del dueño |

> **Regla de lectura.** Todo número marcado *(medido)* salió de leer el sistema de archivos, de un `curl` a producción o de un price list público. Todo número marcado *(supuesto)* es una hipótesis declarada. Todo lo marcado *(no verificado)* requiere acceso que este entorno no tiene.

---

## 0. Resumen ejecutivo

1. Los "174 MB" existen y son reales: **`public/data/images` = 1.742 archivos, 177.430.296 B = 169,21 MiB (177,43 MB decimales)** *(medido)*. El `174M` que circula es el redondeo de `du` en MiB de bloque, no el tamaño exacto.
2. No son 174 MB de "productos + logos + CMS": son **169,21 MiB de fotos de producto** (1:1 con el catálogo maestro, SKU por archivo) más **20,64 MiB de logos, banners, assets POS y CMS** en `public/`. Total real a mover: **189,85 MiB / 199,07 MB / 0,1991 GB** *(medido)*.
3. **Hoy la media se sirve desde Vercel** con `Cache-Control: public, max-age=0, must-revalidate` *(medido con `curl -I`)*: cada visita revalida, y cada deploy sube `public/` completo — **206.953.838 B = 197,37 MiB** (`du` redondea 202M).
4. **El costo directo actual es ~USD 0.** El equipo Vercel es **Hobby** *(verificado con `vercel teams ls`)*: 100 GB/mes de Fast Data Transfer incluidos. A 100 KB por imagen eso son ~982.000 requests o ~327.000 vistas de producto al mes. Recién ahí aparece el precipicio: en Hobby, al exceder el límite **"you will have to wait until 30 days have passed before you can use the feature again"** *(Vercel Hobby docs)*. No hay overage que comprar.
5. **R2 tampoco ahorra dinero hoy**: 0,1991 GB cae dentro del free tier de 10 GB-mes, y el egress es gratis. El costo R2 a 1x, 3x y 10x es **USD 0,00/mes** *(calculado con precios citados)*.
6. **El valor de migrar no es el ahorro, es quitar el precipicio y habilitar subidas sin redeploy**: egress gratis a cualquier escala, media fuera del deploy y de git (196,63 MiB de `.git` *(medido)*), y keys por tienda para el flujo de presigned uploads. Lo que se evita es el salto forzado a **Vercel Pro (USD 20/mes)** o **Supabase Pro (USD 25/mes)** cuando se cruce el límite.
7. **Bloqueante no obvio: el DNS.** `yahpos.cl` está en **Vercel DNS** (`ns1/ns2.vercel-dns.com`, verificado con `nslookup`) y un custom domain de R2 **exige que la zona esté en Cloudflare**. Las salidas son mover la zona (gratis, con riesgo de corte) o usar un dominio nuevo en Cloudflare Registrar (~USD 10-13/año). El *partial setup* (CNAME) **solo existe en plan Business o superior** *(docs Cloudflare)* y queda descartado por costo.
8. **Oportunidad medida antes de subir nada:** convertir a WebP q80 y redimensionar a 800 px reduce el set de **169,21 MiB a 35,36 MiB (−79,1 %)** sobre una muestra real de 60 archivos con `sharp` del propio repo *(medido)*. Migrar 35 MiB en vez de 169 MiB abarata storage, egress y tiempo de cutover, y no cambia el esquema de keys.
9. **Recomendación:** aprobar el spike, ejecutar Fase 0 (decisiones de DNS/keys) y hacer la migración en dos tiempos: primero optimización + manifiesto + espejo en R2 con convivencia, después cutover por flag. Rollback = apagar `MEDIA_BASE_URL` (segundos), sin reescribir la base.
10. **Boundary legal intacto:** SII/DTE/CAF y documentos con retención siguen en Supabase/S3 con Object Lock. R2 solo recibe media pública de catálogo, branding y CMS.

---

## 1. Inventario

### 1.1 Método

Inventario de solo lectura sobre el working tree (`os.walk` + `os.stat` + `sha256`), más verificación contra producción:

- Script de inventario: recorrido de `public/data/images`, conteo por extensión, cuantiles de tamaño, duplicados exactos por SHA-256.
- Verificación de referencias vivas: `GET https://master.yahpos.cl/api/products` (endpoint público, solo lectura) → 1.742 productos, todos con `image` = `/data/images/{archivo}`; comparación del set de referencias contra el set de archivos en disco.
- Cabeceras reales de serving: `curl -I https://yahpos.cl/data/images/{archivo}`.

### 1.2 Fotos de producto (`public/data/images`) — el grueso de los 174 MB

| Métrica | Valor |
|---|---|
| Objetos | **1.742** |
| Bytes | **177.430.296 B** |
| Equivalencias | **169,21 MiB** · **177,43 MB** · **0,1774 GB** · **0,1652 GiB** |
| Tamaño promedio | **101.854 B (99,5 KiB)** |
| Mediana | 48.374 B (47,2 KiB) |
| p90 / p99 / máx | 270.289 B / 532.978 B / 1.155.494 B |
| Nombres | SKU / EAN-13 + extensión (ej. `7804454001506.webp`) |

Por extensión:

| Ext | Objetos | Bytes | MiB | % del peso | Promedio |
|---|---:|---:|---:|---:|---:|
| `png` | 655 | 135.485.347 | 129,21 | **76,3 %** | 202,0 KiB |
| `jpg` | 650 | 33.132.803 | 31,60 | 18,6 % | 49,8 KiB |
| `webp` | 437 | 8.812.146 | 8,40 | 4,9 % | 19,7 KiB |

Distribución por tamaño (útil para storage class): 877 objetos < 48,8 KiB (18,09 MiB), 299 entre 48,8–97,7 KiB (21,49 MiB), 366 entre 97,7–244,1 KiB (55,41 MiB), 172 entre 244,1–488,3 KiB (58,19 MiB), 28 ≥ 488,3 KiB (16,02 MiB).

Duplicados exactos: **11 grupos, 11 objetos extra, 2,20 MiB recuperables** *(medido)*.

Verificación de integridad referencial contra producción *(medido)*:

```
referencias (API /api/products) = 1742
archivos en disco              = 1742
referencias sin archivo        = 0
archivos sin referencia        = 0
```

> El endpoint consultado es `master.yahpos.cl`, que sirve el catálogo demo (`serveDemoCatalog`, `src/app/api/products/route.ts:540`). Prueba que el catálogo demo referencia exactamente esos 1.742 archivos, **no** prueba qué guarda la tabla `products` de cada tienda real (ver §1.6).

### 1.3 Otros assets públicos (`public/`, fuera de `data/images`)

| Categoría | Ruta | Archivos | MiB |
|---|---|---:|---:|
| Logos de marca | `public/logos/` | 30 | 0,52 |
| Assets POS | `public/pos/` | 5 | 3,68 |
| Fotos demo de productos | `public/images/` | 15 | 9,20 |
| Banners/hero/categorías | `public/` (raíz) | 20 | 7,19 |
| Iconos | `public/icons/` | 4 | 0,04 |
| **Total** | | **74** | **20,64** |

`public/data/catalog.json` (**7.885.801 B = 7,52 MiB**, 1.742 ítems) es **dato, no media**: se sirve comprimido en brotli a **523.451 B** *(medido)*. No se propone moverlo a R2 en este plan; queda como decisión separada (D-6).

### 1.4 CMS y logos en Supabase Storage

| Bucket | Uso | Objetos | Evidencia |
|---|---|---:|---|
| `store-logos` | logos subidos por tienda | **0** | Migración `044` documenta conteo final 0 verificado el 2026-11-26 (no re-verificado en esta sesión) |
| `site-assets` | hero/CMS subido por el editor (`hero/...`, sin `store_id`) | **desconocido** | Requiere `storage.objects`; método en §1.6 |
| `invoice-files` | facturas (privado) | fuera de alcance | — |
| `sii-xml-archive`, `sii_files` | SII (legal) | fuera de alcance | — |

**Supuesto A1:** `site-assets` pesa < 50 MB (el editor acepta cualquier archivo; no hay límite por bucket según `044`). El volumen no cambia ninguna conclusión de costos (todo cae en free tier), pero sí el conteo de objetos a migrar.

### 1.5 Reconciliación del "174MB"

| Fuente | Valor | Por qué difiere |
|---|---|---|
| `du -sh public/data/images` | `174M` | bloques asignados, redondeo a MiB |
| Bytes reales | 177.430.296 | verdad de disco |
| MiB | 169,21 | 2²⁰ |
| MB decimales | 177,43 | 10⁶ |
| **Total media a mover (producto + resto de `public/`)** | **199.068.037 B = 0,1991 GB** | incluye 20,64 MiB no-producto |

### 1.6 Cómo obtener los datos que faltan (solo lectura)

**a) Conteo exacto por bucket (Storage API, `service_role`, paginado):**

```js
// scripts/media-audit-storage.mjs  (solo lectura: list + head, nunca upload/delete)
// Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno del proceso.
const buckets = ['store-logos', 'site-assets']
for (const bucket of buckets) {
  let offset = 0, total = 0, bytes = 0
  for (;;) {
    const res = await fetch(`${URL}/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: '', limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
    })
    const page = await res.json()
    if (!page.length) break
    total += page.length
    bytes += page.reduce((a, o) => a + (o.metadata?.size ?? 0), 0)
    offset += page.length
  }
  console.log(bucket, total, bytes)
}
```

**b) Referencias en base (SQL Editor, solo lectura):**

```sql
-- productos por tienda: cuántas imágenes locales, externas o nulas
select store_id,
       count(*) filter (where image like '/data/images/%') as locales,
       count(*) filter (where image like 'http%')          as externas,
       count(*) filter (where image is null or image = '') as sin_imagen,
       count(*)                                            as total
from public.products
group by store_id
order by total desc;

-- catálogo maestro (global, cross-tenant)
select count(*)                                              as total,
       count(*) filter (where image_url like '/data/images/%') as locales,
       count(distinct image_url)                             as distintas
from public.master_catalog_products;

-- tamaño real por bucket de Storage
select bucket_id, count(*) as objetos, sum((metadata->>'size')::bigint) as bytes
from storage.objects
where bucket_id in ('store-logos','site-assets')
group by bucket_id;
```

**Supuesto A2:** `master_catalog_products.image_url` usa el mismo formato `/data/images/{sku}.{ext}` (lo declara el comentario de `024_master_catalog.sql:15` y lo confirma la API demo). Si hubiera URLs absolutas mezcladas, el mapeo de la Fase 3 las detecta y falla en vez de adivinar.

---

## 2. Modelo de costos

### 2.1 Precios usados (con fuente y fecha)

Todos los precios fueron leídos el **2026-12-01**. Unidades: R2 y Supabase facturan GB (10⁹ B); AWS S3 factura GiB (2³⁰ B).

| Concepto | Precio | Fuente |
|---|---|---|
| R2 Standard — storage | **USD 0,015 / GB-mes** | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| R2 Standard — Class A | **USD 4,50 / millón** | ídem |
| R2 Standard — Class B | **USD 0,36 / millón** | ídem |
| R2 — egress a Internet | **USD 0,00** (todas las clases) | ídem |
| R2 — free tier mensual | **10 GB-mes, 1 M Class A, 10 M Class B** | ídem |
| R2 — Infrequent Access | USD 0,01 / GB-mes · Class A 9,00/M · Class B 0,90/M · retrieval 0,01/GB · mínimo 30 días | ídem |
| R2 — buckets | primeros 100.000 gratis, luego USD 0,10/bucket-mes | ídem |
| Supabase Free | 1 GB storage · 5 GB egress · 5 GB cached egress | [Supabase pricing](https://supabase.com/pricing) |
| Supabase Pro | USD 25/mes · 100 GB storage (luego 0,0213/GB) · 250 GB egress (luego 0,09/GB) · 250 GB cached egress (luego 0,03/GB) | ídem |
| Supabase custom domain | USD 10/mes por proyecto | ídem |
| Vercel Hobby | Fast Data Transfer **100 GB/mes**, 1 M CDN requests, 5.000 image transformations, 300 K image cache reads, 100 K image cache writes; sin overage | [Hobby plan](https://vercel.com/docs/plans/hobby) · [pricing](https://vercel.com/pricing) |
| Vercel Pro | USD 20/mes · Flat Rate CDN incluido (1 M req / 1 TB) · on-demand FDT USD 0,15/GB | [pricing](https://vercel.com/pricing) · [Flat Rate CDN](https://vercel.com/docs/pricing/flat-rate-cdn) |
| Vercel — upload CLI | Hobby 100 MB / Pro 1 GB por deploy | [limits](https://vercel.com/docs/limits) |
| S3 Standard (us-east-1) | **USD 0,023 / GB-mes** (0–51.200 GB) | [Price List bulk](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/us-east-1/index.csv) — publicación 2026-11-29T21:33Z, SKU `TimedStorage-ByteHrs` |
| S3 Standard-IA | USD 0,0125 / GB-mes | ídem, `TimedStorage-SIA-ByteHrs` |
| S3 PUT/COPY/POST/LIST | **USD 0,000005 por request** (5,00/millón) | ídem, `Requests-Tier1` |
| S3 GET/HEAD | **USD 0,0000004 por request** (0,40/millón) | ídem, `Requests-Tier2` |
| S3 egress a Internet | **USD 0,09 / GB** (0–10.240 GB) | [AWSDataTransfer bulk](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/us-east-1/index.csv), `DataTransfer-Out-Bytes` |
| Cloudflare CDN / Cache Rules | **USD 0** — plan Free incluye 10 Cache Rules | [Cache Rules](https://developers.cloudflare.com/cache/how-to/cache-rules/) |
| Cloudflare Registrar | **a costo** (sin markup; precio exacto por TLD en el buscador) | [Registrar](https://www.cloudflare.com/domains/) |

### 2.2 Volumen facturable

| Escenario | Almacenado | Egress/mes | Requests/mes (a 101.854 B c/u) |
|---|---:|---:|---:|
| 1x (hoy) | 0,1991 GB | 10 GB | ~0,098 M |
| 3x | 0,5972 GB | 30 GB | ~0,295 M |
| 10x | 1,9907 GB | 100 GB | ~0,982 M |

Los escenarios de crecimiento aplican **el mismo factor a bytes y a tráfico**. Es conservador: si crecen las tiendas pero no el tráfico, el costo es aún menor.

### 2.3 Storage mensual

| Escenario | GB-mes | R2 Standard | Supabase Pro | S3 Standard |
|---|---:|---:|---:|---:|
| 1x | 0,1991 | **USD 0,00** (free tier 10 GB) | USD 0,00 (incl. 100 GB) | USD 0,0043 |
| 3x | 0,5972 | **USD 0,00** | USD 0,00 | USD 0,0128 |
| 10x | 1,9907 | **USD 0,00** | USD 0,00 | USD 0,0426 |

**Conclusión:** a esta escala el storage es ruido en las tres nubes. Cualquier decisión basada en "USD/GB-mes" está mal planteada; lo que decide es egress, cuotas y operación.

### 2.4 Operaciones Class A / Class B

**Class A** (mutan estado: `PutObject`, `CopyObject`, `ListObjects`, multipart…):

| Evento | Requests | Costo R2 |
|---|---:|---:|
| Migración inicial (1.742 producto + 74 otros) | 1.816 | USD 0,0082 (bajo el free tier de 1 M → **USD 0,00**) |
| Reintentos ×3 (peor caso) | 5.448 | USD 0,0245 → **USD 0,00** |
| Subidas mensuales a 10x (supuesto A3: 2.000/mes) | 2.000 | **USD 0,00** |

**Class B** (leen: `GetObject`, `HeadObject`, `ListBuckets`…): con CDN delante y `Cache-Control: immutable`, las lecturas a R2 son solo *cache misses*. Umbral de cobro: **10 M requests/mes** = ~1,02 TB de egress con el tamaño promedio actual. A 1x/3x/10x **no se paga nada**.

### 2.5 Egress — el punto que decide

> **R2 no cobra egress a Internet, en ninguna storage class** *(R2 pricing docs)*. Es la única de las cuatro opciones donde el tráfico no tiene precio.

| Egress/mes | R2 | S3 | Supabase Pro (cached) | Vercel |
|---:|---:|---:|---:|---|
| 5 GB | **0,00** | 0,47 | 0,00 (incl. 250) | 0,00 (Hobby incl. 100) |
| 10 GB | **0,00** | 0,94 | 0,00 | 0,00 |
| 30 GB | **0,00** | 2,82 | 0,00 | 0,00 |
| 100 GB | **0,00** | 9,39 | 0,00 | 0,00 (borde del límite Hobby) |
| 250 GB | **0,00** | 23,48 | 0,00 | **pausa 30 días** o Pro 20,00 |
| 500 GB | **0,00** | 46,96 | 7,50 | Pro 20,00 (Flat Rate 1 TB) |
| 1.000 GB | **0,00** | 93,93 | 22,50 | Pro 20,00 |
| 2.000 GB | **3,47** (Class B) | 187,85 | 52,50 | Pro 40,00 (tier 50 TB) |
| 5.000 GB | **14,07** | 469,64 | 142,50 | Pro 40,00 |

(S3 incluye GET; R2 incluye Class B; Supabase supone cached egress; Vercel Hobby no permite overage.)

### 2.6 CDN y custom domain

| Ítem | Costo | Nota |
|---|---:|---|
| CDN de Cloudflare delante de R2 | **USD 0** | el custom domain de R2 usa la caché de Cloudflare |
| Cache Rules | **USD 0** | plan Free: 10 reglas |
| Certificado TLS | **USD 0** | Universal SSL |
| Custom domain en R2 | **USD 0** | pero exige que la zona `yahpos.cl` esté **en Cloudflare** |
| Mover la zona `yahpos.cl` a Cloudflare | **USD 0/mes** | riesgo operativo (ver §7 R-1) |
| Dominio nuevo en Cloudflare Registrar | **~USD 10–13/año** *(supuesto A4: .com a costo)* | aísla el riesgo del DNS principal |
| Cloudflare partial (CNAME) setup | **plan Business o superior** | descartado: [solo Business/Enterprise](https://developers.cloudflare.com/dns/zone-setups/partial-setup/) |
| `r2.dev` | USD 0 | **no producción**: rate limit variable y `429` por encima de cientos de req/s ([limits](https://developers.cloudflare.com/r2/platform/limits/)) |

### 2.7 Proyección a 12 meses (estado estacionario, sin rampa)

Costo mensual × 12. Se etiqueta "sin rampa" porque asume que el escenario ya está alcanzado; con rampa lineal el acumulado sería ~la mitad del primer año.

| Escenario | R2 | Supabase Pro | S3 | Vercel (Hobby → Pro) |
|---|---:|---:|---:|---:|
| 1x | **USD 0,00/año** | USD 0,00/año (marginal) | USD 11,32/año | USD 0,00 (riesgo de pausa) |
| 3x | **USD 0,00/año** | USD 0,00/año | USD 33,97/año | USD 0,00 (riesgo de pausa) |
| 10x | **USD 0,00/año** | USD 0,00/año | USD 113,22/año | USD 240,00/año (Pro) o pausa |

**Costo de no hacer nada:** USD 0 hoy. El riesgo no es la factura, es la **pausa de 30 días** al cruzar 100 GB de Fast Data Transfer en Hobby, o el salto a Pro/Supabase Pro cuando el negocio crezca.

### 2.8 Comparación con el estado actual (lo que realmente se paga)

| Opción | Costo marginal de la media | Límite operativo | Riesgo |
|---|---:|---|---|
| **Hoy**: `public/` en Vercel Hobby | USD 0 | 100 GB FDT/mes, 5.000 transformaciones | pausa 30 días; deploy sube ~197 MiB |
| **R2 + Cloudflare** | **USD 0** | 10 GB-mes, 10 M Class B/mes | DNS a resolver una vez |
| Supabase Storage (Pro) | USD 0 (incl. 100 GB) | 250 GB cached egress | +USD 10/mes si se quiere custom domain |
| Supabase Storage (Free) | forzaría Pro = **USD 25/mes** | 5 GB egress | upgrade obligado |
| S3 + egress | USD 0,94–9,44/mes | — | egress escala lineal |
| Vercel Pro | USD 20/mes | 1 TB Flat Rate CDN | sin ahorro vs R2 |

**Veredicto económico:** R2 no gana por precio hoy (todo es ~USD 0); gana por **techo**. Es la única opción donde el costo marginal del próximo TB de imágenes sigue siendo cero, y donde la media deja de viajar en cada deploy.

### 2.9 Oportunidad medida: optimizar antes de migrar

Muestreo real con `sharp 0.35.5` del repo (40 PNG + 20 JPG elegidos sistemáticamente, salida a scratch, `public/` intacto):

| Muestra | Antes | Después | Ahorro |
|---|---:|---:|---:|
| 40 PNG → WebP q80 | 8.098.905 B | 1.551.722 B | **80,8 %** |
| 20 JPG → WebP q80 | 819.092 B | 537.360 B | **34,4 %** |
| 40 PNG → WebP q80 **+ resize 800 px** | 8.098.905 B | 830.100 B | **89,8 %** |
| 20 JPG → WebP q80 **+ resize 800 px** | 819.092 B | 355.512 B | **56,6 %** |
| **Proyección al set completo (169,21 MiB)** | 169,21 MiB | **35,36 MiB** | **−79,1 %** |

Los PNG miden en promedio **978 × 978 px** (varios 1500 × 1500) y se pintan en tarjetas de ~170 px: el resize no pierde calidad visible en catálogo. **Supuesto A5:** la proyección extrapola la muestra; validar con un muestreo visual antes de aplicar (Fase 1.5).

Impacto: el volumen facturable baja de 0,1774 GB a **0,0371 GB**, y el egress por visita cae ~79 %. Sigue siendo USD 0 en R2, pero reduce tiempo de migración, tamaño de deploy y costo futuro a escala.

### 2.10 Qué NO se toca

SII/DTE/CAF, `sii-xml-archive`, `invoice-files`, el archivo legal (`051`) y todo lo que tenga retención legal **siguen en Supabase/S3 con Object Lock**. R2 recibe únicamente media pública. Este análisis no altera esa frontera.

---

## 3. Plan de migración por fases

> Nada de esto se ejecutó. Cada fase tiene criterio de salida y rollback propio. Los comandos son ejecutables tal cual en un entorno con credenciales.

### Fase 0 — Decisiones y prerrequisitos (bloqueante)

| # | Decisión | Recomendación | Dueño |
|---|---|---|---|
| D-1 | DNS del CDN | dominio nuevo en Cloudflare Registrar para `cdn.*` (aísla riesgo) o mover `yahpos.cl` a Cloudflare | dueño |
| D-2 | Topología de bucket | **un bucket** `yahpos-media` con prefijos; separar solo si aparece contenido restringido | infra (coord. con `t_7db3daf4`) |
| D-3 | Esquema de keys | ver Fase 3 — `catalog/{sku}.{ext}` para el maestro global + `stores/{store_id}/...` para lo de tienda | backend (`t_1bb98457`) + infra |
| D-4 | Optimización previa | sí: WebP q80 + 800 px antes de subir (§2.9) | dueño |
| D-5 | Momento del cutover | ventana de baja audiencia; flag por tienda | dueño |
| D-6 | `catalog.json` (7,5 MiB) | dejarlo en la app por ahora; evaluar R2 + `Cache-Control` en otra tarjeta | infra |

**Salida:** D-1..D-5 firmadas. Sin D-1 no hay URLs públicas de producción (el `r2.dev` no sirve para producción).

### Fase 1 — Manifiesto de solo lectura

Objetivo: una fuente de verdad con hash por objeto, antes de tocar nada.

```bash
# 1.1 manifiesto (no escribe en el repo). Un archivo por directorio:
#     public/data/images → 1.742 objetos
node scripts/media-manifest.mjs public/data/images /tmp/media-manifest-images.jsonl
#     resto de public/ → 74 objetos (54 en subcarpetas + 20 sueltos en la raíz)
for d in logos pos images icons; do
  node scripts/media-manifest.mjs "public/$d" "/tmp/media-manifest-$d.jsonl"
done
```

```js
// scripts/media-manifest.mjs (extracto)
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2] ?? 'public/data/images'
const out = process.argv[3] ?? 'media-manifest.jsonl'
const lines = []
for (const f of readdirSync(dir).sort()) {
  const p = join(dir, f)
  const buf = readFileSync(p)
  lines.push(JSON.stringify({
    path: p.replace(/\\/g, '/'),
    bytes: statSync(p).size,
    sha256: createHash('sha256').update(buf).digest('hex'),
    ext: f.split('.').pop().toLowerCase(),
  }))
}
writeFileSync(out, lines.join('\n') + '\n')
```

**Criterio de salida:** 1.816 líneas en total (1.742 + 74), suma de `bytes` = 199.068.037 B, 0 errores de lectura.
**Rollback:** no aplica (solo lectura).

### Fase 1.5 — (Opcional, recomendada) Optimización

Convertir a WebP q80 con lado mayor 800 px **a un directorio nuevo**, nunca sobre `public/`. El manifiesto se regenera para el set optimizado y se conserva el original. Validación: muestreo visual de 20 imágenes al 100 % y al tamaño de tarjeta.

**Criterio de salida:** set optimizado ≤ 40 MiB, sin artefactos visibles en la muestra, manifiesto nuevo con hash.
**Rollback:** borrar el directorio de salida; el original sigue intacto.

### Fase 2 — Extracción (copia, nunca mover)

```bash
mkdir -p /tmp/r2-staging/catalog
rsync -a --checksum public/data/images/ /tmp/r2-staging/catalog/     # o cp -a en Windows
```

**Criterio de salida:** conteo y bytes idénticos al manifiesto (`find | wc -l`, suma de `stat`), `sha256sum -c` contra el manifiesto.
**Rollback:** borrar staging.

### Fase 3 — Transformación de keys

**Esquema propuesto** (respeta `stores/{store_id}/...` para lo que es de tienda y separa lo que es global):

```
catalog/{sku}.{ext}                       → catálogo maestro compartido (1.742, cross-tenant)
stores/{store_id}/products/{sku}.{ext}    → override/foto subida por la tienda
stores/{store_id}/branding/{archivo}      → logo y banners
platform/cms/{archivo}                    → site-assets globales (hoy sin store_id)
```

> **Por qué no todo bajo `stores/{store_id}/`:** `master_catalog_products` es **cross-tenant por diseño** (`024_master_catalog.sql`). Copiar 1.742 imágenes por tienda multiplicaría el storage por cada tenant (10 tiendas = 1,7 GB) y rompería el modelo de catálogo compartido. Se marca como **dependencia D-3** para que el diseño de presigned uploads (`t_1bb98457`) use el mismo esquema.

Reglas de sanitización: `[a-z0-9._-]`, sin `..`, sin `/`, longitud ≤ 1.024 B (límite de key de R2), extensión normalizada a minúsculas, colisión de key = abortar (nunca `upsert` silencioso en la migración).

Salida: `key-map.csv` con `old_path,new_key,bytes,sha256`.

**Criterio de salida:** 1.816 filas, 0 colisiones, 0 keys inválidas.
**Rollback:** el mapa es un archivo; se descarta.

### Fase 4 — Carga a R2

```bash
# rclone: checksum nativo y reintentos. Requiere un remote 'r2:' configurado
# (tipo s3, provider Cloudflare, endpoint https://<ACCOUNT_ID>.r2.cloudflarestorage.com).
# NO forzar Content-Type: rclone lo infiere de la extensión (.webp/.jpg/.png).
rclone copy /tmp/r2-staging/catalog r2:yahpos-media/catalog \
  --checksum --transfers 16 --retries 5 --low-level-retries 10 \
  --header-upload "Cache-Control: public, max-age=31536000, immutable"
```

Alternativa con AWS CLI (`aws s3 cp --recursive --checksum-algorithm SHA256 --endpoint-url https://<ACCOUNT_ID>.r2.cloudflarestorage.com`). Para subidas desde el backend se usan **presigned PUT** (Class A); ojo: los presigned URLs **no funcionan contra el custom domain**, solo contra el endpoint S3 *(docs R2)*.

**Criterio de salida:** 1.816 objetos, bytes totales = 199.068.037, 0 errores; costo Class A USD 0,00 (bajo free tier).
**Rollback:** `rclone delete r2:yahpos-media/catalog` (los DELETE son gratis en R2) — pero **no borrar hasta que el cutover esté estable** (§4).

### Fase 5 — Verificación de integridad

| Check | Cómo | Umbral |
|---|---|---|
| Conteo | `rclone size r2:yahpos-media/catalog --json` | exacto: 1.816 objetos |
| Bytes | suma del manifiesto vs `rclone size` | exacto: 199.068.037 B |
| Hash por objeto | ETag de R2 = MD5 para PUT simple; comparar contra MD5 del manifiesto (o `x-amz-checksum-sha256`) | **0 diferencias** |
| Existencia HTTP | `HEAD` de 200 keys aleatorias por el custom domain | 200/200 con `200 OK` y `Content-Type` correcto |
| Muestreo visual | 20 imágenes al azar, abrir al 100 % y en tarjeta | 0 corruptas, 0 cambiadas de producto |
| Header de caché | `curl -I` de una key | `cache-control: public, max-age=31536000, immutable` |

**Criterio de salida:** todos los umbrales en verde. Cualquier diferencia ⇒ **abortar y recargar**, no "arreglar" objetos sueltos.
**Rollback:** la fuente original sigue intacta en `public/`; R2 se puede vaciar sin consecuencias.

### Fase 6 — Normalización de referencias en base (sin URLs absolutas)

**Decisión de diseño clave:** guardar **keys**, no URLs. Así el cutover es un flag y el rollback es instantáneo.

```sql
-- 1) tabla de mapeo (auditable y reversible)
create table if not exists public.media_key_map (
  old_path   text primary key,
  new_key    text not null unique,
  bytes      bigint not null,
  sha256     text not null,
  migrated_at timestamptz not null default now()
);

-- 2) respaldo antes de tocar
create table if not exists public._bak_products_image_20261201 as
select id, store_id, image from public.products where image like '/data/images/%';

-- 3) normalización a key (idempotente)
update public.products
   set image = 'catalog/' || regexp_replace(image, '^/data/images/', '')
 where image like '/data/images/%';

update public.master_catalog_products
   set image_url = 'catalog/' || regexp_replace(image_url, '^/data/images/', '')
 where image_url like '/data/images/%';
```

El render resuelve la URL a partir de la key. Como hay componentes cliente que pintan imágenes, el flag debe existir en **dos formas**: `MEDIA_BASE_URL` (server) y `NEXT_PUBLIC_MEDIA_BASE_URL` (cliente), ambas con el mismo valor y vacías por defecto:

```
url = base ? `${base}/${key}` : `/data/images/${key.replace(/^catalog\//, '')}`
```

Mientras `MEDIA_BASE_URL` esté vacío, todo sigue sirviéndose local: **convivencia sin tocar datos**.

**Criterio de salida:** 0 filas con `image like '/data/images/%'` después del update; conteo de filas afectadas = conteo del respaldo.
**Rollback:** `update ... from _bak_products_image_20261201` (script en `supabase/rollbacks/`), o simplemente dejar `MEDIA_BASE_URL` vacío.

### Fase 7 — Cutover progresivo

1. Agregar el host del CDN a `images.remotePatterns` en `next.config.ts` (si no, `/_next/image` devuelve **400**, no 404).
2. Definir `MEDIA_BASE_URL` y `NEXT_PUBLIC_MEDIA_BASE_URL` en Preview; verificar una tienda canario.
3. Producción: activar por tienda (flag en `stores` o env por entorno), monitorear 24 h.
4. Métricas de la ventana: 404s, p95 TTFB, cache hit ratio, errores de `next/image`.

**Criterio de salida:** 24 h con 0 404 nuevos, hit ratio ≥ 95 %, p95 TTFB ≤ 150 ms en Chile.
**Rollback:** vaciar `MEDIA_BASE_URL` y redeploy (minutos, sin datos que revertir).

### Fase 8 — Convivencia

- Los archivos siguen en `public/data/images` **hasta 30 días después** del cutover estable.
- `next.config.ts` mantiene un `rewrite` de `/data/images/:path*` al CDN como red de seguridad para URLs viejas cacheadas en navegadores/PWA (`public/sw.js` cachea estáticos).
- El service worker debe invalidar su caché de imágenes en el deploy del cutover (cambiar versión de cache).

**Criterio de salida:** 30 días sin requests a `/data/images/*` en logs de Vercel.

### Fase 9 — Retiro

- Borrar `public/data/images` del working tree (1.742 archivos, 174 MB) en un commit dedicado.
- **Decisión aparte:** el historial de git ya contiene esos blobs (`.git` = 196,63 MiB *(medido)*). Purgarlos exige `git filter-repo` y reescritura de historia → coordinarlo con todos los perfiles y con GitHub. **No hacerlo en la misma ventana del cutover.**
- R2: borrar objetos solo después de 30 días de convivencia estable (DELETE es gratis).

**Criterio de salida:** deploy de Vercel baja ≥ 150 MB; `.git` no crece más.

---

## 4. Estrategia de convivencia y rollback

### 4.1 Convivencia (URLs viejas siguen funcionando)

| Mecanismo | Qué cubre | Duración |
|---|---|---|
| `MEDIA_BASE_URL` vacío = modo local | todo el sitio sigue leyendo `public/data/images` | hasta el cutover |
| Keys relativas en DB (`catalog/...`) | la DB no sabe de dominios; el render decide | permanente |
| Archivos originales en `public/` | cualquier URL `/data/images/*` antigua | 30 días post-cutover |
| `rewrite` `/data/images/:path*` → CDN | navegadores con caché vieja y PWA | 30 días |
| Objetos en R2 sin borrar | rollback inmediato sin re-subir | 90 días |

### 4.2 Rollback (de menos a más invasivo)

| Nivel | Acción | Tiempo | Efecto |
|---|---|---|---|
| R-0 | Vaciar `MEDIA_BASE_URL` y redeploy | ~2 min | vuelve 100 % a `public/` |
| R-1 | Revertir la migración de keys con `_bak_products_image_*` | ~5 min | DB vuelve a `/data/images/...` |
| R-2 | Desactivar el custom domain de R2 | ~2 min | corta el CDN; el sitio sigue local |
| R-3 | Borrar objetos de R2 | ~min | solo tras 90 días; no hay vuelta atrás de datos, pero la fuente es el repo |

**Regla de oro:** la fuente de verdad nunca se borra antes de que el destino esté verificado **y** el cutover lleve 30 días estable. Todo el plan es copia → verificación → flag → espera → retiro.

---

## 5. Checklist post-migración y criterios de éxito

### 5.1 Checklist (ejecutable el día del cutover)

- [ ] 1.816 objetos en R2; bytes = 199.068.037 (o el tamaño del set optimizado).
- [ ] 0 diferencias de hash contra el manifiesto.
- [ ] 200 `HEAD` aleatorios por el custom domain → 200 OK, `Content-Type` correcto.
- [ ] 20 imágenes abiertas a ojo: producto correcto, sin corrupción.
- [ ] `Cache-Control: public, max-age=31536000, immutable` en las respuestas.
- [ ] `images.remotePatterns` incluye el host del CDN y `/_next/image?url=<cdn>` responde 200.
- [ ] 0 filas con `image like '/data/images/%'` en `products` y `master_catalog_products`.
- [ ] `MEDIA_BASE_URL` activo en Production y Preview.
- [ ] Service worker con versión de caché nueva.
- [ ] Dashboard R2: 0 errores 5xx, 0 429 en 24 h.
- [ ] Factura R2 del mes = USD 0,00.

### 5.2 Criterios de éxito medibles

| # | Métrica | Objetivo | Cómo se mide |
|---|---|---|---|
| M1 | Integridad | 100 % objetos con hash coincidente | manifiesto vs `rclone check` |
| M2 | Disponibilidad | 0 404 en muestra de 200 URLs | script de `HEAD` |
| M3 | Latencia | p95 TTFB ≤ 150 ms desde Chile | `curl -w` desde 3 redes / RUM |
| M4 | Caché | hit ratio ≥ 95 % a las 24 h | analytics de Cloudflare |
| M5 | Consistencia DB | 0 referencias a `/data/images` | query de §5.1 |
| M6 | Egress Vercel | −90 % de bytes de imagen | Usage de Vercel antes/después |
| M7 | Costo | R2 = USD 0,00/mes a 1x | factura R2 |
| M8 | Deploy | upload baja ≥ 150 MiB | `vercel inspect` / tiempo de deploy |
| M9 | Rollback | simulacro completo en staging < 5 min | cronómetro, ejecutado una vez |

---

## 6. Dependencias y decisiones abiertas

| ID | Depende de | Qué se necesita | Estado |
|---|---|---|---|
| **D-1** | dueño / infra | DNS: mover `yahpos.cl` a Cloudflare o dominio nuevo para el CDN | **abierta, bloqueante** |
| **D-2** | `t_7db3daf4` (capa R2/CDN) | nombre de bucket, CORS, custom domain, cache rules | en curso (hermana) |
| **D-3** | `t_1bb98457` (presigned uploads) | esquema de keys definitivo y tabla de assets | en curso (hermana) |
| **D-4** | infra | `next.config.ts`: `remotePatterns` con el host del CDN | pendiente |
| **D-5** | dueño | ¿optimizar (WebP+resize) antes de migrar? | recomendado sí |
| **D-6** | infra | `catalog.json` (7,5 MiB) fuera del deploy | fuera de alcance |
| **D-7** | dueño | purga del historial de git (`filter-repo`) | decisión separada |
| **D-8** | backend | flag `MEDIA_BASE_URL` y helper de resolución de URL | depende de D-3 |

**Supuestos declarados:** A1 `site-assets` < 50 MB · A2 `image_url` del maestro usa `/data/images/{sku}.{ext}` · A3 subidas mensuales ≤ 2.000 a 10x · A4 dominio nuevo ~USD 10–13/año · A5 proyección de optimización extrapolada de 60 archivos.

---

## 7. Riesgos

| # | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R-1 | Mover el DNS de `yahpos.cl` rompe sitio/correo | media | alto | preferir dominio nuevo para el CDN; bajar TTL 24 h antes; pre-cargar registros; ventana con rollback de NS |
| R-2 | Cache stale al reemplazar una imagen | media | medio | keys versionadas (`{sku}-{hash8}.webp`) o purge por URL; nunca reusar key con contenido distinto |
| R-3 | CORS mal configurado rompe el PUT del admin | media | alto | matriz exacta de orígenes en D-2; prueba en staging con los 3 subdominios |
| R-4 | `/_next/image` devuelve 400 por host no permitido | alta si se olvida | alto | D-4 antes del cutover; test automatizado de una URL del CDN |
| R-5 | Pérdida de imágenes en el movimiento | baja | alto | copia, nunca `mv`; verificación por hash; fuente intacta 30 días |
| R-6 | Precipicio de Vercel Hobby (pausa 30 días) | media a 10x | alto | migrar antes de crecer; monitorear FDT mensual |
| R-7 | Cuota de image transformations (5.000 en Hobby) | alta | medio | servir las imágenes de R2 con `unoptimized` o loader propio; el CDN ya entrega el tamaño correcto |
| R-8 | Hotlinking / abuso del bucket público | baja | medio | Cache Rules + WAF; presigned solo para escritura |
| R-9 | Deploy de Vercel con ~197 MiB en `public/` | — | — | **contradicción documental**: la doc de Hobby limita el upload CLI a 100 MB, pero el deploy actual sube ~197 MiB y termina `Ready` (ver §8) |
| R-10 | `.git` con 196 MB de blobs | cierta | bajo | D-7, decisión separada |

---

## 8. No verificado / límites de este análisis

1. **Plan de Supabase** (Free vs Pro): no hay token de Management API ni sesión de dashboard en este entorno. El análisis cubre ambos casos; el costo marginal es USD 0 en Pro y forzaría Pro (USD 25/mes) en Free.
2. **Objetos reales en `site-assets`**: sin `service_role` disponible (vive en `.env.local`, que este perfil tiene prohibido leer). Método exacto en §1.6.a.
3. **Conteo de filas con `/data/images` en `products`**: la API pública consultada (`master.yahpos.cl`) sirve el catálogo demo, no la tabla por tienda. Query exacta en §1.6.b.
4. **Límite de upload de 100 MB en Vercel Hobby**: la doc lo afirma, pero el deploy actual sube ~197 MiB de `public/` y termina `Ready`. No pude determinar por qué no se aplica (¿comprime? ¿mide distinto?). Se deja como riesgo, no como hecho.
5. **Precio exacto del dominio nuevo**: Cloudflare Registrar vende a costo; el valor por TLD se ve en el buscador, no en una tabla pública estable.
6. **Tráfico real actual**: `vercel billing usage` no devuelve datos (el team no tiene suscripción). Los escenarios 1x/3x/10x son supuestos de trabajo, no mediciones.
7. **`du` vs bytes**: el "174MB" del enunciado es `du` en MiB; el tamaño real es 177.430.296 B (169,21 MiB / 177,43 MB).

---

## Anexo A — Evidencia cruda

```
# inventario
objetos=1742 bytes=177430296 MiB=169.21
avg=101854 min=4494 median=48374 p90=270289 p99=532978 max=1155494
png 655 / 135485347 B ; jpg 650 / 33132803 B ; webp 437 / 8812146 B
duplicados exactos: 11 grupos, 2.20 MiB recuperables

# resto de public/
logos 30/548497 B ; pos 5/3861629 B ; images 15/9648081 B
raiz 20/7534553 B ; icons 4/44981 B   → 74 archivos / 21637741 B

# producción (curl, 2026-12-01)
GET /data/images/0000090415319.webp → 200, image/webp, 42130 B,
    cache-control: public, max-age=0, must-revalidate, x-vercel-cache: HIT
GET /data/catalog.json → 200, content-encoding: br, 523451 B (raw 7885801 B)
GET master.yahpos.cl/api/products → 1742 productos, 1742 imágenes /data/images, 0 huérfanas

# plataforma
vercel teams ls → yahpos, plan hobby
vercel inspect → deploy Ready, build 1m31s, cache 290.43 MiB
nslookup -type=NS yahpos.cl → ns1.vercel-dns.com, ns2.vercel-dns.com
git count-objects -vH → size: 196.63 MiB (sin packs)
```

## Anexo B — Fuentes

1. Cloudflare R2 — Pricing: https://developers.cloudflare.com/r2/pricing/ (consultado 2026-12-01)
2. Cloudflare R2 — Public buckets: https://developers.cloudflare.com/r2/buckets/public-buckets/
3. Cloudflare R2 — Limits: https://developers.cloudflare.com/r2/platform/limits/
4. Cloudflare R2 — Presigned URLs: https://developers.cloudflare.com/r2/api/s3/presigned-urls/
5. Cloudflare Cache Rules: https://developers.cloudflare.com/cache/how-to/cache-rules/
6. Cloudflare DNS — CNAME (partial) setup: https://developers.cloudflare.com/dns/zone-setups/partial-setup/
7. Cloudflare Registrar: https://www.cloudflare.com/domains/
8. Supabase — Pricing: https://supabase.com/pricing (consultado 2026-12-01)
9. Vercel — Pricing: https://vercel.com/pricing (consultado 2026-12-01)
10. Vercel — Hobby plan: https://vercel.com/docs/plans/hobby
11. Vercel — Limits: https://vercel.com/docs/limits
12. Vercel — CDN pricing and usage: https://vercel.com/docs/manage-cdn-usage
13. Vercel — Flat Rate CDN: https://vercel.com/docs/pricing/flat-rate-cdn
14. AWS S3 — Price List bulk us-east-1: https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/us-east-1/index.csv (Publication Date 2026-11-29T21:33:00Z)
15. AWS Data Transfer — Price List bulk us-east-1: https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/us-east-1/index.csv
16. Repo: `supabase/migrations/024_master_catalog.sql` (catálogo maestro cross-tenant), `044_storage_buckets_and_policies.sql` (inventario de buckets), `src/app/api/products/route.ts:540` (demo catalog), `next.config.ts:43-80` (image optimizer + remotePatterns), `.vercelignore`
