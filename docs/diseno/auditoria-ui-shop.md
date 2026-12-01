# Auditoría de consistencia visual y UX — landing y tiendas e-commerce

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01 |
| Commit auditado | `3bc5585` (rama `backend/t_c409b21f`, worktree compartido) |
| Alcance | Landing de plataforma (sin tienda), home de tienda, `/categoria/[slug]`, `/producto/[slug]`, `/buscar`, `/carrito`, `/checkout`, estados de carga/vacío/error y accesibilidad de esas superficies |
| Modo | **Solo diagnóstico**. No se modificó código de producción (`src/`, `public/`, `next.config.ts`, `.env*` intactos). El único archivo escrito es este documento |
| Tile Kanban | `t_4a81fcce` |

---

## 0. Método

Tres fuentes de evidencia, todas reproducibles (§9):

1. **Lectura estática** del árbol (`src/app/(shop)`, `src/app/(cart)`, `src/components/{shop,layout}`, `src/sections/PlatformLanding.tsx`, `src/app/globals.css`). Cada hallazgo cita archivo y línea.
2. **Salida renderizada real.** El dev server del proyecto ya estaba corriendo en `http://localhost:3011` (PID 8128). Se capturó la home de una tienda real con `curl -H "Host: master.localhost:3000"` → `HTTP 200`, 236 kB de HTML. Eso permitió verificar en el DOM lo que la lectura estática sólo insinuaba (ausencia de `<h1>`, precios tachados fabricados, ausencia de header en SSR). El host se resuelve por `get_store_by_domain`; las dos tiendas del proyecto (`master`, `austral-market`) son `tier: patagonia`, el único tier que expone el ecommerce completo.
3. **Aritmética de contraste WCAG 2.1** sobre los pares de color realmente usados (no sobre los declarados), más `npm run design:check`.

**Nota sobre `/shop`:** esa ruta **no existe** (0 coincidencias en `src/app`). El storefront vive en `/` del dominio de cada tienda, resuelto por `src/proxy.ts:167-182`. Todo lo que la tarjeta pide como "/shop" se audita sobre `src/app/(shop)/page.tsx`.

**Sobre los datos:** el proyecto no tiene datos de producción; las dos tiendas y los 1.764 productos son test/demo por diseño. Por eso los hallazgos sobre contenido sintético (A1, A2, M11) se clasifican como **riesgo latente**, no como incidente en curso.

---

## 1. Resumen ejecutivo

El sistema de diseño existe y está bien construido: `src/app/globals.css` define tokens semánticos (`--color-*`, `--radius-control|surface|panel`, `--text-display|title|label`, `--spacing-touch`, `--breakpoint-xs|3xl`), y `npm run design:check` pasa **40/40 pares AA** en claro y oscuro. El problema es que **la superficie pública casi no lo usa**.

| Medición | Valor | Evidencia |
|---|---|---|
| Usos de tokens semánticos (`text-muted-foreground`, `bg-background`, `text-foreground`) en shop+cart+layout | **0** | `grep -rc` sobre las 15 superficies (§3) |
| Archivos del surface que importan primitivas de `@/components/ui` | **1 de 15** (`NewsletterForm.tsx`) | `grep -rlc "from '@/components/ui'"` |
| `<button>` crudos en shop+cart | **40** | `grep -rc "<button"` |
| Usos de radios semánticos (`rounded-control`, `rounded-surface`, `rounded-panel`) | **1** (sólo `NewsletterForm.tsx`) vs 201 radios ad-hoc | `grep -ro "rounded-\[…\]\|rounded-xl\|2xl\|3xl"` |
| Variantes `dark:` en la home de tienda, `/categoria`, `/buscar`, `/carrito`, `/checkout`, `ProductDetails`, `PlatformLanding` | **0** | tabla §3 |
| Pares de contraste que fallan AA en el surface público | **9 de 13 medidos** | §7.1 |
| `<h1>` en la home de tienda renderizada | **0** | `grep -o "<h1" store-home.html` → 0 |

### Los tres hallazgos que importan

1. **A1 — Los descuentos de la home son fabricados.** Si ningún producto trae `original_price`, el código inventa `original_price = price × 1.25` para los primeros 12 (`src/app/(shop)/page.tsx:879-891`). No es un caso borde: la columna `products.original_price` **no existe en la base** (PostgREST `42703`), y el `SELECT` del catálogo tampoco la pide (`page.tsx:749-750`), así que la condición `!hasRealOffers` es **siempre** verdadera. En el HTML renderizado: `$1.890` aparece tachado como `$2.363` (×1.25), `$990 → $1.238`, `$950 → $1.188`, `$800 → $1.000`. Cada tarjeta dice "Ahorras $473 (20%)" sobre un precio que nunca existió. En Chile eso es publicidad engañosa (Ley 19.496, art. 28; competencia SERNAC).
2. **A3 — El envío gratis tiene cuatro reglas distintas y el total del carrito no coincide con el del checkout.** `cartStore` aplica `subtotal > 30000 ? 0 : 3500` (`src/stores/cartStore.ts:23`), la barra de la home promete "GRATIS en compras +$30.000" (`page.tsx:169`), el carrito avisa "faltan X" con `subtotal < 30000` (`carrito/page.tsx:252`), y el checkout cobra $3.500 fijos sin importar el subtotal más un "servicio de armado" de $2.000 bajo $40.000 (`checkout/page.tsx:43-47`, `108`, `166`). Un carrito que muestra "Envío GRATIS" llega al checkout y paga $3.500.
3. **A10 — Hay tres lenguajes visuales simultáneos.** Home en crema/blanco + `brand-primary` violeta; `/categoria` y `/buscar` en azul (`blue-*`: 16 + 7 usos); `/carrito` y `/checkout` en negro/azul con acentos magenta. Ninguna de las tres usa tokens: son 71 `gray-*` + 53 `brand-*` en la home, 16 `blue-*` en categoría, 43 `gray-*` + 46 `brand-*` en checkout (§3).

