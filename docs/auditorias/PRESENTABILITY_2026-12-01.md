# Fase 6 — Presentabilidad final (docs, landing, políticas)

- **Tarjeta:** `t_9242edd7` (board `yahpos`, perfil `docs`)
- **Fecha:** 2026-12-01
- **Rama:** `docs/t_9242edd7`
- **Base:** `ed669d1` (`frontend/t_0f177a00`, cierre de Fase 5) + merge `--no-ff` de
  `docs/t_53f0d217` (`f9e83bb`, reconciliación documental de Fase 3b) en `ec76287`
- **Alcance:** texto/UX de superficies públicas + documentación. **No** se tocaron
  migraciones, CI, deploy, `AGENTS.md`, `BITACORA.md`, `TASK_HANDOFF.md`,
  `REGISTRO_BUGS.md` ni `reportes/**`.
- **Entregable:** este informe + los cambios de §2.

> **Por qué la rama está apilada.** Los textos de la landing viven hoy en
> `PLATFORM_PLANS` (`src/lib/plans.ts`) y en `getContactLink()`
> (`src/components/layout/supportContact.ts`), dos módulos que creó Fase 5. Editar la
> base de `main` habría reintroducido el array de precios duplicado y chocado con esa
> rama. Además Fase 3b ya había reconciliado README/.env/índice; se integró con merge
> limpio (5 archivos, +840/−322) en vez de reescribir el mismo trabajo.
> **Consecuencia para el merge:** esta rama contiene Fase 5 y Fase 3b. Si el dueño ya
> mergeó alguna de las dos a `main`, el merge de esta rama es trivial; si no, las
> integra juntas.

---

## 1. Resumen ejecutivo

La presentabilidad **de plataforma** (landing, banner, noindex, políticas) quedó
cerrada y verificada en runtime. Lo que queda abierto es de **decisión de negocio o de
lógica**, no de copy, y se lista en §6 para que no se confunda con "ya está listo":

1. **`/vender` es inalcanzable en el dominio raíz:** `src/proxy.ts:92` la trata como
   ruta POS y la redirige a `/` (307 verificado). Además nadie la enlaza.
2. **Envío gratis contradictorio:** el carrito promete gratis desde $30.000
   (`carrito/page.tsx:252`) y el checkout **siempre** cobra $3.500 / $5.500
   (`checkout/page.tsx:44-46`). No se tocó: es decisión comercial + lógica.
3. **Home de tienda con claims no respaldados:** "Entrega en 24hrs", "Radio urbano
   5km", "Llegadas hoy", "Top ventas" sintético (`1000 - idx*120`) y descuentos
   inventados (`original_price = price * 1.25`, `(shop)/page.tsx:829`). Riesgo Ley
   19.496; requiere lógica, no copy.
4. **`/terminos` sigue siendo un stub** de 90 líneas sin razón social, RUT ni
   condiciones de venta, y el checkout no pide aceptación.
5. **Las políticas no se pueden publicar todavía:** falta el domicilio legal
   (`[COMPLETAR ANTES DE PUBLICAR]` en `/privacidad` y `/politica-de-cookies`).

---

## 2. Qué cambió

