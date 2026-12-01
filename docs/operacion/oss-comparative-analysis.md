# Análisis Comparativo OSS vs YAHPOS

> Documento de investigación. **No modifica código de producción.**
> Fecha: 2026-11-27. Proyecto base: YAHPOS (`austral-market-next`, Next.js 16 + Supabase + multi-tenant POS/e-commerce/SII Chile).
> Repos analizados: `Ahmadhsn1/retailflow-saas`, `sahol3/scarpar`, `ZineddineBk09/multi-tenant-pos-saas`, `getSono/OpenPOS`, `bagisto/bagisto`.

---

## 1. Resumen ejecutivo

- **YAHPOS ya es el más completo en dominio Chile**: único con facturación electrónica SII (DTE 33/34/39/41/52/56/61), pagos voucher (Edenred/Pluxe/Junaeb), POS offline-first con PWA, hardware WebUSB/BLE, IA para lectura de facturas de proveedor, n8n y customer display. Ninguno de los 5 repos cubre SII ni voucher.
- **El repo más valioso para "robar patrones" es `retailflow-saas`**: mismo stack (Next.js + Supabase + RLS), licencia MIT, y documenta decisiones de ingeniería de alto nivel (dinero entero en paisa, acting-user vs session-user, append-only ledgers, RLS por nombre en CI, business date por zona horaria, audit log de doble actor). Es el mejor "espejo" técnico de YAHPOS.
- **`scarpar` es el mejor espejo de producto/comercio**: CMS con page builder de bloques, settings engine, entrega/courier con COD, facturación Mushak (Bangladesh), recibos térmicos 80mm + etiquetas 4x6 con Code128, multi-vertical. MIT. Aporta patrones de e-commerce y operación logística.
- **`multi-tenant-pos-saas` aporta arquitectura de plataforma (monorepo, microfrontends, gateway Fastify, Drizzle, CI path-filtered)** pero es un demo pequeño (sin e-commerce, sin pagos reales, sin reportes). Útil solo como referencia de escalamiento, no como fuente de features.
- **`OpenPOS` es GPL-3.0 real**, a pesar de que su README dice "MIT". **No se puede copiar código** a YAHPOS (propietario). Solo se pueden tomar ideas (autenticación NFC/PIN, KDS, recibos PDF, escaneo ZXing). YAHPOS ya tiene jsPDF y ZXing, por lo que el valor incremental es bajo.
- **`bagisto` es el más maduro en e-commerce enterprise** (28k+ stars, MIT) pero stack Laravel/Vue/PHP, incompatible con copiar código. Aporta patrones de dominio: abstracción de pasarelas de pago, métodos de envío, RMA/devoluciones, B2B (empresas/cotizaciones), multi-bodega, motor de promociones, variantes/atributos, grupos de clientes, SEO/sitemap. Esfuerzo alto para adaptar.
- **Recomendación**: priorizar ideas de `retailflow-saas` (bajo esfuerzo, alto impacto en corrección/seguridad) y `scarpar` (medio esfuerzo, impacto en e-commerce/operación). Tratar `bagisto` como catálogo de patrones de dominio a mediano plazo. Ignorar microfrontends de `multi-tenant-pos-saas` salvo necesidad de escala. No tocar código de `OpenPOS`.

---

## 2. Baseline YAHPOS (para comparar)

Capacidades actuales documentadas (README/CLAUDE/AGENTS):

| Área | YAHPOS |
|---|---|
| Stack | Next.js 16 (webpack), React, TS strict, Tailwind v4, shadcn/Radix, Supabase SSR, Jest + Playwright |
| Multi-tenant | Subdominio dinámico + RPC `get_store_by_domain`, RLS por `store_id`, tiers SaaS Starter/Pro/Platinum con gating |
| Roles | developer, owner, admin, manager, cashier, warehouse, customer (RBAC) |
| POS | Táctil, offline-first + sync, idempotencia por `offlineId`, hardware (impresora térmica WebUSB, scanner BLE, gaveta), customer display |
| E-commerce | Tienda pública, carrito, checkout, modo editor inline, club de puntos, SEO dinámico |
| Inventario | Stock en tiempo real (Realtime), panel rápido POS, badge stock bajo, IA (Gemini) para lectura de facturas de proveedor |
| Pagos | Efectivo, transferencia, Webpay (Transbank), Edenred, Pluxe, Junaeb, SumUp, Getnet, MercadoPago, TUU |
| Caja | Apertura/cierre, sesiones, movimientos |
| Facturación | Motor DTE propio (boleta/factura/NC/ND/guía), firma .pfx, CAF, SII |
| Reportes | Dashboard métricas, series, reportes admin |
| Offline | PWA (`@ducanh2912/next-pwa`) + `idb-keyval` |
| Storage | Supabase (presumido) |
| Tests | Jest (unit) + Playwright (e2e), ~109 archivos de test |
| Licencia | Uso interno — YAHPOS! SpA (propietario) |

---

## 3. Tabla comparativa por repo