---

## 2. Mapa de rutas y arquitectura visual

| Ruta | Archivo | Header/Footer propios | Paleta dominante | `dark:` | Notas |
|---|---|---|---|---|---|
| `/` (sin tenant) | `src/sections/PlatformLanding.tsx` | `PlatformHeader` + `<footer>` propio | `brand-*` + `gray-*` | 0 | Landing oficial; fondo `bg-white` fijo (`:188`) |
| `/` (tienda `patagonia`) | `src/app/(shop)/page.tsx` | Footer propio; Header viene del layout | `gray-*` + `brand-*` | 0 | 968 líneas, 11 zonas |
| `/categoria/[slug]` | `src/app/(shop)/categoria/[slug]/page.tsx` | **Header + Footer** (además del layout) | `blue-*` | 0 | `'use client'`, fetch en cliente |
| `/buscar` | `src/app/(shop)/buscar/page.tsx` | **Header + Footer** (además del layout) | `blue-*` | 0 | `'use client'` |
| `/producto/[slug]` | `src/app/(shop)/producto/[slug]/page.tsx` → `ProductDetails.tsx` | **Header + Footer** en el componente | `brand-accent` + blanco/negro | 0 | Server component + cliente |
| `/carrito` | `src/app/(cart)/carrito/page.tsx` | Header + Footer | azul + `brand-*` | 0 | Sin layout de grupo → sin `BottomNav` |
| `/checkout` | `src/app/(cart)/checkout/page.tsx` | Header + Footer | `brand-*` + `gray-*` | 0 | Sin layout de grupo → sin `BottomNav` |
| `/checkout/success/[id]` | `src/app/(cart)/checkout/success/[id]/page.tsx` | **ninguno** | `gray-*` (`bg-gray-50 dark:bg-gray-950`) | 11 | Cuarta paleta |
| `/flow-confirmation` | `src/app/(cart)/flow-confirmation/page.tsx` | ninguno | `ui/Card` | — | Retorno de Webpay (ver A6) |

Estructura de layout: `src/app/(shop)/layout.tsx` devuelve `<>{children}</>` si no hay `x-store-id` (`:18-20`), `EcommerceUpgradePage` si el tier no tiene ecommerce (`:26-28`) y, en el caso normal, `Header + main + BottomNav` (`:31-40`). El grupo `(cart)` **no tiene layout**, de ahí la asimetría de Header/Footer/BottomNav de la tabla.

---

## 3. Sistema de diseño: lo que existe vs. lo que se usa

### 3.1 Lo que existe (sano)

`src/app/globals.css` (548 líneas) es la única fuente: Tailwind v4 con `@theme` (`:32-200`) y `:root`/`.dark` (`:202-309`).

- Tipografía: `--font-sans` = DM Sans, `--font-heading` = Sora (`:51-52`). Escala `--text-display|title|label` (`:55-63`).
- Radios semánticos: `--radius-control` (10 px), `--radius-surface` (16 px), `--radius-panel` (24 px), `--radius-pill` (`:68-71`).
- Elevación `--shadow-e1…e4` (`:76-79`), densidad táctil `--spacing-touch: 44px` (`:87`), contenedores `--container-shell|pos` (`:89-90`), breakpoints `--breakpoint-xs|3xl` (`:91-92`).
- Intenciones semánticas sólida + `-subtle`: `success`, `warning`, `info`, `destructive` (`:117-131`).
- Foco visible global: `:focus-visible { outline: 2px solid var(--ring) }` (`:331-334`), y `prefers-reduced-motion` (`:336-345`).
- `npm run design:check` (`scripts/check-contrast.mjs`) valida 40 pares declarados: **AA GATE PASSED**.

### 3.2 Lo que se usa en el surface público

Conteo por archivo (script reproducible en §9.2):

| Archivo | líneas | `gray-*` | `blue-*` | `brand-*` | colores de estado (`emerald/green/rose/red`) | tokens semánticos | `<button>` | `dark:` |
|---|---|---|---|---|---|---|---|---|
| `(shop)/page.tsx` | 968 | 71 | 0 | 53 | 26 | 0 | 7 | 0 |
| `(shop)/categoria/[slug]/page.tsx` | 343 | 16 | 16 | 0 | 0 | 0 | 1 | 0 |
| `(shop)/buscar/page.tsx` | 167 | 10 | 7 | 0 | 0 | 0 | 0 | 0 |
| `(cart)/carrito/page.tsx` | 338 | 14 | 13 | 1 | 8 | 0 | 3 | 0 |
| `(cart)/checkout/page.tsx` | 553 | 43 | 1 | 46 | 13 | 0 | 0 | 0 |
| `components/shop/ProductCard.tsx` | 171 | 8 | 0 | 19 | 8 | 0 | 1 | 16 |
| `components/shop/ProductDetails.tsx` | 401 | 12 | 0 | 22 | 7 | 0 | 3 | 0 |
| `components/shop/CategoryNav.tsx` | 139 | 18 | 0 | 9 | 6 | 0 | 1 | 14 |
| `components/layout/Header.tsx` | 298 | 34 | 0 | 2 | 0 | 0 | 2 | 20 |
| `components/layout/BottomNav.tsx` | 118 | 1 | 0 | 6 | 0 | 0 | 0 | 0 |
| `components/layout/Footer.tsx` | 360 | 24 | 0 | 15 | 2 | 2 | 0 | 0 |
| `sections/PlatformLanding.tsx` | 427 | 13 | 2 | 48 | 0 | 0 | 0 | 0 |
| `components/layout/PlatformHeader.tsx` | 143 | 0 | 0 | 14 | 0 | 0 | 2 | 0 |

