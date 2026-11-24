# Plan de remediación de seguridad — RLS, auth y migraciones (2026-11-23)

**Tarjeta:** t_4823c059 · **Rama:** `backend/t_4823c059` · **Estado:** correcciones listas, **sin aplicar a la base** (el deploy lo autoriza el dueño).
**Fuentes consolidadas (3 auditorías con evidencia real):**

| Informe | Autor | Qué cubre |
|---|---|---|
| `INFORME_AUDITORIA_RLS_2026-11-23.md` (17 hallazgos H-01…H-17) | t_ff460682 | 36 tablas vía PostgREST con 4 identidades |
| `INFORME_AUTH_AUTHZ.md` (21 hallazgos C-01, A-01…A-08, M-01…M-08, B-01…B-04) | t_f2651df2 | authn/authz, secretos, service_role |
| `INFORME_AUDITORIA_MIGRACIONES.md` (30 hallazgos R/S) | t_91efd342 | 39 migraciones ejecutadas en PostgreSQL 18.7 (PGlite) |

**Decisiones de arquitectura aplicables:** `docs/arquitectura/DECISIONES.md` ADR-003 (numeración y dueño único de migraciones) y ADR-004 (`withAuth({ roles })` como matriz única).

---

## 1. Veredicto consolidado

1. **Aislamiento entre tiendas (cross-tenant): correcto y probado** — 0 filas ajenas en 21 tablas con `store_id`. No se toca.
2. **Autorización intra-tenant: rota** — `store_isolation_policy` es `FOR ALL` sin `TO` ni rol: **cualquier** usuario autenticado con `store_id` (incluido `customer`) tenía CRUD sobre toda su tienda. Es la causa raíz de 2 críticos y 2 altos.
3. **El esquema no es reproducible desde cero** — sin baseline fallan 36/39 migraciones; con los scripts base a mano, 21/39 (101 sentencias, 46 en `001`). Las políticas viven repartidas entre `migrations/` y `scripts/`.
4. **La `service_role` de producción está expuesta en el historial público de GitHub y sigue viva.** Es el único hallazgo que **no se puede cerrar desde el repo**: exige rotación + purga de historial (acción humana, §6).

---

## 2. Hallazgos consolidados y estado (crítico → bajo)

Estados: **FIX-043** = migración `supabase/migrations/043_rls_role_scoped_policies.sql`; **FIX-CÓDIGO** = cambio en este handoff o ya presente en el árbol; **HUMANO** = requiere al dueño; **DIFERIDO** = con justificación; **INFRA** = workstream de reproducibilidad (P0-6).

### Críticos

| # | Hallazgo (fuentes) | Fix | Estado |
|---|---|---|---|
| C-01 | `service_role` de producción en historial público de `github.com/d0blon/YAHPOS`, **activa** (RLS H no lo cubre; AUTH C-01) | Rotar JWT secret + actualizar Vercel + `git filter-repo` + purge; ver §6 | **HUMANO (bloqueante de producto)** |
| C-02 | `store_isolation_policy` sin rol en 23 tablas: `customer` con CRUD total (RLS H-01; AUTH A-01/A-02/A-03/A-04/A-05/A-07 capa DB) | Políticas por comando y rol en `043` §4–§13 | **FIX-043** |
| C-03 | `store_api_keys`: cualquier miembro inserta su propia API key y opera `/api/v1/bot/*` con `service_role` (RLS H-02, probado 201) | `043` §7: SELECT solo owner/admin/developer, **cero DML de cliente** | **FIX-043** |
| C-04 | `profiles`: PII de toda la tienda + `DELETE` por cualquier miembro (RLS H-03) | `043` §5: self + staff; DELETE owner/admin/manager/developer | **FIX-043** |
| C-05 | `user_stores`: política auto-referencial → **42P17 en toda lectura authenticated** (MIG S-01) | `043` §3: helper `is_store_member()` DEFINER + 5 políticas | **FIX-043** |

### Altos