| Repo                                  | Licencia real                              | Stack                                                                | Multi-tenant                                       | E-commerce                                                   | Inventario                                                                                                                                        | Auth / Roles                                                           | Storage                 | Pagos                                                 | Reportes                                                                               | Offline                 | SII / Impuestos                    | Tests                                     | POS                                                                                   |
| ------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `Ahmadhsn1/retailflow-saas`           | **MIT**                                    | Next.js 15 + Supabase + RLS                                          | Sí (RLS + platform admin con lifecycle de tenants) | No (back office)                                             | Avanzado: multi-unidad con factores de conversión, múltiples barcodes, ledger append-only, weighted-avg costing, CSV import, ajustes reason-coded | Supabase Auth + PIN counter-login; owner/manager/cashier + 22 perms    | Supabase (presumido)    | Cash / khata / JazzCash/Easypaisa (referencia manual) | Sí (daily sales, cashier perf, margin/COGS, stock valuation, cash book, expenses, CSV) | No (sin PWA mencionada) | No (roadmap FBR Pakistán)          | 231 (Vitest: unit + RLS real + integrity) | Sí (barcode/search, mixed payments, hold & recall, returns/exchanges/voids, receipts) |
| `sahol3/scarpar`                      | **MIT**                                    | Next.js 15 + Supabase + RLS                                          | Sí (org-scoped + platform admin)                   | Sí (storefront, cart, checkout, CMS page builder 11 bloques) | Productos, variantes, categorías, descuentos, devoluciones                                                                                        | Supabase Auth; owner/admin/manager/staff/rider/viewer + platform admin | Supabase Storage        | COD + bKash/Nagad manual; delivery zones + couriers   | Sí (sales/delivery/financial, CSV, Mushak 6.2 register, audit log)                     | No (sin PWA)            | Mushak 6.3 (Bangladesh VAT)        | No tests mencionados                      | Sí (terminal POS compartiendo core de órdenes)                                        |
| `ZineddineBk09/multi-tenant-pos-saas` | **MIT**                                    | Next.js 15 Multi-Zones + Fastify + Postgres/Drizzle + Turborepo/pnpm | Sí (`tenant_id` + RLS vía `set_config` por tx)     | No                                                           | Productos, categorías, ajustes de stock                                                                                                           | JWT email/password; owner/cashier (demo)                               | No mencionado           | No (tax 8% fijo)                                      | No                                                                                     | No                      | No                                 | No (CI typecheck/build)                   | Sí (zone checkout)                                                                    |
| `getSono/OpenPOS`                     | **GPL-3.0** (real; README dice MIT, falso) | Next.js 15 + Supabase + Prisma                                       | No mencionado                                      | No                                                           | Inventario categorizado, stock tracking                                                                                                           | PIN/NFC custom; admin/manager/cashier + kitchen workers                | Supabase (Prisma)       | Múltiples métodos (sin detalle)                       | No explícito                                                                           | No                      | No                                 | No tests mencionados                      | Sí                                                                                    |
| `bagisto/bagisto`                     | **MIT**                                    | Laravel + Vue.js (PHP)                                               | Módulo Multi-tenant SaaS disponible                | Sí (core e-commerce, multi-vendor, B2B, headless Next.js)    | Avanzado: multi-bodega, atributos, promociones, fuentes de inventario                                                                             | Laravel auth, roles, cuentas de empresa multi-usuario                  | Local/S3 (no detallado) | Pasarelas vía extensiones                             | Sí (reportes, dashboards)                                                              | No                      | Reglas de impuestos (no SII Chile) | Pest + Playwright                         | Extensión POS                                                                         |
| **YAHPOS** (referencia)               | Propietario (interno)                      | Next.js 16 + Supabase + RLS                                          | Sí (subdominio)                                    | Sí (shop + editor)                                           | Sí (stock realtime, IA facturas)                                                                                                                  | Supabase Auth + RBAC 7 roles                                           | Supabase                | 10+ métodos incl. voucher                             | Sí                                                                                     | Sí (PWA offline)        | Sí (DTE SII)                       | Jest + Playwright                         | Sí (offline-first, hardware)                                                          |

---

## 4. Análisis detallado por repo

### 4.1 `Ahmadhsn1/retailflow-saas` — POS retail South Asian, MIT, mismo stack

**Licencia**: MIT (verificado en `LICENSE`). Compatible con adopción de código con atribución.

**Stack**: Next.js 15 App Router, React 19, TS strict, Supabase (Postgres + RLS + SECURITY DEFINER RPCs + triggers + pg_trgm), Supabase Auth email/password + PIN counter-sessions HMAC, Tailwind v4, shadcn/Base UI, Zod v4, Vitest, Vercel+Supabase Cloud. 35 tablas, 92 migraciones, 41 RPCs, 56 route handlers, 231 tests.