Lectura: el tema oscuro está implementado **sólo en tres componentes** (`ProductCard`, `CategoryNav`, `Header`) y está ausente en todas las páginas. Como `defaultTheme="dark"` (`src/app/layout.tsx:84`), la app abre en oscuro y las páginas públicas se pintan en claro encima.

---

## 4. Hallazgos prioridad ALTA

| # | Hallazgo | Evidencia (archivo/ruta + línea) | Propuesta (una línea) |
|---|---|---|---|
| **A1** | Se inventan precios "antes" +25 % y con ellos el badge `-20%` y el texto "Ahorras $X" | `(shop)/page.tsx:879-891`; `SELECT` sin `original_price` en `:749-750`; columna inexistente en DB (`42703`); render verificado: `$1.890→$2.363`, `$990→$1.238`, `$950→$1.188`, `$800→$1.000` | Eliminar el bloque y mostrar oferta sólo cuando exista un `compare_at_price` real persistido; sin él, ni tachado ni badge. |
| **A2** | Si el catálogo vuelve 0 filas, la tienda muestra 16 productos demo con fotos `placehold.co` y stock ficticio a clientes reales; sus enlaces caen a la home | `(shop)/page.tsx:45-75` (MOCK), `:867-877` (decisión), `producto/[slug]/page.tsx:61-64` (redirect) | Estado vacío real por zona ("Aún no hay productos publicados") con CTA a la sucursal, y nunca renderizar catálogo sintético en un tenant. |
| **A3** | Envío gratis con 4 reglas incompatibles; total carrito ≠ total checkout | `stores/cartStore.ts:23` (`> 30000`, off-by-one), `(shop)/page.tsx:169`, `(cart)/carrito/page.tsx:252-267`, `(cart)/checkout/page.tsx:43-47,108,166` | Un único `settings.shipping` (umbral + tarifas) leído por las tres superficies y comparación `>=`. |
| **A4** | Checkout sin validación y sin asociación `label`↔`input`: se puede confirmar un pedido con dirección vacía; los datos se leen con `document.querySelector` | `(cart)/checkout/page.tsx:127-134` (lectura), `:237-280` (labels sin `htmlFor`), `:330-339` (paso sin validar) | Formulario controlado con `Field`/`Input` + validación por paso antes de avanzar. |
| **A5** | Se ofrecen 4 medios de pago y sólo uno existe: "Flow" ejecuta una transacción Webpay, y "Transferencia"/"Efectivo" muestran *pedido exitoso*, vacían el carrito y navegan a `/` sin pedido pagado | `(cart)/checkout/page.tsx:36-41` (métodos), `:140-155` (flujo), `(cart)/carrito/page.tsx:310-313` (logos Webpay/Flow/Stripe) | Ocultar los medios no implementados y, para los que no tienen pasarela, emitir la orden en estado `pendiente` con instrucciones, no en éxito. |
| **A6** | El retorno de Webpay **siempre** falla: `flow-confirmation` lee `localStorage.pendingOrderId`, que ninguna parte del código escribe | `(cart)/flow-confirmation/page.tsx:25` (lee), `:43` (borra); `grep -rn pendingOrderId src` → 2 coincidencias, ambas en ese archivo | Persistir `pendingOrderId` antes de redirigir a Webpay (o usar el `orderId` de la URL/return) y validar el commit. |
| **A7** | Doble `Header` en `/categoria`, `/buscar` y `/producto`: lo pinta el layout y otra vez la página; encima, `Header` devuelve `null` hasta montar, así que no hay header en el HTML inicial | `(shop)/layout.tsx:34`; `categoria/[slug]/page.tsx:133`; `buscar/page.tsx:86`; `ProductDetails.tsx:113`; `Header.tsx:148`; render: `grep -c floating-header store-home.html` → **0** | Quitar el `Header`/`Footer` de las páginas y dejar sólo el layout del grupo (mismo patrón para `(cart)`, que necesita su propio layout). |
| **A8** | Flash claro→oscuro en cada carga: el tema por defecto es `dark` pero la clase se aplica en `useEffect`, y el SSR sale sin ella | `src/app/layout.tsx:84` (`defaultTheme="dark"`); `src/providers/ThemeProvider.tsx:53-72`; HTML servido: `<html lang="es">` (sin `class`) | Inyectar un script bloqueante en `<head>` que lea `localStorage.theme` y aplique la clase antes del primer paint. |
| **A9** | La home de tienda y la landing son light-only con colores fijos; el bloque de newsletter queda **1.02:1** porque pinta `text-gray-900` sobre `bg-brand-primary/5`, que en oscuro se mezcla sobre `#1a1a1a` y da `#1C191F` | `(shop)/page.tsx:583,587` (`bg-brand-primary/5` + `text-gray-900`), `:199,309,400,471` (`bg-[#f7f5f2]`), `:273,343,434` (`bg-white`), `globals.css:517-522` (`.shop-bg`) | Reescribir las zonas con `bg-background`/`bg-card`/`text-foreground`/`text-muted-foreground` y eliminar los `#f7f5f2` literales. |
| **A10** | Tres lenguajes visuales simultáneos (crema/violeta en home, azul en categoría y búsqueda, negro+magenta en carrito/checkout) y 0 tokens semánticos en todo el surface | Tabla §3.2; `categoria/[slug]/page.tsx:165,170,180,191,224` (`blue-400/500/600`); `buscar/page.tsx:94,97,105,116`; `carrito/page.tsx:84,87,115,297` | Adoptar `Button`/`Badge`/`Card` del barrel y los tokens; prohibir `blue-*` en código nuevo del storefront (regla de lint o revisión). |
| **A11** | El CTA "Agregar" de las tarjetas de la home está **dentro del `<Link>`** que envuelve la tarjeta y no tiene handler: el click navega al producto en vez de agregar, y es un `<button>` anidado en `<a>` (HTML inválido, foco ambiguo) | `(shop)/page.tsx:623-678` (el `<Link>` envuelve la tarjeta; el `<button>` está en `:673`) | Sacar el botón del `<Link>` y conectarlo a `useCartStore().addItem` (o quitar el CTA si la home no debe agregar). |
| **A12** | Al menos nueve CTAs visibles que no hacen nada: Agregar del hero y de las canastas, `+` del ranking, Favorito y Compartir del producto, corazón de la tarjeta, corazón del header, paginación 1/2/3 de categoría y código promo | `(shop)/page.tsx:241` (hero), `:420` (canastas), `:497` (`+` ranking); `ProductDetails.tsx:286-291`; `ProductCard.tsx:76-78`; `Header.tsx:240-247`; `categoria/[slug]/page.tsx:311-333`; `carrito/page.tsx:67-71` (siempre "código no válido") | Ocultar hasta que exista la feature; el promo debe validar contra backend o no mostrarse. |
| **A13** | Enlaces placeholder en producción: WhatsApp con número falso y `href="#"` en dos archivos (renderizan 9 enlaces muertos) | `PlatformLanding.tsx:384` (`wa.me/569XXXXXXXX`), `:411-413` (`href="#"` en un `map` de 4); `(shop)/page.tsx:278-280` (`href="#"` en un `map` de 5); `(shop)/vender/page.tsx:24,94` (`wa.me/tu_numero`); `(shop)/contacto/page.tsx:124` (`wa.me/56912345678`) | Leer el WhatsApp de `settings`/`NEXT_PUBLIC_SUPPORT_*` y apuntar Privacidad/Términos a `/privacidad` y `/terminos` (ya existen). |
| **A14** | Controles inaccesibles por teclado y por lector: checkboxes y radios con `className="hidden"` (no enfocables), 11 `label` sin `htmlFor` en el checkout y sólo 2 `aria-label` en todo el surface frente a 40 `<button>` crudos (de los cuales ≥8 son icono-solo) | `categoria/[slug]/page.tsx:238-243,264-269`; `checkout/page.tsx:294,360`; `checkout/page.tsx:237-280` (labels); `carrito/page.tsx:171,182-194`; `ProductCard.tsx:76`; `Header.tsx:215,230-247`; `grep -c htmlFor checkout` → 0; `grep -c aria-label` → 2 | Usar `Checkbox`/`Radio` de Radix del barrel (mantienen el input enfocable) y `aria-label` en todo botón icono. |
| **A15** | No existe ningún estado de carga ni de error en las rutas públicas: sólo hay `src/app/not-found.tsx`; los fallos de fetch se tragan con `console.error` y se muestran como "Sin resultados" | `find src/app -name "loading.tsx\|error.tsx"` → 0; `categoria/[slug]/page.tsx:66-70`; `buscar/page.tsx:46-50`; `(cart)/carrito/page.tsx:73` (`return null` → pantalla blanca) | `loading.tsx` + `error.tsx` en `(shop)` y `(cart)`, y distinguir `error` de `empty` en el estado local. |
| **A16** | Producto inexistente redirige a `/` en silencio en vez de 404 | `producto/[slug]/page.tsx:61-64` | `notFound()` + `not-found.tsx` del grupo con búsqueda y categorías sugeridas. |