| Archivo | Antes | Ahora | Por qué |
|---|---|---|---|
| `src/app/layout.tsx` | Sin `robots` en metadata; sin banner. | `robots: { index: false, follow: false }` incondicional + `<DevelopmentBanner />` montado + `description` sin superlativos. | El noindex **no existía en ninguna rama** (verificado con `git grep` en `main`, `origin/main`, Fase 5 y Fase 3b) y el banner estaba escrito pero sin montar. |
| `src/components/layout/DevelopmentBanner.tsx` | No existía en esta rama. | 73 líneas, copiadas **verbatim** de `frontend/t_b73681a7` (única copia commiteada; idéntica al WIP suelto del árbol compartido). | Evita reescribir un componente ya revisado; se oculta en `/pos`, `/admin`, `/developer`, `/login`, `/registro` y `/api`. |
| `src/sections/PlatformLanding.tsx` | "tienda online **lista en minutos** con **subdominio propio**"; "**proveedores** y alertas de reposición **inteligente**"; "atención **personalizada**". | "subdominio **gestionado por YAHPOS!**"; "stock por sucursal, umbrales de reposición y alertas de stock mínimo"; "acompañamiento local". | El alta de tienda es manual (panel developer), no hay gestión de proveedores ni motor de alertas: solo `min_stock`. |
| `src/lib/plans.ts` | Patagonia: "**API de Integración**". | "**API de inventario**". | La única API con key es `/api/v1/bot/inventory/*`; no hay API pública general ni webhooks. |
| `src/components/layout/PlatformHeader.tsx` | Menú móvil: "**Empezar Gratis**". | "Empezar". | No existe plan gratuito: el mínimo publicado es Austral $19.990. |
| `src/app/(shop)/vender/page.tsx` | "el sistema **más rápido**"; "**50% OFF** en instalación + **1er MES GRATIS**"; "capacitamos en **15 minutos**"; "soporte **rápido**". | Sin superlativo; tarjeta con "Sin cobro por documento" y "*Precio y condiciones vigentes se confirman al contratar*"; "interfaz pensada para el ritmo de la caja"; "atención en tu mismo idioma". | No hay costo de instalación, ni trial, ni material de capacitación, ni SLA. Se eliminó la promo, **no** el precio "1 UF" (decisión CLP vs UF, §6). |
| `src/components/shop/ProductDetails.tsx` | "Envío **Prioritario — 24-48 Horas**"; "**Garantía Total — Calidad Elite**"; "Devolución **30 Días**". | "Despacho — según método elegido"; "Garantía legal — Ley 19.496"; "Devolución — según Ley 19.496". | No hay envío prioritario incluido, ni certificación de calidad, ni política de 30 días publicada (`/devoluciones` no existe). |
| `src/app/(shop)/page.tsx` | Metadata: "plataforma **líder** en la Patagonia". | "plataforma de comercio para la Patagonia". | Superlativo sin fuente. |
| `src/app/(shop)/politica-de-cookies/page.tsx` | Sin acceso a preferencias. | Botón `CookiePreferencesLink` en §10. | La política de privacidad ya lo tenía; la de cookies es el lugar natural para revocar. |
| `docs/operacion/DEPLOY.md` | "39 migraciones, 001→040" (×2), "detecta 39 migraciones", "(este cambio)". | "52 archivos, 000→052; falta `016`", nota de re-medición fechada y sin "(este cambio)". | El árbol tiene 52 archivos; el conteo viejo contradecía el repo. |
| `docs/README.md` | No indexaba el informe de Fase 5. | Fila `auditorias/HARDCODES_PHASE5_2026-12-01.md` + este informe. | Regla del índice: todo `.md` nuevo entra. |
| `docs/env.md` | "`NEXT_PUBLIC_ALLOW_INDEX`: No existe. No hay lógica de `robots`". | "No existe como variable; el noindex es fijo en `src/app/layout.tsx`". | Ahora hay lógica de `robots` (aunque sin variable). |
| `.env.example` | "`NEXT_PUBLIC_ALLOW_INDEX` → 0 referencias (no existe robots.ts)". | Aclara que el noindex es fijo en el layout. | Que nadie configure una variable que no se lee. |

**Delta real:** `git diff --stat ec76287 HEAD` da **14 archivos (12 modificados + 2
nuevos)** con **+329/−26**. De eso, este informe (215 líneas) y `DevelopmentBanner.tsx`
(73 líneas) son nuevos; el resto suma **+41/−26** en 12 archivos.

---

## 3. Verificación ejecutada (evidencia real)

