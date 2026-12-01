# Fase 5 — Hardcodes y datos de negocio

- **Tarjeta:** `t_0f177a00` (board `yahpos`, perfil `frontend`)
- **Rama:** `frontend/t_0f177a00`
- **Base:** `main` @ `4ed770a` (el mismo commit con el que cerró Fase 4, `t_7501fd0f`)
- **Worktree:** `.../kanban/boards/yahpos/workspaces/t_0f177a00/repo`
- **Fecha:** 2026-12-01
- **Insumo principal:** `docs/auditorias/HARDCODES_2026-12-01.md` (`t_fbab34c3`, perfil `qa`), hallazgos A-01…A-07, C-02 y M-02
- **Alcance del encargo:** WhatsApp/teléfonos/correos/direcciones a env o DB de tienda · precios de planes a configuración única · quitar los 3 clientes falsos con RUT · marca "AustralMarket" en el recibo POS · correos personales en developer a env · barrido de `569XXXXXXXX`, `tu_numero`, `supermercadosf.cl` y `localhost` en superficies públicas
- **Instrucción del operador recibida durante la ejecución:** todos los correos `@yahpos.com` de superficies públicas y `docs/legal` pasan a `@yahpos.cl`; no tocar informes históricos de auditoría.

---

## 1. Resumen ejecutivo

| Ítem del encargo | Estado en esta fase | Evidencia |
|---|---|---|
| WhatsApp/teléfonos/correos/direcciones → env o DB | **Ya resuelto antes** (`t_03445b90`, integrado a `main` como `e72edd0`) + **correos de plataforma corregidos a `.cl`** | §3.1 y §3.2 |
| Precios de planes hardcodeados → configuración única | **Resuelto**: `src/lib/plans.ts` es la única fuente | §3.3 |
| 3 clientes falsos con RUT en admin → quitar o marcar demo | **Resuelto**: se eliminaron (no se marcaron demo) | §3.4 |
| Marca "AustralMarket" en recibo POS → nombre de tienda real | **Resuelto** en los 2 recibos + preview + listado de pedidos | §3.5 |
| Emails personales en developer → env | **Resuelto por Fase 1**, no duplicado acá | §3.6 |
| Barrido de `569XXXXXXXX`, `tu_numero`, `supermercadosf.cl`, `localhost` en superficies públicas | **Verificado limpio** | §3.1 |
| Correos `@yahpos.com` → `@yahpos.cl` (instrucción del operador) | **Resuelto**: 35 ocurrencias en 7 archivos | §3.2 |

**Números:** 17 archivos — 15 modificados + `src/lib/plans.ts` (nuevo, 102 líneas) + este informe. En código: `+180 / −79` sobre `main`, sin tocar zonas rojas. Gates: `tsc` 0 errores, `eslint` 0 errores, `jest` 51/51 suites y 415/415 tests, `next build` exit 0.

**Nada de este cambio toca** zonas rojas (`src/proxy.ts`), migraciones, `src/app/api/**`, `package.json`, lockfile, `.env.local` ni deploy.

---

## 2. Lo que ya estaba resuelto y sólo se verificó

Fase 5 llega después de `t_03445b90` (presentabilidad) y de `t_7501fd0f` (Fase 4). Varios hallazgos del informe de hardcodes **ya estaban cerrados** en `main`; volver a tocarlos habría sido trabajo duplicado o conflicto.

| Hallazgo | Estado | Verificación |
|---|---|---|
| **A-01** `wa.me/tu_numero` en `/vender` | Cerrado | `grep -rn "tu_numero" "src/app/(shop)/vender/page.tsx"` → 0 |
| **A-02** `wa.me/569XXXXXXXX` en la landing | Cerrado | `grep -rn "569XXXXXXXX" src/sections/PlatformLanding.tsx` → 0 |
| **A-03** `@supermercadosf.cl` en `/contacto` | Cerrado | `grep -rn "supermercadosf" src/` → 0 |
| **A-04** WhatsApp fijo en `/contacto` | Cerrado | la página usa `getContactLink()` de `supportContact.ts` |
| **M-02** `SUBSCRIPTION_TIERS` sin uso | Cerrado por Fase 1 | ver §3.6 |

El mecanismo que lo resolvió es `src/components/layout/supportContact.ts`: fuente única de contacto que **no inventa** canales (si `NEXT_PUBLIC_SUPPORT_WHATSAPP` no está configurado, el CTA cae a `/contacto` en vez de a un número ficticio). Esta fase lo reutiliza y no lo duplica.