---

## 5. Hallazgos prioridad MEDIA

| # | Hallazgo | Evidencia | Propuesta |
|---|---|---|---|
| **M1** | La home de tienda no tiene `<h1>` y la landing usa los niveles decorativamente (h2 para el eyebrow, h3 para el título real, h4 para las tarjetas) | Render: `grep -o "<h[1-6]"` → **0 h1**, 10 h2, 22 h3, 4 h4; `PlatformLanding.tsx:214` (h1), `:261-263`, `:315-316`, `:371-373`; `Header.tsx:195` (h1 = nombre de marca) | Un solo `h1` por página = el título de la sección principal; el nombre de marca del header pasa a `span`. |
| **M2** | Imágenes `fill` sin `sizes`: 14 de 19 `fill` no lo declaran → Next genera candidatos a 100vw para tarjetas de 160 px; y `unoptimized` en carrito/checkout/producto mientras `next.config.ts` enciende el optimizador a propósito | `grep fill` → 19, `grep sizes=` → 5; `carrito/page.tsx:151`; `checkout/page.tsx:413`; `ProductDetails.tsx:157,202`; `next.config.ts:47-60` | `sizes="(max-width:640px) 50vw, 200px"` en las tarjetas y quitar los `unoptimized` locales. |
| **M3** | Clases Tailwind inexistentes que compilan a nada: `-gray-150`, `text-gray-350`, `shadow-3xl`, `animate-float-slow`, `shadow-hover` | `CategoryNav.tsx:63,90,99`; `ProductCardSuper.tsx:137`; `TrendRanking.tsx:143-149`; `PlatformLanding.tsx:255,275,325,379`; ninguna definida en `globals.css` | Cambiar a `border-gray-200`/`border-border`, `shadow-e3`/`shadow-e4` y al animado `animate-float` existente. |
| **M4** | `CategoryNav`: el desplegable abre sólo con `onMouseEnter/Leave`, sin `onClick` ni `aria-expanded` (inaccesible en teclado y en táctil ≥1024 px); las 4 subcategorías apuntan todas al mismo slug; el `sticky top-[69px]` está hardcodeado contra un header `fixed` de altura variable | `CategoryNav.tsx:72-86` (hover), `:98` (`/categoria/${catSlug}` para cada sub), `:63` (`top-[69px] md:top-[77px]`), `Header.tsx:158` (`.floating-header`, `fixed`) | Botón con `aria-expanded` + `onClick`, subcategorías con slug propio, y offset por variable CSS del alto real del header. |
| **M5** | Dos listas de categorías divergentes (12 vs 8) y doble navegación de categorías en la misma página | `(shop)/page.tsx:87-100` (`CATEGORIES`, 12) vs `CategoryNav.tsx:32-41` (`CATEGORIES_Z3`, 8); render de `CategoryNav` en `page.tsx:932` y de `ZonaCategorias` en `:938` | Una sola fuente (`categories` de la DB) y una sola tira de navegación. |
| **M6** | Rating 4.9, badge "SELECCIÓN ELITE" y SKU `ELITE-<id>` están hardcodeados para todo producto, y el SKU mostrado no es el que usa el enlace | `ProductDetails.tsx:236-241` (4.9), `:174` (badge), `:319` (SKU), `(shop)/page.tsx:624` (el enlace usa `product.sku` o `product.id`) | Mostrar `product.rating` real (o nada) y `product.sku`. |
| **M7** | Tres promesas de entrega contradictorias y dos de devolución | `(shop)/page.tsx:173` ("Entrega en 24hrs"), `ProductDetails.tsx:299` ("24-48 Horas"), `checkout/page.tsx:44-45` ("2-3 días hábiles" / "24 horas"), `ProductDetails.tsx:301` ("30 Días") vs `checkout/page.tsx:538` ("Devoluciones sin Costo") | Un texto por política, leído de `settings`, con link a `/terminos`. |
| **M8** | El newsletter de la home es un duplicado sin migrar del piloto: inputs sin `label`, botón que no envía, y el componente ya migrado (`NewsletterForm`) no se usa | `(shop)/page.tsx:581-612` (bloque inline con 2 `<input>` y 1 `<button>`), `components/shop/NewsletterForm.tsx` (usa `Field`/`Input`/`Button`/`toast`) | Reemplazar el bloque por `<NewsletterForm />`. |
| **M9** | El formulario de `/contacto` simula el envío (3 s de "enviado" y limpia) sin mandar nada | `(shop)/contacto/page.tsx:22-30` | Conectar a un endpoint real o mostrar el WhatsApp/teléfono como canal único. |
| **M10** | La rama `tier === 'austral'` de la home es código inalcanzable: el layout ya devolvió `EcommerceUpgradePage` antes de renderizar `children` | `(shop)/page.tsx:810-846` vs `(shop)/layout.tsx:26-28` | Borrar la rama y dejar la decisión de tier en un solo lugar. |
| **M11** | Cifras y precios inventados en la landing: "más de 500 comercios", "ventas" del ranking calculadas (`1000 - idx*120`) y planes hardcodeados | `PlatformLanding.tsx:392`, `:163-185`; `(shop)/page.tsx:465` | Traer planes de la DB y quitar los contadores sin fuente. |
| **M12** | `/buscar` renderiza todos los resultados sin paginar ni "cargar más", y el `Suspense` cae en `null` | `buscar/page.tsx:145-151`, `:162` | `limit` + paginación por cursor y un `Suspense` con skeleton. |
| **M13** | Texto legible a 8-10 px en mayúsculas con `tracking-widest` (garantías, etiquetas de resumen) | `carrito/page.tsx:322,326` (`text-[8px]`), `checkout/page.tsx:496,507` (`text-[8px]`), `ProductDetails.tsx:309` (`text-[9px]`) | Piso de 11 px (`text-label` es 12 px) y `tracking` sólo en 12 px+. |
| **M14** | Modo oscuro a medias: tres componentes lo soportan y ninguna página; `/checkout/success` y `EcommerceUpgradePage` usan `gray-*` fijos (`bg-gray-950`) | Tabla §3.2; `checkout/success/[id]/page.tsx:56-58`; `saas/EcommerceUpgradePage.tsx:21` (`bg-gray-950 text-white`) | Mismo trabajo que A9/A10: una sola pasada de tokens en las 9 rutas. |

