# Inventario de contenido público: claims, contactos y textos legales

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01 |
| Commit auditado | `e47125f` (rama `backend/t_c409b21f`) |
| Tile Kanban | `t_731e42d9` (hijo de `t_bf96871a`, brief de diseño) |
| Alcance | Landing de plataforma, landing B2B `/vender`, tienda e-commerce, ficha de producto, footer/header, `/nosotros`, `/contacto`, `/terminos`, `/privacidad`, `/upgrade`, componentes compartidos y metadata |
| Modo | **Solo diagnóstico**. No se modificó ningún archivo de producción (`src/`, `public/`, `.env*` intactos) |
| Documento hermano | `docs/diseno/auditoria-seo.md` (`t_451a3f7a`) cubre sitemap/robots/metadata; este documento cubre **qué se promete, a quién se contacta y qué respaldo legal existe** |

---

## 0. Método, leyenda y límites

**Método.** Lectura estática del árbol (`archivo:línea`), `grep` exhaustivo de teléfonos/correos/WhatsApp y **tres consultas de solo lectura a PostgREST** (catálogo de planes, tiendas y conteo de productos) contra el proyecto configurado en `.env.local`. No se emitió ningún DTE ni se ejecutó SQL de escritura. Las consultas en vivo se marcan **[VIVO]**; todo lo demás es estático.

> **Límite importante.** El proyecto no tiene datos de producción: la base viva es demo/test por diseño (2 tiendas, ambas "Austral Market"). Por eso **[VIVO]** no prueba "cómo está el negocio real", sino **qué respaldo tiene hoy la promesa en el único entorno existente**. Cuando la afirmación es sobre el mundo (p. ej. "500 comercios"), la ausencia de evidencia se declara como tal y no se convierte en una acusación de falsedad absoluta: se marca **NO respaldado**.

**Leyenda de la columna "¿Respaldado?"**

| Valor | Significado |
|---|---|
| **SÍ** | La funcionalidad existe en código y el texto la describe sin exagerar; se cita archivo/módulo. |
| **PARCIAL** | Existe una parte, pero el texto promete más de lo que hay (o falta verificación runtime/producción). Se dice exactamente qué falta. |
| **NO** | No hay funcionalidad, dato ni fuente que sostenga el texto. |
| **DEPENDE CORE** | El texto podría ser cierto cuando cierre el core SII/POS/multitenant; hoy no lo es. Se cita el gap. |
| **NO VERIFICABLE** | El texto es una afirmación sobre el negocio (antigüedad, dotación, clientes) que el repo no puede probar ni refutar; requiere que el dueño aporte evidencia o lo elimine. |

**Regla de evidencia.** Ninguna fila usa "parece" o "debería": o hay `archivo:línea`, módulo, documento o consulta **[VIVO]**, o se marca NO VERIFICABLE.

---

## 1. Resumen ejecutivo (5 riesgos, 10 líneas)

1. **SII se vende como "legalmente válido" sin un solo DTE aceptado.** El motor existe y recepciona (5 boletas `STATUS 0`), pero el RUT emisor sigue sin permiso SII (`106 Usuario sin permiso de envío`) y faltan libros/RCV: hoy no se puede emitir una boleta válida en producción (`docs/operacion/sii-spike-reporte.md` §1; `docs/planes/PLAN_MOTOR_DTE_DICIEMBRE_2026.md` §2).
2. **Tres precios distintos para el mismo plan y "Empezar Gratis" sin plan gratis.** Landing: $19.990/$34.990/$59.990; base viva `price_clp`: $45.220/$67.830/$113.050; `/upgrade` lee la columna legada `price` y muestra **Austral $0** (`PlatformLanding.tsx:163-185`; `src/lib/subscriptions.ts:24`; **[VIVO]**).
3. **"Más de 500 comercios" no tiene respaldo y contradice el único entorno existente:** **[VIVO]** 2 tiendas, ambas demo, con `domain_verified=false` (`PlatformLanding.tsx:392`).
4. **Contactos ficticios y CTAs rotos en las rutas de conversión:** `wa.me/tu_numero` (×2), `wa.me/569XXXXXXXX`, WhatsApp por defecto `56912345678`, teléfonos `+56 2 2345 6789` y `+56 9 1234 5678`, correos `@supermercadosf.cl`, tres direcciones distintas; el formulario de contacto **simula** el envío y el newsletter regala un cupón inexistente.
5. **Bloque legal no publicable:** `/terminos` no identifica a la empresa ni las condiciones de venta; `/privacidad` quedó en la versión de marketing; falta `/politica-de-cookies` y no hay banner de consentimiento (la API existe, nadie la llama); las landings no enlazan legales y un tenant Austral ni siquiera puede abrir `/terminos`. La Ley 21.719 fue postergada al 15-10-2027 por la Ley 21.855, pero la Ley 19.628 sigue vigente hoy.

---

## 2. Claims de producto y negocio

### 2.1 Landing de plataforma (`/` cuando no hay tenant → `PlatformLanding`)