**Arquitectura**:
- RSC para back office (reads con anon key + RLS SELECT), Route Handlers para writes (service_role tras permission check).
- Una RPC por transacción de venta: stock + dinero + ledger + número de factura atómicos.
- `getActingUserContext()` como única fuente de autorización; `getSessionUserContext()` solo para counter-login. Re-resuelve rol desde DB en cada request.
- 4 capas de aislamiento tenant: RLS SELECT, triggers `enforce_*_tenant_consistency`, column-level REVOKE/GRANT en `pin_hash`/`pin_salt`, trigger `enforce_role_change_rules`.
- Dinero en entero (paisa) en todas partes; peso en gramos. `src/lib/money.ts` y `src/lib/weight.ts` como únicas fronteras.
- Business date en Asia/Karachi, no UTC. Reportes filtran por `invoice_number is not null` (no por `status`).
- Audit log append-only con `actor_user_id` + `session_user_id`. `writeAuditLog()` nunca lanza.
- Stock ledger append-only; `products.current_stock` es proyección mantenida por trigger AFTER INSERT. Costo histórico sellado en venta (no se reescribe con avg cost actual).
- Platform admin separado (identity space propio) para lifecycle de tenants (trial→active→past_due→suspended), notificaciones multi-canal (in-app, Resend, WhatsApp Cloud API).

**Features destacables**: khata (crédito informal) con límites en DB, aging receivables/payables, blacklist/stop-supply, statement export; mixed payment en una sola boleta; shift reconciliation con varianza; purchasing con partial goods receipt; weighted-avg costing; multi-unit con conversion factors; bilingual names (EN+Urdu); múltiples barcodes; nested categories; bulk CSV import con reporte de errores; low-stock alerts + reorder; reason-coded adjustments; expense categories desactivables (no delete).

**Patrones útiles (ideas a robar)**:
1. **Dinero entero en la moneda mínima** (centavos/pesos? CLP no tiene centavos, pero IVA y descuentos pueden requerir enteros). YAHPOS usa money en JS/DB; verificar que no hay floats en cálculos SII.
2. **Acting user vs session user** para PIN counter-login en dispositivo compartido. YAHPOS no tiene PIN counter-login; podría ser útil para caja compartida.
3. **Append-only stock ledger + proyección** para auditoría y O(1) low-stock.
4. **Historical cost snapshot** en cada venta para no reescribir márgenes.
5. **Business date por zona horaria** (America/Santiago) en reportes.
6. **Void = full return, no deletion**; filtrar por `invoice_number is not null`.
7. **RLS tests por nombre de tabla** (`relrowsecurity = true`) en CI.
8. **Tenant consistency triggers** para service-role writes (YAHPOS usa service role en API; podría replicar).
9. **Column-level REVOKE** para campos sensibles (PIN hash, costos).
10. **Audit log de doble actor**.
11. **`getUser()` nunca `getSession()` en middleware** (footgun documentado).
12. **Middleware matcher excluye `/api/*`**.
13. **`writeAuditLog()` nunca lanza**.
14. **Integrity test (data canary)** reconciliando dinero/stock almacenado.

**Riesgos**: sin e-commerce storefront, sin pagos online reales, sin offline, sin SII. Pequeño (3 stars). No es producto finished para producción masiva, pero código de calidad. Dominio South Asia (Urdu, paisa, khata) — patrones transferibles, datos no.

### 4.2 `sahol3/scarpar` — CMS + commerce + business ops multi-vertical, MIT

**Licencia**: MIT (verificado). Compatible.

**Stack**: Next.js 15 App Router TS RSC + Supabase (Postgres/Auth/Storage/RLS) + Tailwind v4. Migraciones SQL 0001-0004, seed demo org. Docs binding (architecture, conventions, design-system, deployment, saas-roadmap, operations, extending). `.memory/` compartida.

**Arquitectura**:
- Módulos autocontenidos: `module.config.ts` + `actions.ts` + `schemas.ts` + `components/`. Un mismo admin shell sirve ecommerce/courses/services/real-estate toggling módulos.
- Settings engine con ~30 toggles org-level.
- RLS org-scoped en todas las tablas + platform admin tier separado.
- 5-level roles: owner/admin/manager/staff/rider/viewer.
- Courier adapters (manual hoy; Steadfast/Pathao config-gated), delivery zones, rider assignment con OTP handoff, COD settlement batches, public order tracking.
- CMS page builder de 11 bloques con drafts/publish/revision history.
- Recibos: A4 invoice (con variante Mushak 6.3), 80mm thermal, 4x6 courier labels con Code128 hand-rolled (browser print, sin PDF service).
- Reportes: sales/delivery/financial CSV, Mushak 6.2 register, audit log.

**Features destacables**: multi-vertical modularity, COD + bKash/Nagad manual verification first-class, district-based delivery zones, Mushak-compliant invoicing, Bangla-ready copy, expense tracking, onboarding wizard.