---

## 6. Hallazgos prioridad BAJA

| # | Hallazgo | Evidencia | Propuesta |
|---|---|---|---|
| **B1** | Hover de un color distinto al fondo del botón (magenta → azul) | `checkout/page.tsx:451` (`bg-brand-accent-600` + `hover:bg-blue-700`) | `hover:bg-brand-accent-700`. |
| **B2** | Placeholder con contraste casi nulo | `checkout/page.tsx:238-279` (`placeholder:text-gray-700` sobre `bg-white/5`) | `placeholder:text-muted-foreground`. |
| **B3** | Emoji dentro de un estado de UI en mayúsculas | `checkout/page.tsx:312` (`'✅ ARMADO PREMIUM INCLUIDO'`) | Icono `Check` + texto, sin emoji. |
| **B4** | Voseo rioplatense en `/buscar`, resto en español neutro chileno | `buscar/page.tsx:135-136` ("Escribí algo", "USÁ LA BARRA") | "Escribe algo" / "USA LA BARRA". |
| **B5** | `themeColor: #000000` fijo aunque la landing es blanca | `src/app/layout.tsx:26-28` | `themeColor` por tema o `#f7f5f2` para light. |
| **B6** | Escala de radios ad-hoc: 201 usos sin jerarquía frente a los tokens de `globals.css:68-71` | 71 `rounded-2xl`, 61 `rounded-xl`, 39 `rounded-3xl`, 10 `rounded-[40px]`, 7 `rounded-[2rem]`, 4 `rounded-[3rem]`, 2 `rounded-[4rem]`, 2 `rounded-[32px]`, 2 `rounded-[24px]`, 2 `rounded-[2.5rem]` (archivos de §3.2) | Migrar a `rounded-control`, `rounded-surface` y `rounded-panel` por superficie. |
| **B7** | Animación infinita en estados estáticos (`animate-pulse`) | `carrito/page.tsx:83` (icono del carrito vacío), `ProductDetails.tsx:332` ("EN STOCK") | Quitar el pulso o limitarlo al skeleton de carga. |
| **B8** | Opacidad arbitraria sospechosa `bg-white/2` | `checkout/page.tsx:406,427,432` | `bg-white/5` o `bg-card`. |
| **B9** | `BottomNav`: los ítems inactivos ocultan su label (`opacity-0 scale-50`) y el activo se calcula por igualdad exacta de ruta | `BottomNav.tsx:105-110`, `:32` | Mostrar label siempre; `pathname.startsWith(item.href)` para el activo. |
| **B10** | Cuatro familias tipográficas configuradas y dos referenciadas | `src/app/layout.tsx:6-24` (`Inter`, `Outfit`, `Sora`, `DM_Sans`), `globals.css:51-52` (sólo DM Sans y Sora) | Dejar dos `next/font` y medir el bundle de fuentes en `next build`. |
| **B11** | `/privacidad` y `/terminos` existen pero el footer de la landing no los usa | `PlatformLanding.tsx:411-413` vs `(shop)/privacidad/page.tsx`, `(shop)/terminos/page.tsx` | Enlazar las rutas reales (solapa con A13). |