| Ubicación | Texto actual | Tipo | ¿Respaldado? | Acción propuesta | Responsable |
|---|---|---|---|---|---|
| `src/sections/PlatformLanding.tsx:138-141` | "Facturación SII — Emisión de boletas y facturas electrónicas automatizada y **legalmente válida**" | claim | **PARCIAL (motor) / NO (validez legal).** `src/lib/sii/engine.ts` existe y hay 7 plantillas (33/34/39/41/52/56/61), pero el spike documenta que ningún DTE pasa de recepcionado a aceptado por el permiso `106` del RUT y que faltan libros IECV/RCV (`sii-spike-reporte.md` §1.2-1.3). "Legalmente válida" hoy es falso. | Suavizar a "emisión electrónica en certificación con el SII" y **mantener la palabra "válida" solo cuando exista un `trackId` en estado `EPR`**. | `sii` + `docs` |
| `src/sections/PlatformLanding.tsx:227` | "…POS, E-commerce y Facturación SII integrados en una sola plataforma robusta" | claim | **PARCIAL.** POS e-commerce existen; SII está integrado en código pero no certificado (mismo gap `106`). | Suavizar: "facturación electrónica en certificación". | `sii` |
| `src/sections/PlatformLanding.tsx:126-129` | "Punto de Venta… conectada en tiempo real con tu inventario" | claim | **SÍ.** POS (`src/app/(pos)/pos/page.tsx`) y API de inventario (`src/app/api/admin/inventory`) comparten `products`/`inventory` por `store_id`. | Mantener. | — |
| `src/sections/PlatformLanding.tsx:132-135` | "Tu tienda online lista en minutos con subdominio propio y pasarela de pagos" | claim | **PARCIAL.** Resolución de subdominio: `src/proxy.ts:65,167` + RPC `get_store_by_domain`; pasarelas: `src/app/api/payments/{webpay,mercadopago,tuu}`. Pero el alta de tienda es solo por panel developer (`src/app/developer/actions/stores.ts:14`) y los dominios se cargan a mano; `NEXT_PUBLIC_ROOT_DOMAIN` sigue pendiente (D-001, `src/lib/env.ts:174`). "En minutos" y "subdominio propio" no son autoservicio. | Suavizar: "tienda online con subdominio gestionado por YAHPOS!" y quitar "en minutos". | `frontend` + `infra` |
| `src/sections/PlatformLanding.tsx:144-147` | "Control total de stock, proveedores y alertas de reposición inteligente" | claim | **PARCIAL.** Stock y `min_stock` existen (`products.inventory(branch_id, stock, min_stock)`, `api/products/route.ts:92`); "proveedores" es solo `supplier_name`/`supplier_metadata` en el producto, no gestión de proveedores; no hay motor de "alertas inteligentes", solo umbrales. | Suavizar: "stock por sucursal y alertas de stock mínimo". | `frontend` |
| `src/sections/PlatformLanding.tsx:150-153` | "Funciona offline y se sincroniza al volver" | claim | **SÍ (código).** `OfflineSyncManager` reintenta órdenes y DTEs encolados (`src/components/pos/OfflineSyncManager.tsx:13-60`), con pool de folios por tienda. No hay prueba runtime en producción. | Mantener; validar en QA con red caída. | `qa` |
| `src/sections/PlatformLanding.tsx:156-159` | "Soporte Austral — atención personalizada y local" | claim | **NO.** No hay canal de soporte real: el WhatsApp cae al número de prueba (ver §4.1) y `admin/ayuda` dice "Próximamente" (`src/app/admin/ayuda/page.tsx:12-20`). | Suavizar a "soporte por WhatsApp en horario hábil" **solo cuando exista el número real**. | `default` |
| `src/sections/PlatformLanding.tsx:163-185` | Planes y precios: Austral $19.990, Archipiélago $34.990, Patagonia $59.990 / mes | claim | **NO.** Contradice la base viva (`price_clp` 45.220/67.830/113.050) y `/upgrade` (`price` 0/29.990/89.990). Tabla comparativa en §6. | Eliminar precios hardcodeados; una sola fuente (`subscription_tiers.price_clp`) renderizada en las tres superficies. | `backend` + `frontend` |
| `src/sections/PlatformLanding.tsx:168` | Austral: "POS Ilimitado, Inventario Base, Reportes Diarios, 1 Usuario" | claim | **PARCIAL.** "1 usuario" coincide con `limit_users=1` **[VIVO]**; "Inventario Base" oculta el tope real `limit_products=50` **[VIVO]**; no hay gating de usuarios ni de productos en código (`checkStoreAccess` no se usa fuera de `src/lib/subscriptions.ts`). | Mantener el texto solo después de implementar el gating; mientras tanto, suavizar y no prometer límites. | `backend` |
| `src/sections/PlatformLanding.tsx:175` | Archipiélago incluye "Facturación SII" | claim | **NO/contradictorio.** La base viva pone "Boletas Ilimitadas" (SII) en **Austral**, no en Archipiélago; `/upgrade` evalúa `features.sii` sobre un array de strings → siempre `undefined`. Tres matrices de planes distintas. | Unificar matriz de features en una sola fuente y corregir el tipo (`object` vs `string[]`). | `backend` |
| `src/sections/PlatformLanding.tsx:175` | "Pasarela de Pagos" | claim | **PARCIAL.** Rutas Webpay/MercadoPago/TUU existen; no hay credenciales ni verificación de producción en el repo. | Mantener con nota "sujeto a habilitación de la pasarela". | `backend` |
| `src/sections/PlatformLanding.tsx:182` | "Multi-sucursal" (Patagonia) | claim | **PARCIAL.** `src/app/api/branches` y `src/app/admin/sucursales` existen; no hay gating por plan (cualquier tienda puede crear sucursales). | Mantener texto; implementar gating o quitar la exclusividad por plan. | `backend` |
| `src/sections/PlatformLanding.tsx:182` | "API de Integración" (Patagonia) | claim | **PARCIAL.** Solo existe una superficie con API key: `/api/v1/bot/inventory/{pending,update}` con `store_api_keys` (`route.ts:9-21`). No hay API pública general ni webhooks; `admin/integraciones` dice "próximamente" (`src/app/admin/integraciones/page.tsx:12`). | Suavizar: "API de inventario para bots" y eliminar "API de Integración" genérica hasta que exista. | `backend` |
| `src/sections/PlatformLanding.tsx:182` | "Soporte Prioritario 24/7" | claim | **NO.** No hay staffing, SLA ni canal 24/7; el único canal público es un WhatsApp de prueba. | Eliminar "24/7" (ver también footer, §2.5). | `default` |
| `src/sections/PlatformLanding.tsx:182` | "Usuarios Ilimitados" (Patagonia) | claim | **NO VERIFICABLE / PARCIAL.** `limit_users=null` **[VIVO]** pero no hay enforcement; es una promesa sin control ni definición contractual. | Mantener solo si se documenta en términos; si no, suavizar. | `docs` |
| `src/sections/PlatformLanding.tsx:384` | CTA "Hablemos" → `https://wa.me/569XXXXXXXX` | contacto | **NO.** Placeholder literal: el enlace abre un WhatsApp inválido. Es la ruta de conversión B2B. | Eliminar placeholder y usar `NEXT_PUBLIC_SUPPORT_WHATSAPP` validado; ocultar el CTA si no está configurado. | `frontend` |
| `src/sections/PlatformLanding.tsx:391-393` | "Ya son más de 500 comercios en el sur de Chile." | claim | **NO.** **[VIVO]** `stores` devuelve 2 filas, ambas "Austral Market", `domain_verified=false`. No hay fuente de 500 en el repo. | Eliminar el número; si se quiere prueba social, usar métrica real y fechada. | `default` |
| `src/sections/PlatformLanding.tsx:411-413` | Footer: "Privacidad", "Términos", "Ayuda", "Blog" → `href="#"` | legal/contacto | **NO.** Los cuatro enlaces no llevan a ninguna ruta; la landing pública no tiene acceso a legales. | Enlazar `/privacidad`, `/terminos` y las rutas que existan; eliminar las que no. | `frontend` |
| `src/sections/PlatformLanding.tsx:416-418` | "© 2026 YAHPOS! - TECNOLOGÍA AUSTRAL PARA EL MUNDO" | legal | **PARCIAL.** No identifica razón social ni RUT. | Mantener el año; agregar "YAHPOS! Tech / Austral Market SpA — RUT 21012281-8" cuando se confirme (§5). | `docs` |

### 2.2 Landing comercial B2B (`/vender`)

