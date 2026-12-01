# Brief y plan de diseño — landing oficial y tiendas e-commerce

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01 |
| Estado | **Planificación. No se implementa nada todavía.** |
| Commits auditados | `a919f63` (SEO), `3bc5585` (UI), `e47125f` (claims) — rama `backend/t_c409b21f`, worktree compartido |
| Tarjeta Kanban | `t_edac0724` (padre: `t_bf96871a`) |
| Insumos | `docs/diseno/auditoria-ui-shop.md`, `docs/diseno/auditoria-seo.md`, `docs/diseno/inventario-contenido-claims.md`, `src/components/ui/README.md`, `src/components/ui/AUDIT.md`, `src/app/globals.css` |
| Dueño del producto | Blaz Baez |
| Arranque | Bloqueado hasta cerrar y **declarar** cerrados los cores SII/DTE, POS y multi-tenant (§6) |

> **Este documento no autoriza cambios.** No contiene código, no modifica `src/`, no crea
> migraciones y no reemplaza las tarjetas de implementación que ya existen en el tablero
> (`t_b6fa8e5d` shop, `t_927335f3` POS, `t_f182984e` admin, `t_a8ae66e3` rediseño global), todas
> hoy bloqueadas o en `todo` sin ejecutar.

---

## 0. Resumen en diez líneas

El design system ya existe y pasa su gate de contraste (40/40 AA), pero la superficie pública casi
no lo usa: **0 usos de tokens semánticos y 1 de 15 archivos importando primitivas** en
Tienda+Carrito. Además, el sitio **no tiene SEO técnico en ninguna forma** (sitemap, robots,
canonical y JSON-LD: cero), **vende "facturación legalmente válida" sin un DTE aceptado**, publica
**cuatro precios distintos para el mismo plan**, **"más de 500 comercios"** cuando existen 2 tiendas
demo, y **9 puntos de WhatsApp con número de prueba o placeholder literal**. Hay además tres
lenguajes visuales simultáneos, descuentos calculados con `×1.25` sobre una columna que no existe en
la base, y un checkout que ofrece cuatro medios de pago de los cuales uno funciona. Este brief ordena
ese trabajo en tres fases, lo traza ítem por ítem a su hallazgo, y fija **cuándo** puede empezar:
cuando SII/DTE, POS y multi-tenant estén cerrados y declarados con evidencia (§6).

---

## 1. Contexto y objetivo

### 1.1 Qué se rediseña: dos productos distintos, no uno

YAHPOS! vende dos cosas y hoy ambas salen del mismo archivo:

| Producto | Dónde vive | Audiencia | Qué tiene que lograr |
|---|---|---|---|
| **Landing oficial (B2B)** | dominio raíz, `PlatformLanding` (`src/sections/PlatformLanding.tsx`) montada desde `src/app/(shop)/page.tsx:799-807` | dueño de almacén/minimarket que evalúa un POS | convencer con claims **verificables** y llevar a una prueba real |
| **Tienda e-commerce del tenant** | subdominio de tienda, mismo `page.tsx` + `/(shop)/producto/[slug]`, `/(cart)` | consumidor final de esa tienda | comprar rápido en móvil, con el branding y el catálogo reales |

La auditoría SEO confirma que ambos comparten **un solo `metadata`** hardcodeado
(`(shop)/page.tsx:684-687`) y que la ramificación por host ocurre dentro del mismo componente. Ese
acoplamiento es la causa raíz de buena parte de los hallazgos: un título, un canonical, un sitemap y
una identidad para dos audiencias. **Nota**: la ruta `/shop` **no existe**; el storefront vive en `/`
del dominio de cada tienda, resuelto en `src/proxy.ts:167-182`.

### 1.2 Objetivo

1. **Landing**: reemplazar el contenido de demostración por oferta real (qué hace el producto, cuánto
   cuesta y bajo qué condiciones), con claims respaldados y CTA que funcione. Medible: cero
   placeholders publicados y conversión por WhatsApp/formulario con canal real.
2. **Tienda**: que el storefront se comporte como una tienda de verdad — catálogo real, estados
   vacío/carga/error, marca del tenant, accesibilidad AA y `noindex` donde corresponde.
3. **Un solo sistema visual**: terminar la migración a las primitivas y tokens que ya existen
   (`src/components/ui`, `src/app/globals.css`). **No se inventa un design system nuevo.**
4. **SEO técnico mínimo viable**: `robots` y `sitemap` por host, canonical, metadata por ruta y
   JSON-LD solo cuando los datos sean reales.

**No es objetivo**: features nuevas, cambio de stack, rediseño de POS/admin, ni tocar el motor SII.

### 1.3 Alcance explícito de lo que NO se toca

| Fuera de alcance | Por qué | Dónde se trabaja |
|---|---|---|
| `src/lib/sii/**` (motor DTE, firma, TED, envío, PDF) | zona roja: un cambio invalida la certificación | `docs/planes/PLAN_MOTOR_DTE_DICIEMBRE_2026.md` |
| Superficie **POS** (`src/app/(pos)`, `src/components/pos`) | tiene su propio rediseño, con requisitos táctiles y de cobro | `t_927335f3` (bloqueada) |
| Superficie **Admin** (`src/app/admin`, `src/components/admin`) | idem, y depende de tablas de facturación en movimiento | `t_f182984e` (bloqueada) |
| Auth, roles, RLS, migraciones, dinero CLP | son el core que debe cerrarse **antes** (§6) | `t_f91f8a8b`, `t_d2e28993`, `t_5c1aa730` |
| Precios, planes y política comercial | decisión del dueño (§7 P-1, P-2) | `docs/legal/`, `t_03445b90` |
| Fotografía propia (equipo, tienda, productos) | requiere sesión real; hoy hay stock de Unsplash como "nuestro equipo" | §7 P-4 |
| Refactor de `stores/cartStore.ts` y del flujo de pago | toca dinero: sólo con el core cerrado y prueba de totales | `F-01`…`F-04` (§5.4) |
| Migración de plataforma, nuevas dependencias de UI, CMS externo | riesgo sin retorno medible | — |

### 1.4 Cómo leer este documento

