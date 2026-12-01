# Auditoría de hardcodes, secretos y parches rápidos — YAHPOS!

- **Tarea:** `t_fbab34c3` (board `yahpos`, perfil `qa`)
- **Repo:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next`
- **Rama:** `backend/t_c409b21f` (árbol compartido, sucio)
- **Ventana de auditoría:** 2026-12-01 06:38–06:55 (UTC-03)
- **Snapshot móvil:** `HEAD` pasó de `e47125f` → `3bc5585` → `c96ea1c` → `446675f` → `2a6c09a` durante la sesión, por trabajo concurrente de otros workers; `git status` pasó de 129 a ~150 entradas y 64 archivos de `src/` quedaron modificados por terceros. Las coordenadas `archivo:línea` de este informe se verificaron una por una contra el árbol en esa ventana (se indica el ancla de texto en cada hallazgo para sobrevivir al drift).
- **Modo:** READ-ONLY sobre código. No se modificó código de producción, migraciones, CI ni zonas rojas. No se leyó `.env.local`. No se ejecutó SQL de escritura ni deploy. (Único efecto colateral: ver §11.)
- **Cobertura:** 773 archivos (571 trackeados / 202 sin trackear) en `src/`, `scripts/`, `supabase/`, `docs/`, `tests/`, `.github/`, config raíz. Excluidos `node_modules`, `.next`, `coverage`, `.worktrees`, `public/data`, `certs/`, `playwright-report`, `test-results`, `scratch`, `graphify-out`.

## Regla de severidad usada

| Nivel | Criterio |
|---|---|
| **CRÍTICO** | Compromete un secreto o la integridad/confidencialidad de datos de producción, o es un bloqueante de release con impacto legal/seguridad. |
| **ALTO** | Se ve en producción, afecta dinero/leads/operación, o filtra datos de otro tenant/PII. |
| **MEDIO** | Deuda que produce drift o fallos silenciosos; requiere refactor antes de escalar. |
| **BAJO** | Higiene, ruido o documentación. |

---

## 1. Resumen ejecutivo

| Severidad | Hallazgos |
|---|---|
| CRÍTICO | 2 |
| ALTO | 9 |
| MEDIO | 12 |
| BAJO | 12 |
| **Total** | **35** |

**Los 6 que hay que arreglar antes de cualquier release:**

1. **C-01** — `SII_ENCRYPTION_KEY` con el valor del `.env.example`/CI (`0123456789abcdef0123456789abcdef`) **pasa la validación de producción** (probado ejecutando `validateEnv`). Un deploy que copie el ejemplo cifra los certificados y CAF del SII con una clave pública.
2. **C-02** — `DEVELOPER_EMAILS` (2 Gmail personales) está **versionado y se usa como autorización** del panel developer (proxy, post-login, server actions y store client).
3. **A-01/A-02** — CTAs de WhatsApp muertos (`wa.me/tu_numero`, `wa.me/569XXXXXXXX`) en la landing comercial y en la landing de plataforma.
4. **A-03** — La página `/contacto` que ve **cada tenant** muestra los correos de otro cliente (`@supermercadosf.cl`).
5. **A-06** — El panel de clientes **fabrica 3 clientes falsos con RUT** cuando la API falla.
6. **A-07** — La marca "AustralMarket" está hardcodeada en superficies multi-tenant, incluido el **recibo impreso** (`MovementReceiptModal`).

**Verificado limpio (no hay que tocarlo):** 0 `@ts-ignore`/`@ts-expect-error`, 0 `any` en `src/` (con `strict: true`), 0 JWT/PAT/`sb_secret_` en archivos versionados, `certs/` y `.env*` correctamente ignorados, 0 `localhost`/`:3000` en código de producción, 0 fallback de tenant hardcodeado, 0 `FIXME`/`HACK`.

---

## 2. Índice de hallazgos

| ID | Sev. | Título | Ubicación principal |
|---|---|---|---|
| C-01 | CRÍTICO | Clave AES de ejemplo del SII aceptada como real en producción | `.env.example:167`, `.github/workflows/ci.yml:46` |
| C-02 | CRÍTICO | Emails personales hardcodeados como autorización del panel developer | `src/lib/constants.ts:1-5` |
| A-01 | ALTO | WhatsApp placeholder `tu_numero` en la landing de ventas | `src/app/(shop)/vender/page.tsx:24,94` |
| A-02 | ALTO | WhatsApp placeholder `569XXXXXXXX` en la landing de plataforma | `src/sections/PlatformLanding.tsx:384` |
| A-03 | ALTO | Correos de otro cliente hardcodeados en `/contacto` (todos los tenants) | `src/app/(shop)/contacto/page.tsx:96,97` |
| A-04 | ALTO | WhatsApp fijo ignora `NEXT_PUBLIC_SUPPORT_WHATSAPP` | `src/app/(shop)/contacto/page.tsx:124` |
| A-05 | ALTO | Precios de planes hardcodeados en la landing pública | `src/sections/PlatformLanding.tsx:166,173,180` |
| A-06 | ALTO | Clientes falsos con RUT fabricados ante error de API | `src/app/admin/clientes/page.tsx:45-47` |
| A-07 | ALTO | Marca "AustralMarket" hardcodeada en UI multi-tenant y recibo | `src/components/pos/MovementReceiptModal.tsx:92` (6 archivos) |
| A-08 | ALTO | Script que crea usuarios en la BD viva con password fija | `test_order.mjs` (sin trackear; borrado durante la auditoría) |
| A-09 | ALTO | PAT expuesto sin revocar (D-005 sigue vigente) | `docs/operacion/REGISTRO_BUGS.md:142` |
| M-01 | MEDIO | IVA 19 duplicado en 19 módulos; 3 calculan dinero con el literal | `customer-display:323`, `DocumentTabs:115`, `ManualEmissionTabs:90` |
| M-02 | MEDIO | Tiers de suscripción como string literal; `SUBSCRIPTION_TIERS` sin usar | `src/lib/constants.ts:7` |
| M-03 | MEDIO | `console.log` en 14 archivos de producción sin `removeConsole` | `src/**` (23 llamadas) |
| M-04 | MEDIO | `npm run dev` usa sintaxis Windows-only (`set VAR=`) | `package.json:6` |
| M-05 | MEDIO | Scripts dependen de un repo hermano `../dte-parity` y de rutas `C:\Users\...` | `scripts/rcof-validacion.ts:22,46` (+3) |
| M-06 | MEDIO | UUIDs de tiendas reales hardcodeados en migraciones versionadas | `supabase/migrations/001…:51-69` |
| M-07 | MEDIO | Umbral de despacho y cupón hardcodeados en el storefront | `src/app/(shop)/page.tsx:169,588` |
| M-08 | MEDIO | Scripts de verificación sin trackear con IDs de tienda reales y escrituras vivas | `supabase/verify/**` |
| M-09 | MEDIO | `/api/verify-dns` sin auth hace DNS arbitrario | `src/app/api/verify-dns/route.ts:6` |
| M-10 | MEDIO | Script versionado que no puede correr: `puppeteer` no es dependencia | `scripts/take_screenshots.js:1` |
| M-11 | MEDIO | Descuento del carrito: TODO + log, sin implementación | `src/stores/cartStore.ts:125-126` |
| M-12 | MEDIO | 181 MB de catálogo scrapeado y CDNs de competidores allowlisteados | `next.config.ts:61-68`, `public/data/**` |
| B-01 | BAJO | Passwords de fixtures PFX en claro (sintéticos) | `scripts/rcof-validacion.ts:51` (+2) |
| B-02 | BAJO | Pepper de desarrollo en `consent.ts` (bien gateado) | `src/lib/consent.ts:41` |
| B-03 | BAJO | `MOCK_TOKEN_TEST` y `console.log` con emoji en modo test SII | `src/lib/sii/engine.ts:673` |
| B-04 | BAJO | Endpoints de prueba en producción (auth+rol OK) | `src/app/api/blumi/test/route.ts:1` (+2) |
| B-05 | BAJO | Basura versionada y sin versionar en la raíz | `eslint_output.txt`, `test-supabase.mjs`, … |
| B-06 | BAJO | Rutas `C:\Users\...` en 12+ documentos (hotspot `session-ses_2182.md`) | `docs/archivo/session-ses_2182.md`, `BITACORA.md`, … |
| B-07 | BAJO | `.claude/launch.json` versionado con `master.localhost:3000` | `.claude/launch.json:9` |
| B-08 | BAJO | `SUBSCRIPTION_TIERS` sin uso | `src/lib/constants.ts:7-11` |
| B-09 | BAJO | URLs del SII duplicadas en dos módulos | `src/lib/sii/env-config.ts:21-22` |
| B-10 | BAJO | 16 `eslint-disable react-hooks` | `src/**` |
| B-11 | BAJO | `NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000` en `.env.example` | `.env.example:93` |
| B-12 | BAJO | Rutas absolutas del autor en `.eslintignore` y en `leer-pdfs.js` | `.eslintignore:20`, `scripts/leer-pdfs.js:14-15` |

---

## 3. CRÍTICO

### C-01 — La clave AES de ejemplo del SII pasa la validación de producción

- **Severidad:** CRÍTICO
- **Ubicación:** `.env.example:167` → `SII_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef`; mismo valor en `.github/workflows/ci.yml:46`; spec en `src/lib/env.ts:211-218`.
- **Qué pasa:** `SII_ENCRYPTION_KEY` es `runtimeRequiredInProduction` con `validate: exactLength(32)`. El valor de ejemplo tiene exactamente 32 caracteres y **no** matchea `PLACEHOLDER_PATTERN` (`src/lib/env.ts:456-461`, solo detecta `your…`, `change-me…`, `xxx…`, `<…>`, `…`). Resultado: es indistinguible de una clave real.
- **Evidencia (ejecutada, no inferida):** `validateEnv({ phase:'runtime', target:'production', source: {…, SII_ENCRYPTION_KEY:'0123456789abcdef0123456789abcdef'} })` devuelve **0 issues** para `SII_ENCRYPTION_KEY`. Control con el mismo mecanismo:
  - `change-me-32-char-aes-key-123456` → `"sigue con el valor de ejemplo de .env.example (obligatoria en production)"`.
  - ausente → `"faltante (obligatoria en production)"`.
  - `SECURITY_SALT=change-me-to-a-long-random-salt` → detectado como placeholder (el mecanismo sí funciona para las demás).
- **Por qué importa:** esa clave cifra certificados `.pfx` y CAF del SII (`src/lib/crypto`, `sii_config.*_encrypted`). Un deploy que copie `.env.example` (o que reuse el bloque de CI) arranca **sin error** con una clave AES-256 impresa en el repositorio: cualquiera con acceso al repo puede descifrar los certificados tributarios del emisor.
- **Fix propuesto:**
  1. `.env.example:167` → un valor que el gate rechace, p. ej. `SII_ENCRYPTION_KEY=change-me-32-char-aes-key-123456` (verificado: dispara el error correcto).
  2. `.github/workflows/ci.yml:46` → `SII_ENCRYPTION_KEY: "ci-stub-sii-key-0000000000000000"` (dummy explícito; en CI el target `test` no valida, y en `build` la variable no es obligatoria).
  3. Endurecer `env.ts`: denylist explícita (`/^(0{32}|0123456789abcdef0123456789abcdef|f{32})$/`) además de `looksLikePlaceholder`, y replicarla en `scripts/lib/env-schema.mjs` (hay test de paridad `scripts/lib/__tests__/env-parity.test.mjs`).
- **Riesgo del cambio:** bajo. No toca runtime; sí obliga a actualizar `docs/env.md` (tabla espejo).

### C-02 — Emails personales hardcodeados como autorización del panel developer

- **Severidad:** CRÍTICO
- **Ubicación:** `src/lib/constants.ts:1-5` (`al3alts@gmail.com`, `rodrigoa.nunez1@gmail.com`, `soporte@yahpos.com`), **versionado en HEAD** (`git show HEAD:src/lib/constants.ts`).
  Usado como control de acceso en:
  - `src/proxy.ts:263` — `isDeveloper = DEVELOPER_EMAILS.includes(user.email…)` (middleware, **zona roja**).
  - `src/lib/auth/post-login.ts:87` — mismo chequeo en el flujo de login (el uso previo en `api/auth/callback/route.ts` desapareció durante la ventana de auditoría).
  - `src/app/developer/actions/stores.ts:99,103` — server action que lista/busca perfiles por esos emails.
  - `src/stores/authStore.ts:99,228` — flag de UI en el cliente.
- **Qué pasa:** la lista de quién es "developer" (acceso al panel de plataforma: alta de tiendas, finanzas, migraciones) vive en el código fuente, incluye **dos Gmail personales** y se envía al bundle del cliente (vía `authStore`).
- **Por qué importa:**
  1. **PII**: dos correos personales del dueño/equipo quedan en cada JS bundle y en el repo público/privado.
  2. **Operación**: agregar o revocar un developer exige PR + deploy (no hay revocación inmediata).
  3. **Seguridad**: si uno de esos buzones personales se compromete, el atacante obtiene el rol de plataforma; y la autorización no queda auditada en BD.
  - **No es un bypass hoy**: el gate es server-side (proxy + server action). Pero es un control de acceso inmutable por diseño.
- **Fix propuesto:** tabla `platform_admins (user_id uuid PK, granted_by, granted_at, revoked_at)` o, como paso intermedio, `DEVELOPER_EMAILS` en variable de entorno **server-only** (nunca `NEXT_PUBLIC_`). `src/stores/authStore.ts` debe consumir un flag que devuelva el servidor (`/api/auth/post-login`), no la lista. **No tocar `src/proxy.ts` sin coordinación: es zona roja y tiene WIP de otro worker.**

---

## 4. ALTO

### A-01 — WhatsApp placeholder `tu_numero` en la landing de ventas

- **Ubicación:** `src/app/(shop)/vender/page.tsx:24` y `:94` → `href="https://wa.me/tu_numero"`.
- **Por qué importa:** `/vender` es pública (`src/proxy.ts:93` la trata como ruta POS/comercial) y es la landing "Lleva tu negocio al siguiente nivel". Los dos CTA principales ("Hablar con un Asesor") abren un chat inválido: se pierden leads y queda como página sin terminar.
- **Fix:** reutilizar el patrón que ya existe en `src/components/layout/WhatsAppButton.tsx:6`: ``const wa = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '56912345678'`` y ``href={`https://wa.me/${wa}`}``.

### A-02 — WhatsApp placeholder `569XXXXXXXX` en la landing de plataforma

- **Ubicación:** `src/sections/PlatformLanding.tsx:384` → `href="https://wa.me/569XXXXXXXX"`.
- **Por qué importa:** `PlatformLanding` es lo que se renderiza en la raíz cuando no hay tienda (`src/app/(shop)/page.tsx:807`, `tier === 'platform_landing'`), es decir **la portada pública del SaaS**. El CTA "Hablemos" no funciona.
- **Fix:** mismo helper que A-01. `NEXT_PUBLIC_SUPPORT_WHATSAPP` ya existe en el contrato (`src/lib/env.ts:191-197`) y ya tiene default en `WhatsAppButton`.

### A-03 — Correos de otro cliente en `/contacto`, que ven todos los tenants

- **Ubicación:** `src/app/(shop)/contacto/page.tsx:96` (`contacto@supermercadosf.cl`) y `:97` (`ventas@supermercadosf.cl`).
- **Por qué importa:** `(shop)` es el storefront multi-tenant: cualquier tienda que abra `/contacto` muestra los correos de **Supermercados F** (otro cliente). Es fuga de marca/datos entre tenants y un correo de contacto incorrecto para todos los demás.
- **Fix:** leer `store.email` / `settings.contact_email` (ya existe en `admin/configuracion:835` como `store.email`) y caer a `NEXT_PUBLIC_SUPPORT_EMAIL` (`src/lib/env.ts:181`), nunca a un literal.

### A-04 — WhatsApp fijo que ignora la variable de entorno

- **Ubicación:** `src/app/(shop)/contacto/page.tsx:124` → `href="https://wa.me/56912345678"`.
- **Por qué importa:** contradice a `WhatsAppButton` (que sí lee `NEXT_PUBLIC_SUPPORT_WHATSAPP`). Cambiar el número de soporte deja `/contacto` apuntando al viejo, y muestra el número "de ejemplo" en producción si no se configuró.
- **Fix:** idéntico a A-01.

### A-05 — Precios de planes hardcodeados en la landing pública

- **Ubicación:** `src/sections/PlatformLanding.tsx:166` (`$19.990`), `:173` (`$34.990`), `:180` (`$59.990`), con nombres `Plan Austral / Archipiélago / Patagonia`.
- **Por qué importa:** son valores de negocio (pricing) embebidos en JSX. Cambiar precios exige deploy; no hay fuente única con la BD (`stores.tier`, `src/lib/subscriptions.ts`) ni con el panel developer, que **también** hardcodea la tarifa (`src/app/developer/DeveloperPanel.tsx:863` → `ARCHIPIÉLAGO (1.5 UF + IVA / mes)`, y `:284` `const IVA = 1.19`). Riesgo directo de cobrar distinto de lo publicado.
- **Fix:** mover planes a `subscription_plans` (o `src/lib/plans.ts` con precios desde env/BD) y renderizar desde ahí. Mientras tanto, un solo módulo de precios para landing, panel developer y `actions/stores.ts:35`.

### A-06 — Clientes falsos con RUT fabricados cuando la API falla

- **Ubicación:** `src/app/admin/clientes/page.tsx:45-47`.
- **Qué pasa:**
  ```ts
  } catch (err) {
    setError(message)
    setCustomers(prev => prev.length === 0 ? [
      { id:'1', name:'Juan Pérez',    rut:'12.345.678-9', email:'juan@email.com',   loyalty_points:1250, …},
      { id:'2', name:'María González',rut:'15.987.654-3', email:'maria@email.com',  …},
      { id:'3', name:'Carlos Soto',   rut:'18.111.222-0', email:'csoto@email.com',  …},
    ] : prev)
  }
  ```
- **Por qué importa:** en un panel de administración real, un fallo de `/api/customers/list` muestra **tres clientes plausiblemente reales, con RUT y puntos de fidelidad**, como si existieran. Un operador puede buscar/atender a un cliente inexistente, y el error queda enmascarado (solo un mensaje pequeño). Es el patrón "demo data" que nunca debió llegar a producción.
- **Fix:** eliminar el fallback; dejar `customers` vacío + estado de error con reintento. Si se quiere demo, detrás de `NODE_ENV !== 'production'`.

### A-07 — Marca "AustralMarket" hardcodeada en superficies multi-tenant

- **Ubicación (todas verificadas):**
  - `src/components/pos/MovementReceiptModal.tsx:92` → `<p …>AustralMarket POS</p>` (**recibo que se imprime/exporta**).
  - `src/app/admin/pedidos/page.tsx:241` → `'Local AustralMarket'` como tipo de entrega.
  - `src/app/(auth)/completar-perfil/page.tsx:56` → `'¡Perfil completado! Bienvenido a AustralMarket.'`; `:167` → `Ir a AustralMarket`.
  - `src/app/(auth)/recuperar-contrasena/page.tsx:113` → `AustralMarket Security System v3.1`.
  - `src/app/(shop)/terminos/page.tsx:33` → `…YAHPOS! (AustralMarket)…` (texto legal de **todos** los tenants).
  - `src/app/admin/configuracion/page.tsx:159` → `store.name || 'AustralMarket'` (fallback) y `:826` placeholder.
- **Por qué importa:** el producto es multi-tenant (`stores.name`). Un recibo con la marca de otro cliente es un problema legal/comercial; los textos legales y de onboarding mencionan a un tenant específico.
- **Fix:** `settings.receipt_brand_name`/`store.name` desde el store resuelto por request (los headers `x-store-id` ya existen, `src/app/(shop)/page.tsx:801-802`). Para legales, `NEXT_PUBLIC_BRAND_NAME` o `store.name`.

### A-08 — Script que crea usuarios en la BD viva con password fija

- **Ubicación:** `test_order.mjs` (raíz, **sin trackear**; existía al inicio de la auditoría y fue borrado del working tree por otro worker a las ~06:44; no está en HEAD).
- **Qué hacía:** `createSupabaseClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)` + `auth.admin.createUser({ email: \`test_${Date.now()}@yahpos.cl\`, password: 'TestPassword123!', email_confirm: true })` y luego `profiles.update({ role:'customer', store_id: store.id })` contra la primera tienda de la BD apuntada por `.env.local`.
- **Por qué importa:** credencial fija, escritura en la BD real, sin cleanup y sin guard de entorno. Si se corrió contra producción, quedan cuentas `test_*@yahpos.cl` con password conocida (y perfiles con `store_id` de una tienda real).
- **Estado:** **no verificado** si existen esas cuentas (no ejecuté el script ni consulté la BD).
- **Fix:** si el script se recupera, moverlo a `scripts/` con (a) guard `ALLOW_LIVE_WRITES=1` + URL no-producción, (b) password aleatoria, (c) `afterAll` que borre usuario y perfil. Y purgar las cuentas `test_*@yahpos.cl` que existan.

### A-09 — PAT expuesto sin revocar (D-005 sigue vigente)

- **Ubicación:** `docs/operacion/REGISTRO_BUGS.md:142` (D-005, S1 **DIFERIDO**) y `:150` (D-006).
- **Qué dice el registro:** "PAT `sbp_…ff0c` pendiente de revocar; rotar service keys y PFX. Token completo prohibido en este registro." `scripts/verify_040.mjs:7` lo confirma desde el otro lado: "requiere credenciales ROTADAS; no reutilizar PAT expuesto".
- **Por qué importa:** es el único **secreto real** que sigue abierto. No hay material secreto en el árbol actual (§7), pero el registro dice que el PAT no está revocado: un PAT de Supabase permite la Management API (SQL arbitrario) sobre el proyecto.
- **Estado:** **no verificado** en el dashboard (esta auditoría no consultó la Management API ni la BD).
- **Fix:** revocar el PAT en el dashboard de Supabase, rotar service keys/PFX y actualizar D-005 con fecha y evidencia. (Dueño, no agente.)

---

## 5. MEDIO

### M-01 — IVA 19 duplicado en 19 módulos; 3 calculan dinero con el literal

- **Ubicación (cálculo con `0.19`, no solo etiqueta):**
  - `src/app/(pos)/pos/customer-display/page.tsx:323` → `Math.round(data.subtotal * 0.19 / 1.19)` (pantalla cliente).
  - `src/app/admin/facturacion/components/DocumentTabs.tsx:115` → `Math.round(net * 0.19)`; `:180` `TasaIVA: 19`; `:560` etiqueta.
  - `src/components/admin/sii/ManualEmissionTabs.tsx:90`, `:142`, `:499`.
  - `src/components/pos/DailyClosureModal.tsx:160` (etiqueta).
  - Etiquetas/constantes: `src/app/(pos)/pos/page.tsx:1487`, `src/app/admin/configuracion/page.tsx:507` (default 19), `src/app/api/settings/init/route.ts:38`, `src/app/api/settings/route.ts:52` (fallback 19), `src/app/developer/DeveloperPanel.tsx:284`, `src/app/developer/actions/stores.ts:35`, `src/lib/sii/engine.ts:293,324`, `src/lib/sii/rcof.ts:26`, `src/lib/sii/templates/{factura,nota_credito,nota_debito}.ts`, `src/lib/sii/certificacion/*`, `src/lib/sii/test-cases.ts:76`.
- **Por qué importa:** existe `settings.pos_tax_rate` (lo lee `settings/route.ts:52`), pero varias pantallas lo ignoran y calculan con `0.19`. Si una tienda tiene tasa distinta (o cambia la ley), el POS y los DTE muestran montos inconsistentes. Hoy 19 % es correcto en Chile: el riesgo es drift, no un cálculo errado actual.
- **Fix:** `export const IVA_RATE = 0.19` en `src/lib/constants.ts` (o `src/lib/sii/tax.ts`) y usar `settings.pos_tax_rate` donde exista. Las plantillas SII deben recibir `TasaIVA` del payload, no default.

### M-02 — Tiers como string literal; la constante existe y no se usa

- **Ubicación:** `src/lib/constants.ts:7-11` define `SUBSCRIPTION_TIERS` → **0 usos**. En cambio hay literales en:
  `src/app/(shop)/layout.tsx:24` (`'archipielago' || 'patagonia' || 'premium'`), `src/app/(shop)/page.tsx:804,810`, `src/app/(pos)/pos/page.tsx:541,553,1140`, `src/app/admin/branding/page.tsx:46`, `src/app/api/ai/generate-description/route.ts:35`, `src/app/developer/DeveloperPanel.tsx:264-266,304,687-688,860,863,934,938`.
- **Por qué importa:** un typo (`archipielago` vs `archipiélago`) apaga una feature en silencio; `layout.tsx` ya acepta un cuarto valor `'premium'` que no está en la constante. El gating de features comerciales (AI, multi-sucursal, e-commerce) está disperso.
- **Fix:** tipo `type Tier = (typeof SUBSCRIPTION_TIERS)[keyof typeof SUBSCRIPTION_TIERS]` + helper `hasFeature(tier, 'ecommerce')`. Revisar si `'premium'` es real o deuda.

### M-03 — `console.log` en producción sin `removeConsole`

- **Ubicación:** 23 llamadas en 14 archivos de `src/` (no tests). Los más relevantes:
  `src/app/api/auth/session-sync/route.ts:16,33,57`, `src/app/api/auth/callback/route.ts` (4), `src/app/api/orders/route.ts:148,220`, `src/app/api/payments/webpay/create/route.ts:38` (logea `orden` + `monto`), `src/app/api/customers/route.ts:113`, `src/app/(pos)/pos/page.tsx:911`, `src/components/auth/SessionSync.tsx:57`, `src/components/pos/OfflineSyncManager.tsx:100`, `src/app/developer/catalog/CatalogViewer.tsx:31,38`, `src/lib/sii/auth.ts:113`, `src/lib/sii/engine.ts:511,690,701`, `src/proxy.ts:78` (**zona roja**), `src/stores/cartStore.ts:126`.
- **Por qué importa:** `next.config.ts` **no** define `compiler.removeConsole` (verificado: no aparece en el archivo), así que los logs viajan al bundle/servidor de producción. Hoy no logean PII (no hay email/password), pero sí `store_id`, `host`, `origin`, `offlineId` y montos. Ruido operativo + riesgo de que el próximo log sí incluya PII.
- **Fix:** `compiler: { removeConsole: isProd ? { exclude: ['error','warn'] } : false }` en `next.config.ts`; o un `src/lib/logger.ts` con niveles, que hoy no existe.

### M-04 — `npm run dev` usa sintaxis Windows-only

- **Ubicación:** `package.json:6` → `"dev": "set NODE_OPTIONS=--max-old-space-size=3072 --import=./scripts/dev/dns-localhost.mjs && next dev --webpack"`.
- **Por qué importa:** `set VAR=valor` es de `cmd.exe`. En bash/sh no exporta nada (set con argumentos asigna `$1..$n`), así que en Linux/macOS/CI **el preload de DNS y el límite de memoria no se aplican y el comando sigue**. Además `vercel.json` usa ese script como `devCommand`. Un dev en Linux verá `ENOTFOUND` en `<tienda>.localhost` sin saber por qué.
- **Fix:** `cross-env NODE_OPTIONS="..." next dev --webpack`, o mejor un wrapper `scripts/dev/next-dev.mjs` que setee `process.env` y haga `spawn`. Nota: `scripts/dev/dns-localhost.mjs` **no está versionado** (P0-2 del informe de `t_bf575fa1`), así que en un clone limpio el preload no existe igual.

### M-05 — Dependencia de un repo hermano y rutas absolutas del autor

- **Ubicación:**
  - `scripts/rcof-validacion.ts:46` → `const PARITY = path.join(ROOT, '..', 'dte-parity')` (XSD, PFX y `tools/ValidateXsd.java` viven fuera del repo).
  - `scripts/ted-firma-real.ts:18` → `path.join(ROOT,'..','dte-parity','fixtures','caf39.xml')`.
  - `scripts/validacion-emision-real.ts:195,207` → `../dte-parity/schemas/…` + `execSync('java -cp …')`.
  - Comentarios de uso con ruta absoluta del autor: `scripts/rcof-validacion.ts:22`, `scripts/validacion-local.ts:19` → `cd C:\Users\Blaz Baez\Desktop\E-commerce Project\austral-market-next`.
- **Por qué importa:** ninguno de esos scripts corre desde un clone limpio ni en CI (falta el repo hermano, falta Java, y la ruta del comentario no existe en otra máquina). Son gates de calidad DTE que **no están en el pipeline**.
- **Fix:** variable `DTE_PARITY_DIR` (con default `../dte-parity`) y fallar con mensaje claro; versionar los XSD/fixtures mínimos bajo `fixtures/dte-parity/`; reemplazar la ruta absoluta del comentario por `cd <repo>`.

### M-06 — UUIDs de tiendas reales en migraciones versionadas

- **Ubicación:** `supabase/migrations/001_fix_multitenancy_rls.sql:51-69` (19 sentencias `UPDATE … WHERE store_id IS NULL` con `c828f16e-4572-4700-97e6-66b6180d6a9d`), `supabase/migrations/033_update_sii_config_emisor.sql:32`, `supabase/migrations/038_multi_tenant_hardening.sql:189` (`45be9c55-…`), y `scripts/smoke_test_isolation.sql:30,37,41,55,63,76,83`.
- **Por qué importa:** los IDs de las dos tiendas reales quedan en el repo (y el smoke test los usa para verificar aislamiento). No es un secreto, pero es identificador de producción acoplado al esquema: en un entorno nuevo (staging/local) esas migraciones escriben en una tienda que puede no existir.
- **Fix:** **no tocar migraciones aplicadas** (zona roja). Para futuras: resolver la tienda por `subdomain = 'master'` en un `DO $$` block, y parametrizar el smoke test por env.

### M-07 — Umbral de despacho y cupón hardcodeados en el storefront

- **Ubicación:** `src/app/(shop)/page.tsx:169` (`Despacho GRATIS en compras +$30.000`), `:588` (`cupón de $2.000`), `src/components/shop/NewsletterForm.tsx:28,49,95` (`$2.000`), `src/sections/OffersBannerClient.tsx:131` (`sobre $30.000`).
- **Por qué importa:** son reglas comerciales por tienda (envío gratis, cupón de bienvenida) embebidas en el storefront de **todos** los tenants. Cambiar la promo exige deploy y no hay relación con `settings`.
- **Fix:** `settings.free_shipping_threshold` / `settings.welcome_coupon_amount` con defaults en `settings/init`.

### M-08 — Scripts de verificación sin trackear con IDs reales y escrituras vivas

- **Ubicación:** `supabase/verify/**` (31 archivos sin versionar), p. ej. `supabase/verify/047/10_seed.sql:10-12` (UUIDs de `austral-market` y `master` + `admin-a@austral-market.cl`), `supabase/verify/044/run_bundle_local.mjs:184-185`, `supabase/verify/043_048/live_matrix.mjs` ("limpia TODO al final"), `scripts/verify_040.mjs:1-14` (Management API con `SUPABASE_ACCESS_TOKEN`).
- **Por qué importa:** son harnesses que escriben/borran en la BD viva y contienen identificadores de producción; al no estar versionados no pasan review ni CI, pero están en la máquina y en el workspace. `verify_040.mjs:7` además dice "requiere credenciales ROTADAS; no reutilizar PAT expuesto" — evidencia de que ya hubo un incidente (D-005).
- **Fix:** versionarlos bajo `supabase/verify/` con seeds parametrizados por env y guard de "solo local/staging"; o moverlos a `scripts/verify/` con el mismo criterio.

### M-09 — `/api/verify-dns` sin auth resuelve DNS arbitrario

- **Ubicación:** `src/app/api/verify-dns/route.ts:6` → `GET` público; `:19` `dns.resolveCname(domain)` con `domain` del query; `:30` devuelve el error crudo y `:22` el `target` (`NEXT_PUBLIC_ROOT_DOMAIN`).
- **Por qué importa:** cualquiera puede usar el endpoint como resolver/oráculo DNS (reconocimiento de dominios internos, amplificación) y obtener el dominio raíz configurado. No hay `withAuth` ni rate-limit en la ruta (el rate-limit global de auth no aplica).
- **Fix:** exigir sesión (`withAuth`) o limitar a `*.yahpos.cl`/dominio propio + rate-limit por IP; no devolver `error.message` crudo.

### M-10 — Script versionado que no puede correr

- **Ubicación:** `scripts/take_screenshots.js:1` → `require('puppeteer')`; `puppeteer` **no está** en `package.json` (0 coincidencias). Además `:16` y `:48-69` hardcodean `http://localhost:3000`.
- **Por qué importa:** está trackeado y parece parte del tooling; en un clone limpio falla con `MODULE_NOT_FOUND`. Es el mismo patrón que el resto de scripts "de un solo uso" que se versionaron sin dependencias.
- **Fix:** borrarlo (hay Playwright en devDependencies) o moverlo a `scripts/archive/` con su dependencia declarada.

### M-11 — Descuento del carrito: TODO y log, sin implementación

- **Ubicación:** `src/stores/cartStore.ts:125-126`:
  ```ts
  // TODO: Implement discount logic with API
  console.log('Applying discount code:', code)
  ```
- **Por qué importa:** la UI de cupones promete `$2.000` (M-07) pero el store solo loguea el código; el usuario ve "aplicado" sin descuento real. Es una feature a medio construir en el camino crítico de compra.
- **Fix:** implementar contra `/api/discounts` o deshabilitar el input hasta que exista.

### M-12 — Catálogo scrapeado de 181 MB y CDNs de competidores allowlisteados

- **Ubicación:** `public/data/**` (1743 archivos versionados, 181 MB — ya reportado como hotspot en `PROJECT_AUDIT_2026-12-01.md`); `next.config.ts:61-68` allowlistea `i.pravatar.cc`, `images.unsplash.com`, `cdn.jumbo.cl`, `jumbo.vteximg.com.br`, `cugat.cl`, `*.cugat.cl`, `placehold.co`.
- **Por qué importa:** el optimizador de imágenes de Next acepta servir imágenes desde CDNs de **competidores** (Jumbo, Cugat) y de un servicio de avatares aleatorios. Es dependencia de terceros no contractual en producción y un vector de hotlink/abuso; sumado al peso del repo, encarece cada clone y cada deploy.
- **Fix:** mover el catálogo semilla a Storage o a un script de seed; reducir `remotePatterns` a hosts propios (`*.supabase.co`) y a los que tengan contrato.

---

## 6. BAJO

| ID | Ubicación | Qué | Fix |
|---|---|---|---|
| B-01 | `scripts/rcof-validacion.ts:51` (`PFX_PASSWORD='prueba123'`), `src/lib/sii/certificacion/fixtures.ts:221` (`'clave-certificado-prueba'`), `scripts/sii-dev-fixtures.mjs:29` (`'dev-only'`) | Passwords de PFX **sintéticos** de fixtures, en claro | Aceptable si los PFX son de prueba (el comentario de `rcof` apunta a `dte-parity/fixtures/make-fixtures.ts`). Mover a env si alguna vez se usa un PFX real. |
| B-02 | `src/lib/consent.ts:41` | `DEV_HASH_SECRET = 'yahpos-dev-consent-pepper-not-for-production'` | **Bien gateado**: `:63` devuelve `null` en `production` → fail-closed. Sin acción. |
| B-03 | `src/lib/sii/engine.ts:673` (+ `:511,690,701`) | `MOCK_TOKEN_TEST` y `console.log('🧪 Modo TEST…')` | Solo en modo test SII; verificar que el modo test no pueda activarse en prod (`SII_ENV`). |
| B-04 | `src/app/api/blumi/test/route.ts:1`, `blumi/prueba-motor/route.ts:1`, `wizard/prueba/route.ts:1` | Endpoints "de prueba" en producción | Tienen `withAuth` + `SII_MANAGEMENT_ROLES` + `store_id`; riesgo bajo. Documentarlos o moverlos a `/api/dev/*`. |
| B-05 | `eslint_output.txt` y `eslint_output.json` (trackeados en HEAD, borrados del working tree durante la auditoría), `test-supabase.mjs` (idem), `convert-icons.js`; sin versionar: `build_output.txt`, `file_list.txt`, `products_debug.json`, `lint_results*.txt`, `coverage/`, `screenshots/` | Basura de depuración en la raíz | Borrar de HEAD en un commit de limpieza (coordinar con `t_52ddecee`). |
| B-06 | `docs/archivo/session-ses_2182.md` (hotspot: 228 de 242 hits al inicio, 236 al cierre), `BITACORA.md`, `TASK_HANDOFF.md`, `docs/guias/ACCESO_Y_MAPA_COLABORADOR.md`, `docs/seguridad/CHECKLIST_SEGURIDAD.md` y ~8 docs más de `docs/certificacion`, `docs/planes`, `docs/diseno` y `docs/archivo` | Rutas `C:\Users\Blaz Baez\…` en documentación (12+ archivos) | Sanitizar antes de publicar el repo. |
| B-07 | `.claude/launch.json:9` (trackeado) | `http://master.localhost:3000` | Es config de herramienta local; mover a `.gitignore` o dejar como ejemplo genérico. |
| B-08 | `src/lib/constants.ts:7-11` | `SUBSCRIPTION_TIERS` sin usar | Usar (ver M-02) o borrar. |
| B-09 | `src/lib/sii/env-config.ts:21-22` y `src/lib/sii/soap.ts:16-17` | URLs `maullin.sii.cl`/`palena.sii.cl` duplicadas | Un solo módulo `SII_ENDPOINTS`. |
| B-10 | 16 `// eslint-disable-next-line react-hooks/exhaustive-deps` en `src/` | Supresiones legítimas de deps | Sin acción; revisar caso a caso si se toca el efecto. |
| B-11 | `.env.example:93` | `NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000` | Es el default documentado para local; el problema es que en producción **no** se detecta como placeholder (ver nota abajo). |
| B-12 | `.eslintignore:20` (`C:\Users\Blaz Baez\…\lint_results.txt`), `scripts/leer-pdfs.js:14-15` (`C:/Users/Blaz Baez/Downloads/manual_certificacion.pdf`) | Rutas absolutas del autor en config y en un script versionado | `.eslintignore` es código muerto en ESLint 9 (el ignore real está en `eslint.config.mjs`); borrar la línea. `leer-pdfs.js` solo corre en la máquina del autor: mover a `scripts/archive/` o parametrizar la ruta. |

> **Nota sobre B-11:** `http://localhost:3000` **no** es detectado por `looksLikePlaceholder`. En `target:'production'` `NEXT_PUBLIC_ROOT_ORIGIN` es obligatoria y un deploy que copie el ejemplo pasaría con `localhost`, rompiendo la canonicalización de subdominios (el proxy redirige a `NEXT_PUBLIC_ROOT_ORIGIN`). Mismo patrón que C-01, menor impacto: agregar `localhost` a la denylist de producción.

---

## 7. Verificado limpio (para no re-auditar)

| Chequeo | Resultado | Evidencia |
|---|---|---|
| `@ts-ignore` / `@ts-expect-error` en `src/` | **0** | `grep -rn` sobre 409 archivos de `src/` |
| `any` en `src/` (no tests) | **0** | `tsconfig.json:11` `"strict": true`; `grep -rnE '\bany\b' src` → 0 (solo hay `any` en `scripts/` y docs) |
| JWT reales (`eyJ…`) en archivos versionados | **0** | `grep -rlE 'eyJ[A-Za-z0-9_-]{15,}\.'` → solo `.env.local` (ignorado, no leído), `docs/env.md` y `src/lib/env.ts:147,155` con `eyJhbG...VCJ9...` (placeholders truncados) |
| `sb_secret_*`, `sbp_*`, `ghp_*`, `github_pat_*` | **0** | grep sobre todo el árbol (excl. `node_modules/.git/.next`) |
| Claves `service_role` embebidas | **0** | 375 menciones de la palabra: `TO service_role` en políticas SQL, comentarios y la dummy de CI. Ninguna clave. |
| `.pfx/.p12/.pem/.key/.crt` versionados | **0** | `git ls-files` + `.gitignore:90-91` (`/certs/`, `*.pfx`) |
| `.env.local` | ignorado | `git check-ignore -v` → `.gitignore:34`. No se leyó. |
| `localhost` / `127.0.0.1` / `:3000` en código de producción | **0** | Todos los hits de `src/` están en `__tests__`/`.test.`; los de `scripts/` son utilidades de dev (`load_test.mjs`, `take_screenshots.js`) y ejemplos de `.env.example`. |
| Fallback de tienda hardcodeado | **0** | No hay `|| 'master'`/`store_id = '…'` en resolución de tenant (`src/lib/config/root-origin.ts`, `root-domain.ts` limpios) |
| `FIXME`, `HACK`, `XXX` en código | **0** | `TODO`: 1 real (`cartStore.ts:125`); "temporal": 1 comentario (`scripts/generar-pdf-real.ts:179`) |
| Placeholder `569XXXXXXXX` | **1** | `PlatformLanding.tsx:384` (A-02) |
| `tu_numero` | **2** | `vender/page.tsx:24,94` (A-01) |
| Gate de placeholders de env | **funciona** | Control con `SECURITY_SALT=change-me-…` → error (ver C-01) |

---

## 8. Falsos positivos descartados (no perder tiempo)

- **`service_role` en `supabase/migrations/**` y `supabase/verify/**`**: son `TO service_role` de políticas/grants y comentarios. No hay clave.
- **`0123456789abcdef0123456789abcdef` en `.github/workflows/ci.yml`**: es dummy público **pero** es el hallazgo C-01 (mismo valor que `.env.example`, aceptado por el validador de prod).
- **`IVA 19` / `TasaIVA: 19` en `src/lib/sii/**` y tests**: el IVA chileno es 19 % por ley; el problema es la dispersión (M-01), no el número.
- **`569XXXXXXXX` en `.env.example:84` y `scripts/lib/env-schema.mjs:197`**: documentan el **formato** del WhatsApp, no un valor a usar.
- **`TODO es exento` en `src/app/api/sii/route.ts:57`**: "TODO" es la palabra española ("todo es exento"), no un marcador.
- **`console.log` en `scripts/` (510 hits) y `supabase/verify/**` (147)**: son CLIs/harnesses; el hallazgo es solo `src/` (M-03).
- **`factura_prueba.pdf`** (raíz, trackeado en HEAD, borrado del working tree durante la auditoría): contenido **ficticio** verificado (`DISTRIBUIDORA SUR S.A.`, RUT `76.543.210-K`, receptor `YAHPOS! Almacén Demo`). Sin PII real; solo basura (B-05).
- **Emails en `__tests__`** (`ana@example.test`, `staff@example.com`): datos de test, no se compilan a producción.
- **Passwords de fixtures PFX** (B-01): sintéticas, no hay certificado real en el repo.
- **`DEVELOPER_EMAILS` en `src/proxy.ts`**: es zona roja con WIP ajeno; se reporta, no se parchea.
- **"Línea corrupta" en `scripts/sii-dev-fixtures.mjs:36`**: descartado. La línea real es `else if (arg.startsWith('--password=')) opciones.password = arg.slice('--password='.length);` — correcta. Lo que parecía `opc...ice(` era un **artefacto de redacción de la salida de terminal** al imprimir un patrón tipo `--password=valor`, no el contenido del archivo. Verificado con `od -c` y con una vista transformada. **Lección:** no confiar en la salida renderizada para strings que parecen secretos; verificar con `od`/`base64`.

---

## 9. Parches listos para aplicar (NO aplicados)

> **No se aplicó ningún cambio de código.** Motivos: (1) el perfil QA tiene prohibido editar `.ts/.tsx/.sql/.css` de producción; (2) el árbol está compartido y sucio (147 entradas, `HEAD` cambió 4 veces durante la auditoría) y varios de estos archivos tienen WIP de otros workers (`src/proxy.ts`, `src/app/api/auth/callback/route.ts`, `.env.example`, `ci.yml`, `next.config.ts`). Aplicar aquí generaría conflictos y atribución falsa. Los parches quedan listos para que el dueño o el implementador los tome.

**C-01 — `.env.example:167`**
```diff
-SII_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef
+SII_ENCRYPTION_KEY=change-me-32-char-aes-key-123456
```
**C-01 — `.github/workflows/ci.yml:46`**
```diff
-      SII_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef"
+      SII_ENCRYPTION_KEY: "ci-stub-sii-key-0000000000000000"
```
**C-01 — `src/lib/env.ts` (junto a `PLACEHOLDER_PATTERN`)**
```diff
 const PLACEHOLDER_PATTERN =
   /^(your[-_ ]|change[-_ ]?me|xxx+|\.\.\.|<[^>]*>|sk-your|tu-|ejemplo-|example-)/i
+
+/** Claves que "pasan" el formato pero son públicas (ejemplos copiados tal cual). */
+const KNOWN_EXAMPLE_SECRETS = new Set([
+  '0123456789abcdef0123456789abcdef',
+  '0'.repeat(32),
+  'f'.repeat(32),
+])
```
y en `looksLikePlaceholder` añadir `|| KNOWN_EXAMPLE_SECRETS.has(value.trim())`; espejar en `scripts/lib/env-schema.mjs` (el test de paridad avisa si no).

**A-01/A-02/A-04 — helper único**
```ts
// src/lib/support.ts
export const SUPPORT_WHATSAPP = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '56912345678'
export const supportWhatsAppUrl = (msg?: string) =>
  `https://wa.me/${SUPPORT_WHATSAPP}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`