| Ubicación | Texto actual | Tipo | ¿Respaldado? | Acción propuesta | Responsable |
|---|---|---|---|---|---|
| `src/app/(shop)/vender/page.tsx:20` | "El sistema de ventas **más rápido**, moderno e independiente de la Patagonia. Boletas electrónicas ilimitadas sin pagar de más." | claim | **NO (superlativo) / DEPENDE CORE (boletas).** No hay benchmark de velocidad; las boletas no están certificadas (§2.1, fila SII). | Suavizar: quitar "más rápido" y condicionar "ilimitadas" a que el motor certifique. | `docs` + `sii` |
| `src/app/(shop)/vender/page.tsx:65` | "Independencia Total — Sin intermediarios como **SimpleAPI**. Tú eres el dueño de tu facturación." | claim | **SÍ en lo técnico (motor propio), con riesgo legal por nombrar a un tercero.** `src/lib/sii/*` es implementación propia; no se encontró dependencia de SimpleAPI. | Suavizar: eliminar la marca "SimpleAPI" y decir "sin intermediarios de facturación". | `docs` |
| `src/app/(shop)/vender/page.tsx:66` | "Capacitamos a tu personal en 15 minutos." | claim | **NO.** No hay material de capacitación ni onboarding; `admin/ayuda` está vacío. | Eliminar el tiempo o respaldarlo con un video/checklist real. | `docs` |
| `src/app/(shop)/vender/page.tsx:67` | "Soporte Local — Estamos en Chiloé. Soporte rápido y en tu mismo idioma." | claim | **PARCIAL / no verificable.** El equipo es de Chiloé según `/nosotros`, pero no hay canal de soporte operativo (WhatsApp de prueba). | Mantener "en Chiloé"; quitar "rápido" hasta tener SLA. | `default` |
| `src/app/(shop)/vender/page.tsx:43-46` | "50% OFF en costo de instalación + 1er MES GRATIS" | claim | **NO.** No existe modelo de costo de instalación ni mecanismo de descuento/trial en el código; los planes se cobran desde el mes 1. | Eliminar la oferta o implementar el trial y el cupón. | `backend` |
| `src/app/(shop)/vender/page.tsx:24` y `:94` | CTAs "Hablar con un Asesor" y "¡Quiero empezar hoy!" → `https://wa.me/tu_numero` | contacto | **NO.** Placeholder literal en los dos CTA de conversión. | Igual que `PlatformLanding.tsx:384`: helper de WhatsApp configurado o CTA oculto. | `frontend` |
| `src/app/(shop)/vender/page.tsx:86` | "Plan Emprendedor **1 UF + IVA / mes**" | claim | **NO/contradictorio.** 1 UF ≈ $45.220 = `price_clp` de Austral, pero la landing pública dice $19.990 y `/upgrade` $0. Tercera lista de precios. | Unificar en una sola fuente y decidir si se cotiza en UF o CLP. | `backend` + `default` |
| `src/app/(shop)/vender/page.tsx:63-67` | "Boletas Ilimitadas — No cobramos por documento" | claim | **PARCIAL.** No hay metering de documentos en el código (la promesa se cumple por ausencia de cobro), pero la emisión no está certificada. | Mantener la política de no cobro; condicionar la emisión. | `sii` |

### 2.3 Tienda e-commerce (home Archipiélago/Patagonia, `src/app/(shop)/page.tsx`)

| Ubicación | Texto actual | Tipo | ¿Respaldado? | Acción propuesta | Responsable |
|---|---|---|---|---|---|
| `src/app/(shop)/page.tsx:169` | "Despacho GRATIS en compras +$30.000" | claim | **NO/contradictorio.** `/carrito` usa el umbral $30.000 (`carrito/page.tsx:252-257`), pero el checkout cobra siempre $3.500 (estándar) o $5.500 (express) y su umbral de "armado gratis" es $40.000 (`checkout/page.tsx:44-46,312`). No hay lógica de envío gratis en el checkout. | Unificar umbral y hacer que el checkout aplique el beneficio. | `backend` + `frontend` |
| `src/app/(shop)/page.tsx:173` | "Entrega en 24hrs" | claim | **NO/contradictorio.** El checkout declara "2-3 días hábiles" para estándar y "24 horas hábiles" solo para express pagado (`checkout/page.tsx:44-45`). | Suavizar a "despacho en 24-72 h según comuna". | `frontend` |
| `src/app/(shop)/page.tsx:177` | "Radio urbano 5km" | claim | **NO.** No hay cálculo de radio ni validación de dirección por distancia en el checkout. | Eliminar o implementar validación por comuna/radio. | `backend` |
| `src/app/(shop)/page.tsx:353-359` | "Frescas y seleccionadas — Llegadas hoy" + "Entrega el mismo día" | claim | **NO.** No hay dato de frescura ni corte horario; el mismo día contradice el checkout (§ arriba). | Suavizar y eliminar "llegadas hoy". | `frontend` |
| `src/app/(shop)/page.tsx:459-468` | "Top ventas esta semana" con cifras `1000 - idx*120 vendidos` | claim | **NO.** Las cifras se **generan** en el render; no salen de `orders`. | Eliminar el ranking o calcularlo con ventas reales. | `backend` |
| `src/app/(shop)/page.tsx:102-133, 398-429` | Canastas con precios fijos ($28.990/$15.990/$12.490) y botón "Agregar todo al carrito" | claim | **NO.** Las canastas no están vinculadas a productos/SKU y el botón no tiene handler; el precio es decorativo. | Eliminar hasta que exista canasta real, o convertir en enlaces a categorías. | `frontend` |
| `src/app/(shop)/page.tsx:879-891` | Si no hay ofertas reales, se inventa `original_price = price * 1.25` | claim | **NO.** Genera descuentos falsos (-20%) en productos sin rebaja. Riesgo directo de publicidad engañosa (Ley 19.496). | Eliminar la síntesis; si no hay oferta, no mostrar tachado ni "%". | `backend` |
| `src/app/(shop)/page.tsx:237-239` | "Oferta válida hasta: **23:59:59**" | claim | **NO.** La hora está hardcodeada; no hay vigencia por producto. | Eliminar el contador o usar `offer_ends_at` real. | `frontend` |
| `src/app/(shop)/page.tsx:581-612` | Newsletter "recibe un cupón de **$2.000** en tu primera compra" (formulario sin `onSubmit`) | claim | **NO.** El formulario de la home no tiene handler; no hay API de newsletter ni cupones (`src/app/api/newsletter` no existe). | Eliminar el formulario o implementar suscripción + cupón canjeable. | `backend` |
| `src/app/(shop)/page.tsx:605` | "Al suscribirte aceptas nuestras políticas de privacidad" (texto sin enlace) | legal | **NO.** No enlaza la política ni registra consentimiento. | Enlazar `/privacidad` y registrar consentimiento (`/api/consent`). | `frontend` |
| `src/app/(shop)/page.tsx:684-687` | Metadata: "la plataforma **líder** en la Patagonia" | claim | **NO.** Superlativo sin fuente. | Suavizar: "plataforma de comercio para la Patagonia". | `frontend` |
| `src/app/(shop)/page.tsx:868-877` | Si el catálogo está vacío o no hay tenant, se muestran `MOCK_PRODUCTS` con `placehold.co` | contenido | **PARCIAL.** Evita home en blanco, pero publica productos/precios ficticios con imágenes de placeholder si falla el catálogo. | Mostrar estado vacío real en producción; demo solo con flag explícito. | `frontend` |

### 2.4 Ficha de producto (`src/components/shop/ProductDetails.tsx`, viva vía `producto/[slug]`)

| Ubicación | Texto actual | Tipo | ¿Respaldado? | Acción propuesta | Responsable |
|---|---|---|---|---|---|
| `ProductDetails.tsx:299` | "Envío Prioritario — 24-48 Horas" | claim | **NO/contradictorio.** El checkout ofrece 2-3 días (estándar) o 24 h (express pagado); no hay envío prioritario incluido. | Suavizar a "despacho según método elegido en el checkout". | `frontend` |
| `ProductDetails.tsx:300` | "Garantía Total — Calidad Elite" | claim | **NO.** No hay garantía formal ni certificación; no existe página de garantía. | Suavizar a "garantía legal de la Ley 19.496" (con texto). | `docs` |
| `ProductDetails.tsx:301` | "Devolución — 30 Días" | claim | **NO.** La ruta `/devoluciones` no existe (`Footer.tsx:48`) y no hay política de devoluciones publicada. | Publicar política antes de prometer 30 días; mientras tanto eliminar. | `docs` |