---

## 3. Cambios aplicados

### 3.1 Barrido de placeholders en superficies públicas — limpio

Estado actual de los cuatro patrones que pedía el encargo, en `src/`:

| Patrón | Hits en código de producción | Lectura |
|---|---|---|
| `569XXXXXXXX` | 0 | sólo en comentarios de `supportContact.ts` (documentan el caso que el módulo evita) y en el mensaje de validación de `src/lib/env.ts:113` (documenta el **formato**) |
| `tu_numero` | 0 | sólo en el comentario de cabecera de `supportContact.ts` |
| `supermercadosf` | 0 | eliminado por `e72edd0` |
| `localhost` | 0 | los 2 hits de `src/` son comentarios de `src/components/consent/consent-cookie.ts` sobre el dominio de cookie |

No se cambió nada acá: no quedaba nada que cambiar.

### 3.2 Correos `@yahpos.com` → `@yahpos.cl` (instrucción del operador)

`.cl` es el dominio canónico de la plataforma (la sesión compartida de `*.yahpos.cl` ya lo asumía en `t_617edb66`). Se corrigieron **35 ocurrencias** en 7 archivos:

| Archivo | Ocurrencias | Qué se corrigió |
|---|---|---|
| `src/components/layout/supportContact.ts` | 2 | `PLATFORM_CONTACT_EMAIL` y `PLATFORM_PRIVACY_EMAIL` (fuente única) |
| `src/app/(shop)/privacidad/page.tsx` | 14 | tabla de contacto, §"Cómo ejercerlos", menores, §12 y footer |
| `src/app/(shop)/politica-de-cookies/page.tsx` | 8 | tabla de contacto, cierre y footer |
| `src/app/(shop)/terminos/page.tsx` | 1 | pie de página |
| `docs/legal/POLITICA_DE_PRIVACIDAD.md` | 6 | cabecera, §derechos, menores, §12 |
| `docs/legal/POLITICA_DE_COOKIES.md` | 3 | cabecera y §contacto |
| `docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md` | 1 | fila del buzón de privacidad |

**No se tocaron** los informes históricos (`docs/auditorias/HARDCODES_2026-12-01.md`, `MERGE_CLEANUP_2026-12-01.md`, `SECURITY_FIXES_2026-12-01.md`) por instrucción explícita: son registro de lo que se observó en su momento, no documentación viva.

**Test que hubo que realinear.** `src/components/__tests__/contact-config.test.tsx` definía `LEGACY = /yahpos\.cl|australmarket\.cl/i`, es decir trataba a `.cl` como el dominio obsoleto que nunca debía aparecer en el DOM. Con el cambio de dominio esa suposición quedó invertida: el test fallaba porque el fallback de contacto (ahora `contacto@yahpos.cl`) es legítimo. Se cambió la constante a `/yahpos\.com|australmarket\.com/i` y el título del caso a *"sin configuración oculta enlaces y texto con el dominio obsoleto .com"*. El resto del test (contrato de `NEXT_PUBLIC_SUPPORT_EMAIL`, ocultamiento de enlaces, `mailto:`) quedó igual.

### 3.3 Precios de planes → configuración única (A-05)

**Antes:** `src/sections/PlatformLanding.tsx` declaraba dentro del componente un array `plans` con `$19.990`, `$34.990` y `$59.990` como strings ya formateados. Cambiar un precio exigía editar JSX; si otra superficie lo repetía, había riesgo de publicar un valor y cobrar otro.

**Ahora:** `src/lib/plans.ts` (nuevo) es la única fuente:

- `PLATFORM_PLAN_IDS` (`austral` | `archipielago` | `patagonia`) coincidiendo con `subscription_tiers.slug`.
- `PLATFORM_PLANS`: `{ id, name, priceClp, description, features, highlight }`, con el precio como **CLP entero** (`19990`, `34990`, `59990`) y no como string.
- `formatPlanPrice(plan)` reutiliza `formatPrice` de `src/lib/utils.ts` (`Intl.NumberFormat('es-CL', CLP)`) → el formato también queda en un solo lugar.

`PlatformLanding` ahora hace `const plans = PLATFORM_PLANS` y renderiza `{formatPlanPrice(p)}` / `{p.description}`. **Los tres montos y todos los textos son idénticos a los publicados**: esto es una extracción, no un cambio de precio. Si el dueño cambia un precio, se edita un solo archivo.