**Patrones útiles**:
1. **Arquitectura modular por feature** (module.config + actions + schemas + components) — YAHPOS podría refactorizar admin/POS módulos así.
2. **Settings engine centralizado** (~30 toggles) con org-level config.
3. **CMS page builder con bloques + drafts/publish/revisions** — YAHPOS tiene modo editor inline; podría adoptar versionado de contenido.
4. **Courier adapter pattern** (config-gated) para envíos — útil si YAHPOS agrega logística.
5. **COD settlement batches** — patrón de conciliación de cobros contra entrega.
6. **Receipts multi-formato sin servicio PDF** (80mm thermal, 4x6 labels, Code128) — YAHPOS ya usa jsPDF; puede tomar formato/estilos.
7. **Docs como contratos vinculantes** (architecture.md, conventions.md) + `.memory/` para agentes IA — YAHPOS ya tiene AGENTS/CLAUDE; podría sumar `.memory/`.
8. **Onboarding wizard** para crear org — YAHPOS tiene registro; podría mejorar.
9. **Public order tracking** (`/track/[code]`).
10. **saas-roadmap.md** con conversion plan effort-tagged — útil para planificación.

**Riesgos**: proyecto nuevo (7 stars, 7 forks), sin tests mencionados, sin offline/PWA, pagos manuales (no gateway online), impuestos Bangladesh (no Chile). Código joven pero bien documentado.

### 4.3 `ZineddineBk09/multi-tenant-pos-saas` — monorepo microfrontends, MIT

**Licencia**: MIT (verificado).

**Stack**: Node 20, Next.js 15 (Multi-Zones), PostgreSQL 16, TS 5.8, Turborepo + pnpm workspaces, Fastify gateway + JWT, Drizzle ORM, Docker Compose, GitHub Actions path-filtered.

**Arquitectura**:
- Host (landing/auth/dashboard/rewrites) + zone inventory (3001) + zone checkout (3002), unidos por rewrites en un dominio.
- API gateway Fastify con JWT + `withTenantContext()` que hace `set_config('app.current_tenant_id', ...)` por transacción; RLS en Postgres.
- Paquetes compartidos: database (Drizzle schema/migrations/RLS/seed), ui, types, api-client, tsconfig.
- CI/CD path-filtered por deployable.

**Features**: productos, categorías, ajustes de stock, órdenes (tax 8% fijo), auth login/me, tenant picker. Demo: 2 tenants, ~30 productos.

**Patrones útiles**:
1. **Monorepo con paquetes compartidos** (types, ui, db, api-client) — útil si YAHPOS separa POS/admin/shop en apps.
2. **Microfrontends Next Multi-Zones** para deploy independiente — solo si escala lo exige.
3. **Gateway + RLS por transacción** (`set_config`) — patrón de aislamiento tenant en backend propio.
4. **CI path-filtered** — ahorra builds.
5. **Shared DTOs** entre front y back.

**Riesgos**: demo, sin e-commerce, sin pagos gateway, sin reportes, sin tests (solo typecheck/build), sin offline. Complejidad alta para beneficio incierto en YAHPOS actual. Multi-zones añade fricción (cross-zone navigation con `<a>` no `next/link`).

### 4.4 `getSono/OpenPOS` — POS con NFC/PIN, GPL-3.0 (riesgo de licencia)

**Licencia real**: **GPL-3.0** (archivo `LICENSE` completo GPL v3). El README afirma "MIT License", lo cual es **falso/contradictorio**. GitHub metadata también dice GPL-3.0. **No copiar código** a YAHPOS (propietario). Solo ideas.

**Stack**: Next.js 15, React 19, TS, Tailwind, Supabase Postgres (migrado desde SQLite), Prisma ORM, Radix UI, Lucide, jsPDF, ZXing. Auth PIN/NFC custom.

**Features**: gestión de productos categorizados con stock, transacciones multi-pago + recibos, roles admin/manager/cashier, descuentos/promos, realtime Supabase, auth NFC+PIN, kitchen workers (NFC WORKER001/002/003), migración SQLite→Supabase con scripts, Prisma schema.

**Patrones/ideas (solo conceptos)**:
1. **Autenticación NFC para staff** (tarjetas/llaveros) — YAHPOS podría ofrecer login por NFC en caja (hardware adicional).
2. **Kitchen Display System (KDS)** con workers NFC — solo si YAHPOS entra a food service.
3. **Recibos PDF con jsPDF** — YAHPOS ya usa jsPDF; puede tomar layout.
4. **Escaneo de códigos con ZXing** — YAHPOS ya usa `@zxing/browser`.
5. **Migración gradual SQLite→cloud** — útil para modo offline robusto (cola local persistente).

**Riesgos**: licencia GPL-3.0 incompatible; proyecto pequeño (2 stars), sin tests mencionados, sin multi-tenant, sin e-commerce, sin reportes explícitos, sin SII. README inconsistente con LICENSE (señal de calidad/mantenimiento bajo).

### 4.5 `bagisto/bagisto` — e-commerce enterprise Laravel, MIT

**Licencia**: MIT (verificado, Webkul Software). Compatible para ideas/patrones; código PHP no reutilizable en Next.js.

**Stack**: Laravel + Vue.js, MySQL/MariaDB/PostgreSQL, Docker, Pest + Playwright. 28k+ stars, 106 releases. Multi-idioma, multi-moneda.