### 2.5 Componentes compartidos: Footer, `/upgrade`, upgrade de e-commerce, TrustStrip

| Ubicación | Texto actual | Tipo | ¿Respaldado? | Acción propuesta | Responsable |
|---|---|---|---|---|---|
| `src/components/layout/Footer.tsx:67` | "ENVÍO ELITE — Mismo día garantizado" | claim | **NO.** No hay logística ni SLA; el checkout dice 2-3 días. | Eliminar "garantizado" y "mismo día". | `frontend` |
| `src/components/layout/Footer.tsx:68` | "PAGO BLINDADO — Seguridad nivel bancario" | claim | **NO.** No hay certificación PCI ni auditoría que sostenga "nivel bancario"; las pasarelas son terceros. | Suavizar: "pagos procesados por Webpay/MercadoPago/TUU". | `docs` |
| `src/components/layout/Footer.tsx:69` | "GARANTÍA TOTAL — Satisfacción certificada" | claim | **NO.** No existe certificación de satisfacción. | Eliminar "certificada". | `frontend` |
| `src/components/layout/Footer.tsx:70` | "SOPORTE 24/7 — Línea prioritaria miembros" | claim | **NO.** Sin canal 24/7 ni línea telefónica; WhatsApp de prueba. | Eliminar "24/7" y "línea prioritaria". | `default` |
| `src/components/layout/Footer.tsx:207` | Indicador "Network Active" con punto verde | claim | **NO.** Es decorativo: no consulta health check ni estado de red. | Eliminar o conectar a `/api/health`. | `frontend` |
| `src/components/layout/Footer.tsx:43,46-49` | Enlaces "Trabaja con Nosotros" (`/trabaja-con-nosotros`), "Centro de Ayuda" (`/ayuda`), "Envíos y Entregas" (`/envios`), "Devoluciones" (`/devoluciones`) | contacto | **NO.** Las cuatro rutas no existen en `src/app/(shop)/` (404). | Crear las páginas o eliminar los enlaces. | `frontend` |
| `src/components/layout/Footer.tsx:116-121` | Iconos sociales "fb / ig / tw / wa" | contacto | **NO.** Son `<div>` sin `href`; no hay redes sociales enlazadas. | Convertir en enlaces reales o eliminar la fila. | `frontend` |
| `src/components/layout/Footer.tsx:162-164` | "Avenida Costanera 1234, Castro, Chiloé" | contacto | **NO.** Dirección ficticia; contradice `/contacto` y `/nosotros` (§4.2). | Reemplazar por la dirección real o eliminar. | `default` |
| `src/components/layout/Footer.tsx:248-250` | "Activa tu tienda online hoy mismo. Sincronización automática de stock, pagos integrados…" | claim | **PARCIAL.** El upgrade existe como página, pero no hay autoservicio ni pago de plan; requiere intervención manual. | Suavizar: "solicita la activación". | `frontend` |
| `src/components/layout/Footer.tsx:260-261` | "Plan Patagonia — Multisucursal & **IA**" | claim | **NO.** IA solo existe para generar descripciones de producto (`src/app/api/ai/generate-description`), no para reportes ni operación. | Eliminar "IA" del plan. | `frontend` |
| `src/components/saas/EcommerceUpgradePage.tsx:74` | "Reportes con **IA**" | claim | **NO.** `api/admin/reports` y `dashboard` no usan IA; la única IA es descripción de productos (OpenAI, con tope de gasto). | Eliminar "con IA". | `frontend` |
| `src/components/saas/EcommerceUpgradePage.tsx:75` | "API externa + Webhooks" | claim | **PARCIAL/NO.** Solo API de inventario para bots (`/api/v1/bot/inventory/*`); no hay webhooks. | Suavizar a "API de inventario". | `backend` |
| `src/components/saas/EcommerceUpgradePage.tsx:112` | Pie: "© 2026 YAHPOS! Tech · **+56 9 1234 5678**" | contacto | **NO.** Teléfono ficticio publicado en la pantalla que ve todo tenant Austral. | Eliminar el teléfono o usar el número real configurado. | `frontend` |
| `src/app/upgrade/page.tsx:90-117` | Matriz de features: "Boleta Electrónica SII", "Factura Electrónica & Guías" | claim | **NO (render).** `features` en la base es `string[]` **[VIVO]**, pero la página lo trata como objeto (`tier.features.sii`); todos los checks quedan en gris. | Corregir contrato de datos (objeto booleano) o mapear el array. | `backend` |
| `src/app/upgrade/page.tsx:83-84,102-104` | Precios `$tier.price` y "Hasta X productos" | claim | **NO.** `price` es columna legada: Austral 0, Archipiélago 29.990, Patagonia 89.990 **[VIVO]**; el precio comercial está en `price_clp`. | Leer `price_clp` y eliminar la columna ambigua. | `backend` |
| `src/app/upgrade/page.tsx:121-132` | Botón "Seleccionar Plan" | contacto/CTA | **NO.** El botón no tiene `onClick` ni flujo de checkout de plan. | Implementar alta/cobro o convertir en "Contactar ventas". | `backend` + `frontend` |
| `src/app/upgrade/page.tsx:141` | "Configuración en 5 minutos" | claim | **PARCIAL.** Hay wizard de configuración (`admin/configuracion`, `dte/wizard`), pero la puesta en marcha real exige CAF, certificado y resolución del SII. | Suavizar: "configuración guiada". | `docs` |
| `src/app/upgrade/page.tsx:145` | "Actualizaciones SII de por vida" | claim | **NO.** No hay compromiso documentado ni política de mantención; el motor aún no certifica. | Suavizar o respaldar en términos/contrato. | `docs` |
| `src/app/upgrade/page.tsx:149` | "Sin contratos de permanencia" | claim | **NO VERIFICABLE.** No hay contrato ni checkout; la afirmación no se puede sostener ni refutar. | Mantener solo si se publica en los términos de servicio. | `docs` |
| `src/components/layout/TrustStrip.tsx:9-33` | "Transbank, GetNet, SumUp", "TUU, Redcompra, Efectivo", "Retiro listo en 30 minutos" | claim | **PARCIAL / código no montado.** Hay Webpay (Transbank), MercadoPago y TUU; no se encontró integración GetNet/SumUp. El componente solo lo usa `CategoriesClient`, que hoy no se renderiza (§7). | No reactivar hasta corregir medios y eliminar "30 minutos". | `frontend` |

### 2.6 `/nosotros` y metadata global