```
`PlatformLanding.tsx:384`, `vender/page.tsx:24,94` y `contacto/page.tsx:124` lo usan (dejar de duplicar el literal).

**A-03 — `src/app/(shop)/contacto/page.tsx:96-97`**: renderizar `store.email`/`settings.contact_email`; fallback `process.env.NEXT_PUBLIC_SUPPORT_EMAIL`.

**A-06 — `src/app/admin/clientes/page.tsx:44-48`**
```diff
     } catch (err) {
       const message = err instanceof Error ? err.message : 'Error al cargar clientes'
       setError(message)
-      setCustomers(prev => prev.length === 0 ? [ …3 clientes falsos… ] : prev)
+      setCustomers([])
     }
```

**M-03 — `next.config.ts`**
```diff
 const nextConfig: NextConfig = {
+  compiler: isProd ? { removeConsole: { exclude: ['error', 'warn'] } } : undefined,
```

**M-04 — `package.json:6`**
```diff
-"dev": "set NODE_OPTIONS=--max-old-space-size=3072 --import=./scripts/dev/dns-localhost.mjs && next dev --webpack",
+"dev": "cross-env NODE_OPTIONS=\"--max-old-space-size=3072 --import=./scripts/dev/dns-localhost.mjs\" next dev --webpack",
```
(`cross-env` hay que agregarlo a devDependencies; alternativa sin dependencia: `node scripts/dev/next-dev.mjs`.)

**B-11 / C-01 — `src/lib/env.ts`**: agregar `localhost` y `127.0.0.1` a la denylist solo cuando `target === 'production'` y la variable sea una URL (`NEXT_PUBLIC_ROOT_ORIGIN`, `NEXT_PUBLIC_ROOT_DOMAIN`).

---

## 10. Evidencia reproducible

```bash
# coordenadas (todas verificadas una por una, 06:45–06:52)
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
git grep -nF "wa.me/tu_numero"           -- 'src/app/(shop)/vender/page.tsx'
git grep -nF "wa.me/569XXXXXXXX"         -- src/sections/PlatformLanding.tsx
git grep -nF "@supermercadosf.cl"        -- 'src/app/(shop)/contacto/page.tsx'
git grep -nF "'Juan Pérez'"              -- src/app/admin/clientes/page.tsx
git grep -nF "AustralMarket POS"         -- src/components/pos/MovementReceiptModal.tsx
git grep -nF "DEVELOPER_EMAILS"          -- src
git grep -nF "SII_ENCRYPTION_KEY"        -- .env.example .github/workflows/ci.yml src/lib/env.ts
git grep -nF "0123456789abcdef0123456789abcdef" -- .env.example .github/workflows/ci.yml

# gate de placeholders (probado con validateEnv, Node 24 type-stripping)
#   A) 0123456789abcdef0123456789abcdef  → 0 issues (ACEPTADO en production)  ← C-01
#   B) change-me-32-char-aes-key-123456 → "sigue con el valor de ejemplo"    ← fix propuesto
#   C) ausente                          → "faltante (obligatoria en production)"
#   D) SECURITY_SALT=change-me-…        → detectado (el mecanismo funciona)

# higiene
grep -rnE '@ts-ignore|@ts-expect-error' src --include=*.ts --include=*.tsx   # 0
grep -rnE '\bany\b' src --include=*.ts --include=*.tsx | grep -v __tests__   # 0
grep -rlE 'eyJ[A-Za-z0-9_-]{15,}\.' --exclude-dir=node_modules --exclude-dir=.git .  # solo .env.local/docs/env.md/env.ts(placeholder)
git ls-files | grep -iE '\.(pfx|p12|pem|key|crt|cer)$'                        # 0
```

**Cobertura de conteos (773 archivos escaneados):**

| Patrón | Hits | Archivos | Lectura |
|---|---|---|---|
| `localhost` | 194 | 46 | 0 en `src/` de producción; 101 en docs |
| `127.0.0.1` | 23 | 7 | solo `scripts/dev/dns-localhost.mjs`, `load_test.mjs`, tests |
| `:3000` | 117 | 37 | 0 en `src/` de producción |
| `C:\Users\` (y `C:/Users/`) | 247 → 267 | 16 → 20 | 242 en docs (hotspot `docs/archivo/session-ses_2182.md`: 228→236); 4 en `scripts/`; 1 en `.eslintignore:20`. **Subió** durante la ventana: se agregaron docs y este mismo informe. |
| `TODO` | 41 | 20 | 1 real en `src/` (`cartStore.ts:125`) |
| `FIXME` / `HACK` / `XXX` | 0 / 0 / 0 | — | limpio |
| `service_role` | 375 | 68 | políticas SQL y comentarios; 0 claves |
| `console.log` | 698 | 82 | 510 en `scripts/`; **23 en `src/`** |
| IVA 19 | 136 | 39 | **27 en `src/`** (19 archivos) |
| `@ts-ignore` / `@ts-expect-error` | 0 / 0 | — | limpio |
| JWT / `sbp_` / `sb_secret_` | 0 | — | limpio |

---

## 11. Límites de esta auditoría

- **No verificado:** si las cuentas `test_*@yahpos.cl` y los profiles creados por `test_order.mjs` existen en la BD viva (no se consultó la BD, por instrucción).
- **No verificado:** estado real del PAT de D-005 (solo se leyó el registro).
- **No cubierto:** historia de git (no se hizo `git log -p` sobre secretos; el ref de `infra/t_b728a431` está corrupto y rompe `git log --all`, ver `PROJECT_AUDIT_2026-12-01.md`). Si se quiere un escaneo de historia, usar `gitleaks detect` sobre un clon sano.
- **No cubierto:** `public/data` archivo por archivo (181 MB); solo se revisó el peso y los hosts allowlisteados.
- **Drift:** `src/app/api/auth/callback/route.ts` usaba `DEVELOPER_EMAILS` a las 06:42 (línea 253) y ya no lo usa al cierre; `src/lib/auth/post-login.ts:87` tomó ese rol. `test_order.mjs`, `test-supabase.mjs`, `factura_prueba.pdf`, `eslint_output.*`, `supabase_setup.sql` y `tailwind.config.ts` fueron **borrados del working tree por otros workers** durante la ventana; lo indicado para cada uno es lo que había al inicio y lo que sigue en `HEAD` cuando aplica.
- **Gates:** no se corrieron `tsc/lint/build/test` porque esta tarea **no modificó código** y el árbol tiene WIP de otros workers (un rojo no sería atribuible). El baseline de gates vigente está en `docs/auditorias/PROJECT_AUDIT_2026-12-01.md` y en la tarjeta `t_4ba6220c`.
- **Efecto colateral (resuelto):** para descartar un falso positivo se ejecutó una vez `node scripts/sii-dev-fixtures.mjs --password=<dummy>`; el script generó 8 archivos **sintéticos** en `certs/sii/dev/` (PFX autofirmado + 6 CAF mock + LEEME). Se borró el directorio completo en la misma sesión (`fs.rmSync`); `certs/` está en `.gitignore:90` y `git status` no registra cambios. No se tocó ningún certificado real (no había archivos en `certs/sii/` fuera de `dev/`).