**Features (de README)**: e-commerce single/multi-vendor marketplace, B2B (empresas, multi-usuario, cotizaciones, procurement), multi-tenant SaaS, POS, headless commerce (Next.js storefront `bagisto/nextjs-commerce`), mobile (Flutter), AI (chatbot, descripciones, búsqueda, recomendaciones), blockchain/NFT, PWA. Módulos Webkul (paquetes). Tax rules, shipping, payments vía extensiones. Customer groups, promotions, inventory sources, RMA/returns, SEO, sitemaps, email templates, CMS pages.

**Patrones/ideas (dominio, no código)**:
1. **Abstracción de pasarelas de pago** (gateway pattern) — YAHPOS tiene integraciones directas; una capa común reduciría duplicación.
2. **Abstracción de métodos de envío** + tracking — si YAHPOS agrega logística.
3. **RMA / flujo de devoluciones** estructurado (autorización, recepción, reembolso).
4. **B2B: cuentas de empresa, usuarios múltiples por empresa, cotizaciones (quotes), procurement**.
5. **Multi-bodega / fuentes de inventario** (locations, transferencias).
6. **Motor de promociones/reglas** (descuentos por categoría, cliente, monto, cupones).
7. **Variantes y atributos de producto** (matriz de opciones).
8. **Grupos de clientes y pricing diferenciado**.
9. **Multi-moneda / multi-idioma / impuestos por región** (YAHPOS Chile-only por ahora).
10. **SEO: sitemap, robots, meta dinámico** (YAHPOS ya tiene meta dinámico; sitemap quizás no).
11. **CMS pages/blocks + email templates**.
12. **Headless commerce con Next.js** — referencia directa para el shop de YAHPOS.

**Riesgos**: stack distinto (no se copia código), curva de aprendizaje, sobredimensionado para retail pequeño. Algunas features son extensions de pago (marketplace, B2B, POS) — verificar licencia de cada extensión por separado antes de usar.

---

## 5. Matriz de ideas / adopción

Convención: **Copiar** = tomar código (solo MIT y stack compatible), **Adaptar** = reimplementar el patrón en Next/Supabase, **Ignorar** = no aporta o costo > beneficio.