---

## 7. Accesibilidad — detalle

### 7.1 Contraste medido sobre los pares realmente usados

Cálculo WCAG 2.1 (script en §9.3). Umbral AA texto normal: 4.5:1.

| Par (dónde) | Ratio | Veredicto |
|---|---|---|
| `text-gray-900` sobre `bg-brand-primary/5` en oscuro — **newsletter, `page.tsx:587`** (fondo real `#1C191F`) | **1.02** | FALLA |
| `text-gray-400` sobre blanco — categoría de tarjeta, `page.tsx:656` | **2.54** | FALLA |
| `text-gray-400` sobre blanco — footer de la landing, `PlatformLanding.tsx:391` | **2.54** | FALLA |
| `text-gray-600` sobre `#0a0a0a` — label SKU, `ProductDetails.tsx:318` | **2.62** | FALLA |
| `text-gray-500` sobre `bg-white/5` en oscuro — labels 10 px del carrito, `carrito/page.tsx:232` (fondo `#252525`) | **3.17** | FALLA |
| `text-brand-primary/50` sobre blanco — categoría en tarjeta, `ProductCard.tsx:117` | **3.25** | FALLA |
| `text-gray-500` sobre glass oscuro — breadcrumb, `categoria/[slug]/page.tsx:162` | **3.81** | FALLA |
| `text-brand-primary` sobre `bg-brand-accent` — badge Oferta y `-20%`, `page.tsx:213,640` | **4.13** | FALLA |
| `text-gray-500` sobre `#f7f5f2` — subtítulos de la home, `page.tsx:314` | **4.44** | FALLA (límite) |
| `text-white` sobre `bg-brand-accent-600` — paso activo del checkout | 4.73 | PASA |
| `text-gray-400` sobre `bg-white/5` en oscuro — "Subtotal" del carrito | 6.04 | PASA |
| `text-gray-400` sobre `bg-[#2a2a2a]` — zona importados | 5.65 | PASA |
| `text-white` sobre `bg-brand-primary` — barra logística | 12.95 | PASA |

**El gate de tokens no cubre nada de esto:** `design:check` valida los 40 pares declarados en `globals.css` y pasa, pero ninguna combinación de la tabla anterior está declarada, así que el surface público no tiene red de seguridad.

### 7.2 Estructura y foco

- **Landmarks duplicados (A7):** dos `<header>` por página en `/categoria`, `/buscar` y `/producto`.
- **Sin `<h1>` en la home de tienda (M1):** el documento arranca en `<h2>`.
- **Controles fuera del árbol de accesibilidad (A14):** `className="hidden"` en los checkbox de filtros y en los radios de envío/pago los hace `display:none` → no reciben foco ni se anuncian.
- **Labels no asociados (A14):** 11 `label` del checkout sin `htmlFor` (0 coincidencias en el archivo) y sin input anidado; el campo sólo se anuncia por su `placeholder`.
- **Botones icono sin nombre accesible:** 2 `aria-label` en todo `shop`+`cart`+`layout` (ambos en `ProductDetails.tsx:198-199`, la excepción buena) frente a 40 `<button>` crudos, de los cuales al menos 8 no tienen texto (heurística §9.2).
- **Positivo a conservar:** foco visible global (`globals.css:331-334`), `prefers-reduced-motion` (`:336-345`) y `aria-pressed` en las miniaturas (`ProductDetails.tsx:198-199`).

---

## 8. Riesgos y esfuerzo estimado

Esfuerzo: **S** ≤ 1 h / 1 archivo · **M** 1-4 h / varias superficies · **L** ≥ 1 día o requiere decisión de producto/esquema.

