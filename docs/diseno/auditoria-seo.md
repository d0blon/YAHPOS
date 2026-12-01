# Auditoría SEO técnico — landing y tiendas e-commerce

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01 |
| Commit auditado | `a919f63` (rama `backend/t_c409b21f`) |
| Alcance | Sitemap, robots, metadata por ruta, JSON-LD, placeholders de contenido |
| Modo | **Solo diagnóstico**. No se modificó ningún archivo de producción (`src/`, `public/`, `next.config.ts`, `.env*` intactos) |
| Tile Kanban | `t_451a3f7a` |

## 0. Método

Todo hallazgo se obtuvo con lectura estática del árbol y comandos reproducibles (§11). No se levantó el servidor ni se consultó una base de datos: el repo no tiene datos de producción (todo es test/demo por diseño), así que las comprobaciones en vivo (`curl`) quedan como verificación pendiente de despliegue y están marcadas como tales.

Veredictos usados: **OK** (cumple), **FALTA** (no existe), **INCORRECTO** (existe y está mal), **N/A** (ruta privada, no debe indexarse).

---

## 1. Resumen ejecutivo

El sitio **no tiene SEO técnico implementado**. No es que esté incompleto: los cuatro artefactos base —`sitemap`, `robots`, `canonical`/`metadataBase` y datos estructurados— **no existen en ninguna forma** (ni archivo, ni header, ni route handler).