| Ubicación | Texto actual | Tipo | ¿Respaldado? | Acción propuesta | Responsable |
|---|---|---|---|---|---|
| `src/app/(shop)/nosotros/page.tsx:140-141` | "**29+** Años de experiencia" | claim | **NO VERIFICABLE.** Sin fuente en repo; requiere que el dueño aporte antecedente o lo elimine. | Suavizar o respaldar con fecha de constitución. | `default` |
| `src/app/(shop)/nosotros/page.tsx:144-145` | "**50+** Trabajadores" | claim | **NO VERIFICABLE.** Sin fuente. | Eliminar o respaldar. | `default` |
| `src/app/(shop)/nosotros/page.tsx:148-149` | "**10k+** Clientes felices" | claim | **NO VERIFICABLE.** Sin fuente ni métrica de clientes. | Eliminar el número. | `default` |
| `src/app/(shop)/nosotros/page.tsx:152-153` | "**5k+** Productos" | claim | **NO.** **[VIVO]** `products` tiene 1.764 filas en total (todas las tiendas demo). | Corregir a dato real o eliminar el contador. | `frontend` |
| `src/app/(shop)/nosotros/page.tsx:166-180` | Equipo: "Rodrigo Nuñez / María González / Carlos Rodríguez" con fotos de stock (`images.unsplash.com`) | claim/legal | **NO VERIFICABLE + riesgo de imagen.** Solo "Rodrigo Nuñez" aparece en `DEVELOPER_EMAILS`; las otras dos personas no tienen respaldo y las fotos son de stock. | Eliminar el equipo ficticio o publicar equipo real con consentimiento de imagen. | `default` |
| `src/app/(shop)/nosotros/page.tsx:214` | "Calle Principal 456, Castro, Chiloé" | contacto | **NO.** Tercera dirección distinta (§4.2). | Unificar con la dirección real. | `default` |
| `src/app/(shop)/nosotros/page.tsx:225` | "+56 2 2345 6789" | contacto | **NO.** Teléfono fijo ficticio (mismo que `/contacto`). | Eliminar o reemplazar. | `default` |
| `src/app/layout.tsx:31-32` | Metadata: "El sistema de punto de venta más rápido y premium de Chile. Gestión total, integración SII…" | claim | **NO (superlativo) / PARCIAL (SII).** "Más rápido" sin benchmark; SII sin certificar. | Suavizar: "POS y gestión para comercios de Chile". | `frontend` |
| `src/app/(auth)/login/page.tsx:33` | Metadata: "Cobra rápido, con boleta o factura." | claim | **PARCIAL.** El POS puede emitir en código, pero la validez SII está pendiente (§2.1). | Mantener "boleta o factura" solo como funcionalidad del POS, sin "electrónica válida". | `sii` |

---

## 3. Contradicción de planes y precios (4 fuentes, mismo producto)

| Fuente | Austral | Archipiélago | Patagonia | Evidencia |
|---|---|---|---|---|
| Landing pública (`PlatformLanding.tsx:163-185`) | $19.990 | $34.990 | $59.990 | Hardcodeado; sin IVA declarado |
| Landing B2B (`vender/page.tsx:86`) | "1 UF + IVA" (≈ $45.220) | — | — | Solo plan Emprendedor |
| Base viva `subscription_tiers.price_clp` **[VIVO]** | $45.220 | $67.830 | $113.050 | Migración `015_standardize_saas_tiers.sql:25,33,41` |
| `/upgrade` (lee `price`, columna legada) **[VIVO]** | **$0** | $29.990 | $89.990 | `subscriptions.ts:24`; datos vivos |
| Matriz de features | Landing: SII no incluido | Landing: SII incluido; BD: "Facturación Electrónica" | BD: SII en Austral ("Boletas Ilimitadas") | `PlatformLanding.tsx:168-182` vs `015:25-41` **[VIVO]** |

**Consecuencias verificadas:** (a) el botón "Seleccionar Plan" no cobra ni registra intención; (b) no existe gating de features/límites (`checkStoreAccess` sin llamadas); (c) "Empezar Gratis" y "Crear cuenta gratis" (`PlatformHeader.tsx:133`, `login/page.tsx:452`) no tienen plan gratuito: el mínimo es $45.220. Un cliente podría contratar "Austral $19.990" y recibir una pantalla que dice $0 o $45.220 según la ruta.

---

## 4. Contactos y CTAs

### 4.1 WhatsApp — inventario exhaustivo (toda mención en `src/`, `public/`, `docs/`)

Barrido reproducible: `grep -rnE "wa\.me|whatsapp|569[0-9]{8}|569X{4,}|tu_numero" src public docs`. Resultado: **9 puntos de código con número/URL o valor (W1-W9), 1 mención de integración en código (D5) y 5 referencias de documentación/entorno (D1-D4, D6)**. No hay más menciones en el árbol (excluidos tests); `src/types/index.ts:189` solo declara el campo opcional `whatsapp` sin valor.

| # | Ubicación | Valor actual | Formato | ¿Real? | Acción | Responsable |
|---|---|---|---|---|---|---|
| W1 | `src/components/layout/WhatsAppButton.tsx:6` | Env `NEXT_PUBLIC_SUPPORT_WHATSAPP`; fallback `56912345678` | E.164 sin `+` | **NO**: env **UNSET** en `.env.local`; cae al fallback de prueba | Exigir env en producción; si falta, **no renderizar** el botón | `infra` + `frontend` |
| W2 | `src/app/(shop)/contacto/page.tsx:124` | `https://wa.me/56912345678` | E.164 sin `+` | **NO**: número ficticio hardcodeado, ignora el env | Reemplazar por helper único | `frontend` |
| W3 | `src/sections/PlatformLanding.tsx:384` | `https://wa.me/569XXXXXXXX` | Placeholder literal | **NO**: URL inválida | Eliminar/inyectar número real | `frontend` |
| W4 | `src/app/(shop)/vender/page.tsx:24` | `https://wa.me/tu_numero` | Placeholder literal | **NO**: URL inválida | Ídem | `frontend` |
| W5 | `src/app/(shop)/vender/page.tsx:94` | `https://wa.me/tu_numero` | Placeholder literal | **NO**: URL inválida | Ídem | `frontend` |
| W6 | `src/providers/EditorProvider.tsx:229` | `phone: '56912345678'` (default `whatsapp`) | E.164 sin `+` | **NO**: contenido demo; el proveedor alimenta `EditableText`/`EditorToggle` | Reemplazar por config de tienda o eliminar default | `frontend` |
| W7 | `src/app/(shop)/contacto/page.tsx:133` | "Escríbenos por WhatsApp — **Respuesta inmediata**" | Claim asociado a W2 | **NO**: no hay atención 24/7 ni SLA | Quitar "Respuesta inmediata" | `default` |
| W8 | `src/components/layout/Footer.tsx:117` | Icono social `wa` (junto a fb/ig/tw) | `<div>` sin `href` | **NO**: no enlaza a WhatsApp | Enlazar o eliminar | `frontend` |
| W9 | `src/app/(auth)/registro/page.tsx:300` | Checkbox "Acepto recibir… mensajes por **WhatsApp**" | Consentimiento de marketing | **PARCIAL**: se guarda la preferencia, pero no hay flujo de envío | Mantener; enlazar a la política y a `/api/consent` | `frontend` + `backend` |
| D1 | `src/lib/env.ts:191-198` | Spec `NEXT_PUBLIC_SUPPORT_WHATSAPP`, default documentado `56912345678` | E.164 validado `^569\d{8}$` | **NO**: el default es de prueba y no hay valor real (D-001) | Cambiar default a "sin valor" y fallar visible | `infra` |
| D2 | `.env.example:85` | `# NEXT_PUBLIC_SUPPORT_WHATSAPP=56912345678` | Comentado, ejemplo | **NO**: ejemplo de prueba | Documentar número real como requisito de release | `infra` |
| D3 | `docs/env.md:88` | Tabla: default `56912345678` | Documentación | **NO**: propaga el número de prueba | Actualizar cuando exista el real | `docs` |
| D4 | `docs/env.md:222` | Ejemplo `56911111111` | Documentación | **NO**: tercer número ficticio | Unificar ejemplo | `docs` |
| D5 | `src/app/admin/integraciones/page.tsx:12` | "Conectá YAHPOS! con n8n, **WhatsApp** y otras herramientas — próximamente" | Claim de integración | **NO**: no existe integración de WhatsApp | Mantener como roadmap explícito ("próximamente") o eliminar | `docs` |
| D6 | `docs/diseno/auditoria-seo.md:227-228,292,328` | Reproduce `wa.me/tu_numero` y `wa.me/56912345678` como hallazgos P1/P2 y en el comando de verificación | Documentación | **NO**: confirma los mismos placeholders; no aporta un número real | Mantener como referencia cruzada; actualizar cuando se corrijan | `docs` |