| # | Ítem | Esf. | Riesgo si no se corrige | Dependencia / nota de orden |
|---|---|---|---|---|
| A1 | Precios "antes" fabricados | **M** | **Alto — legal/comercial** (Ley 19.496 art. 28, SERNAC). Riesgo de multa y de pérdida de confianza | Necesita decisión de esquema (`compare_at_price` o tabla de precios). Es el primero a cerrar antes de cualquier campaña real |
| A2 | Catálogo demo a clientes | **M** | Alto — un catálogo vacío se ve como tienda real con stock falso | Depende de A1 (mismo bloque de carga) |
| A3 | Envío gratis incoherente | **M** | **Alto — dinero**: cobro distinto al mostrado; toca `stores/cartStore.ts` (zona roja de dinero) | Requiere `settings.shipping`; coordinar con backend antes de tocar el store |
| A4 | Checkout sin validación ni labels | **M** | Alto — órdenes sin dirección, imposibles de despachar | Va junto con A5 (mismo formulario) |
| A5 | Pasarelas inexistentes | **M** | Alto — "pedido exitoso" sin pago y carrito vaciado | Depende de decisión de negocio (¿se ofrece transferencia/efectivo?) |
| A6 | `pendingOrderId` nunca escrito | **S** | Alto — todo pago Webpay termina en pantalla de error | Ninguna; se puede cerrar hoy |
| A7 | Doble Header / header fuera del SSR | **S** | Medio — CLS, nav duplicada, SEO | Combinar con A15 (crear `(cart)/layout.tsx`) |
| A8 | Flash de tema | **S** | Medio — percepción de calidad en cada carga | Ninguna |
| A9 | Landing light-only + newsletter 1.02:1 | **L** | Medio — texto ilegible en el tema por defecto | Es el mismo trabajo que A10/M14: una pasada de tokens |
| A10 | Tres paletas | **L** | Medio — marca inconsistente entre pasos del embudo | Misma pasada que A9; empezar por `Button`/`Badge` |
| A11 | CTA dentro de `<Link>` | **S** | Medio — el usuario cree que agregó y navega; `button` dentro de `a` rompe HTML | Ninguna |
| A12 | CTAs muertos | **M** | Medio — promesas que no se cumplen (favoritos, promo) | Decidir feature por feature; ocultar es S |
| A13 | Links placeholder | **S** | Medio — WhatsApp roto en la landing oficial es la vía de contacto principal | Ninguna |
| A14 | A11y de controles y labels | **M** | **Alto — cumplimiento** (WCAG 2.1 AA) y bloqueo real de teclado | Usa primitivas del barrel; sin dependencias |
| A15 | Sin `loading`/`error` | **S** | Medio — un fallo de Supabase se ve como "sin resultados" | Combinar con A7 |
| A16 | Redirect en vez de 404 | **S** | Bajo — enlaces compartidos caen a la home sin explicación | Ninguna |
| M1 | Jerarquía de headings | **S** | Medio — SEO y navegación por lector | Ninguna |
| M2 | `sizes` / `unoptimized` | **S** | Medio — peso de imagen y CLS | Ninguna |
| M3 | Clases inexistentes | **S** | Bajo — estilos que no existen (bordes, sombras) | Ninguna |
| M4 | `CategoryNav` hover-only | **M** | Medio — menú inaccesible por teclado | Requiere variante de `DropdownMenu` |
| M5 | Categorías duplicadas | **M** | Bajo — dos taxonomías que se desincronizan | Depende de la API de categorías |
| M6 | Rating/SKU hardcodeados | **S** | Medio — dato falso visible en ficha | Ninguna |
| M7 | Promesas de entrega contradictorias | **S** | Medio — reclamo del cliente con captura de la promesa incumplida | Idealmente junto con A3 (`settings`) |
| M8 | Newsletter duplicado | **S** | Bajo — formulario que no captura | Ninguna (`NewsletterForm` ya existe) |
| M9 | Contacto simulado | **S** | Medio — mensajes que se pierden | Depende de endpoint de contacto |
| M10 | Rama `austral` inalcanzable | **S** | Bajo — código muerto que confunde el próximo cambio | Ninguna |
| M11 | Cifras inventadas | **S** | Medio — mismas implicancias que A1 en menor escala | Depende de datos reales |
| M12 | `/buscar` sin paginar | **M** | Bajo — rendimiento con 1.764 productos | Depende de la API |
| M13 | Texto 8-10 px | **S** | Medio — ilegible en móvil | Ninguna |
| M14 | Dark mode a medias | **L** | Medio — mismo síntoma que A9/A10 | Absorbido por A9/A10 |
| B1-B11 | Pulido (hover, emoji, voseo, radios, pulsos, fuentes) | **S** c/u | Bajo | Después de las pasadas de tokens |

### 8.1 Riesgo de ejecutar esta lista

- **Todo el bloque A3/A4/A5 toca dinero** (`stores/cartStore.ts`, `(cart)/checkout/page.tsx`). Ese código está declarado zona roja en las notas del proyecto: no se debe refactorizar mientras el core SII/POS/multitenant esté abierto, y cualquier cambio necesita prueba de totales carrito → checkout → orden → pago.
- **A9/A10/M14 son un solo trabajo** (~9 rutas + 3 componentes). Si se hacen por separado se paga tres veces el mismo recorrido y se corre el riesgo de dejar media app en cada paleta.
- **A1 no es un cambio visual**: modifica qué se muestra y qué se persiste. Necesita visto bueno de negocio y, si se agrega `compare_at_price`, migración de esquema.
- **Orden sugerido cuando se cierre el core:** A6 → A13 → A7+A15 → A8 → A11 → A14 → A16 → A3 → A4+A5 → A1+A2 → A9+A10+M14 (pasada única) → M* → B*.

---

## 9. Verificación reproducible

### 9.1 Render real de la home de tienda