| Comprobación | Comando | Resultado |
|---|---|---|
| Tipos | `./node_modules/.bin/tsc --noEmit` | **exit 0**, sin salida |
| Lint | `./node_modules/.bin/eslint "src/**/*.{ts,tsx}"` | **exit 0** (solo el warning preexistente de `.eslintignore`) |
| Tests | `./node_modules/.bin/jest --ci --forceExit` | **51/51 suites, 415/415 tests**, exit 0 |
| Build | `next build --webpack` con los dummies de `ci.yml` | **BUILD_EXIT=0**; `public/sw.js` y workbox restaurados con `git checkout` |
| **Noindex en HTML real** | `next start` + `curl -H "Host: ci-stub.yahpos.internal" /` | `HTTP 200` y `<meta name="robots" content="noindex, nofollow"/>` |
| **Banner en HTML real** | mismo curl | `está en beta` presente **1** vez |
| **Copy de landing** | mismo curl | `subdominio gestionado por YAHPOS` presente |
| Políticas publicables | `curl` a `/privacidad`, `/politica-de-cookies`, `/terminos` | **200** las tres, con `noindex, nofollow` |
| Preferencias de cookies | `curl` a `/politica-de-cookies` | botón "Revisar mis preferencias de cookies" presente **1** vez |
| Cross-link legal | `curl` a `/privacidad` | `href="/politica-de-cookies"` presente |
| Índice de docs completo | `for f in $(find docs -name '*.md'); do grep -qF $(basename $f) docs/README.md; done` | **87 `.md`, 0 ausentes** (antes faltaba `HARDCODES_PHASE5`; este informe también quedó indexado) |
| Conteo de migraciones | `ls supabase/migrations` | **52 archivos**, `000`→`052`, único hueco `016` |
| Scripts documentados | `package.json` vs README | **24/24** (el README dice "Los 24 scripts") |
| Plantilla de entorno | los 32 nombres `name:` de `src/lib/env.ts` vs `.env.example` | **0 ausentes** (grep de `name:`, no del gate completo) |

**No verificado:**
- Render visual en navegador (solo HTML servido): no hay comparación de pixel ni
  revisión de diseño; eso corresponde a Fase 7 (`t_2ea590d3`).
- Comportamiento del banner al cerrarlo (localStorage) más allá de la lectura del
  código y del test existente del componente.
- Nada contra Supabase real: todas las corridas usan los dummies de CI.

---

## 4. Verificación de lo que fases anteriores ya habían cerrado

No se dio nada por hecho: se re-verificó con `grep` sobre la rama.

| Claim del encargo | Estado real en esta rama |
|---|---|
| "500 comercios" | **0 ocurrencias** en `src/` |
| "legalmente válida" (SII) | **0 ocurrencias**; el texto dice "en proceso de certificación con el SII" |
| WhatsApp placeholder (`wa.me/tu_numero`, `569XXXXXXXX`, `56912345678` en superficies) | **0 en código vivo**: solo aparecen en comentarios de `supportContact.ts`/`WhatsAppButton.tsx` que documentan el fix |
| Enlaces muertos del footer de la landing | **0**: `Privacidad`, `Términos` y `Contacto` apuntan a rutas existentes (200 verificado) |
| Enlaces muertos del footer de tienda (`/ayuda`, `/envios`, `/devoluciones`, `/trabaja-con-nosotros`) | Ya **no se enlazan** (`grep` sin coincidencias en `Footer.tsx`); las rutas siguen sin existir |
| Banner "En desarrollo" | **Faltaba** en todas las ramas → implementado |
| `noindex` | **Faltaba** en todas las ramas → implementado |

---

## 5. Políticas: coherencia plataforma vs tienda

Las dos páginas están reescritas (694 y 731 líneas) y comparten estructura: datos del
responsable, tabla de tratamiento, base legal, plazos, destinatarios, derechos,
versionado. Lo que se verificó:

- **Mismos datos de empresa:** `Austral Market SpA — RUT 21012281-8` en ambas.
- **Mismos buzones:** `privacidad@yahpos.cl` y `contacto@yahpos.cl` en ambas.
- **Misma interpretación legal:** Ley 19.628 vigente y Ley 21.719 desde el
  **15-10-2027** (postergación por Ley 21.855) en las dos.