**Inconsistencias de formato/número:** conviven cuatro representaciones — `56912345678` (sin `+`, W1/W2/W6), `569XXXXXXXX` (placeholder, W3), `tu_numero` (placeholder, W4/W5) y `+56 9 1234 5678` (formato humano, §4.2). El validador de `env.ts:113` solo acepta `^569\d{8}$`; ningún sitio usa ese contrato de forma consistente.

### 4.2 Teléfonos, correos, direcciones y redes

| Ubicación | Dato | Tipo | Estado / justificación | Acción | Responsable |
|---|---|---|---|---|---|
| `src/app/(shop)/contacto/page.tsx:79` | `+56 2 2345 6789` | teléfono | **NO**: fijo ficticio (patrón 2345 6789) | Eliminar | `frontend` |
| `src/app/(shop)/contacto/page.tsx:80` | `+56 9 1234 5678` | teléfono | **NO**: móvil ficticio, mismo patrón que el WhatsApp de prueba | Eliminar | `frontend` |
| `src/components/saas/EcommerceUpgradePage.tsx:112` | `+56 9 1234 5678` | teléfono | **NO**: publicado en la pantalla de upgrade de todo tenant Austral | Eliminar | `frontend` |
| `src/providers/EditorProvider.tsx:192` | `+56 9 1234 5678` | teléfono | **NO**: default de contenido editable | Quitar default | `frontend` |
| `src/app/(shop)/nosotros/page.tsx:225` | `+56 2 2345 6789` | teléfono | **NO**: mismo fijo ficticio que `/contacto` | Eliminar | `frontend` |
| `src/app/(shop)/contacto/page.tsx:62-63,241` | "Av. Los Pinos 1234, Santiago, Chile" | dirección | **NO**: ficticia; el resto del sitio dice Castro/Chiloé | Unificar | `default` |
| `src/app/(shop)/nosotros/page.tsx:214` | "Calle Principal 456, Castro, Chiloé" | dirección | **NO**: ficticia; tercera variante | Unificar | `default` |
| `src/components/layout/Footer.tsx:163` | "Avenida Costanera 1234, Castro, Chiloé" | dirección | **NO**: ficticia; segunda variante en Castro | Unificar | `default` |
| `src/providers/EditorProvider.tsx:190` | "Avenida Costanera 1234, Castro, Chiloé" | dirección | **NO**: default demo | Unificar | `frontend` |
| `src/app/(shop)/contacto/page.tsx:96` | `contacto@supermercadosf.cl` | correo | **NO**: dominio ajeno a YAHPOS!/Austral Market | Eliminar | `frontend` |
| `src/app/(shop)/contacto/page.tsx:97` | `ventas@supermercadosf.cl` | correo | **NO**: ídem | Eliminar | `frontend` |
| `src/app/(shop)/terminos/page.tsx:80` | `contacto@yahpos.com` | correo | **PARCIAL**: buzón no verificado (`.com` vs dominio `.cl` del producto); las políticas legales usan el mismo | Verificar buzón y unificar dominio | `default` |
| `src/app/(shop)/privacidad/page.tsx:81` | `privacidad@yahpos.com` | correo | **PARCIAL**: "existencia real no verificada" según `docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md` §8 | Verificar o cambiar | `docs` |
| `docs/legal/POLITICA_DE_PRIVACIDAD.md:13-14` y `POLITICA_DE_COOKIES.md:12-13` | `privacidad@yahpos.com`, `contacto@yahpos.com` | correo | **PARCIAL**: las políticas listas para publicar usan los mismos buzones no verificados | Verificar recepción antes de publicar | `docs` |
| `src/lib/constants.ts:4` | `soporte@yahpos.com` | correo | **PARCIAL**: en lista de developers; no se muestra si falta `NEXT_PUBLIC_SUPPORT_EMAIL` | Decidir buzón canónico | `default` |
| `src/lib/env.ts:187` | Ejemplo `soporte@yahpos.cl` | correo | **NO**: dominio distinto del usado en el código (`.com`) | Unificar | `infra` |
| `src/lib/constants.ts:2-3` | `al3alts@gmail.com`, `rodrigoa.nunez1@gmail.com` | correo personal | **NO (privacidad).** `constants.ts` se importa desde `src/stores/authStore.ts` (`'use client'`) y el string aparece en el bundle público: `grep -rl "al3alts@gmail.com" .next/static` → `chunks/5225-*.js` | Mover a env server-side o tabla de roles; rotar exposición | `backend` + `infra` |
| `src/app/admin/configuracion/page.tsx:835` | Placeholder `contacto@austral.cl` | correo | **NO**: placeholder de formulario admin (no público), dominio de ejemplo | Cambiar a `contacto@tutienda.cl` genérico | `frontend` |
| `src/app/developer/DeveloperPanel.tsx:827` | Placeholder `admin@austral.cl` | correo | **NO**: placeholder admin | Cambiar a genérico | `frontend` |
| `src/components/shop/NewsletterForm.tsx:45` | Cupón `YAHPOS2000` | cupón | **NO**: el código solo existe en el componente; no hay backend de cupones ni canje (`grep -rn YAHPOS2000 src supabase` → solo esta línea) | Eliminar cupón o implementarlo | `backend` |
| `src/components/layout/Footer.tsx:116-121` | fb / ig / tw / wa | redes | **NO**: `<div>` sin enlaces | Enlazar cuentas reales o eliminar | `frontend` |

### 4.3 CTAs y formularios (rutas de conversión)