| Artefacto | Estado | Evidencia |
|---|---|---|
| `sitemap.xml` / `sitemap.ts` | **FALTA** (0 archivos) | `find src public -iname "*sitemap*"` → vacío |
| `robots.txt` / `robots.ts` | **FALTA** (0 archivos) | `find src public -iname "*robots*"` → vacío |
| `metadataBase` | **FALTA** | `grep -rn metadataBase src` → 0 resultados |
| `alternates.canonical` | **FALTA** | `grep -rn canonical src` → sólo `src/lib/sii/signer.ts` (XML del DTE, no SEO) |
| `openGraph` | **CASI FALTA** | 1 uso: `src/app/(shop)/producto/[slug]/page.tsx:46` |
| `twitter` (cards) | **FALTA** | `grep -rn twitter src` → sólo `src/types/index.ts` (tipo `twitter`, no metadata) |
| JSON-LD / `schema.org` | **FALTA** | `grep -rn "application/ld+json\|schema.org" src` → 0 resultados |
| `hreflang` / `alternates.languages` | **N/A por ahora** (un solo idioma, `<html lang="es">` en `src/app/layout.tsx:81`) | — |
| `X-Robots-Tag` | **FALTA** | `next.config.ts:76-105` sólo emite `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS |
| Control de indexación | **INCORRECTO** (interruptor global) | `src/app/layout.tsx:33` |

### Los tres hallazgos que importan

1. **El sitio completo es `noindex` por defecto y no hay granularidad para hacerlo bien.** `src/app/layout.tsx:33`:
   ```ts
   robots: process.env.NEXT_PUBLIC_ALLOW_INDEX === "true" ? undefined : { index: false, follow: false },
   ```
   Es el único punto de control de indexación del proyecto (`grep -rn ALLOW_INDEX` devuelve **una sola línea** en todo el repo). Consecuencias: (a) hoy, landing y tiendas son invisibles para Google; (b) si alguien pone el flag en `true`, **también** se indexan `/admin/*` (19 rutas), `/pos`, `/pos/customer-display`, `/developer`, `/login`, `/carrito`, `/checkout`, `/perfil` y `/mis-turnos`. No existe un estado “indexar lo público, bloquear lo privado”. Además, `NEXT_PUBLIC_ALLOW_INDEX` **no está documentada en `.env.example`** (no aparece) y por ser `NEXT_PUBLIC_*` se inlinea en build: cambiarla exige rebuild, no basta un redeploy de env.
2. **38 de 44 rutas no tienen metadata propia** y heredan el título del POS. El título raíz es `"YAHPOS! | Punto de Venta Inteligente"` (`src/app/layout.tsx:31`). Eso incluye 8 de las 10 rutas públicas del storefront: `/categoria/[slug]`, `/buscar`, `/contacto`, `/nosotros`, `/recetas`, `/vender`, `/privacidad`, `/terminos`. La causa raíz es estructural: 6 de esas 8 son `'use client'` en la primera línea, y **Next ignora `metadata` en Client Components** ([docs: metadata/generateMetadata sólo en Server Components](https://nextjs.org/docs/app/api-reference/functions/generate-metadata#why-generatemetadata-is-server-component-only)).
3. **La misma ruta sirve dos productos distintos con un solo título.** `/(shop)/page.tsx` renderiza `PlatformLanding` (landing B2B del POS) en el dominio raíz y el storefront en subdominios de tienda (`src/app/(shop)/page.tsx:799-807`), pero tiene **un único** `metadata` hardcodeado en inglés mezclado: `'YAHPOS! — Smart Commerce & Online Store'` (`:684-687`). Ni describe la landing B2B ni lleva el nombre de la tienda en el storefront.

---

## 2. Inventario de rutas y estado SEO

44 `page.tsx` en `src/app`. “Metadata” = `export const metadata` (static) o `generateMetadata` (dynamic). Todo lo marcado “NINGUNA” hereda el `<title>`/`<meta description>` del layout raíz.

### 2.1 Rutas públicas (deberían indexarse)

| Ruta | Tipo | Title | Desc | Canonical | OG | JSON-LD | Veredicto | Evidencia |
|---|---|---|---|---|---|---|---|---|
| `/` (dominio raíz → `PlatformLanding`) | server | propio | propio | ✗ | ✗ | ✗ | **INCORRECTO** | `(shop)/page.tsx:684-687` (title/desc), `:799-807` (ramificación por host) |
| `/` (subdominio tienda → storefront) | server | propio | propio | ✗ | ✗ | ✗ | **INCORRECTO** | mismo `metadata`: no usa `x-store-name` (disponible en `src/app/layout.tsx:66`) |
| `/producto/[slug]` | server | dinámico | dinámico | ✗ | parcial | ✗ | **INCORRECTO** | `producto/[slug]/page.tsx:37-58` |
| `/categoria/[slug]` | **client** | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** | `categoria/[slug]/page.tsx:1` (`'use client'`) |
| `/buscar` | **client** | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** (+ debería ser `noindex,follow`) | `buscar/page.tsx:1` |
| `/contacto` | **client** | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** | `contacto/page.tsx:1` |
| `/recetas` | **client** | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** | `recetas/page.tsx:1` |
| `/privacidad` | **client** | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** | `privacidad/page.tsx:1` |
| `/terminos` | **client** | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** | `terminos/page.tsx:1` |
| `/nosotros` | server | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** | `nosotros/page.tsx` (sin export de metadata) |
| `/vender` | server | heredado (POS) | heredado (POS) | ✗ | ✗ | ✗ | **FALTA** | `vender/page.tsx` (sin export de metadata) |

Resultado: **2 de 10** rutas públicas tienen metadata propia, y ninguna tiene canonical ni datos estructurados.

### 2.2 Rutas que NO deben indexarse (y hoy no tienen control propio)

Ninguna de estas declara `robots`; dependen 100% del interruptor global del layout raíz. Con `NEXT_PUBLIC_ALLOW_INDEX=true` quedan todas indexables.

| Grupo | Rutas | Evidencia | Veredicto |
|---|---|---|---|
| Auth | `/login`, `/registro`, `/recuperar-contrasena`, `/completar-perfil` | todas `'use client'`, sin metadata | **INCORRECTO** (sin `noindex` explícito) |
| Carro/checkout | `/carrito`, `/checkout`, `/checkout/success/[id]`, `/flow-confirmation` | `(cart)/*` | **INCORRECTO** |
| Cuenta/portal | `/perfil`, `/mis-turnos` | `(shop)/perfil`, `(portal)/mis-turnos` | **INCORRECTO** (`/mis-turnos` con datos personales: hay que bloquearlo incluso si algún día se indexa lo público) |
| POS | `/pos`, `/pos/customer-display` | `(pos)/*` | **INCORRECTO** |
| Admin | 19 rutas (`/admin`, `/admin/ayuda`, `/branding`, `/cajas`, `/campanas`, `/canales`, `/clientes`, `/configuracion`, `/configuracion/dte/wizard`, `/facturacion`, `/facturacion/pruebas`, `/integraciones`, `/mensajes`, `/pedidos`, `/personal`, `/productos`, `/reportes`, `/roles`, `/sucursales`) | `src/app/admin/**` | **INCORRECTO** (sólo 2 tienen title propio: `admin/facturacion/page.tsx:8` y `admin/facturacion/pruebas/page.tsx:7`) |
| Developer | `/developer`, `/developer/catalog` | title propio: `developer/page.tsx:8-11`, `developer/catalog/page.tsx:5-8` | **INCORRECTO** (title propio no es `noindex`; `/developer/catalog` además es ruta pública según `src/proxy.ts:111`) |
| Upsell | `/upgrade` | `'use client'`, no está en `protectedRoutes` (`src/proxy.ts:117`) | **INCORRECTO** |

---

## 3. Checklist de sitemap

| # | Criterio | Veredicto | Evidencia / motivo |
|---|---|---|---|
| S1 | Existe `app/sitemap.ts` o `public/sitemap.xml` | **FALTA** | `find src public -iname "*sitemap*"` → vacío |
| S2 | Incluye la home de cada host | **FALTA** | no hay sitemap |
| S3 | Incluye `/producto/[slug]` de los productos activos | **FALTA** | slugs existen en DB (`src/app/api/products/route.ts:92` selecciona `slug`), pero la home **no** los trae (`CATALOG_SELECT` en `(shop)/page.tsx:749-750` no incluye `slug`) → hay que leer de la API/tabla, no reusar el select de la home |
| S4 | Incluye `/categoria/[slug]` | **FALTA** | los slugs se derivan de `products.category` con `generateSlug` (`(shop)/page.tsx:894-920`); no hay tabla de categorías consultable directamente |
| S5 | Incluye páginas editoriales (`/nosotros`, `/recetas`, `/contacto`, `/vender`, `/terminos`, `/privacidad`) | **FALTA** | — |
| S6 | Excluye `/admin`, `/pos`, `/developer`, `/carrito`, `/checkout`, `/perfil`, `/mis-turnos`, `/login` | **N/A** | sin sitemap no hay nada que excluir; debe garantizarse al crearlo |
| S7 | Excluye `/buscar` (resultados de búsqueda) | **N/A** | recomendado además `noindex` |
| S8 | Referenciado desde `robots.txt` (`Sitemap:`) | **FALTA** | no hay `robots` |
| S9 | `lastmod` fiable | **FALTA / bloqueado** | `updated_at` sólo existe si se aplicó `supabase/migrations/045_products_soft_delete_and_updated_at.sql:73`, y el código documenta que en la base real no está (`api/products/route.ts:90,420,473`) |
| S10 | Genera URLs absolutas con el host correcto | **FALTA / riesgo** | requiere resolver host→tienda (`get_store_by_domain`, `src/proxy.ts:168`) y `metadataBase`; hoy no existe ninguno de los dos |
| S11 | Escala a catálogos grandes | **FALTA / riesgo** | PostgREST tope 1000 filas por request; el propio código pagina con `.range()` (`api/products/route.ts:95-96, 218`). Un sitemap de 1.700+ productos debe paginar o emitir índice de sitemaps |
| S12 | Un sitemap por tienda, no uno global | **FALTA / riesgo** | un `sitemap.xml` estático mezclaría tenants; debe ser dinámico (por `headers()`), no `force-static` |

> Nota de diseño: `products` no es legible por `anon` (fail-closed desde `047_anon_catalog_fail_closed.sql`; explicado en `(shop)/page.tsx:774-787`). Un `sitemap` que consulte catálogo **tiene que** usar service role vía route handler cacheado, o exponer un endpoint público de slugs. Es una decisión de seguridad, no sólo de SEO.

## 4. Checklist de robots

| # | Criterio | Veredicto | Evidencia / motivo |
|---|---|---|---|
| R1 | Existe `app/robots.ts` o `public/robots.txt` | **FALTA** | `find src public -iname "*robots*"` → vacío; `curl https://<host>/robots.txt` devolvería 404 (verificar post-deploy, §11) |
| R2 | `Disallow` para `/admin`, `/pos`, `/developer`, `/api` | **FALTA** | no hay archivo |
| R3 | `Disallow` para `/carrito`, `/checkout`, `/perfil`, `/mis-turnos`, `/login` | **FALTA** | no hay archivo |
| R4 | Directiva `Sitemap:` | **FALTA** | no hay archivo |
| R5 | `noindex` por meta en rutas privadas | **INCORRECTO** | único control global en `src/app/layout.tsx:33`; no hay `robots` en `(auth)/layout.tsx`, `(pos)/layout.tsx`, `admin/layout.tsx` |
| R6 | `X-Robots-Tag` como segunda barrera | **FALTA** | `next.config.ts:76-105` no lo emite; `src/proxy.ts` tampoco lo agrega |
| R7 | Comportamiento por defecto es el correcto para un SaaS multi-tenant | **INCORRECTO** | default = `noindex` total (protege pero bloquea el negocio); `opt-in` global (indexa POS/admin). No existe el estado intermedio |
| R8 | Variable de control documentada y validada | **INCORRECTO** | `NEXT_PUBLIC_ALLOW_INDEX` no está en `.env.example` ni en `scripts/lib/env-schema.mjs` (gate `npm run env:check` no la conoce) |
| R9 | `robots.txt` distinto por host (tienda vs plataforma) | **FALTA** | todo el enrutado por host vive en `src/proxy.ts:65-188`; un `robots.txt` estático no puede distinguir tenant |

**Veredicto global robots: FALTA + INCORRECTO.** No hay archivo y el mecanismo sustituto (meta global) no distingue público de privado.

---

## 5. Metadata por ruta — detalle

### 5.1 Layout raíz (`src/app/layout.tsx:30-49`)

```ts
title: "YAHPOS! | Punto de Venta Inteligente",
description: "El sistema de punto de venta más rápido y premium de Chile. Gestión total, integración SII y diseño de vanguardia.",
robots: ...ALLOW_INDEX...,
icons: {...}, appleWebApp: {...}
```

- Bien: `lang="es"` (`:81`), iconos completos, `viewport.themeColor` (`:26-28`).
- Falta: `metadataBase`, `title.template`, `openGraph`, `twitter`, `alternates.canonical`, `keywords`, `authors`.
- **Problema de fondo**: es metadata de producto B2B aplicada como default del storefront. Un cliente que comparte `https://<tienda>/categoria/lacteos` comparte “Punto de Venta Inteligente”.

### 5.2 Home (`src/app/(shop)/page.tsx:684-687`)

```ts
export const metadata = {
  title: 'YAHPOS! — Smart Commerce & Online Store',
  description: 'Gestiona tu negocio y compra online con la plataforma líder en la Patagonia. Envíos a domicilio y POS integrado.',
}
```

- Atributos en ruta pública: `metadata` en un `page.tsx` **server** (correcto técnicamente).
- Defectos: (a) título en inglés/mixto para un sitio `lang="es"`; (b) el mismo par title/description se sirve en el dominio raíz (landing B2B) y en cada subdominio de tienda; (c) no usa `x-store-name` ni la ciudad de la tienda; (d) sin `canonical`, `openGraph`, `twitter`; (e) sin `title.template` para hijos.

### 5.3 Producto (`src/app/(shop)/producto/[slug]/page.tsx:37-58`)

```ts
return {
  title: `${product.name} | YAHPOS!`,
  description: product.description || `Compra ${product.name} al mejor precio en YAHPOS!.`,
  openGraph: { title: product.name, description: product.description || '', images: [product.image].filter(Boolean) },
}
```

Lo que está bien: es dinámico, toma datos reales del producto, hace fallback de descripción.

Lo que está mal o falta:

1. **Marca equivocada en multi-tenant**: hardcodea `| YAHPOS!`; debería ser el nombre de la tienda del host.
2. **`openGraph.images` con URL no absoluta y sin `metadataBase`**. `product.image` puede ser una ruta local (p. ej. `/images/products/...`, formato usado en `src/providers/EditorProvider.tsx:146-167`). Los docs de Next 16 son explícitos: *“Using a relative path in a URL-based `metadata` field without configuring a `metadataBase` will cause a build error”* ([generate-metadata#metadatabase](https://nextjs.org/docs/app/api-reference/functions/generate-metadata#metadatabase)). En `generateMetadata` dinámico el fallo aparece en runtime al renderizar, no en build.
3. **`openGraph` incompleto**: sin `type: 'website'`/`'product'`, `url`, `site_name`, `locale` (`es_CL`).
4. **Sin `alternates.canonical`**: cada producto puede alcanzarse por slug canónico y por `/buscar?q=`, sin señal de preferencia.
5. **Sin JSON-LD `Product`/`Offer`**: precio, moneda, disponibilidad y stock existen en el objeto (`ProductDetails.tsx` los pinta) pero no se exponen a Google.
6. **Producto inexistente → `redirect('/')`, no 404** (`producto/[slug]/page.tsx:61-64`). Un `302` a la home para `URL` inexistente genera soft-404 y basura en el índice. Debe ser `notFound()`.
7. `title` del caso “no encontrado” (`:39`) es código muerto: el flujo redirige antes de renderizar.

### 5.4 Rutas client-side (bloqueo estructural)

`/categoria/[slug]`, `/buscar`, `/contacto`, `/recetas`, `/privacidad`, `/terminos` empiezan con `'use client'` y hacen `useState`/`useGSAP`/`useSearchParams` en el componente de página. Mientras la página sea cliente, **no se puede** exportar `metadata` desde ahí: hay que partir cada una en `page.tsx` server (metadata + fetch inicial) + componente cliente (`*View.tsx`). Esto es el 60% del trabajo de P0, y es refactor, no copy.

### 5.5 `not-found.tsx`

`src/app/not-found.tsx:1` es `'use client'` y no declara metadata: el 404 se sirve con el `<title>` del layout raíz (“Punto de Venta Inteligente”). Aceptable, pero conviene un title propio (“Página no encontrada”) y un `noindex` explícito.

---

## 6. Datos estructurados (JSON-LD)

**Estado: inexistente.** `grep -rn "application/ld+json\|schema.org" src` → 0 resultados.

Faltan, como mínimo:

| Schema | Dónde | Datos ya disponibles |
|---|---|---|
| `Organization` (+ `logo`, `sameAs`, `contactPoint`) | layout raíz / landing | `public/logos/*`, `src/app/(shop)/contacto/page.tsx` |
| `WebSite` (+ `potentialAction` SearchAction → `/buscar?q=`) | home de cada host | ruta existe (`src/app/(shop)/buscar/page.tsx`) |
| `Product` + `Offer` (`price`, `priceCurrency: CLP`, `availability`, `sku`, `image`) | `/producto/[slug]` | `ProductDetails` ya recibe `price`, `stock`, `sku`, `image`, `brand` |
| `BreadcrumbList` | producto / categoría | jerarquía ya navegable (`CategoryNav`) |
| `LocalBusiness` | tienda (tiene sucursales) | `/admin/sucursales`, `getBranches()` en `src/lib/api.ts:97` |

**Advertencia de orden**: no publicar `Product`/`Offer` mientras existan precios y ventas sintéticos (§8, filas P4-P7). Emitir `offers.price` inventado o `aggregateRating` con “1.234 vendidos” falsos es motivo de acción manual de Google (datos estructurados engañosos), no sólo de mala calidad.

Validación posterior: Rich Results Test y Schema Markup Validator sobre la URL desplegada (pendiente, §11).

---

## 7. Estado por ruta — resumen numérico

| Métrica | Valor |
|---|---|
| `page.tsx` totales | 44 |
| Con metadata propia (static) | 5 (`/`, `/admin/facturacion`, `/admin/facturacion/pruebas`, `/developer`, `/developer/catalog`) |
| Con `generateMetadata` | 1 (`/producto/[slug]`) |
| **Sin metadata propia** | **38** |
| Rutas públicas con metadata propia | 2 de 10 (`/` y `/producto/[slug]`); ninguna completa (sin canonical ni JSON-LD) |
| Canonical declarado | 0 |
| JSON-LD | 0 |
| `page.tsx` con `<h1>` | 34 de 44. Sin H1 propio: `/flow-confirmation`, `/perfil`, `/pos`, `/pos/customer-display`, `/admin/cajas`, `/admin/reportes`, `/admin/sucursales`, `/admin/facturacion/pruebas`, `/developer` (`/producto/[slug]` lo aporta desde `ProductDetails.tsx:218`) |

---

## 8. Placeholders y contenido sintético

Búsqueda ejecutada sobre `src/` y `public/` (excluyendo `__tests__` y `*.test.*`, que sí pueden usar datos falsos). Cadenas buscadas: `lorem ipsum`, `Título de prueba`, `example.com`, `tudominio`, `tu_numero`, `TODO`, `FIXME`, `placehold.co`, `vendidos`, `Producto de prueba`.

**No se encontró ningún `Lorem ipsum`.** Los `"Producto de prueba"` de `src/app/api/blumi/*` y `src/app/admin/configuracion/page.tsx` son **correctos**: son el texto legal del set de pruebas del SII, no placeholders de UI. `example.com` aparece sólo en tests.

Lo que sí es placeholder publicado:

| # | Archivo:línea | Texto actual | Impacto | Reemplazo propuesto |
|---|---|---|---|---|
| P1 | `src/app/(shop)/vender/page.tsx:24` y `:94` | `href="https://wa.me/tu_numero"` | **Crítico**: los dos CTA (“Hablar con un Asesor”, “¡Quiero empezar hoy!”) apuntan a una URL inexistente. Es la ruta de conversión de la landing B2B | Número real desde config: `NEXT_PUBLIC_WHATSAPP_NUMBER` (o `config.whatsapp` de la tienda) + `validator` de formato E.164 en `src/lib/validations` |
| P2 | `src/app/(shop)/contacto/page.tsx:124` | `href="https://wa.me/56912345678"` | Número ficticio (patrón `5691234…`) publicado como contacto oficial | Mismo helper de P1 |
| P3 | `src/app/(shop)/page.tsx:59`, `:148-155`, `:466`; `src/components/shop/ProductCard.tsx:98`; `src/components/shop/HeroAddToCart.tsx:20` | `https://placehold.co/...?text=...` como imagen de producto/receta | Placeholders servidos como foto. Invalidan `Image` OG y cualquier `Product` JSON-LD (`image` es obligatorio y debe ser real). Obligan a mantener `dangerouslyAllowSVG: true` (ver `next.config.ts:52-57`), deuda de seguridad documentada en ese mismo archivo | Fallback local neutro (`/images/product-placeholder.png`) y `placehold.co` sólo en Storybook/demo; luego apagar `dangerouslyAllowSVG` |
| P4 | `src/app/(shop)/page.tsx:136-140` (`TOP_PRODUCTS`) + `:478` (encabezado “Top ventas esta semana”) | `sales: '1.234 vendidos'`, `'987 vendidos'`, `'756 vendidos'`, `'543 vendidos'`, `'432 vendidos'` | Cifras inventadas publicadas como ranking de ventas reales. Riesgo de publicidad engañosa (Ley 19.496) además de E-E-A-T | Ocultar el bloque si no hay `order_items` reales, o calcular desde DB |
| P5 | `src/app/(shop)/page.tsx:465` | `sales: \`${1000 - idx * 120} vendidos\`` | Ventas fabricadas **derivadas del índice** del array: todo catálogo muestra “1000, 880, 760… vendidos” | Igual que P4: dato real o quitar el campo |
| P6 | `src/app/(shop)/page.tsx:870,875` | `products = MOCK_PRODUCTS` (cuando no hay tenant o el catálogo está vacío) | Home publica productos inexistentes con precios; hoy sin JSON-LD es sólo contenido falso, con JSON-LD sería `ItemList` fraudulento | Estado vacío real (“catálogo en preparación”) y `noindex` para ese host |
| P7 | `src/app/(shop)/page.tsx:879-891` | `original_price: Math.round(p.price * 1.25)` | Descuento “fantasma” del 20% en los primeros 12 productos, que además se pinta como “OFERTA SEMANA” (`:215`) y “Ahorras $X (20%)” (`:233`); el mismo patrón se repite por producto en `:670` | Quitar el relleno; si no hay `original_price`, no mostrar oferta |
| P8 | `src/components/shop/TrendRanking.tsx:25-28` | misma lista de productos/ventas inventadas | Componente reutilizable: replica el problema en cualquier zona donde se monte | Igual que P4 |
| P9 | `src/providers/EditorProvider.tsx:146-167` | banners demo con `imageUrl: '/images/products/placeholder.png'` y precios `'$1.990'` | Estado inicial del editor de tienda; un tenant puede publicar el demo tal cual | Marcar como `draft: true` y bloquear publicación sin reemplazo, o cargar desde DB |
| P10 | `public/manifest.json` | `"name": "YAHPOS! | Punto de Venta Inteligente"`, `"start_url": "/login?redirect=/pos"` | Manifest único para todos los hosts: en un subdominio de tienda el PWA se llama YAHPOS! y **abre el POS**. Afecta instalación y señales de marca | `app/manifest.ts` dinámico por host (nombre/tema de la tienda; `start_url: '/'`) |
| P11 | `src/app/developer/DeveloperPanel.tsx:1032` | `placeholder="www.tu-dominio.com"` | **Falso positivo**: es el placeholder de un `<input>` de dominio. Se deja constancia de que se revisó | — |

### 8.1 Dominios / URLs obsoletas

| Archivo:línea | Valor | Comentario |
|---|---|---|
| `.env.example:93` | `NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000` | Correcto como default local. Es la **única** fuente del origin canónico (`src/lib/config/root-origin.ts:8`): si falta en producción, el build falla. Debe ser el único lugar del que se deriven canonical/sitemap/OG absolutos |
| `.env.local:5` | `NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000` | Idem (local) |
| `src/lib/tenant-state.ts:7,9`; `src/stores/cartStore.ts:139`; `src/stores/posStore.ts:630` | claves `'austral-market-pos-session'`, `'austral-market-cart'` | Deuda de marca, no de SEO: renombrar requiere migración de claves de `localStorage` (perder el carro del usuario si se hace mal) |
| `src/app/(shop)/nosotros/page.tsx:15,59,67,75,83,169-179`; `recetas/page.tsx:28,183` | `images.unsplash.com/photo-...` | Fotos de stock genéricas como “nuestro equipo”/“nuestra tienda”. No es placeholder técnico pero es contenido engañoso para E-E-A-T; requiere fotos reales |
| Tests (`src/app/(shop)/__tests__/perfil.test.tsx:34`, `src/app/(portal)/__tests__/mis-turnos.test.tsx:71`, `src/app/developer/__tests__/CatalogViewer.images.test.tsx:20,52,61`) | `example.com` | Aceptable en tests, sin acción |

No se encontraron URLs absolutas hardcodeadas a dominios antiguos en metadata, `next.config.ts` ni `public/`. Los hosts externos en `src/` son de imágenes/pagos/SII (`grep https:// src` sin tests sólo devuelve `images.unsplash.com`, `placehold.co`, `wa.me`, `api.mercadopago.com`, `integrations.payment.haulmer.com`, `dte.blumi.cl`, `generativelanguage.googleapis.com`).

---

## 9. Hallazgos estructurales que bloquean el SEO (no son “metadata”)

1. **Un árbol de rutas para N hosts con un solo `metadata`.** La resolución de tenant vive en `src/proxy.ts:148-188` (RPC `get_store_by_domain`, headers `x-store-id/-tier/-name`). Ningún `metadata` usa esos headers excepto colores en el layout. Sin `canonical` self-referencing por host, el mismo HTML servido en `https://<proyecto>.vercel.app/` y en el dominio raíz es contenido duplicado (verificar post-deploy si Vercel sirve el alias de deployment, §11).
2. **Rutas privadas sin segunda barrera.** `src/proxy.ts:92-104` bloquea `/admin` y `/pos` **sólo en el dominio raíz**; en subdominios de tienda la protección es de auth (redirección a `/login`), no de indexación. Un crawler sin cookies recibe `307 → /login`, y `/login` hoy es indexable si el flag está activo.
3. **Catálogo no legible por `anon`.** Cualquier sitemap/JSON-LD server-side debe usar service role (`createAdminClient`) o un endpoint público nuevo. Decisión a tomar antes de implementar.
4. **Producto inexistente devuelve `302` a la home** (ver §5.3.6). Con sitemap activo esto se vuelve un problema medible (soft-404 en Search Console).
5. **El gate de entorno no cubre SEO.** `npm run env:check` (`scripts/lib/env-schema.mjs`) no valida `NEXT_PUBLIC_ALLOW_INDEX` ni el formato de `NEXT_PUBLIC_ROOT_ORIGIN` para producción.

---

## 10. Acciones priorizadas (para ejecutar cuando se cierre el core SII/POS/multitenant)

### P0 — sin esto no hay indexación posible

| # | Acción | Archivos a tocar | Criterio de verificación |
|---|---|---|---|
| 0.1 | Documentar y validar `NEXT_PUBLIC_ALLOW_INDEX` | `.env.example`, `scripts/lib/env-schema.mjs`, `docs/env.md` | `npm run env:check` en `production` bloquea si está ausente o no es `true`/`false`; el valor aparece en `docs/env.md` |
| 0.2 | `app/robots.ts` por host | `src/app/robots.ts` (nuevo) | `curl -sI https://<dominio-raiz>/robots.txt` → 200 y contiene `Disallow: /admin`, `Disallow: /pos`, `Sitemap:` con el host correcto. En subdominio de tienda, `Sitemap:` apunta a ese subdominio |
| 0.3 | `noindex` por segmento, no global | `src/app/(auth)/layout.tsx`, `(cart)/layout.tsx`, `(portal)/layout.tsx`, `(pos)/layout.tsx`, `src/app/admin/layout.tsx`, `src/app/developer/*` | Con `ALLOW_INDEX=true`: `/admin` y `/pos` devuelven `<meta name="robots" content="noindex">` en el HTML; `/` y `/producto/x` no |
| 0.4 | `metadataBase` + `title.template` + `canonical` self-referencing | `src/app/layout.tsx`, `src/app/(shop)/producto/[slug]/page.tsx` | `curl` del producto muestra `<link rel="canonical" href="https://<host>/producto/<slug>">` y `og:image` absoluta (sin warning de Next en build) |
| 0.5 | Metadata propia en las 8 rutas públicas que hoy heredan el título del POS | `categoria/[slug]`, `buscar`, `contacto`, `recetas`, `privacidad`, `terminos`, `nosotros`, `vender` → split server `page.tsx` + componente cliente | Ninguna ruta pública devuelve el `<title>` “Punto de Venta Inteligente”. Verificación: `for u in ...; do curl -s $u \| grep -o '<title>[^<]*' ; done` |
| 0.6 | `app/sitemap.ts` dinámico por host | `src/app/sitemap.ts` (nuevo) + endpoint/consulta con paginación `.range()` | `/sitemap.xml` en subdominio lista sólo rutas del tenant, con URLs absolutas del host; excluye admin/pos/carrito; 200 y `Content-Type: application/xml` |

### P1 — calidad de indexación y de resultados enriquecidos

| # | Acción | Criterio de verificación |
|---|---|---|
| 1.1 | `notFound()` en producto inexistente | `curl -sI https://<host>/producto/no-existe` → `404` (hoy `302`) |
| 1.2 | JSON-LD `Organization` + `WebSite` (con `SearchAction`) en home | Rich Results Test sobre la home: 0 errores |
| 1.3 | JSON-LD `Product`+`Offer` en producto, **después** de P4-P7 de §8 | Rich Results Test: “Product” válido, `price` = precio mostrado, `image` absoluta y real |
| 1.4 | JSON-LD `BreadcrumbList` en producto y categoría | Rich Results Test: breadcrumbs correctos |
| 1.5 | `noindex,follow` en `/buscar` | `<meta name="robots" content="noindex, follow">` en `/buscar` |
| 1.6 | `twitter:card` + `openGraph.type/url/site_name/locale` en todas las rutas públicas | `curl` muestra `og:locale="es_CL"`, `twitter:card` |
| 1.7 | `title` con nombre de tienda desde `x-store-name`, no `| YAHPOS!` | En subdominio: `<title>` contiene el nombre de la tienda |

### P2 — contenido y marca

| # | Acción | Criterio de verificación |
|---|---|---|
| 2.1 | Reemplazar `wa.me/tu_numero` y `wa.me/56912345678` (P1, P2) | Ningún `href` del sitio contiene `tu_numero` ni `56912345678`: `grep -rn "tu_numero\|56912345678" src` → 0 |
| 2.2 | Eliminar ventas inventadas (P4, P5, P8) o calcularlas desde `order_items` | `grep -rn "vendidos" src` sólo devuelve datos derivados de DB |
| 2.3 | Quitar `original_price` inflado y `MOCK_PRODUCTS` en producción (P6, P7) | Home de tenant vacío muestra estado vacío, no productos inexistentes |
| 2.4 | Fallback de imagen local + apagar `dangerouslyAllowSVG` (P3) | `grep -rn "dangerouslyAllowSVG" next.config.ts` → ausente; `placehold.co` sólo en código de demo |
| 2.5 | `app/manifest.ts` dinámico por host (P10) | Manifest en subdominio: `name` = nombre de la tienda, `start_url` = `/` |
| 2.6 | Fotos reales en `/nosotros` y `/recetas` | 0 referencias a `images.unsplash.com` en esas rutas |
| 2.7 | Renombrar claves `austral-market-*` de `localStorage` con migración | Carro y sesión POS sobreviven al deploy del cambio |

---

## 11. Verificación reproducible

### 11.1 Comandos usados (todos de sólo lectura)

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"

# 1. Ausencia de sitemap/robots
find src public -iname "*sitemap*" -o -iname "*robots*"          # → vacío

# 2. Inventario de rutas + metadata + tipo de componente
find src/app -name page.tsx | sort | while read f; do
  printf "%-55s %-7s %-9s\n" "${f#src/app}" \
    "$(head -1 "$f" | grep -q 'use client' && echo client || echo server)" \
    "$(grep -q 'export const metadata' "$f" && echo static || (grep -q generateMetadata "$f" && echo dynamic || echo NINGUNA))"
done

# 3. Artefactos SEO ausentes
grep -rn "metadataBase\|alternates\|canonical\|application/ld+json" src --include=*.ts --include=*.tsx

# 4. Switch de indexación
grep -rn "ALLOW_INDEX" . --include=*.ts --include=*.tsx --include=*.md --include=*.example
#   → única ocurrencia: src/app/layout.tsx:33

# 5. Placeholders
grep -rni "lorem ipsum" src public
grep -rn "tu_numero\|56912345678\|tudominio" src public
grep -rn "placehold.co" src --include=*.tsx
grep -rn "vendidos" src --include=*.tsx
```

### 11.2 Comprobaciones pendientes de despliegue (no ejecutadas: sin entorno productivo)

Ninguna de estas se pudo correr en esta auditoría. Al desplegar, cada una es un criterio de aceptación:

```bash
H=https://<host-tenant>; R=https://<dominio-raiz>
curl -s -o /dev/null -w "%{http_code}\n" $R/robots.txt      # esperado: 200 (hoy 404)
curl -s -o /dev/null -w "%{http_code}\n" $R/sitemap.xml     # esperado: 200 (hoy 404)
curl -s $R | grep -o '<meta name="robots"[^>]*>'            # esperado: sin noindex
curl -s $H/producto/no-existe -o /dev/null -w "%{http_code}\n"  # esperado: 404 (hoy 302)
curl -s $H/producto/<slug> | grep -o 'rel="canonical" href="[^"]*"'  # esperado: self host
```

---

## 12. Fuera de alcance (consciente)

- No se evaluó Core Web Vitals ni peso de bundle (el proyecto tiene optimizador de imágenes recién activado: `next.config.ts:43-72`).
- No se evaluaron `alt` de imágenes ni jerarquía de encabezados en detalle (sólo presencia de `H1` en el `page.tsx`: 34/44).
- No se evaluó contenido duplicado *dentro* de un tenant (variantes de `/buscar`, filtros de `/categoria`).
- No se tocó `src/lib/sii/*` (zona roja) ni ningún archivo de producción.