| #   | Idea / Patrón                                                        | Fuente        | Decisión                    | Prioridad  | Esfuerzo | Notas                                        |
| --- | -------------------------------------------------------------------- | ------------- | --------------------------- | ---------- | -------- | -------------------------------------------- |
| 1   | Dinero en enteros (centavos/pesos) en todos los cálculos             | retailflow    | Adaptar/verificar           | Alta       | S        | Auditoría de floats en SII, descuentos, IVA  |
| 2   | Business date en America/Santiago (no UTC) en reportes               | retailflow    | Adaptar                     | Alta       | S        | YAHPOS puede estar usando UTC en reportes    |
| 3   | Void = devolución completa, filtrar por `invoice_number is not null` | retailflow    | Adaptar                     | Media      | S        | Evita subestimar revenue                     |
| 4   | `getUser()` no `getSession()` en middleware                          | retailflow    | Adaptar                     | Alta       | S        | Footgun de seguridad                         |
| 5   | Middleware matcher excluye `/api/*`                                  | retailflow    | Adaptar                     | Alta       | S        | Evita redirects rotos en API                 |
| 6   | Audit log con actor + session (doble actor)                          | retailflow    | Adaptar                     | Media      | S-M      | Si YAHPOS ya tiene audit, extender           |
| 7   | `writeAuditLog()` nunca lanza                                        | retailflow    | Adaptar                     | Media      | S        | No bloquear venta por log                    |
| 8   | RLS tests por nombre de tabla en CI                                  | retailflow    | Adaptar                     | Alta       | S        | Falla si olvidan ENABLE RLS                  |
| 9   | Tenant consistency triggers para writes con service role             | retailflow    | Adaptar                     | Alta       | M        | YAHPOS usa service role en API               |
| 10  | Column-level REVOKE para campos sensibles (costos, PIN)              | retailflow    | Adaptar                     | Media      | S        | Ocultar cost_price a cashier                 |
| 11  | Integrity test (data canary)                                         | retailflow    | Adaptar                     | Media      | M        | Reconcilia stock/dinero almacenado           |
| 12  | Append-only stock ledger + proyección                                | retailflow    | Adaptar                     | Media      | L        | Mejora auditoría/stock                       |
| 13  | Historical cost snapshot por venta (márgenes no se reescriben)       | retailflow    | Adaptar                     | Media      | M        | Si YAHPOS calcula COGS con costo actual      |
| 14  | Weighted-avg costing en recepción                                    | retailflow    | Adaptar                     | Media      | M        | Si YAHPOS no lo tiene                        |
| 15  | Multi-unit products con conversion factors                           | retailflow    | Adaptar                     | Baja-Media | M        | Útil para retail con unidades variables      |
| 16  | Khata / cuenta corriente clientes con límites y aging                | retailflow    | Adaptar                     | Baja-Media | M        | Solo si negocio lo requiere                  |
| 17  | Shift reconciliation con varianza                                    | retailflow    | Adaptar                     | Media      | M        | YAHPOS tiene cajas; mejorar reporte          |
| 18  | PIN counter-login para dispositivo compartido                        | retailflow    | Adaptar                     | Baja       | M        | Si caja compartida                           |
| 19  | Acting user context (re-resolver rol desde DB)                       | retailflow    | Adaptar                     | Alta       | M        | Crítico si se agrega PIN login               |
| 20  | Module-per-feature (module.config + actions + schemas + components)  | scarpar       | Adaptar                     | Media      | L        | Refactor gradual                             |
| 21  | Settings engine centralizado (~30 toggles)                           | scarpar       | Adaptar                     | Media      | M        | Org-level config tipada                      |
| 22  | CMS page builder con bloques + drafts/publish/revisions              | scarpar       | Adaptar                     | Media      | L        | YAHPOS tiene editor inline; sumar versionado |
| 23  | Courier adapter pattern (config-gated)                               | scarpar       | Adaptar                     | Baja       | M        | Solo si YAHPOS agrega envíos                 |
| 24  | COD settlement batches                                               | scarpar       | Adaptar                     | Baja       | M        | Conciliación cobro vs entrega                |
| 25  | Recibos multi-formato sin servicio PDF (80mm, 4x6, Code128)          | scarpar       | Adaptar                     | Media      | S-M      | YAHPOS ya usa jsPDF; tomar estilos           |
| 26  | Public order tracking `/track/[code]`                                | scarpar       | Adaptar                     | Media      | S        | Mejora UX e-commerce                         |
| 27  | Onboarding wizard para crear org                                     | scarpar       | Adaptar                     | Media      | M        | Mejora signup SaaS                           |
| 28  | Docs como contratos vinculantes + `.memory/` para agentes            | scarpar       | Adaptar                     | Baja       | S        | YAHPOS ya tiene AGENTS/CLAUDE                |
| 29  | Microfrontends Next Multi-Zones                                      | zineddine     | Ignorar (por ahora)         | Baja       | XL       | Solo si escala exige deploy independiente    |
| 30  | Monorepo pnpm + Turborepo con paquetes compartidos                   | zineddine     | Adaptar (solo si se divide) | Baja       | XL       | No necesario hoy                             |
| 31  | CI path-filtered por deployable                                      | zineddine     | Adaptar                     | Media      | S        | Ahorra builds en monorepo futuro             |
| 32  | Gateway Fastify + RLS por transacción (`set_config`)                 | zineddine     | Ignorar                     | Baja       | L        | YAHPOS usa Supabase directo                  |
| 33  | Autenticación NFC para staff                                         | openpos (GPL) | Adaptar (solo idea)         | Baja       | M        | Hardware adicional; no código                |
| 34  | Kitchen Display System (KDS)                                         | openpos (GPL) | Ignorar                     | Baja       | M        | Solo food service                            |
| 35  | Migración gradual SQLite→cloud (cola offline)                        | openpos (GPL) | Adaptar (solo idea)         | Media      | M        | Refuerza offline-first                       |
| 36  | Abstracción de pasarelas de pago (gateway pattern)                   | bagisto       | Adaptar                     | Alta       | M        | Reduce duplicación entre Webpay/TUU/etc      |
| 37  | Abstracción de métodos de envío + tracking                           | bagisto       | Adaptar                     | Baja       | M        | Solo si agrega logística                     |
| 38  | Flujo RMA / devoluciones estructurado                                | bagisto       | Adaptar                     | Media      | M        | Mejora post-venta                            |
| 39  | B2B: cuentas empresa, multi-usuario, cotizaciones                    | bagisto       | Adaptar                     | Baja       | L        | Solo si target B2B                           |
| 40  | Multi-bodega / fuentes de inventario                                 | bagisto       | Adaptar                     | Media      | L        | YAHPOS tiene sucursales; extender            |
| 41  | Motor de promociones/reglas                                          | bagisto       | Adaptar                     | Media      | M        | Cupones, descuentos por regla                |
| 42  | Variantes y atributos de producto (matriz)                           | bagisto       | Adaptar                     | Media      | M        | Si YAHPOS no los tiene                       |
| 43  | Grupos de clientes y pricing diferenciado                            | bagisto       | Adaptar                     | Baja       | M        | Club de puntos ya parcial                    |
| 44  | SEO: sitemap + robots + meta                                         | bagisto       | Adaptar                     | Media      | S        | Completar SEO                                |
| 45  | Headless commerce con Next.js (referencia shop)                      | bagisto       | Ignorar (referencia)        | Baja       | —        | YAHPOS ya tiene shop Next                    |
| 46  | Multi-moneda / multi-idioma                                          | bagisto       | Ignorar (por ahora)         | Baja       | M        | Chile-only por ahora                         |

---

## 6. Features que YAHPOS no tiene y valdría considerar

Con esfuerzo estimado (S = 1-3 días, M = 1-3 semanas, L = 1+ mes, XL = varios meses). Ordenadas por relación impacto/esfuerzo.