§2 resume las tres auditorías (un bullet = un hallazgo con archivo:línea). §3 fija el sistema visual
sobre lo que ya existe. §4 ordena el trabajo en tres fases con criterios de salida verificables. §5 es
la lista priorizada y trazable: **cada ítem cita el hallazgo que lo origina**. §6 define cuándo
empieza esto. §7 son los riesgos y las decisiones que solo el dueño puede tomar.

---

## 2. Estado actual resumido

### 2.1 Consistencia visual y UX (`auditoria-ui-shop.md`)

- **El sistema existe, la superficie no lo usa**: 0 usos de `text-muted-foreground` / `bg-background`
  / `text-foreground` en shop+cart+layout, **1 de 15 archivos** importa primitivas del barrel, **40
  `<button>` crudos** y ~200 radios ad-hoc contra 1 uso de radio semántico (`§3.2`, `A10`, `B6`).
- **Tres lenguajes visuales simultáneos**: home crema/violeta (`71 gray-*` + `53 brand-*`),
  `/categoria` y `/buscar` en azul (`16` + `7 blue-*`), `/carrito` y `/checkout` negro+magenta
  (`43 gray-*` + `46 brand-*`). Ninguna página declara una sola variante `dark:` (`A10`, tabla §3.2).
- **Los descuentos son fabricados**: si ningún producto trae `original_price`, el código inventa
  `price × 1.25` para los primeros 12; la columna **no existe en la base** (`42703`) y el `SELECT`
  tampoco la pide, así que la condición es siempre verdadera. Render verificado: `$1.890 → $2.363`,
  `$990 → $1.238`, con "Ahorras $473 (20%)" sobre un precio que nunca existió (`A1`, `:879-891`).
- **Envío gratis con cuatro reglas incompatibles** (`cartStore.ts:23` `> 30000`, home "GRATIS +$30.000",
  carrito `< 30000`, checkout $3.500 fijos + $2.000 de armado bajo $40.000): el carrito puede decir
  "GRATIS" y el checkout cobrar $3.500 (`A3`).
- **Sin estados ni estructura**: 0 archivos `loading.tsx`/`error.tsx`, home de tienda sin `<h1>`,
  doble `Header` en `/categoria`, `/buscar` y `/producto`, y **9 de 13 pares de contraste medidos
  fallan AA** — el peor caso es el newsletter a **1.02:1** (`A15`, `M1`, `A7`, `§7.1`).

### 2.2 SEO técnico (`auditoria-seo.md`)

- **No hay SEO técnico implementado en ninguna forma**: 0 archivos de `sitemap`, 0 de `robots`, 0
  `metadataBase`, 0 `canonical`, 0 JSON-LD, 0 `twitter:card` (`§1`).
- **38 de 44 rutas no tienen metadata propia** y heredan el título `"YAHPOS! | Punto de Venta
  Inteligente"`, incluidas 8 de las 10 rutas públicas del storefront; la causa es estructural: 6 de
  ellas son `'use client'` y Next ignora `metadata` en Client Components (`§2.1`, `§7`).
- **Un solo `metadata` para dos productos**: `'YAHPOS! — Smart Commerce & Online Store'` no describe
  la landing B2B ni lleva el nombre de la tienda en el storefront (`§1`, hallazgo 3).
- **El control de indexación es un interruptor global malo en ambos sentidos**: hoy `noindex` total;
  si `NEXT_PUBLIC_ALLOW_INDEX=true`, indexa también `/admin` (19 rutas), `/pos`, `/developer`,
  `/login`, `/checkout`, `/perfil` y `/mis-turnos`. La variable no está en `.env.example` ni en el
  gate `env:check` (`src/app/layout.tsx:33`, `§4`).
- **Placeholders publicados**: `wa.me/tu_numero`, `wa.me/569XXXXXXXX`, `placehold.co` como foto de
  producto, "1.234 vendidos" inventados y `1000 - idx*120` como ranking de ventas (`§8` P1–P10).

### 2.3 Claims, contactos y legal (`inventario-contenido-claims.md`)

- **SII se vende como "legalmente válida" sin un solo DTE aceptado**: 5 boletas recepcionadas
  (`STATUS 0`) pero el RUT emisor sigue sin permiso SII (`106 Usuario sin permiso de envío`)
  (`PlatformLanding.tsx:138-141`; `sii-spike-reporte.md` §1).
- **Cuatro precios distintos para el mismo plan**: landing $19.990/$34.990/$59.990; `/vender` "1 UF +
  IVA"; base viva `price_clp` $45.220/$67.830/$113.050; `/upgrade` **$0**/$29.990/$89.990 — y
  "Empezar Gratis" sin plan gratuito (`§3`).
- **"Más de 500 comercios" sin respaldo**, cuando el único entorno existente tiene **2 tiendas demo**
  con `domain_verified=false` (`PlatformLanding.tsx:392`, §8.2 `[VIVO]`).
- **Contactos ficticios en las rutas de conversión**: 9 puntos con WhatsApp de prueba o placeholder
  (W1–W9), tres direcciones distintas, teléfonos `+56 2 2345 6789` / `+56 9 1234 5678`, correos de
  dominio ajeno (`@supermercadosf.cl`) y **dos emails personales en el bundle público**
  (`src/lib/constants.ts:2-3`) (`§4.1`, `§4.2`).
- **Bloque legal no publicable**: `/terminos` no identifica empresa ni condiciones de venta,
  `/privacidad` quedó en versión de marketing, falta `/politica-de-cookies`, la API de consentimiento
  existe y **ningún componente la llama**, y un tenant `austral` **no puede abrir `/terminos`** porque
  el gate de e-commerce le devuelve la pantalla de upgrade (`§5.1`).

---

## 3. Principios de diseño y sistema visual

### 3.1 Principio rector: no hay sistema nuevo, hay uno a medio usar

- **Una sola fuente de tokens**: `src/app/globals.css` (Tailwind v4 `@theme`). **No existe
  `tailwind.config.ts`** — se eliminó porque v4 no lo cargaba (`ui/AUDIT.md` §2).
- **Contraste con gate**: `src/components/ui/__tests__/contrast-tokens.test.ts` recorre 40 pares (20
  por tema) y falla si alguno baja de 4.5:1. Estado: **40/40 PASS**.