- **Cross-links recíprocos:** privacidad → cookies y → términos; cookies → privacidad
  y → términos; ambas con footer legal completo.
- **Dato faltante único y explícito:** *Domicilio legal* con
  `[COMPLETAR ANTES DE PUBLICAR]` en las dos. No se inventó.

**Brecha de coherencia que no se puede arreglar con texto:** `src/app/(shop)/layout.tsx`
devuelve `EcommerceUpgradePage` para **cualquier** ruta del grupo `(shop)` cuando el
tenant es de tier `austral` (sin ecommerce). Eso incluye `/privacidad`,
`/politica-de-cookies` y `/terminos`: un tenant Austral **no puede abrir su propia
política**. En el dominio raíz (sin `storeId`) sí se sirven (200 verificado). Arreglarlo
exige mover el gate o las rutas legales: es cambio estructural, va a §6.

---

## 6. Hallazgos abiertos (no corregidos a propósito)

Severidad: **P0** = bloquea lanzamiento · **P1** = incumplimiento/riesgo legal ·
**P2** = presentación.

> Estos hallazgos quedaron agendados como tarjetas hijas: `t_bee4dc7a` (frontend:
> R-03/R-06/R-09/R-10), `t_6ab1678c` (backend: R-02/R-04/R-05) y `t_5b776d2c`
> (infra: R-01/R-11). R-07 y R-08 dependen de datos que solo tiene el dueño (§7).

| # | Sev | Hallazgo | Evidencia | Por qué no se tocó | Dueño sugerido |
|---|---|---|---|---|---|
| R-01 | P0 | `/vender` inalcanzable en dominio raíz (307 → `/`) | `src/proxy.ts:92` (`isPosRoute` incluye `/vender`); `curl` verificado | Zona roja (multi-tenancy); cambiar el proxy exige gates completos | `infra` |
| R-02 | P1 | Envío gratis: carrito $30.000 vs checkout $3.500/$5.500 (armado gratis en $40.000) | `carrito/page.tsx:250`, `checkout/page.tsx:44-45,312` | Es decisión comercial + lógica de cobro, no copy | `frontend` + `backend` |
| R-03 | P1 | Home de tienda con claims falsos: "Entrega en 24hrs", "Radio urbano 5km", "Llegadas hoy", "Entrega el mismo día", "Oferta válida hasta 23:59:59" | `(shop)/page.tsx:167-175,236,352-356` | Requiere decidir la política logística real | `frontend` |
| R-04 | P1 | "Top ventas" y descuentos generados en el render | `(shop)/page.tsx:463` (`${1000 - idx*120} vendidos`), `:829` (`original_price = price*1.25`) | Es lógica de datos; tocarla cambia la home | `backend` |
| R-05 | P1 | `/upgrade` muestra la columna legada `price` (Austral **$0**) mientras la landing publica $19.990, y lee `features.sii` sobre un array | `src/app/upgrade/page.tsx:83,90`; `src/lib/subscriptions.ts:24` | Fuente de precios = decisión de negocio pendiente (CLP vs UF) | `backend` |
| R-06 | P1 | Rutas legales bloqueadas para tenants tier `austral` | `(shop)/layout.tsx:29-34` | Cambio estructural de ruteo | `frontend` |
| R-07 | P1 | `/terminos` es un stub sin razón social/RUT/condiciones de venta; el checkout no pide aceptación | `(shop)/terminos/page.tsx` (90 líneas) | Redacción legal: no se inventan condiciones | `docs`/dueño |
| R-08 | P0 | Políticas publicadas con `[COMPLETAR]` de domicilio legal | `/privacidad`, `/politica-de-cookies` | Dato legal que solo el dueño tiene | dueño |
| R-09 | P2 | Footer: indicador "Network Active" con punto verde sin health check | `Footer.tsx:202-205` | Es UI del rediseño; Fase 7 lo puede wantar | `frontend` |
| R-10 | P2 | Código muerto con claims: `EditorProvider` ("SOPORTE 24/7", teléfono de prueba) | `src/providers/EditorProvider.tsx:225-229` | No está montado; borrarlo exige confirmar el editor | `frontend` |
| R-11 | P2 | `origin/main` divergió: `main` local tiene 52 migraciones; `origin/main` 50 (merge "consolidar 041-051") | `git ls-tree` por ref | No es presentabilidad; hay que reconciliar antes de mergear | `infra`/dueño |
| R-12 | P2 | Documentos solapados: 4 informes `sii-spike-*`, 3 de multitenancy, `docs/infra-propuesta.md` en la raíz de `docs/` | `find docs -name '*.md'` | Consolidar/borrar documentación es decisión del dueño | `docs` |
| R-13 | P2 | Artefactos trackeados fuera de `docs/`: `scratch/` (2), `pruebas-local/` (29), `screenshots/` (14), `fixtures/` (9) | `git ls-files` | Moverlos puede romper scripts/tests | `infra` |