| # | Hallazgo | Fix | Estado |
|---|---|---|---|
| A-01 | `settings`: cualquier miembro sobrescribe/borra secretos de pasarela (RLS H-04; AUTH A-01) | `043` §6: escritura owner/admin/manager; lectura se mantiene de tienda (ver §4.2) | **FIX-043 (lectura diferida)** |
| A-02 | `orders` UPDATE de `payment_status` por `customer` (fraude) (AUTH A-02) | `043` §4: UPDATE solo staff; `POST /api/orders` ya fuerza `pending` al ecommerce; webpay confirma con `service_role` | **FIX-043 + FIX-CÓDIGO** |
| A-03 | `GET /api/orders` exponía órdenes del tenant con PII (AUTH A-03) | Filtro `user_id` para no-staff en la ruta + `043` §4 SELECT staff/own | **FIX-CÓDIGO + FIX-043** |
| A-04 | Auto-upgrade de plan en `subscriptions` (AUTH A-04) | Ruta devuelve 403; `043` §13 revoca `INSERT/UPDATE/DELETE` a `authenticated` | **FIX-043** |
| A-05 | `stores.config` con `supervisorPin` en claro, legible por cualquier miembro (AUTH A-05) | Requiere mover el PIN a `supervisor_pin_hash` + actualizar el chequeo del POS; cerrar `stores.SELECT` rompería `authStore` (lee `tier` como cliente) | **DIFERIDO** (§7) |
| A-06 | `auth/register` borra perfil ajeno por RUT y transfiere puntos (AUTH A-06) | `POST /api/orders` ya no acredita/canjea puntos a terceros desde un pedido online (solo staff POS). Falta eliminar el `delete` por RUT en register | **PARCIAL + DIFERIDO** |
| A-07 | Escrituras de datos maestros sin gate de rol (products, terminals, inventory, customers/verify) (AUTH A-07) | `043` §10–§11 restringe en DB; el gate por ruta es de t_f91f8a8b (bloqueada, ver §7) | **FIX-043 parcial** |
| A-08 | Consola developer sin rate-limit/lockout y HMAC con fallback a `SUPABASE_SERVICE_ROLE_KEY` (AUTH A-08) | `074`/dev-auth es de t_f91f8a8b | **DIFERIDO** |
| A-09 | `sii_folios`/`sii_documents`/`sii_config` accesibles a toda la tienda (RLS H-05) | `043` §8: lectura roles SII; escritura management (documentos: operación) | **FIX-043** |
| A-10 | `stores` invoca `auth.get_merchant_id()` inexistente (MIG S-02) | `043` §9: se elimina la política rota | **FIX-043** |
| A-11 | `cash_movements` quedó con `auth.get_store_id()` por fallo de 026 (MIG S-03) | `043` §11: políticas de staff con `public.get_store_id()` | **FIX-043** |
| A-12 | Doble CHECK de roles bloquea `picker` (MIG S-06, 23514 verificado) | `043` §2 normaliza a un único `check_role` | **FIX-043** |
| A-13 | 7 tablas sin DDL en el repo; 10 con DDL fuera de `migrations/` (RLS H-06; MIG R-01…R-05) | Baseline `pg_dump --schema-only` + mover `scripts/*.sql` | **INFRA (P0-6)** |

### Medios