> **Decisión pendiente (no se tocó):** `src/app/developer/DeveloperPanel.tsx` rotula el mismo plan como `ARCHIPIÉLAGO (1.5 UF + IVA / mes)` y maneja `const IVA = 1.19`. La landing publica CLP y el panel developer UF: unificar el modelo de precio es una **decisión comercial**, no un refactor, así que el valor se dejó como estaba y queda anotado en §6.

### 3.4 Clientes falsos con RUT (A-06)

**Antes:** ante un fallo de `/api/customers/list`, `src/app/admin/clientes/page.tsx` inyectaba tres personas inventadas con RUT, correo y puntos de fidelidad (`Juan Pérez` 12.345.678-9 con 1.250 pts, `María González` 15.987.654-3, `Carlos Soto` 18.111.222-0) y el banner decía *"Se muestran datos de ejemplo"*. Un operador podía buscar y atender a un cliente inexistente, y el error quedaba enmascarado.

**Ahora:** `setCustomers([])` — la respuesta ante un fallo es el error visible más el botón "Reintentar", y la tabla muestra su estado vacío real ("No se encontraron clientes"). El copy del banner pasó a *"La lista queda vacía hasta que la carga funcione"*.

**Test realineado:** `src/app/admin/__tests__/clientes-fetch.test.tsx` **afirmaba el bug** (`expect(screen.getByText('Juan Pérez')).toBeInTheDocument()` tras un fetch rechazado). Ahora verifica lo contrario: `queryByText('Juan Pérez')` ausente y el estado vacío presente, conservando las dos aserciones que sí importan (el error se reporta y "Reintentar" vuelve a llamar a la API).

Se eligió **quitar** el fallback, no marcarlo como demo: en un panel de administración real cualquier dato inventado con RUT es indistinguible de uno verdadero, y un flag `NODE_ENV !== 'production'` deja el código vivo en el árbol para que alguien lo reactive.

### 3.5 Marca "AustralMarket" en recibos y panel (A-07)

El producto es multi-tenant (`stores.name`). La marca de un tenant específico no puede aparecer en la UI de los demás. Se corrigieron **todas** las ocurrencias que quedaban en `src/` (el barrido final deja 1 sola mención y es un comentario que documenta el cambio):

| Archivo | Antes | Ahora |
|---|---|---|
| `src/components/pos/MovementReceiptModal.tsx` (**recibo de caja que se imprime**) | `AustralMarket POS` | `{config.store_name} POS` |
| `src/components/pos/PosReceiptModal.tsx` (**recibo de venta**) | `CLUB PUNTOS AUSTRAL` | `CLUB DE PUNTOS` |
| `src/app/admin/pedidos/page.tsx` | `'Local AustralMarket'` | `` `Retiro en ${config.store_name}` `` |
| `src/app/admin/configuracion/page.tsx` (preview de recibo) | `store.name \|\| 'AustralMarket'` | `store.name \|\| 'YAHPOS!'` |
| `src/app/admin/configuracion/page.tsx` (preview de recibo) | `'Calle Principal 123'`, `'Castro, Chiloé'`, `RUT: 76.123.456-7` | `'Sin dirección configurada'`, `'Sin comuna configurada'`, `RUT: Sin RUT configurado` |
| `src/app/admin/configuracion/page.tsx` (placeholders) | `AustralMarket`, `contacto@austral.cl` | `Ej: Mi Almacén`, `contacto@mitienda.cl` |

El nombre sale de `useSaaS().config.store_name`, que `SaaSProvider` construye desde `stores.name` (header `x-store-name` en el layout raíz más suscripción realtime). El fallback `'YAHPOS!'` es el mismo que ya usaban `src/app/layout.tsx:72` y `SaaSProvider:116/103`: no es un valor nuevo, es el default de plataforma que ya existía. Ningún componente recibe una prop nueva ni hubo que tocar `src/app/(pos)/pos/page.tsx` (archivo bloqueado).

Detalle de por qué el preview de `configuracion` también se corrigió: no es un placeholder de formulario sino **datos que se renderizan** en la vista previa del recibo. Mostrar una dirección y un RUT chilenos inventados como si fueran del comercio es el mismo patrón que A-06, con el agravante de que se ve en un documento tributario simulado.