### Nombres parecidos (para no confundir informes)

- `docs/operacion/PRESENTABILIDAD_2026-12-01.md` — tarea `t_0e4aa70f`, **solo
  documentación**. Describe un WIP que nunca se commiteó (ya advertido en
  `docs/README.md:147` y `docs/env.md` §2.3).
- `docs/auditorias/PRESENTABILITY_2026-12-01.md` — **este** informe, presentabilidad
  del sitio completo.

No se renombró el primero: lo referencia el índice y otros informes.

---

## 7. Decisiones que necesitan al dueño

1. **CLP vs UF** para los planes (landing $19.990/$34.990/$59.990; `/vender` "1 UF";
   `price_clp` 45.220/67.830/113.050; `/upgrade` $0/$29.990/$89.990).
2. **Domicilio legal** de Austral Market SpA (bloquea publicar `/privacidad` y
   `/politica-de-cookies`).
3. **Política de despacho real** (gratis desde qué monto, plazo, radio): define R-02 y
   R-03.
4. **Qué pasa con `/vender` y `/upgrade`**: ¿se publican, se enlazan o se retiran?
5. **Buzón canónico**: ya se unificó a `.cl` en superficies públicas; falta confirmar
   que `privacidad@yahpos.cl` recibe correo.
6. **Indexación**: hoy el sitio es `noindex` fijo. El día del lanzamiento hay que
   decidir `robots.ts`/`sitemap` y quitar el noindex en un commit explícito.

---

## 8. Reproducir

```bash
cd <worktree de la tarjeta>
node <scratch>/link_nm.mjs node_modules "<repo principal>/node_modules"   # junction de dependencias
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint "src/**/*.{ts,tsx}"
./node_modules/.bin/jest --ci --forceExit
env <dummies de .github/workflows/ci.yml> ./node_modules/.bin/next build --webpack

# Noindex + banner en HTML
env <dummies + BLUMI_SANDBOX_URL + UPSTASH_*> ./node_modules/.bin/next start -p 3131
curl -s -H "Host: ci-stub.yahpos.internal" http://localhost:3131/ | grep -o '<meta name="robots"[^>]*>'

# Índice de docs
for f in $(find docs -name '*.md'); do grep -qF $(basename "$f") docs/README.md || echo "MISSING $f"; done
```

> El `Host` es obligatorio: el proxy redirige a `NEXT_PUBLIC_ROOT_ORIGIN`, que quedó
> inlineado en el build con el dummy de CI.

---

## 9. Lo que **no** se tocó

- `supabase/**` (migraciones, rollbacks, verify), `.github/**`, `next.config.ts`,
  `vercel.json`, `scripts/**`.
- `src/proxy.ts` (multi-tenancy), `src/lib/env.ts`, `src/lib/constants.ts`.
- `AGENTS.md`, `BITACORA.md`, `TASK_HANDOFF.md`, `REGISTRO_BUGS.md`, `reportes/**`.
- El texto del socio y los informes históricos de auditoría.