| # | Hallazgo | Fix / estado |
|---|---|---|
| M-01 | 040 no aplicada; `is_platform_role()` ejecutable por anon (RLS H-07, M-04) | `043` §15 revoca `EXECUTE` a public/anon y fija `search_path`; la parte de Storage va en 044 | **FIX-043 parcial** |
| M-02 | Políticas que confían en el claim JWT `role` (RLS H-08) | `043` §5/§9 las dropea (`admin_total`, `manager_profile_access`, `Developers see all stores`) | **FIX-043** |
| M-03 | `auth_rls_initplan` en 9 tablas (RLS H-10, MIG S-09) | `043` usa `(select public.get_store_id())` en todas las políticas nuevas | **FIX-043** |
| M-04 | `anon` recibe 401 al evaluar funciones sin grant (RLS H-09) | Se mantiene el grant de `get_store_id()` a PUBLIC a propósito (0 filas > 401); documentado | **DIFERIDO consciente** |
| M-05 | `tenant_update_own_profile` impedía al staff editar su perfil (MIG S-07) | `043` §5 separa `self` y `staff` | **FIX-043** |
| M-06 | Errores internos filtrados al cliente (AUTH M-06) | Rutas migradas usan `internalError()` con `errorId`; tests alineados | **FIX-CÓDIGO (ya en árbol)** |
| M-07 | Lecturas sin gate de rol (PII/finanzas) (AUTH M-07) | `043` la resuelve en DB para profiles/orders/payments/SII | **FIX-043** |
| M-08 | `subscription_tiers USING(true)`, `master_catalog_products` global, catálogos sin policies (RLS H-11/H-12/H-14, MIG S-04/S-05) | `043` §14: REVOKE + deny en `store_settings`, `catalogo_global*`, `master_catalog_submissions`; tiers global por diseño | **FIX-043 parcial** |
| M-09 | 27/38 FKs sin índice; 9 tablas con policy por `store_id` sin índice (MIG S-03 índice) | `045`+ (infra) | **INFRA** |
| M-10 | 012/017/023/026 no idempotentes (42710 verificado) | No se tocan (deuda de reproducibilidad) | **INFRA** |

### Bajos / informativos

| # | Hallazgo | Estado |
|---|---|---|
| B-01 | Certificado/clave de prueba versionados (AUTH B-01) | **Resuelto antes**: `e986b65` dejó de trackear `test.pfx`; `fixtures/dte/*.pfx` está ignorado y no hay `.pfx/.key/.pem/.env` trackeados (verificado) |
| B-02 | CSRF, `httpOnly:false`, redirect HTTPS en edge, TTL JWT, refresh tokens (AUTH B-02…B-04, M-02/M-03) | Sin cambios; fuera de alcance de esta migración |
| B-03 | Escrituras concurrentes de otro agente en producción (RLS H-16) | Proceso, no código: coordinar ventana de aplicación |
| B-04 | `store_settings` tabla muerta, funciones `sync_product_*`, `catalogo_global` (RLS H-13, MIG S-05) | `043` §14 REVOKE+deny |

---

## 3. Qué se aplicó en este handoff

### 3.1 Migración `043_rls_role_scoped_policies.sql` (no aplicada a la base)

Una sola migración, una sola transacción, idempotente, con **post-condiciones fail-closed**. Dueño único según ADR-003. Contenido:

1. **Helpers** `current_store_role()`, `has_store_role(text[])`, `is_store_member(uuid,text[])` — `SECURITY DEFINER` + `search_path = public, pg_temp`, `EXECUTE` revocado a `public/anon`.
2. **Normalización del CHECK de roles** (incluye `picker`).
3. **`user_stores`** sin recursión (5 políticas con helper DEFINER).
4. **`orders`/`order_items`/`payments`**: staff vs propio; INSERT de pedido solo con `user_id = auth.uid()`; UPDATE de estado solo staff; sin escritura de cliente en `payments`.
5. **`profiles`**: self + staff (select/update), DELETE de gestión; sin INSERT de cliente.
6. **`settings`**: escritura de gestión, lectura de tienda (decisión §4.2).
7. **`store_api_keys`**: lectura owner/admin/developer, cero DML.
8. **SII**: lectura operativa; escritura management (documentos: operativa).
9. **`stores`**: se elimina la política rota (`auth.get_merchant_id()`), UPDATE de gestión.
10. **Catálogo/operación**: lectura de tienda + escritura de gestión (products, categories, inventory, terminals, branches, mappings, ajustes pendientes).
11. **Caja/turnos/logs**: lectura y escritura de staff.
12. **`pos_drafts`**: solo el dueño del borrador.
13. **`subscriptions`**: SELECT de tienda + `REVOKE INSERT/UPDATE/DELETE` a anon/authenticated.
14. **Tablas internas**: `REVOKE ALL` + deny explícito.
15. **`search_path`** fijo y `EXECUTE` recortado en funciones SECURITY DEFINER.
16. **Post-condiciones** (abortan la transacción): RLS+FORCE en cada tabla tocada; **ninguna política PERMISSIVE fuera de la lista prevista** (evita el `OR` que reabre el agujero); ninguna referencia a `auth.get_*_id`; helpers con DEFINER+search_path; `subscriptions` sin DML; `store_api_keys` sin escritura.