### Alta prioridad / bajo-medio esfuerzo
1. **Verificación de floats en dinero (centavos)** — auditoría de cálculos SII/descuentos/IVA para usar enteros. (S)
2. **Business date America/Santiago en reportes** en lugar de UTC. (S)
3. **RLS tests por nombre de tabla en CI** (falla si olvidan ENABLE RLS). (S)
4. **`getUser()` en middleware + matcher excluye `/api/*`**. (S)
5. **Abstracción de pasarelas de pago** (gateway pattern) unificando Webpay/TUU/MercadoPago/SumUp/Getnet. (M)
6. **Tenant consistency triggers** para writes con service role. (M)
7. **Audit log de doble actor (actor + session)** si no existe. (S-M)
8. **`writeAuditLog()` nunca lanza**. (S)
9. **SEO completo: sitemap + robots**. (S)
10. **Public order tracking** `/track/[code]`. (S)

### Media prioridad / medio esfuerzo
11. **Integrity test (data canary)** reconciliando stock/dinero. (M)
12. **Shift reconciliation con varianza** (mejora de caja). (M)
13. **Flujo RMA / devoluciones estructurado**. (M)
14. **Motor de promociones/reglas** (cupones, descuentos por regla). (M)
15. **Variantes y atributos de producto** (matriz). (M)
16. **Multi-bodega / fuentes de inventario** (extender sucursales). (L)
17. **Settings engine centralizado** (~30 toggles org-level). (M)
18. **CMS page builder con bloques + drafts/publish/revisions** (mejora del editor inline). (L)
19. **Recibos multi-formato** (80mm térmico, etiquetas 4x6, Code128) — tomar estilos. (S-M)
20. **Onboarding wizard para crear org**. (M)
21. **Column-level REVOKE para costos/PIN**. (S)
22. **Append-only stock ledger + proyección**. (L)
23. **Historical cost snapshot por venta** (márgenes). (M)
24. **Weighted-avg costing en recepción**. (M)

### Baja prioridad / condicionales
25. **Khata / cuenta corriente clientes** (solo si negocio lo requiere). (M)
26. **Multi-unit products con conversion factors**. (M)
27. **PIN counter-login para dispositivo compartido**. (M)
28. **NFC auth para staff** (hardware adicional). (M)
29. **Courier adapter pattern + COD settlement** (solo si agrega logística). (M-L)
30. **B2B cuentas empresa + cotizaciones** (solo si target B2B). (L)
31. **Grupos de clientes y pricing diferenciado** (club de puntos ya parcial). (M)
32. **Migración gradual SQLite→cloud para offline robusto**. (M)
33. **Microfrontends / monorepo** (solo si escala exige). (XL)
34. **Multi-moneda / multi-idioma** (Chile-only por ahora). (M)

---

## 7. Riesgos de licencia y compliance

| Repo | Licencia real | ¿Copiar código a YAHPOS (propietario)? | Acción |
|---|---|---|---|
| `retailflow-saas` | MIT | Sí, con atribución (copyright notice) | Permitido; documentar origen en comentarios |
| `scarpar` | MIT | Sí, con atribución | Permitido |
| `multi-tenant-pos-saas` | MIT | Sí, con atribución | Permitido (pero poco valor) |
| `OpenPOS` | **GPL-3.0** (README dice MIT, falso) | **No** — copyleft contaminaría proyecto propietario | Solo ideas/patrones; no código ni derivados |
| `bagisto` | MIT | Ideas/patrones sí; código PHP no reutilizable en Next.js | Verificar licencia de cada extensión de pago por separado |

- **YAHPOS es propietario** ("Uso interno — YAHPOS! SpA"). Cualquier código GPL-3.0 incorporado obligaría a liberar el código bajo GPL. Evitar OpenPOS por completo a nivel de código.
- Para repos MIT, mantener el aviso de copyright en archivos copiados (condición de la licencia).
- Para `bagisto`, algunas features (marketplace, B2B, POS) son extensiones comerciales con licencia propia — verificar antes de usar como referencia de implementación.

---

## 8. Recomendación final

1. **Adoptar primero (Sprint corto, alto ROI)**: patrones de `retailflow-saas` de corrección y seguridad — dinero entero, business date Santiago, RLS tests por tabla, `getUser()` en middleware, matcher `/api/*`, tenant consistency triggers, column-level REVOKE, audit log doble actor, integrity test. Son baratos y reducen riesgo real en un sistema financiero.
2. **Adoptar en segundo lugar (medio plazo)**: de `scarpar`, settings engine, CMS con versionado, recibos multi-formato, public tracking, onboarding wizard; de `bagisto`, abstracción de pasarelas de pago, RMA, promociones, variantes, multi-bodega, SEO.
3. **Mantener como referencia, no como fuente de código**: `multi-tenant-pos-saas` (arquitectura de plataforma) y `bagisto` (dominio e-commerce). No adoptar microfrontends ni reescribir en Laravel.
4. **No usar código de `OpenPOS`** por GPL-3.0. Solo tomar ideas (NFC, KDS, cola offline). YAHPOS ya cubre jsPDF/ZXing, por lo que el valor incremental es bajo.
5. **YAHPOS sigue siendo el único con SII + voucher + offline-first + hardware + IA**. Ningún repo lo supera en dominio Chile. El foco debe ser consolidar corrección (dinero, RLS, tests) y UX e-commerce (CMS, tracking, promociones), no perseguir features de retail genérico.