| Ubicación | CTA / formulario | Comportamiento actual | Estado | Acción | Responsable |
|---|---|---|---|---|---|
| `PlatformHeader.tsx:42-45` | Nav "POS" → `#pos`, "Contacto" → `#contact` | No existen esos `id` en la landing (solo `#features:254` y `#pricing:301`) | **NO**: anclas muertas | Crear secciones o apuntar a `/pos` y `/contacto` | `frontend` |
| `PlatformLanding.tsx:231-242` | "Empezar Ahora" / "Ver Planes" | Ambos van a `/login` / `#pricing` | **PARCIAL**: no hay registro directo ni selección de plan | "Empezar" → `/registro`; "Ver Planes" → `#pricing` | `frontend` |
| `PlatformHeader.tsx:129-134` | "Empezar Gratis" | → `/login` | **NO**: no hay plan gratis (§3) | Cambiar a "Crear cuenta" o "Solicitar demo" | `frontend` |
| `PlatformLanding.tsx:353-361` | "Seleccionar" (cada plan) | → `/login` | **PARCIAL**: no registra plan ni inicia cobro | Llevar plan elegido a registro/checkout | `frontend` + `backend` |
| `src/app/upgrade/page.tsx:121-132` | "Seleccionar Plan" | `Button` sin `onClick` | **NO**: botón inerte | Implementar o convertir en contacto | `frontend` |
| `src/app/(shop)/contacto/page.tsx:21-29,147-158` | Formulario "Envíanos un Mensaje" | `setTimeout` y muestra "¡Mensaje enviado!" | **NO**: no envía nada; falso positivo de envío | Conectar a API/email o marcar "demo" | `backend` |
| `src/app/(shop)/contacto/page.tsx:43-44` | "Escríbenos y te responderemos a la brevedad" | Sin canal operativo | **NO** | Suavizar | `docs` |
| `src/components/shop/NewsletterForm.tsx:19-31` | "¡Suscripción exitosa! Te enviamos el cupón" + `YAHPOS2000` | Solo estado local + toast | **NO**: no hay suscripción ni correo | Implementar API o eliminar | `backend` |
| `src/app/(shop)/page.tsx:598-606` | Newsletter home | Inputs y botón sin `form`/handler | **NO**: no hace nada | Eliminar o conectar | `frontend` |
| `src/app/(shop)/terminos/page.tsx:82-84` | "Descargar PDF" | `button` sin handler | **NO**: botón inerte | Generar PDF o eliminar | `frontend` |
| `src/app/(cart)/checkout/page.tsx` (todo) | Checkout sin aceptación de términos/privacidad | No se encontró "términos", "privacidad" ni "acepto" en el archivo | **NO**: se compra sin aceptación | Agregar checkbox + enlaces | `frontend` + `docs` |
| `src/app/(auth)/registro/page.tsx:273-289` | Checkbox "Acepto términos y condiciones y política de privacidad" | Enlaza `/terminos` y `/privacidad` | **PARCIAL**: el consentimiento existe, pero los textos enlazados son stubs (§5) | Publicar textos definitivos | `docs` |

---

## 5. Textos legales: estado, faltantes y acciones

### 5.1 Estado por documento/ruta

| Ubicación | Documento actual | Tipo | ¿Respaldado? | Acción propuesta | Responsable |
|---|---|---|---|---|---|
| `src/app/(shop)/terminos/page.tsx` (90 líneas) | "Términos y Condiciones" genéricos: aceptación, uso, propiedad intelectual, limitación de responsabilidad | legal | **NO.** No identifica responsable (razón social/RUT/domicilio), no tiene condiciones de venta, precios, despacho, devoluciones, garantía, cancelación, ley aplicable ni resolución de conflictos; "Última actualización: 30 de abril de 2026"; botón PDF inerte. | Reemplazar por términos redactados (SaaS + e-commerce) y enlazar desde checkout. | `docs` |
| `src/app/(shop)/privacidad/page.tsx` (89 líneas) | Política de privacidad de marketing: 4 secciones | legal | **NO.** `docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md` §7 lista 10 defectos: sin responsable, sin base legal, sin plazos, sin destinatarios, sin transferencias, sin cookies, sin versión; y ordena **eliminar** "encriptación de grado militar AES-256" (`privacidad/page.tsx:83`). | Reemplazar por `docs/legal/POLITICA_DE_PRIVACIDAD.md` v1.0 (ya redactada). | `docs` |
| `docs/legal/POLITICA_DE_PRIVACIDAD.md` | Política v1.0, 2026-12-01, con tabla de datos, bases legales, retención, encargado y derechos | legal | **PARCIAL (texto listo, no publicado).** Falta domicilio legal `[COMPLETAR]`; RUT 21012281-8 "parcialmente verificado" (§8 del inventario). | Completar domicilio y confirmar RUT; publicar en `/privacidad`. | `default` + `docs` |
| `docs/legal/POLITICA_DE_COOKIES.md` | Política de cookies v1.0 con inventario de almacenamiento | legal | **PARCIAL (texto listo, ruta inexistente).** `src/app/(shop)/politica-de-cookies` no existe; el footer no enlaza cookies. | Crear la ruta y enlazarla en el footer. | `frontend` |
| `supabase/migrations/050_cookie_consents.sql` + `src/app/api/consent/{route,purge}` | Registro de consentimiento con hash de IP, retención 730 días, RLS fail-closed | legal/técnico | **PARCIAL.** La API existe y está probada, pero **ningún componente llama a `/api/consent`** (`grep -rn "/api/consent" src` → solo el propio route handler). No hay banner ni registro en el frontend. | Implementar banner de consentimiento que use la API. | `frontend` |
| `src/app/(shop)/layout.tsx:22-28` | Gate de e-commerce: tenant `austral` ve `EcommerceUpgradePage` en **todas** las rutas del grupo `(shop)` | legal | **NO.** Un tenant Austral no puede abrir `/terminos` ni `/privacidad`: ve la pantalla de upgrade. | Excluir las rutas legales del gate (moverlas fuera de `(shop)` o permitirlas siempre). | `frontend` |
| `src/components/layout/Footer.tsx` / `PlatformLanding.tsx:411-413` | Enlaces legales | legal | **PARCIAL/NO.** En tienda: "Legal" y "Privacidad" existen; en la landing de plataforma los cuatro son `#`; no hay enlace a cookies en ninguna superficie. | Enlazar `/terminos`, `/privacidad`, `/politica-de-cookies` en ambos footers. | `frontend` |

### 5.2 Datos de empresa y cumplimiento

| Ítem | Estado | Evidencia | Acción | Responsable |
|---|---|---|---|---|
| Razón social y RUT publicados | **NO publicados** en ninguna página | `docs/legal/POLITICA_DE_PRIVACIDAD.md:8-12` (Austral Market SpA — RUT 21012281-8) vs `terminos/page.tsx` (sin datos) | Publicar en términos, privacidad y footer | `docs` |
| Domicilio legal | **FALTA** (`[COMPLETAR ANTES DE PUBLICAR]`) | `docs/legal/POLITICA_DE_PRIVACIDAD.md:11`; `POLITICA_DE_COOKIES.md:11` | Completar antes de publicar | `default` |
| Verificación del RUT 21012281-8 | **PARCIAL** (proviene de certificado SII y de un reporte mock) | `docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md:213` | Confirmar contra carpeta SII real | `default` + `sii` |
| Buzón `privacidad@yahpos.com` operativo | **NO VERIFICADO** | mismo inventario §8 | Probar recepción o cambiar de buzón | `default` |
| Política de cookies publicada | **NO** (ruta ausente) | `docs/legal/POLITICA_DE_COOKIES.md:6` | Crear ruta | `frontend` |
| Banner/registro de consentimiento | **NO** (solo API) | §5.1; `src/components` sin banner | Implementar | `frontend` |
| Ley 21.719 (datos personales) | **Postergada**: entra el 15-10-2027 por Ley 21.855 (publicada 23-11-2026); hoy rige la Ley 19.628 | Fuente externa: IPS ChileAtiende / BCN; el repo ya cita la 21.719 en `050_cookie_consents.sql:1-8` | Aprovechar el plazo para publicar políticas y consentimiento, sin declarar cumplimiento anticipado | `docs` |
| Condiciones de compra (precio, despacho, devolución, garantía) | **AUSENTES** | `terminos/page.tsx` (4 secciones genéricas); checkout sin aceptación | Redactar y enlazar en checkout | `docs` |
| Tratamiento de datos en checkout | **PARCIAL**: se piden nombre/teléfono/dirección, pero no hay enlace a privacidad en el flujo | `checkout/page.tsx:250` y ausencia de enlaces legales | Agregar aviso y enlace | `frontend` |