Rollback manual: `supabase/rollbacks/043_rls_role_scoped_policies.down.sql` (degrada a la línea base; solo con autorización del dueño).

### 3.2 Código (3 archivos + 3 tests)

| Archivo | Cambio | Motivo |
|---|---|---|
| `src/app/api/orders/route.ts` | Efectos privilegiados de la venta (payments, order_items, stock de products/inventory, enlace DTE, puntos) pasan a `createAdminClient()` **después** de la autorización de la ruta. La orden se sigue insertando con RLS (`user_id = auth.uid()`). La acreditación de puntos solo ocurre en ventas de POS (staff). | Sin esto, 043 rompería el checkout y permitiría manipular stock/puntos desde el cliente |
| `src/app/api/payments/webpay/commit/route.ts` | Confirmación con `service_role` y columnas reales (`payment_status='paid'`, `status='completed'`) | `payment_data` y `status='PAID'` no existen en la tabla: la confirmación fallaba siempre (A-02) |
| `src/app/api/payments/webpay/status/route.ts` | Ídem | Ídem |
| `src/app/api/orders/__tests__/route.test.ts` | Mock de `createAdminClient` | Mantener el contrato de tests tras el cambio |
| `src/app/api/subscriptions/__tests__/route.test.ts` | Expectativas alineadas a `internalError()` (M-06) y `Perfil sin tienda` | Tests rotos por el cambio de `api-utils` de t_f91f8a8b |
| `src/app/api/__tests__/typed-routes.test.ts` | Los tests de `/api/settings` mockean `withAuth` y el builder soporta `.limit()` | Ídem |

> Nota de coordinación: `t_f91f8a8b` (gates de rol en 19 rutas) está **blocked** tras un crash. Su trabajo parcial (`withAuth({roles})` en `orders`/`settings`, register/developer pendientes) sigue en el árbol sin commit. Este handoff **no** reescribe su alcance; la RLS de 043 es la segunda capa que lo cubre en DB.

### 3.3 Secretos

- **Árbol de trabajo limpio**: `git grep` de JWT/`BEGIN PRIVATE KEY` solo devuelve ejemplos en `docs/env.md` y `src/lib/env.ts` (placeholders). `scratch/generar-dd-correcto.ts` construye el PEM en runtime desde componentes del CAF (falso positivo).
- **No hay** `.env`, `.pfx`, `.key`, `.pem` trackeados; `fixtures/dte/emisor-prueba.pfx` está ignorado.
- Lo que **sigue abierto** es el historial de Git (C-01): rotación y purga son acción humana (§6).

---

## 4. Decisiones de diseño que se desvían de las auditorías (y por qué)

### 4.1 Roles alineados a `src/lib/constants/roles.ts`
Las políticas usan las mismas listas que el código: `owner/admin/manager` (gestión), `+cashier` (staff), `owner/admin/manager/cashier/developer` (operación SII), `owner/admin/developer` (SII management). Evita otra fuente de verdad.

### 4.2 `settings` mantiene lectura de tienda
La auditoría pedía lectura solo de gestión. **No se aplicó**: el checkout online y las pasarelas (`src/lib/payments/transbank.ts`, `src/app/api/payments/*`, `POST /api/orders`) leen `settings` con la sesión del cliente; cerrar el SELECT rompería la compra. La escritura sí quedó cerrada (era el vector real). **Deuda**: mover la lectura de secretos a `service_role` y recién ahí restringir SELECT.

### 4.3 `orders` INSERT propio en lugar de “solo staff”
Un `customer` debe poder crear su pedido online. Se permite `INSERT` con `user_id = auth.uid()`; la ruta fuerza `payment_status='pending'` y `source='ecommerce'` para no-staff.

### 4.4 `profiles` UPDATE de staff
La venta POS acredita `loyalty_points` sobre el perfil del cliente (`src/app/api/orders/route.ts`). Se permite UPDATE de staff en su tienda; el trigger `tr_protect_profile_role_store_id` sigue bloqueando `role`/`store_id`.