**Próximo paso sugerido**: crear tickets para los items de "Alta prioridad / bajo-medio esfuerzo" (sección 6) y ejecutar una auditoría de floats en dinero + reportes UTC antes de certificación SII.

---

## 9. Adaptación a Chile (filtro de relevancia)

Las ideas anteriores se filtraron para el contexto chileno (SII, CLP sin decimales, voucher, POS local). Lo asiático/europeo se descarta o se adapta.

### 9.1 Relevantes y adaptables (prioridad Chile)
| Idea                                          | Fuente     | Adaptación Chile                                                                               |
| --------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------- |
| Dinero en enteros (pesos, sin decimales)      | retailflow | CLP no tiene centavos; IVA/descuentos se redondean a peso entero según SII.                    |
| Business date America/Santiago                | retailflow | Reportes y corte de caja por día local, no UTC.                                                |
| RLS tests por tabla en CI                     | retailflow | Falla si olvidan ENABLE RLS en migraciones.                                                    |
| `getUser()` en middleware + matcher `/api/*`  | retailflow | Evita redirects rotos en API y footgun de seguridad.                                           |
| Tenant consistency triggers (service role)    | retailflow | YAHPOS usa service role en API; replicar.                                                      |
| Column-level REVOKE (costos/PIN)              | retailflow | Ocultar `cost_price` a cashier.                                                                |
| Audit log doble actor                         | retailflow | Actor + sesión para PIN counter-login.                                                         |
| `writeAuditLog()` nunca lanza                 | retailflow | No bloquear venta por log.                                                                     |
| Shift reconciliation con varianza             | retailflow | Mejora de caja (apertura/cierre).                                                              |
| Abstracción de pasarelas de pago              | bagisto    | Unificar Webpay/TUU/MercadoPago/SumUp/Getnet.                                                  |
| Flujo RMA / devoluciones                      | bagisto    | Mejora post-venta.                                                                             |
| Multi-bodega / fuentes de inventario          | bagisto    | Extender sucursales.                                                                           |
| Motor de promociones/reglas                   | bagisto    | Cupones, descuentos por regla.                                                                 |
| Variantes y atributos de producto             | bagisto    | Matriz de opciones.                                                                            |
| SEO: sitemap + robots                         | bagisto    | Completar SEO del shop.                                                                        |
| Public order tracking `/track/[code]`         | scarpar    | Mejora UX e-commerce.                                                                          |
| Onboarding wizard para crear org              | scarpar    | Mejora signup SaaS.                                                                            |
| Recibos multi-formato (80mm, 4x6, Code128)    | scarpar    | Tomar estilos; YAHPOS ya usa jsPDF.                                                            |
| CMS page builder con versionado               | scarpar    | Mejora del editor inline.                                                                      |
| Settings engine centralizado                  | scarpar    | Org-level config tipada.                                                                       |
| Khata / cuenta corriente clientes             | retailflow | Sistema de fiado (crédito informal) con límites y aging. Útil para ferreterías/distribuidoras. |
| Migración gradual SQLite→cloud (cola offline) | openpos    | Refuerza offline-first.                                                                        |

### 9.2 No relevantes para Chile (descartar o adaptar fuertemente)
| Idea | Fuente | Por qué no aplica |
|---|---|---|
| Mushak 6.2/6.3 (registro IVA Bangladesh) | scarpar | Impuesto bangladeshí; Chile usa SII/DTE. |
| bKash/Nagad (pagos móviles Bangladesh) | scarpar | No existen en Chile. |
| Courier adapters Steadfast/Pathao | scarpar | Couriers bangladeshíes. |
| Multi-moneda / multi-idioma | bagisto | Chile-only por ahora. |
| Khata (si no se requiere fiado) | retailflow | Solo si el negocio lo necesita. |
| NFC auth / KDS | openpos | Solo food service + hardware adicional. |
| B2B cuentas empresa/cotizaciones | bagisto | Solo si target B2B. |
| Microfrontends / monorepo | zineddine | Solo si escala exige. |

### 9.3 Prioridad para YAHPOS (Chile)
1. **Auditoría de dinero (floats/redondeo)** → bloqueante para certificación SII.
2. **Business date Santiago en reportes** → evita errores de corte de caja.
3. **RLS tests en CI + tenant consistency triggers** → seguridad.
4. **Abstracción de pasarelas de pago** → reduce duplicación.
5. **RMA, promociones, variantes, multi-bodega** → valor para e-commerce.
6. **SEO (sitemap/robots), public tracking, onboarding** → adquisición de clientes.
7. **Recibos multi-formato** → UX POS.

**Conclusión:** el análisis original se mantiene, pero para Chile el foco debe ser **corrección de dinero/RLS (SII)** primero, luego **UX e-commerce** (tracking, promociones, SEO), y solo después features de retail genérico (khata, B2B, multi-moneda).