```bash
# servidor de desarrollo del proyecto (ya estaba corriendo)
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3011/          # 307 → / a localhost:3000 (host raíz canónico)
curl -s -H "Host: master.localhost:3000" http://localhost:3011/ -o store-home.html   # HTTP 200, 236445 bytes

grep -o "<h[1-6]" store-home.html | sort | uniq -c        # 0 h1, 10 h2, 22 h3, 4 h4
grep -c "floating-header" store-home.html                 # 0  → Header no se renderiza en SSR
grep -o '<html[^>]*>' store-home.html                     # <html lang="es"> → sin class="dark"
grep -o "23:59:59" store-home.html | wc -l                # 1  → "Oferta válida hasta: 23:59:59" hardcodeado
```

Precios tachados extraídos del mismo HTML (el `×1.25` es exacto en los cuatro casos):

| Precio real (DB/render) | Precio "antes" mostrado | 25 % |
|---|---|---|
| $1.890 | $2.363 | 2362,5 |
| $990 | $1.238 | 1237,5 |
| $950 | $1.188 | 1187,5 |
| $800 | $1.000 | 1000 |

### 9.2 Conteos del surface

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
# 40 <button> crudos en shop+cart (suma por archivo)
grep -rc "<button" "src/app/(shop)" "src/app/(cart)" src/components/shop src/components/layout | grep -v ":0"
# 1 solo archivo del surface importa primitivas del barrel
grep -rlc "from '@/components/ui'" "src/app/(shop)" "src/app/(cart)" src/components/shop src/components/layout
# escala de radios ad-hoc (201 usos) vs 1 archivo con radios semánticos
grep -ro "rounded-\[[0-9.]*rem\]\|rounded-\[[0-9]*px\]\|rounded-3xl\|rounded-2xl\|rounded-xl" "src/app/(shop)" "src/app/(cart)" src/components/shop src/components/layout | sed 's/.*://' | sort | uniq -c | sort -rn
grep -rl "rounded-control\|rounded-surface\|rounded-panel" "src/app/(shop)" "src/app/(cart)" src/components/shop src/components/layout
# clases Tailwind que no existen (10 usos, 0 definiciones)
grep -rn "float-slow\|shadow-3xl\|gray-150\|gray-350\|shadow-hover" --include=*.tsx src
# estado de pago roto: pendingOrderId se lee y se borra, nunca se escribe
grep -rn "pendingOrderId" --include=*.tsx src
# no hay loading ni error en ninguna ruta
find src/app -name "loading.tsx" -o -name "error.tsx" -o -name "not-found.tsx"
```

### 9.3 Contraste

```bash
# Autocontenido: pegar en un archivo temporal y correr con `node`. Recalcula §7.1 completo.
cat > /tmp/contrast.mjs <<'JS'
const hex=h=>h.replace('#','').match(/../g).map(x=>parseInt(x,16));
const mix=(f,b,a)=>'#'+hex(f).map((c,i)=>Math.round(c*a+hex(b)[i]*(1-a)).toString(16).padStart(2,'0')).join('');
const lin=c=>c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);
const lum=h=>{const[r,g,b]=hex(h).map(v=>lin(v/255));return .2126*r+.7152*g+.0722*b};
const ratio=(a,b)=>{const[x,y]=[lum(a),lum(b)].sort((m,n)=>n-m);return (x+.05)/(y+.05)};
const news=mix('#4b0082','#1a1a1a',0.05);            // bg-brand-primary/5 sobre .shop-bg oscuro
console.log('newsletter bg', news, ratio('#111827',news).toFixed(2));         // 1.02
console.log('gray-600 sobre #0a0a0a', ratio('#4b5563','#0a0a0a').toFixed(2)); // 2.62
console.log('gray-500 sobre white/5', ratio('#6b7280',mix('#ffffff','#1a1a1a',0.05)).toFixed(2)); // 3.17
console.log('brand-primary sobre brand-accent', ratio('#4b0082','#ff00ff').toFixed(2));           // 4.13
JS
node /tmp/contrast.mjs

npm run design:check   # AA GATE PASSED — 40 pares, todos declarados en globals.css (no cubre los de §7.1)
```

### 9.4 Esquema de la base (confirma A1)

Consulta REST de sólo lectura con service role (`stores`, `products`): `products.original_price` responde `42703 column does not exist`; `products` tiene 1.764 filas; las tiendas son `austral-market` (patagonia) y `master` (patagonia, `custom_domain: master.localhost:3000`).

---

## 10. Fuera de alcance (consciente)

- **`/admin/**` y `/pos/**`**: superficies internas. Comparten los mismos síntomas (auditoría previa en `src/components/ui/AUDIT.md`), pero su migración ya está planificada aparte.
- **Estados de carga de datos en tiempo real** (`RealTimeStockBadge`, `CountdownTimer`): requieren sesión con datos vivos; aquí sólo se auditó su markup.
- **Contenido y claims como materia legal**: `docs/diseno/inventario-contenido-claims.md` (misma decomposición) ya inventaría los textos, los WhatsApp y la contradicción de planes. Aquí A1, A13 y M11 se registran sólo en su dimensión de UI —qué se ve y qué se miente en pantalla— con la evidencia renderizada que ese inventario no tiene (los precios tachados reales del HTML). No hay contradicción entre ambos: comparten las mismas líneas de origen.
- **SEO técnico**: cubierto por `docs/diseno/auditoria-seo.md` (misma fecha, tile `t_451a3f7a`). Este documento sólo roza SEO donde es consecuencia directa de la UI (h1, headings, SSR del header).
- **i18n / textos legales**: se registran las contradicciones de copy (M7, B4) pero no se reescriben.
- **Accesibilidad formal (WCAG 2.1 AA completo)**: se midió contraste y semántica de controles; no se ejecutó un análisis automatizado (axe/Lighthouse) ni pruebas con lector de pantalla.