### 4.5 No se revoca `EXECUTE` de `get_store_id()` a `anon`
Las políticas lo evalúan; revocarlo devolvería 401 en vez de 0 filas (H-09). Se documenta como deuda consciente.

---

## 5. Validación ejecutada (evidencia real)

Harness: **PGlite 0.5.17 (PostgreSQL 18.7/WASM)**, reutilizando el andamio de t_91efd342 (bootstrap Supabase-like + scripts base + 39 migraciones). El esquema reconstruido arrastra los 111 fallos de drift ya documentados; se completaron las tablas sólo-vivas (`settings`, `store_api_keys`, etc.) con las columnas reales del OpenAPI de producción.

Resultados (`validate-043.json` adjunto):

| Prueba | Resultado |
|---|---|
| Aplicación 1.ª de 043 | **OK** (transacción completa, post-condiciones incluidas) |
| Aplicación 2.ª (idempotencia) | **OK** |
| Políticas PERMISSIVE fuera de la lista | **0** |
| Referencias a `auth.get_store_id/get_merchant_id` en políticas | **0** |
| `authenticated` con DML sobre `subscriptions` | **ninguno** (solo SELECT) |
| `customer` → `select count(*) profiles` | **1** (solo su fila; antes 4 de la tienda) |
| `customer` → `select count(*) orders` | **1** (solo el suyo) |
| `customer` → INSERT `settings` | **42501** (RLS) |
| `customer` → INSERT `store_api_keys` | **42501** (RLS) |
| `customer` → UPDATE `orders.payment_status` | **0 filas** |
| `customer` → INSERT orden a nombre de otro user | **42501**; a su nombre **OK** |
| `customer` → INSERT `subscriptions` | **permission denied** |
| `customer` → `select user_stores` | **0 filas sin 42P17** |
| `cashier` → SELECT products / sii_folios | **200 lógico (1 fila c/u)** |
| `cashier` → INSERT `sii_folios` | **42501** |
| `cashier` → SELECT `store_api_keys` | **0 filas** |
| `owner` → SELECT profiles / orders | **4 / 2** (su tienda) |
| `owner` → INSERT/UPDATE `settings` | **OK** |
| `ownerB` (otra tienda) → SELECT orders / products | **0 / 1** (aislamiento intacto) |
| `anon` → SELECT products | **0 filas** |

**Limitaciones declaradas:** no se ejecutó nada contra la base viva; la reproducibilidad *desde cero* (baseline, 101 sentencias) sigue siendo INFRA/P0-6; PGlite no compila `uuid-ossp`/`pgcrypto` (2 fallos de 040 son del harness).

---

## 6. Acción humana urgente: rotación y purga de la `service_role`

1. **Rotar** el JWT secret del proyecto Supabase (`Settings → API → JWT Settings → Generate new secret`) — invalida la `service_role` y el `anon` actuales.
2. Actualizar `SUPABASE_SERVICE_ROLE_KEY` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en Vercel (Production/Preview) y en `.env.local`.
3. **Purgar historial**: `git filter-repo --path scratch/get_user.ts --path scripts/setup_test_user.mjs --invert-paths` (o `BFG`), `git push --force-with-lease` (coordinar con el equipo) y pedir a GitHub el purge de cachés (`Support → purge cached views`).
4. Verificar que la clave vieja devuelve 401 y que no queda en `git log -S`.
5. Mientras no se rote: la RLS de 043 reduce el blast radius, pero **service_role sigue saltándose RLS**.

---

## 7. Diferido, con justificación