### 3.6 Correos personales en developer → env (C-02): ya resuelto por Fase 1

`src/lib/constants.ts` en `main` todavía contiene:

```ts
export const DEVELOPER_EMAILS = ['al3alts@gmail.com', 'rodrigoa.nunez1@gmail.com', 'soporte@yahpos.com']
```

**No se tocó a propósito.** Fase 1 (`t_9cc7971d` → integración `t_5e9b371b`, commit **`b0560a9`** en la rama `backend/t_5e9b371b`, base `4ed770a`) ya reescribió ese bloque: `DEVELOPER_EMAILS` pasa a leerse de `process.env.DEVELOPER_EMAILS`, fail-closed (lista vacía si no hay variable), server-only, nunca `NEXT_PUBLIC_`, y con el contrato declarado en `src/lib/env.ts` y `scripts/lib/env-schema.mjs`. Ese commit también borra el literal `soporte@yahpos.com`.

La tarjeta `t_5e9b371b` está **cerrada**, pero su rama **no está mergeada**: `main` sigue en `4ed770a` y `git show main:src/lib/constants.ts` todavía devuelve los dos Gmail. (Durante esta fase la rama se reescribió: el commit `5c35afa` que se vio al empezar quedó sin referencia y el tip pasó a `b0560a9`; el contenido del fix es el mismo.)

Duplicar ese cambio acá produciría un conflicto en `src/lib/constants.ts` y en `src/lib/env.ts` —los dos archivos que `t_5e9b371b` está mergeando— sin aportar nada: la lista de correos personales desaparece igual. Queda como **dependencia de integración**: Fase 5 no debe mergearse a `main` antes que Fase 1, o el `constants.ts` de `main` seguirá mostrando los Gmail.

### 3.7 Contrato de variables de contacto

| Variable | Estado | Dónde |
|---|---|---|
| `NEXT_PUBLIC_SUPPORT_EMAIL` | **Ya en `.cl`**: `example: 'soporte@yahpos.cl'` | `src/lib/env.ts:187`; `docs/env.md:65` y `:152` |
| `NEXT_PUBLIC_PRIVACY_EMAIL` | **No existe en el contrato** | ver §6 |

`NEXT_PUBLIC_SUPPORT_EMAIL` se validaba con `isEmail` y su ejemplo ya era `.cl`, así que no requería cambio. El buzón de privacidad **no** tiene variable de entorno: hoy vive como constante en `supportContact.ts` (`PLATFORM_PRIVACY_EMAIL`) y su valor ya es `.cl`. Crear `NEXT_PUBLIC_PRIVACY_EMAIL` implica tocar `ENV_SPEC` (`src/lib/env.ts` + `scripts/lib/env-schema.mjs`, con test de paridad): es contrato de entorno, no UI, y ese archivo lo está mergeando Fase 1. Se deja documentado como decisión (§6) en vez de inventar la variable.

---

## 4. Archivos tocados

```
 docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md |  2 +-
 docs/legal/POLITICA_DE_COOKIES.md                 |  6 ++--
 docs/legal/POLITICA_DE_PRIVACIDAD.md              | 12 ++++----
 src/app/(shop)/politica-de-cookies/page.tsx       | 16 +++++-----
 src/app/(shop)/privacidad/page.tsx                | 28 ++++++++---------
 src/app/(shop)/terminos/page.tsx                  |  2 +-
 src/app/admin/__tests__/clientes-fetch.test.tsx   |  4 ++-
 src/app/admin/clientes/page.tsx                   | 12 ++++----
 src/app/admin/configuracion/page.tsx              |  8 +++---
 src/app/admin/pedidos/page.tsx                    |  6 +++-
 src/components/__tests__/contact-config.test.tsx  |  6 +++-
 src/components/layout/supportContact.ts           |  4 +--
 src/components/pos/MovementReceiptModal.tsx       |  6 +++-
 src/components/pos/PosReceiptModal.tsx            |  2 +-
 src/sections/PlatformLanding.tsx                  | 37 +++++++----------------
 15 files changed, 78 insertions(+), 79 deletions(-)
 + src/lib/plans.ts (nuevo, 102 líneas)
```