- **Primitivas compartidas**: `Button`, `Input`, `Textarea`, `Select`, `Field*`, `Card`, `Badge`,
  `Table*`, `Modal`, `Dialog*`, `Skeleton`, `toast`/`AppToaster`, con barrel en
  `src/components/ui/index.ts`.
- **Reglas duras ya escritas** (`ui/README.md`): tokens semánticos en vez de colores crudos, targets
  táctiles ≥44 px en POS, nombre accesible y foco visible obligatorios, `prefers-reduced-motion`
  respetado y **nunca `transition-all` sobre un nodo animado por GSAP** (bug ya ocurrido dos veces:
  `t_9ce6ae08`, `t_76cd48a5`).

Lo que falta no es diseño: es **adopción**. Por eso la regla de este brief es **migrar, no
rediseñar**. Un componente nuevo solo entra si no se puede componer con lo existente.

### 3.2 Tipografía

| Rol | Token | Valor real | Uso |
|---|---|---|---|
| Texto | `font-sans` | `--font-dm-sans` → `"Inter"` → system | cuerpo, UI, precios chicos |
| Títulos | `font-heading` | `--font-sora` → `"Outfit"` → system | h1–h6, display, precios grandes |
| Datos | `font-mono` | `ui-monospace` | SKU, folios, XML |
| Escala | `text-display` (3rem/1.05/−0.03em) · `text-title` (1.75rem/1.2/−0.02em) · `text-label` (0.75rem/1.08em) | ya en `@theme` | hero · secciones · eyebrows |

**Hallazgo de sistema (verificado, coincide con `B10`)**: `src/app/layout.tsx:2,7,12` carga **cuatro**
familias con `next/font/google` (`Inter`, `Outfit`, `Sora`, `DM_Sans`), pero `--font-inter` y
`--font-outfit` **no se consumen en ningún archivo**; son dos descargas de fuente muertas en todas las
rutas. Acción `V-15`.

**Propuesta**: quedarse con DM Sans + Sora y **eliminar Inter/Outfit**. No se agrega una tercera
familia: la diferenciación se hace con escala, peso y color.

### 3.3 Color

Dos capas, y la separación es lo que hay que respetar:

1. **Marca de plataforma (YAHPOS!)**: `--primary` violeta (`hsl(275,100%,50%)`), superficies
   numeradas `--surface-50…250`, fondos de sección (`--bg-hero-gradient`, `--bg-mesh-gradient`,
   `--bg-glass-gradient`) y acentos de nivel `--color-tier-*`.
2. **Marca del tenant (runtime)**: `--brand-primary`, `--brand-accent` + escalas `--brand-50…900` y
   `--brand-accent-50…900`, inyectadas por `ThemeProvider` (`globals.css:141-163`).

Estados: `success` / `warning` / `info` / `destructive`, cada uno con variante sólida
(`bg-{intent}` + `text-{intent}-foreground`) y tenue (`bg-{intent}-subtle` +
`text-{intent}-subtle-foreground`). **Regla**: el sólido nunca lleva texto de cuerpo y el
`-subtle-foreground` nunca va sobre el fondo de página.

**Riesgo de contraste que el gate no cubre** (verificado): el test lee solo los bloques `:root` y
`.dark` de `globals.css`; los `--brand-*` se sustituyen en runtime por tienda, así que **una marca de
tenant clara u oscura puede romper AA sin que ninguna prueba falle**. Acción `V-17`: validar el par
texto/fondo con el color de marca resuelto al guardar el branding (`admin/branding`), no solo en build.

### 3.4 Espaciado, radios, elevación y densidad

- **Espaciado**: escala nativa de Tailwind v4 (múltiplos de 4 px). Tokens de densidad:
  `--spacing-touch: 44px` y `--spacing-touch-lg: 56px` (WCAG 2.5.5 y cobro en POS). No se agrega una
  escala paralela en px.
- **Radios semánticos**: `rounded-control` (10 px), `rounded-surface` (16 px), `rounded-panel` (24 px),
  `rounded-pill`. La escala nativa sigue existiendo por compatibilidad (~200 usos), pero **código
  nuevo usa los semánticos**.
- **Elevación**: `shadow-e1…e4` (+ `shadow-glow`). En tienda la elevación es señal de "tocable": card
  en reposo `e1`, hover `e2`, modal `e4`.
- **Contenedores**: `max-w-shell` (1440 px) para landing y admin, `max-w-pos` (1680 px) para POS.
  **Propuesta `LAY-1`**: `max-w-shop` (≈1280 px) para la grilla de tienda, porque hoy `super-grid`
  fija 4 columnas en desktop (`globals.css:531-547`) sin contenedor propio.

### 3.5 Componentes base a reutilizar (mapa por superficie)

| Necesidad | Usar | No hacer |
|---|---|---|
| CTA de la landing | `Button` variante de intención + `size="lg"` | `<button className="bg-gradient-to-r …">` propio |
| Cards de feature/precio | `Card variant="elevated"` / `"glass"` | `div.flat-card` ad-hoc |
| Grilla de producto | `ProductCard` migrado a `Badge`/tokens | duplicar en `ProductCardSuper` |
| Precio grande | `price-lg` + `font-heading` | `text-4xl font-black` suelto |
| Formularios (contacto, newsletter) | `Field` + `Input` + `Button`; referencia migrada: `shop/NewsletterForm.tsx` | copia inline (la home tiene una, `M8`) |
| Estados de carga | `Skeleton` replicando el tamaño final | spinner a pantalla completa |
| Notificaciones | `toast` del barrel | `import { toast } from "sonner"` (47 archivos) |
| Overlays | `Modal` (focus trap, Escape, scroll lock) | `fixed inset-0` manual (32 bloques) |
| Filtros y radios | `Checkbox`/`Select` de Radix del barrel | inputs con `className="hidden"` |

### 3.6 Movimiento

Tokens: `ease-out-quart`, `ease-spring`, animaciones `slide-up/down`, `fade-in`, `scale-in`,
`pulse-glow`, `float`.