| Tema | Por qué | Dónde sigue |
|---|---|---|
| Baseline de esquema / reproducibilidad desde cero | 101 sentencias en 21 archivos, orden 001↔006, 7 tablas sin DDL. Es un workstream propio (P0-6) y no cabe en una migración correctiva segura | `045+` (infra), ADR-003 |
| `stores.config.supervisorPin` (A-05) | Exige columna `supervisor_pin_hash` + cambiar el chequeo del PIN en el POS; cerrar el SELECT de `stores` rompería `authStore` (lee `tier` como cliente) | Tarjeta nueva (backend) |
| `auth/register` borra perfiles por RUT (A-06) | Requiere cambiar el flujo de registro y su validación por email/OTP | `t_f91f8a8b` (blocked) |
| Gates de rol en 19 rutas + developer console + HMAC (A-07/A-08) | Alcance de `t_f91f8a8b`; criterio medible: `grep -rl "withAuth({ *roles" src/app/api \| wc -l` de **2 → 21** | `t_f91f8a8b` |
| `handle_new_user` con `store_id` desde metadata del cliente (P0-2) | El trigger no tiene Host; la resolución de tienda debe pasar a `app_metadata`/server action | `t_f91f8a8b` + ADR |
| Storage buckets/policies (P2-9) | Fuera de RLS de `public`; enumera el arranque de `sii_files`/`store-logos` | `044` (otra tarjeta) |
| 27 FKs y columnas de policy sin índice | Performance, no seguridad; va fuera de transacción de RLS | `045+` (infra) |
| Errores/CSRF/cookies/HTTPS edge (B-02…B-04) | Sin cambio de comportamiento acordado | Backlog |

---

## 8. Gates ejecutados (árbol compartido, rama `backend/t_4cf2070e` + este workstream)

| Gate | Resultado |
|---|---|
| `npx tsc --noEmit` | **exit 0** |
| `npx eslint` (archivos tocados) | **0 errores** (solo warning de `.eslintignore` deprecado, preexistente) |
| `npx jest` (suite completa) | **58/58 suites, 588/588 tests** |
| `npm run build` | **exit 0** |

**Commits de este workstream:** `931b77f` (helpers `withAuth({roles})`/`internalError` + gates en curso de settings/subscriptions, rescatados del árbol) y el commit `feat(security): 043 RLS por rol + checkout y confirmación de pago server-side` (HEAD de la rama). Rama `backend/t_4823c059`.

### 8.1 Build

`npm run build` (`next build --webpack`): **exit 0**. Salida completa en `build-4823.log` (adjunto).

---

## 9. Orden de aplicación recomendado

1. **Rotar la `service_role`** (§6) — antes o en paralelo; no depende del deploy.
2. Ensayar `043` en un **branch de Supabase** (`supabase branches create rls-043`) y correr la matriz de §5 con identidades reales.
3. Aplicar `043` en producción en ventana de baja actividad (DDL con `FORCE RLS` toma locks breves por tabla).
4. Desplegar el código de §3.2 **antes o junto** con la migración (el checkout nuevo requiere `createAdminClient`).
5. Correr la matriz de verificación de `t_d8e3433e` (QA) rol × operación × tabla.
6. Si algo falla: rollback manual `043_*.down.sql` + revertir el deploy de los 3 archivos.

**No se aplicó nada**: ni SQL contra la base viva ni deploy.

---

## 10. Matriz mínima para QA (`t_d8e3433e`)

| Identidad | Operación | Esperado |
|---|---|---|
| anon | SELECT products/orders/profiles | 200 con `[]` (nunca 500) |
| customer | SELECT profiles | solo su fila |
| customer | SELECT orders | solo las suyas |
| customer | INSERT settings / store_api_keys / subscriptions | 401/403 |
| customer | PATCH orders (payment_status) | 0 filas / 403 |
| customer | SELECT user_stores | 200 sin 42P17 |
| cashier | SELECT products/sii_folios | 200 (su tienda) |
| cashier | INSERT sii_folios / store_api_keys | 403 |
| owner | SELECT profiles/orders/settings | su tienda completa |
| owner | INSERT/UPDATE settings | 200 |
| owner | INSERT store_api_keys | **403** (solo service_role) |
| owner B | cualquier lectura de tienda A | 0 filas |
| authenticated | INSERT/UPDATE/DELETE subscriptions | 401/403 |
| service_role | mismas operaciones | 200 (bypass RLS) |

---

## Anexo — artefactos

- `supabase/migrations/043_rls_role_scoped_policies.sql`
- `supabase/rollbacks/043_rls_role_scoped_policies.down.sql`
- `validate-043.json` (harness), `pre-043-policies.json` (estado previo), `build-4823.log`