**Nota sobre el alcance del rol.** El perfil `frontend` tiene permitido `src/components/**`, `src/app/(shop|auth|cart)/**`, `globals.css` y `src/lib/{color,contrast,hooks}`. Esta tarjeta enumera explícitamente superficies fuera de esa lista (`src/app/admin/clientes`, `src/app/admin/configuracion`, `src/app/admin/pedidos`, `src/sections/PlatformLanding`, `docs/legal`) y los precios de planes no tienen otro hogar natural que `src/lib/plans.ts`; el informe de QA además propone ese path. Se asumió el encargo por ser más específico que la lista genérica y se deja constancia acá. Ningún archivo prohibido (`.env.local`, `src/proxy.ts`, `src/app/api/**`, `src/lib/sii/**`, migraciones, `package.json`, lockfile, `(pos)/pos/page.tsx`, `posStore.ts`) fue modificado.

---

## 5. Gates ejecutados (salida real)

| Gate | Comando | Resultado |
|---|---|---|
| Type check | `npx tsc --noEmit` | **exit 0**, sin salida |
| Lint | `npx eslint "src/**/*.{ts,tsx}"` | **exit 0** (sólo el warning preexistente `ESLintIgnoreWarning: The ".eslintignore" file is no longer supported`) |
| Tests | `npx jest` | **exit 0** — `Test Suites: 51 passed, 51 total` / `Tests: 415 passed, 415 total` |
| Build | `npm run build` (`next build --webpack`) | **BUILD_EXIT=0**, `.next/BUILD_ID` = `bh-7nkRUnWELLRFORBYEq` |
| `design:check` | no aplica | no se tocó `globals.css` ni tokens |

Detalles del entorno de build, para que se pueda reproducir:

- Env dummy tomadas de `.github/workflows/ci.yml` (no se creó ni modificó ningún `.env*`):
  `NEXT_PUBLIC_SUPABASE_URL=https://ci-stub.supabase.co`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY=ci_stub_anon_key_…`,
  `NEXT_PUBLIC_ROOT_ORIGIN=https://ci-stub.yahpos.internal`.
- `next build` regeneró `public/sw.js` y el `workbox-*.js` (comportamiento conocido del build con PWA). Se restauraron los trackeados con `git checkout -- public/sw.js public/workbox-1a01e641.js` y se borró el `workbox-f90b808d.js` nuevo; el `git status` final no muestra artefactos.
- El lint se corrió con el glob de `src/` y no con `npm run lint`, porque en este repo el `eslint` sin argumentos recorre `.worktrees/**`, `coverage/**` y `supabase/verify/**` de otros workers (verificado en fases anteriores).

---

## 6. Decisiones que quedan para el dueño

| # | Tema | Por qué no se resolvió acá | Qué se necesita |
|---|---|---|---|
| D-1 | **Modelo de precio: CLP vs UF** | La landing publica `$19.990 / $34.990 / $59.990` (CLP) y `DeveloperPanel.tsx:863` rotula `ARCHIPIÉLAGO (1.5 UF + IVA / mes)` con `const IVA = 1.19` en `:284`. Son dos unidades distintas para el mismo plan: unificar cambia lo que se cobra, no cómo se muestra. | Definir la unidad oficial. Cuando esté, `src/lib/plans.ts` ya es el punto único para CLP y el panel developer debería importar de ahí. |
| D-2 | **`NEXT_PUBLIC_PRIVACY_EMAIL`** | No existe en `ENV_SPEC`; el buzón de privacidad es la constante `PLATFORM_PRIVACY_EMAIL` (ya `.cl`). Crear la variable exige tocar `src/lib/env.ts` y `scripts/lib/env-schema.mjs` (con su test de paridad), archivos que Fase 1 está mergeando. | Decidir si el buzón de privacidad debe ser configurable por entorno. Si sí, agregar la variable en `ENV_SPEC` y consumirla desde `supportContact.ts`. |
| D-3 | **"Puntos Austral" como nombre del programa de fidelidad** | Sigue hardcodeado en `src/app/(shop)/perfil/page.tsx:191,379` y `src/components/layout/UserDropdown.tsx:95`. No lo toqué porque no está claro si "Puntos Austral" es el nombre del programa **de plataforma** o la marca de un tenant; `stores.config` no tiene hoy un campo de nombre de programa. | Definir si el nombre es de plataforma (entonces es branding legítimo y se documenta) o por tienda (entonces necesita campo en `settings` + migración, que es de Infra). |
| D-4 | **Datos ficticios restantes en el preview de recibo** | Ya se quitaron marca, dirección, comuna y RUT inventados (§3.5). Queda `N° 000123` y el monto de ejemplo del preview, que son parte del diseño de una vista previa y no identifican a nadie. | Sólo si se quiere que el preview use el último documento real en vez de un número fijo. |