---

## 6. Código muerto con claims (no montado hoy)

Estos textos **no son visibles en producción** porque ningún page los importa (verificado con `grep -rl "sections/<Nombre>" src/app src/components`). No urgen como riesgo activo, pero deben eliminarse para que el rediseño no los reviva.

| Componente | Claim que arrastra | Estado de montaje | Acción | Responsable |
|---|---|---|---|---|
| `src/sections/DeliveryPromotion.tsx:36` | "Despacho ultrarrápido en menos de 60 minutos o programado… Calidad garantizada" | Solo test (`SectionImages.test.tsx`) | Eliminar o reescribir antes de montar | `frontend` |
| `src/sections/HeroSlide.tsx:37,52` | "Abierto • Despacho en 45 min", "DESPACHO EN 45 MIN" | Solo importado por sí mismo | Eliminar | `frontend` |
| `src/sections/PointsClubSection.tsx:29` | "…productos gratis" / "Beneficios Premium" | Sin importadores | Eliminar o alinear con `loyalty_points` | `frontend` |
| `src/sections/TrustStrip.tsx:9-33` | "Transbank, GetNet, SumUp", "Retiro listo en 30 minutos" | Solo vía `CategoriesClient` → `Categories` (sin importadores) | Eliminar o corregir | `frontend` |
| `src/sections/{BestSellersSlide,Categories,CategoriesClient,DeliverySlide,FeaturedProducts,FeaturedProductsClient,OffersBanner,OffersBannerClient,OfferSection,OfferSectionClient,OffersSlide,PackSection,PacksSlide,PointsSlide}.tsx` | Precios, "premium", packs y ofertas demo | Sin importadores | Eliminar en el rediseño | `frontend` |
| `src/providers/EditorProvider.tsx:124-239` | Contenido demo completo (dirección, teléfono, WhatsApp, features, socials `#`) | Consumido por `EditableText`/`EditorToggle`; verificar si el editor está montado antes de borrar | Reemplazar defaults por config de tienda | `frontend` |

---

## 7. Plan de acción por responsable (conteo de filas)

| Responsable | Acciones | Prioridad |
|---|---|---|
| `frontend` | Eliminar placeholders de WhatsApp/legales, corregir precios hardcodeados y CTAs muertos, montar banner de consentimiento, publicar rutas legales, eliminar código muerto | P0 |
| `backend` | Fuente única de precios (`price_clp`), contrato de `features`, gating de planes, endpoint de contacto/newsletter o retiro del claim, mover `DEVELOPER_EMAILS` fuera del bundle | P0 |
| `docs` | Publicar términos y privacidad definitivos, política de cookies, datos de empresa, corregir claims SII/soporte/API | P0 |
| `sii` | Reescribir el claim de "legalmente válida" hasta tener `trackId` `EPR`; documentar estado de certificación | P0 |
| `infra` | Definir `NEXT_PUBLIC_SUPPORT_WHATSAPP`/`SUPPORT_EMAIL` reales, buzones y dominio canónico (`.cl` vs `.com`) | P1 |
| `default` | Decidir dirección/teléfono/redes canónicos, razón social/domicilio, y si se conservan métricas de `/nosotros` | P1 |
| `qa` | Gates de regresión: 0 placeholders, 0 rutas de footer en 404, 0 páginas legales inaccesibles, precios idénticos en las 3 superficies | P1 |

---

## 8. Verificación reproducible

### 8.1 Comandos estáticos usados

```bash
# WhatsApp y teléfonos (todas las menciones)
grep -rnE "wa\.me|whatsapp|569[0-9]{8}|569X{4,}|tu_numero" src public docs

# Correos en el árbol
grep -rniE "[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}" src --include="*.ts" --include="*.tsx" -o | sort -u

# Rutas de footer que no existen
for r in ayuda envios devoluciones trabaja-con-nosotros; do ls -d "src/app/(shop)/$r" 2>/dev/null || echo "MISSING $r"; done

# Personal emails en el bundle público
grep -rl "al3alts@gmail.com" .next/static

# Componentes con claims no montados
grep -rl "sections/DeliveryPromotion" src/app src/components
```

### 8.2 Consultas en vivo (solo lectura, PostgREST) **[VIVO]**

| Consulta | Resultado | Uso en este documento |
|---|---|---|
| `subscription_tiers?select=slug,price,price_clp,limit_products,limit_users` | austral: 0 / 45.220 / 50 / 1 · archipielago: 29.990 / 67.830 / 1.000 / 5 · patagonia: 89.990 / 113.050 / null / null | §2.5, §3 |
| `stores?select=id,name,tier,subdomain,domain_verified` | 2 filas, ambas "Austral Market", `domain_verified=false` | §2.1 "500 comercios" |
| `products` con `Prefer: count=exact` | `Content-Range: 0-999/1764` | §2.6 "5k+ productos" |

> No se consultó ni se expuso ninguna credencial; las claves se leyeron de `.env.local` solo para las cabeceras de las consultas. El proyecto es demo/test por diseño, por lo que estos números **no representan tráfico real** y así se declaran en cada fila.

### 8.3 Verificación pendiente (no ejecutada)

- Recepción real de correo en `contacto@` y `privacidad@yahpos.com`.
- Existencia y titularidad de los números de WhatsApp/teléfonos reales.
- Prueba de la pasarela de pagos en producción (credenciales no presentes).
- Emisión de un DTE aceptado (`EPR`) que permita sostener el claim SII.

---

## 9. Trazabilidad con los criterios de aceptación

| Criterio | Cómo se cumple |
|---|---|
| Toda mención de WhatsApp listada con fuente | §4.1 (W1-W9, D1-D5), con archivo:línea y formato; barrido reproducible en §8.1 |
| Datos de contacto con fuente | §4.2 (teléfonos, correos, direcciones, redes) y §4.3 (formularios/CTAs), todos con `archivo:línea` |
| Columna "¿Respaldado?" justificada, no inferida | Cada celda cita módulo, documento o consulta **[VIVO]**; los casos sin fuente se declaran **NO VERIFICABLE** |
| Resumen ejecutivo ≤ 10 líneas con 5 riesgos | §1 (5 riesgos, 9 líneas) |
| Tabla ubicación → texto → tipo → respaldo → acción → responsable | §2.1-§2.6, §4.1-§4.3, §5.1 (mismas seis columnas) |