1. Duraciones: 150–300 ms para interacción, ≤600 ms para entrada de sección. Nada de `duration-0`.
2. **Prohibido `transition-all` sobre nodos animados con GSAP** (`ui/README.md` §"GSAP y transiciones
   CSS"). Si el nodo necesita hover con `transform` y reveal con GSAP, se separan los nodos.
3. `prefers-reduced-motion` ya es global (`globals.css:336-345`): no se desactiva.
4. En tienda el movimiento es decorativo y **nunca bloquea la compra**: el botón "agregar" no puede
   depender de que termine una animación (hoy el CTA de la tarjeta ni siquiera agrega, `A11`).
5. Nada de `animate-pulse` en estados estáticos (`B7`).

### 3.7 Accesibilidad como criterio, no como fase

- Contraste AA ≥ 4.5:1 por el test de tokens, y en runtime para la marca del tenant (`V-17`).
- Foco visible (`:focus-visible` global con `--ring`), nombre accesible en todo control, `alt` real en
  producto, `label` visible (nunca solo placeholder).
- Un `<h1>` por página: hoy 34 de 44 `page.tsx` lo tienen y la home de tienda **no** (`M1`).
- La compra completa (buscar → producto → carrito → checkout) debe poder hacerse **sin mouse**.

---

## 4. Alcance por fases

Las tres fases son **secuenciales**: Fase 0 no se salta (publicar diseño nuevo sobre contenido falso
multiplica el problema) y Fase 2 no empieza sin Fase 1 porque comparten `(shop)/page.tsx` y el
`metadata` raíz.

### Fase 0 — Contenido, claims y SEO técnico

**Objetivo**: que lo que el sitio dice sea verdad y que los buscadores puedan leerlo.

Alcance:
1. Resolver el inventario de claims: cada fila de `inventario-contenido-claims.md` con decisión
   `eliminar | suavizar | mantener` y responsable (`C-01`…`C-11`).
2. Un solo origen de contacto: helper de WhatsApp (env de plataforma para la landing, `settings` de la
   tienda para el storefront) y retiro de literales (`C-04`).
3. Datos de demostración apagados en producción: catálogo mock, `original_price` inflado, ventas
   inventadas, `placehold.co` (`C-09`, `C-10`, `C-11`).
4. Publicar legales definitivos, ruta de cookies y banner de consentimiento usando `/api/consent`
   (`C-07`, `C-08`).
5. SEO técnico P0: `NEXT_PUBLIC_ALLOW_INDEX` documentada y validada, `robots.ts` por host, `noindex`
   por segmento, `metadataBase` + canonical, metadata en las 8 rutas, `sitemap.ts` dinámico
   (`S-01`…`S-10`).

**Criterio de salida** (verificable, sin opinión):
- `grep -rn "tu_numero\|56912345678\|placehold.co\|vendidos" src` no devuelve nada publicado.
- `curl /robots.txt` y `curl /sitemap.xml` → **200** en dominio raíz **y** en un subdominio de tienda,
  con URLs del host correcto y `Disallow` a `/admin`, `/pos`, `/developer`, `/api`, `/carrito`,
  `/checkout`, `/perfil`, `/mis-turnos`, `/login`.
- Con el índice activo, `/admin`, `/pos`, `/carrito`, `/checkout` devuelven
  `<meta name="robots" content="noindex">`; `/` y `/producto/<slug>` no.
- Ninguna ruta pública devuelve el `<title>` "Punto de Venta Inteligente".
- Los tres precios visibles (landing, `/upgrade`, `/vender`) salen de `subscription_tiers.price_clp` y
  coinciden entre sí.

### Fase 1 — Landing oficial (B2B)

**Objetivo**: una landing que venda el producto que existe, con evidencia.

Alcance: separar `PlatformLanding` en su propio `page.tsx` con metadata propia (`S-09`); reescribir
las secciones con oferta real (propuesta de valor, cómo funciona, precios si el dueño los publica,
prueba social **solo si es real**, FAQ, CTA); migrar estilos a primitivas y tokens (`V-01`, `V-02`);
eliminar los 9 `style={{ fontFamily: 'var(--font-heading)' }}`; corregir anclas muertas
(`PlatformHeader.tsx:42-45`) y CTAs inertes.

**Criterio de salida**:
- Todo claim de la landing apunta a un artefacto verificable (módulo, documento, captura) o está
  redactado como "en certificación" según §6.
- `npx tsc --noEmit`, `npx eslint src`, `npm test` y `npm run build` en verde.
- Lighthouse móvil ≥ 90 en Performance, Accessibility, Best Practices y SEO sobre el preview.
- Recorrido completo por teclado y con lector de pantalla en las 5 secciones principales.
- `grep -c "bg-gradient-to-r\|text-gray-900" src/sections/PlatformLanding.tsx` → 0 en las zonas
  tocadas.

### Fase 2 — Tienda y checkout

**Objetivo**: que el storefront de un tenant real se sienta terminado.

Alcance: home de tienda (hero, categorías, ofertas con datos reales), `/producto/[slug]`,
`/categoria/[slug]`, `/buscar`, `/carrito`, `/checkout`; estados vacío/carga/error; branding por
tenant con validación de contraste (`V-17`); `ProductCard` unificado; imágenes con `sizes` y fallback
local; breadcrumbs y JSON-LD `Product`/`Offer` con precio real; `manifest` por host; un solo
`Header`/`Footer` por página con `(cart)/layout.tsx` propio (`V-03`).

**Precondición funcional** (no es diseño, la ejecutan otros perfiles): `F-01` envío con una sola
fuente, `F-02` checkout validado, `F-03` medios de pago reales o pedido `pendiente`, `F-04`
`pendingOrderId` persistido (§5.4). Sin eso, "tienda terminada" es cosmética.

**Criterio de salida**:
- Compra completa en móvil (375 px) con catálogo real de una tienda de prueba: buscar → producto →
  carrito → checkout → confirmación, sin mock ni placeholders.
- Dos tiendas con marcas distintas, mismo código, sin fuga de branding.
- JSON-LD válido en Rich Results Test, con `price` igual al mostrado.
- `grep` como gate: 0 `fixed inset-0`, 0 `<button` crudos, 0 `text-gray-*` en las rutas tocadas.

---

## 5. Lista priorizada de correcciones

**Escala de esfuerzo** (misma que usa la auditoría UI): **S** ≤ 1 h / 1 archivo · **M** 1–4 h / varias
superficies · **L** ≥ 1 día o requiere decisión de producto/esquema. Todas las estimaciones asumen
**una persona con contexto del repo**.

**Prioridades**: `P0` = legal, dinero, seguridad o mentira publicada · `P1` = SEO/estructura que
bloquea indexación · `P2` = consistencia visual y accesibilidad · `P3` = funcional de otro perfil que
bloquea la Fase 2.

### 5.1 P0 — Contenido que miente, expone o cobra distinto

| ID | Corrección | Hallazgo que la origina | Esf. | Dependencia |
|---|---|---|---|---|
| **C-01** | Retirar "**legalmente válida**" del claim de facturación y reemplazarlo por "emisión electrónica en certificación con el SII". La palabra "válida" vuelve solo con un `trackId` en `EPR` | `inventario` §2.1 · `PlatformLanding.tsx:138-141` · `sii-spike-reporte.md` §1 | **S** | §6 A1–A2 (gate SII) |
| **C-02** | Eliminar "más de 500 comercios" y todo contador sin fuente | `inventario` §2.1 · `PlatformLanding.tsx:392` · `auditoria-ui` M11 | **S** | — |
| **C-03** | Una sola fuente de precios (`subscription_tiers.price_clp`) en landing, `/upgrade` y `/vender`; quitar los hardcodeados y el "Empezar Gratis" si no hay plan gratis | `inventario` §3 · `PlatformLanding.tsx:163-185` · `subscriptions.ts:24` · `vender/page.tsx:86` | **M** | P-1, P-9 + `backend` |
| **C-04** | Helper único de WhatsApp (env de plataforma / `settings` de tienda) y retiro de `tu_numero`, `569XXXXXXXX`, `56912345678`; si falta el número, **no renderizar** el botón | `inventario` §4.1 W1–W5 · `auditoria-ui` A13 · `auditoria-seo` P1/P2 | **S** | P-5 + `infra` |
| **C-05** | Retirar teléfonos, correos de dominio ajeno y las tres direcciones ficticias; unificar el canal de contacto | `inventario` §4.2 · `contacto/page.tsx:79-97` · `Footer.tsx:163` | **S** | P-5 |
| **C-06** | Sacar los emails personales del bundle público (`src/lib/constants.ts:2-3` los importa `authStore`, que es `'use client'`) hacia env server-side o tabla de roles, y rotar la exposición | `inventario` §4.2 · `constants.ts:2-3` · `.next/static/chunks/5225-*.js` | **S** | `backend` + `infra` (no es diseño) |
| **C-07** | Publicar términos y privacidad definitivos (`docs/legal/` v1.0), crear `/politica-de-cookies` y montar el banner de consentimiento usando `/api/consent` (hoy ningún componente la llama) | `inventario` §5.1, §5.2 · `supabase/migrations/050_cookie_consents.sql` | **L** | `docs` + domicilio legal (P-5) |
| **C-08** | Excluir las rutas legales del gate de tier: hoy un tenant `austral` no puede abrir `/terminos` ni `/privacidad` | `inventario` §5.1 · `(shop)/layout.tsx:22-28` | **S** | — |
| **C-09** | Apagar catálogo demo (`MOCK_PRODUCTS`) en producción y eliminar el descuento `price × 1.25`; mostrar oferta solo con `compare_at_price` real persistido | `auditoria-ui` A1, A2 · `(shop)/page.tsx:45-75, 867-891` · `auditoria-seo` P6/P7 | **M** | Decisión de esquema (`compare_at_price`) |
| **C-10** | Quitar ventas inventadas (`'1.234 vendidos'`, `1000 - idx*120`) y el rating 4.9 hardcodeado | `auditoria-ui` M6, M11 · `(shop)/page.tsx:136-140, 465` · `auditoria-seo` P4/P5/P8 | **S** | — |
| **C-11** | Fallback de imagen local en vez de `placehold.co` en producto/receta y apagar `dangerouslyAllowSVG` después | `auditoria-seo` P3 · `next.config.ts:52-57` | **S** | — |

### 5.2 P1 — SEO técnico y estructura de rutas

| ID | Corrección | Hallazgo que la origina | Esf. | Dependencia |
|---|---|---|---|---|
| **S-01** | Documentar y validar `NEXT_PUBLIC_ALLOW_INDEX` en `.env.example`, `docs/env.md` y `scripts/lib/env-schema.mjs` | `auditoria-seo` 0.1, R8 · `layout.tsx:33` | **S** | — |
| **S-02** | `src/app/robots.ts` por host, con `Disallow` a `/admin`, `/pos`, `/developer`, `/api`, `/carrito`, `/checkout`, `/perfil`, `/mis-turnos`, `/login` y directiva `Sitemap:` del host correcto | `auditoria-seo` 0.2, R1–R4, R9 | **M** | `S-09` (metadata por host) |
| **S-03** | `noindex` por segmento en `(auth)`, `(cart)`, `(portal)`, `(pos)`, `admin` y `developer`, en vez del interruptor global | `auditoria-seo` 0.3, R5, R7 | **M** | — |
| **S-04** | `metadataBase` + `title.template` + `alternates.canonical` self-referencing por host | `auditoria-seo` 0.4, §9.1 | **M** | `S-09` |
| **S-05** | Metadata propia en las 8 rutas públicas que hoy heredan el título del POS (6 son `'use client'`: split server `page.tsx` + componente cliente) | `auditoria-seo` 0.5, §2.1 | **L** | — |
| **S-06** | `src/app/sitemap.ts` dinámico por host, con paginación `.range()` y exclusión de rutas privadas | `auditoria-seo` 0.6, S1–S12 | **L** | R6 (decisión service-role) |
| **S-07** | `notFound()` en producto inexistente (hoy `302` a la home) + `not-found.tsx` con búsqueda y categorías | `auditoria-seo` 1.1 · `auditoria-ui` A16 · `producto/[slug]/page.tsx:61-64` | **S** | — |
| **S-08** | JSON-LD `Organization` + `WebSite` con `SearchAction` | `auditoria-seo` 1.2, §6 | **M** | `C-01`…`C-11` (datos reales) |
| **S-09** | Separar `PlatformLanding` en su propio `page.tsx` (con metadata propia) del storefront | `auditoria-seo` §1 (hallazgo 3), §9.1 · `(shop)/page.tsx:684-687, 799-807` | **M** | — |
| **S-10** | Título con el nombre de la tienda desde `x-store-name` en subdominios, no `\| YAHPOS!` | `auditoria-seo` 1.7 · `layout.tsx:66` | **S** | `S-04` |
| **S-11** | `app/manifest.ts` dinámico por host (nombre/tema de la tienda, `start_url: '/'`) | `auditoria-seo` P10, 2.5 · `public/manifest.json` | **S** | — |
| **S-12** | `twitter:card` + `openGraph.type/url/site_name/locale` en todas las rutas públicas | `auditoria-seo` 1.6 | **S** | `S-04` |

### 5.3 P2 — Consistencia visual, accesibilidad y pulido

| ID | Corrección | Hallazgo que la origina | Esf. | Dependencia |
|---|---|---|---|---|
| **V-01** | Pasada única de tokens en las 9 rutas públicas (shop + cart): `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`; fuera `#f7f5f2`, `bg-white` fijos | `auditoria-ui` A9, A10, M14 · `globals.css:517-522` | **L** | §6 (gate) |
| **V-02** | Migrar a `Button`/`Input`/`Field`/`Modal` del barrel: 40 `<button>` crudos, 1 de 15 archivos importando primitivas, 32 overlays `fixed inset-0` | `auditoria-ui` A10, A14 · `ui/AUDIT.md` §1, §5 | **L** | `V-01` |
| **V-03** | Un solo `Header`/`Footer` por página (hoy duplicado en `/categoria`, `/buscar`, `/producto`, y `Header` devuelve `null` en SSR) y `(cart)/layout.tsx` propio | `auditoria-ui` A7 · `(shop)/layout.tsx:34` · `Header.tsx:148` | **M** | `V-02` |
| **V-04** | `loading.tsx` + `error.tsx` en `(shop)` y `(cart)`; distinguir error de "sin resultados" y no devolver `null` | `auditoria-ui` A15 | **S** | `V-03` |
| **V-05** | Script bloqueante en `<head>` que aplique el tema antes del primer paint (hoy flash claro→oscuro en cada carga) | `auditoria-ui` A8 · `ThemeProvider.tsx:53-72` | **S** | — |
| **V-06** | Reemplazar el newsletter duplicado de la home por `<NewsletterForm />` (ya migrado) | `auditoria-ui` M8 · `(shop)/page.tsx:581-612` | **S** | `F-05` (envío real) |
| **V-07** | Un `<h1>` por página: la home de tienda no tiene; la marca del header pasa a `span` | `auditoria-ui` M1 · render: 0 `h1`, 10 `h2` | **S** | — |
| **V-08** | `sizes` en las 14 imágenes `fill` que no lo declaran y quitar los `unoptimized` locales | `auditoria-ui` M2 | **S** | — |
| **V-09** | Corregir clases Tailwind inexistentes (`-gray-150`, `text-gray-350`, `shadow-3xl`, `animate-float-slow`, `shadow-hover`) | `auditoria-ui` M3 | **S** | — |
| **V-10** | Eliminar los 9 pares de contraste que fallan AA (el peor: newsletter **1.02:1**) | `auditoria-ui` §7.1 | **M** | `V-01` |
| **V-11** | `CategoryNav` accesible: `aria-expanded` + `onClick`, subcategorías con slug propio, offset por variable del alto real del header | `auditoria-ui` M4 · `CategoryNav.tsx:63-98` | **M** | — |
| **V-12** | Sacar el CTA "Agregar" de dentro del `<Link>` y conectarlo a `addItem`; ocultar los 9 CTAs sin handler | `auditoria-ui` A11, A12 | **M** | `V-02` |
| **V-13** | Migrar los ~200 radios ad-hoc a `rounded-control`/`-surface`/`-panel` en código tocado | `auditoria-ui` B6 | **S** | `V-01` |
| **V-14** | Pulido: texto de 8–10 px a ≥11 px, emoji en estado de UI, voseo en `/buscar`, `animate-pulse` en estados estáticos, `hover:bg-blue-700`, `bg-white/2`, `BottomNav` | `auditoria-ui` M13, B1–B4, B7–B9 | **S** | — |
| **V-15** | Eliminar `Inter` y `Outfit` (cargadas, nunca referenciadas) y medir el bundle de fuentes en `next build` | `auditoria-ui` B10 · `layout.tsx:2,7,12` · `globals.css:51-52` | **S** | — |
| **V-16** | `themeColor` por tema (hoy `#000000` fijo con landing blanca) | `auditoria-ui` B5 · `layout.tsx:26-28` | **S** | — |
| **V-17** | Validar contraste del branding del tenant al guardarlo: el gate de tokens solo cubre los 40 pares declarados, no los `--brand-*` que se inyectan en runtime (extensión de `COL-1`, §3.3) | `auditoria-ui` §7.1 ("el surface público no tiene red de seguridad"), §3.2 · `globals.css:141-163` · `contrast-tokens.test.ts` | **M** | `admin/branding` |

### 5.4 P3 — Funcional de otro perfil que bloquea la Fase 2 (no lo absorbe diseño)

| ID | Corrección | Hallazgo que la origina | Esf. | Perfil responsable |
|---|---|---|---|---|
| **F-01** | Envío gratis con **una sola** fuente (`settings.shipping`: umbral + tarifa) leída por home, carrito y checkout; comparación `>=` en vez de `>` | `auditoria-ui` A3 · `cartStore.ts:23` · `carrito/page.tsx:252-267` · `checkout/page.tsx:43-47` | **M** | `backend` (toca dinero) |
| **F-02** | Checkout con `Field`/`Input` controlados, validación por paso y `label`↔`input` asociados (hoy lee el DOM con `document.querySelector`) | `auditoria-ui` A4, A14 · `checkout/page.tsx:127-134, 237-280` | **M** | `frontend` |
| **F-03** | Medios de pago reales: hoy "Transferencia" y "Efectivo" muestran pedido exitoso y vacían el carrito; "Flow" ejecuta Webpay. Ocultar los inexistentes o emitir orden `pendiente` con instrucciones | `auditoria-ui` A5 · `checkout/page.tsx:36-41, 140-155` | **M** | `backend` + decisión de producto |
| **F-04** | Persistir `pendingOrderId` antes de redirigir a Webpay (hoy el retorno **siempre** falla) | `auditoria-ui` A6 · `flow-confirmation/page.tsx:25,43` | **S** | `frontend` |
| **F-05** | Contacto y newsletter reales (endpoint + correo) o retiro del formulario; eliminar el cupón `YAHPOS2000` que no existe en backend | `auditoria-ui` M9 · `inventario` §4.3 · `NewsletterForm.tsx:45` | **M** | `backend` |
| **F-06** | `/buscar` con paginación por cursor y `Suspense` con skeleton (hoy renderiza 1.764 resultados sin paginar) | `auditoria-ui` M12 · `auditoria-seo` S11 | **M** | `backend` |

### 5.5 Cómo se verifica esta lista

- **Trazabilidad**: cada fila cita el documento y el ID del hallazgo original
  (`A1`, `M4`, `S1`, `W3`, `P2`…). Ningún ítem nace de este brief sin hallazgo previo.
- **Recuento** al cierre de esta versión: **46 ítems** (11 P0, 12 P1, 17 P2, 6 P3). Los 6 de P3 **no son de diseño**: están listados con su perfil responsable porque bloquean la Fase 2 y no los absorbe esta iniciativa. Cada fila de §5.1–§5.4 cita el documento y el ID del hallazgo que la origina; no hay ítems sin origen en una auditoría.
- **Regla de orden**: dentro de cada prioridad se ejecuta en el orden de la tabla. `C-01` y `C-02` son
  los primeros porque son claims falsos que hoy ve cualquier visitante.

---

## 6. Criterios de desbloqueo

**Regla**: esta iniciativa no arranca hasta que los tres cores estén cerrados **y declarados**. No
basta "está casi": cada criterio se verifica con una observación concreta y la declaración queda
registrada en el tablero.

### 6.1 Qué significa "cerrado"

#### A. Core SII/DTE

| # | Criterio observable | Cómo se verifica | Evidencia |
|---|---|---|---|
| A1 | Un DTE tipo **39** (boleta) y uno **33** (factura) con `trackId` en estado `EPR` (sin reparos) en ambiente de certificación, y SETMAIL *Declarar Avance* en `SOK` | respuesta del SII + fila en `sii_documents` con trackId y estado | `docs/certificacion/INFORME_CERTIFICACION_*.md` + bitácora del plan DTE |
| A2 | Certificación de boleta con **RCOF cableado** y set oficial de casos cargado (hoy H-7/H-5 abiertos) | suite de certificación contra el set del SII | `docs/certificacion/COBERTURA_TESTS_Y_CASOS_SII.md` §5 |
| A3 | **Sin MOCK silencioso**: `.pfx` inválido → error visible, no `MOCK_TOKEN_*` | test que falla con `.pfx` corrupto | gate Fase 3 del plan DTE |
| A4 | Precios **netos** correctos en 33/56/61/52 (H-11) | caso de certificación con montos conocidos | `t_53cbb2b5` (hoy bloqueada) cerrada |
| A5 | **Cero CAF en texto plano** y folios no reutilizables | `count(*) WHERE caf_xml LIKE '<%'` = 0 + prueba de concurrencia de 2 reservas | plan DTE §13.2 R1/R2 |
| A6 | Venta de POS produce un DTE real enviado | venta de prueba en staging + documento en `sii_documents` | tramo 15 del plan DTE |
| A7 | Prueba negativa cross-tenant: sesión tienda A pidiendo documento de B → **403**, sin fuga | test automatizado en CI | gate §11 del plan DTE |

> Estado hoy: **A1 falla** — el RUT emisor sigue sin permiso `106` y ninguna boleta pasó de
> recepcionada a aceptada (`inventario-contenido-claims.md` §1.1). Por eso el claim "legalmente válida"
> no puede publicarse (`C-01`).

#### B. Core POS

| # | Criterio observable | Cómo se verifica |
|---|---|---|
| B1 | Ciclo completo en staging: apertura de caja → venta con boleta → pago mixto → cierre Z, con montos CLP enteros y CHECK aplicados | acta de prueba con montos reales |
| B2 | Reserva de folios offline por RPC con `FOR UPDATE`; dos cajas simultáneas no obtienen el mismo rango | test de concurrencia |
| B3 | PIN de supervisor por RPC (048/049) con lockout `PT429` verificado en vivo | prueba manual documentada |
| B4 | Alcance offline **escrito**: qué se puede vender sin red y qué no | documento en `docs/operacion/` |
| B5 | Vouchers (Edenred/Pluxee/JUNAEB): regla tributaria cerrada y flujo probado, **o** exclusión del MVP por decisión escrita | `t_2a4f8af5`, `t_63d1dab0` |
| B6 | Gate de release verde: `tsc`, `eslint`, `jest`, `build`, smoke | `t_5c1aa730` (GO/NO-GO) |

#### C. Core multi-tenant

| # | Criterio observable | Cómo se verifica |
|---|---|---|
| C1 | Gates de salida de fases 0–3 de `docs/operacion/multitenancy-analysis.md` §5: credenciales rotadas, base reproducible, vectores de entrada (signup, API key, host↔perfil) con prueba negativa, RLS por rol | aserciones de CI que fija ese documento |
| C2 | Migraciones 041–052 **aplicadas en vivo** y reproducibles desde checkout limpio | `supabase db reset` + `t_d2e28993` / `t_ed2d0813` |
| C3 | Aislamiento verificado con dos tiendas de prueba: catálogo, pedidos, PII, branding | `t_77b292e0` re-ejecutada |
| C4 | Dominio del tenant verificado antes de servir; resolución Host→tienda estable | dominio no verificado → no resuelve |
| C5 | `docs/seguridad/CHECKLIST_SEGURIDAD.md` sin ⚠️ que afecten aislamiento (T8 resuelto o aceptado por escrito) | checklist v1.6 firmado |

### 6.2 Quién lo declara y dónde queda

| Core | Declara | Cómo |
|---|---|---|
| SII/DTE | **dueño del producto**, con evidencia del perfil `sii` | comentario de cierre en `t_d797182a` + entrada en `BITACORA.md` |
| POS | **dueño del producto**, con informe del perfil `qa` | `t_5c1aa730` en verde + acta de B1 |
| Multi-tenant | perfil `arquitecto` + `backend`, validado por `qa` | `t_d2e28993` / `t_ed2d0813` cerradas + C3 re-ejecutada |

**Mecánica**: se crea una tarjeta `Declaración de cierre de core (SII + POS + multi-tenant)` a nombre
de `arquitecto`, con los tres bloques de arriba copiados como checklist y la evidencia adjunta.
Mientras esa tarjeta no esté `done`, **`t_b6fa8e5d` (rediseño Shop) y `t_a8ae66e3` (rediseño global)
no se desbloquean**. Esta tarjeta (`t_edac0724`) cierra como entregable de planificación; **no habilita
implementación**.

### 6.3 Lo que sí puede hacerse antes del gate

Trabajo de **diagnóstico y contenido**, sin tocar superficies ni producción:

- Este brief y las tres auditorías.
- Redacción de textos: propuesta de valor, FAQ, condiciones, legales (revisión del dueño).
- Inventario y licencia de fotografía real.
- Línea base de accesibilidad y contraste sobre el estado actual, documentada.
- Decisión de precios (§7 P-1) y de qué claims se retiran (`C-01`…`C-03`).

---

## 7. Riesgos y preguntas abiertas

### 7.1 Riesgos

| # | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R1 | **Claim sin respaldo publicado** (facturación SII, tiempos, clientes) → publicidad engañosa (Ley 19.496 art. 28; competencia SERNAC) | Alta hoy | Alto | Fase 0 completa antes de publicar; cada claim con evidencia o retirado |
| R2 | **Reincidencia de contenido falso**: los datos mock están dispersos (`MOCK_PRODUCTS`, `price×1.25`, `1000 - idx*120`, `placehold.co`) | Alta | Alto | Apagado por defecto en producción + `grep` como criterio de salida |
| R3 | **Tres sistemas visuales en paralelo** (`gray-*`, `blue-*`, `brand-*`); una migración parcial deja zonas ilegibles en dark | Alta | Medio | Una sola pasada de tokens por superficie, con `grep text-gray\|blue-` como gate |
| R4 | **Contraste del tenant no validado** (`V-17`): la marca se inyecta en runtime y el test solo cubre el default | Media | Alto (AA) | Validar al guardar branding, no solo en build |
| R5 | **SEO en dos pasos mal ordenados**: activar `index` antes de limpiar contenido indexa placeholders y precios mock | Media | Alto | Contenido primero; flag de índice al final de Fase 0 |
| R6 | **`sitemap` con service role**: `products` no es legible por `anon` (fail-closed desde 047); un route handler con service role es superficie nueva | Media | Medio | Endpoint público de slugs o handler cacheado, con revisión de seguridad |
| R7 | **Rendimiento del catálogo** (1.764 productos, tope 1.000 filas de PostgREST) | Media | Medio | `next/image` con `sizes`, paginación `.range()`, presupuesto de bundle por fase |
| R8 | **Scope creep**: el rediseño absorbe POS/admin y se vuelve "rediseño global" sin gate | Media | Alto | §1.3 explícito; POS/admin tienen tarjeta propia |
| R9 | **Worktree compartido**: ~130 archivos ajenos modificados; un cambio de diseño puede viajar en el commit de otra tarjeta | Alta | Medio | Commit por ruta (`git commit -- <paths>`), nunca `git add -A` |
| R10 | **Las tres auditorías se tomaron en commits distintos** (`a919f63`, `3bc5585`, `e47125f`) de un worktree en movimiento | Alta | Medio | Re-verificar cada hallazgo con su comando reproducible (§5.5) antes de tocarlo |
| R11 | **Datos personales en el bundle público** (`al3alts@gmail.com`, `rodrigoa.nunez1@gmail.com` en `src/lib/constants.ts`) | **Ya ocurre** | Alto (privacidad) | `C-06`: mover a env server-side o tabla de roles y rotar exposición |

### 7.2 Preguntas para el dueño del producto

| # | Pregunta | Por qué bloquea |
|---|---|---|
| P-1 | ¿Se publican **precios** en la landing? ¿Cuáles, con qué condiciones y desde cuándo? | Sin esto no hay sección de precios ni comparativa; hoy hay 4 cifras contradictorias |
| P-2 | ¿Cuándo se puede decir "**certificado ante el SII**"? ¿Con A1–A2, o recién con la nómina `emp_prov_fe`? | Es el claim de mayor peso comercial y de mayor riesgo legal |
| P-3 | ¿La landing vende **YAHPOS!** como marca única o convive con "Austral Market" (tenant #0)? | Define nombre, logo, dominios y qué se indexa |
| P-4 | ¿Hay **fotografías reales** (equipo, tienda, productos) o se usa ilustración/abstracto? | Hoy hay stock de Unsplash como "nuestro equipo" (`nosotros/page.tsx`) |
| P-5 | Números de WhatsApp/teléfono y correos **oficiales**, y quién los atiende | Hoy: `56912345678`, `tu_numero`, `@supermercadosf.cl`, buzones `.com` sin verificar |
| P-6 | ¿La tienda soporta **dark mode** para el consumidor final o solo claro con marca del tenant? | Cambia el alcance de tokens y de pruebas en Fase 2 |
| P-7 | ¿El checkout se queda con el flujo actual (Webpay/MercadoPago/TUU) o se rediseña la confirmación? | Determina cuánto de `(cart)` entra en Fase 2 |
| P-8 | ¿Se acepta una landing de **una página + contacto**, o se exige multi-página (producto, casos, blog)? | Define esfuerzo M vs L en Fase 1 |
| P-9 | ¿Se ofrece "**Empezar Gratis**"? Hoy no existe plan gratuito y el mínimo es $45.220 | Un botón que promete algo inexistente es el primer reclamo posible |

---

## 8. Qué queda fuera de este documento

- Ejecución de cualquier corrección: **no se implementa nada** hasta §6.
- Estimación de calendario: depende del gate y de la disponibilidad del dueño, no de este brief.
- Core Web Vitals y peso de bundle medidos: requieren entorno desplegado con índice activo.
- Contenido duplicado *dentro* de un tenant (variantes de `/buscar`, filtros de `/categoria`).