---

## 7. Dependencias y trabajo de otras tarjetas

| Tema | Tarjeta / rama | Estado |
|---|---|---|
| C-02 `DEVELOPER_EMAILS` a env (y borrado del literal `soporte@yahpos.com`) | `t_9cc7971d` → integración `t_5e9b371b` (`backend/t_5e9b371b`, commit `b0560a9`, base `4ed770a`) | **tarjeta cerrada, rama sin mergear** (`main` sigue en `4ed770a`); Fase 5 no lo duplica (§3.6) |
| C-01 denylist de secretos de ejemplo | misma rama `backend/t_5e9b371b` | fuera del alcance de UI |
| `Puntos Austral` y nombre del programa | ver D-3 | sin tarjeta; requiere decisión |
| Políticas `/privacidad` y `/politica-de-cookies` (coherencia plataforma vs tienda) | Fase 6 `t_9242edd7` (hija de esta tarjeta) | hereda los correos ya en `.cl` |

**Orden de integración sugerido:** Fase 1 (`t_5e9b371b`) → Fase 5 (esta rama) → Fase 6. Si Fase 5 se mergea antes que Fase 1, `src/lib/constants.ts` conservará los dos Gmail personales hasta que entre Fase 1; no hay conflicto de contenido entre ambas porque esta fase no tocó ese archivo.

---

## 8. Reproducción

```bash
cd "C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_0f177a00/repo"

# 1) Ya no queda ningún correo @yahpos.com en superficies públicas ni docs/legal
grep -rn "@yahpos\.com" src/ docs/legal/
#    → 0 en docs/legal
#    → src/ sólo: src/lib/constants.ts (lo borra Fase 1) y un comentario del test de contacto

# 2) Placeholders fuera de superficies públicas
grep -rn "569XXXXXXXX\|tu_numero\|supermercadosf" src/ --include=*.ts --include=*.tsx
#    → sólo comentarios de supportContact.ts y el mensaje de formato de src/lib/env.ts:113

# 3) La marca de otro tenant ya no se renderiza (el único hit es un comentario)
grep -rn "AustralMarket" src/ | grep -v __tests__
#    → src/components/pos/MovementReceiptModal.tsx:19 (comentario)

# 4) Los precios de plan viven en un solo archivo
grep -rn "19\.990\|34\.990\|59\.990" src/
#    → sólo src/lib/plans.ts (comentarios) y su formateador

# 5) Los clientes de ejemplo ya no existen
grep -rn "12\.345\.678-9" src/app/admin/
#    → sólo placeholders de formulario ("Ej: Juan Pérez", formato de RUT)

# Gates
npx tsc --noEmit
npx eslint "src/**/*.{ts,tsx}"
npx jest
env NEXT_PUBLIC_SUPABASE_URL=https://ci-stub.supabase.co \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=ci_stub_anon_key_0000000000000000000000000000 \
    NEXT_PUBLIC_ROOT_ORIGIN=https://ci-stub.yahpos.internal \
    npm run build
git checkout -- public/sw.js public/workbox-1a01e641.js   # artefactos del build PWA
```

---

## 9. Límites de este informe

- **No verificado en navegador.** No se levantó la app: los cambios de esta fase son de texto, origen de datos y un import; el recibo y el preview se validaron por tipos, tests y lectura del diff, no por captura. La verificación visual corresponde a Fase 7 (`t_2ea590d3`).
- **No verificado contra la DB viva.** `config.store_name` se asume poblado desde `stores.name`; no se consultó Supabase. Si una tienda no tiene `name`, el recibo mostrará `YAHPOS!` (el default de plataforma que ya usa el layout), no un nombre inventado.
- **`NEXT_PUBLIC_PRIVACY_EMAIL` no existe hoy**: lo de §3.7 es una verificación de ausencia, no de valor.
- **No se auditó la historia de git** ni se buscaron correos `.com` en commits viejos; el barrido es sobre el árbol de `4ed770a` + estos cambios.
- **El build se corrió con envs dummy** de CI, no contra la Supabase real. El cambio es de UI/config y no altera el contrato de datos, así que el build dummy es representativo.
- **No se ejecutó `npm run design:check`**: no se tocaron tokens ni `globals.css`.
