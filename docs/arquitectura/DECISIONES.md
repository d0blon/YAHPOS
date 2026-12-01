# Decisiones de Arquitectura — YAHPOS!

Registro de decisiones (ADR-ligero). **Una decisión no cambia el código por sí sola**: cuando afecta zonas rojas,
estructura de carpetas o el modo de trabajo del dueño, queda marcada `PROPUESTA` hasta que él la ratifique.

Estados: `ACEPTADA` (vigente) · `PROPUESTA` (requiere ratificación del dueño) · `SUPERADA` (reemplazada por otra).

---

## ADR-001 — Jerarquía de fuentes de prioridad

**Fecha:** 2026-11-23 · **Estado:** ACEPTADA · **Origen:** `t_33735507`

**Contexto.** Hoy conviven tres inventarios que se contradicen: 68 tarjetas del tablero, `D-001`…`D-010` en
`REGISTRO_BUGS.md` y 42 gaps con evidencia en vivo en `multitenancy-analysis.md` v1.1. El tablero, además, tiene
14 tarjetas `blocked` por caída de worker (no por bloqueo real), y sólo 3 de los 7 P0 del análisis tienen tarjeta.

**Decisión.** La prioridad se resuelve con este orden, y no con el orden de llegada de las tarjetas:

1. **P0/P1 del análisis multi-tenant v1.1** (`docs/operacion/multitenancy-analysis.md` §4) — tienen evidencia en vivo.
2. **`D-###` del registro de bugs** que sigan vigentes (verificados contra código, no contra el documento).
3. **Tarjetas del tablero**, re-triadas: una tarjeta `blocked` por `managed worker lost` **no** cuenta como bloqueo.
4. Todo lo demás (ideas, roadmap, docs).

**Consecuencias.** El backlog priorizado vive en `docs/planes/BACKLOG_CONSOLIDADO_2026-11-23.md`, no en la columna
"Backlog" del tablero. Cada sprint debe re-verificar la vigencia de sus P0 contra el código (no citar el documento).

---

## ADR-002 — Congelar el despacho de implementación hasta consolidar el árbol

**Fecha:** 2026-11-23 · **Estado:** PROPUESTA · **Origen:** `t_33735507`

**Contexto.** El 2026-11-23 se despacharon ~60 tarjetas sobre **un solo árbol de trabajo**. Resultado medido a las
19:16: 35 archivos modificados + 2 staged + 54 sin rastrear; el checkout está en la rama `backend/t_4cf2070e`,
**2 commits atrás de `main`**; `main` está **7 commits adelante de `origin/main` sin push**; `043`/`044` anunciadas
por `t_4823c059` **no existen** (trabajo perdido); 14 tarjetas quedaron `blocked` por crash con trabajo a medias.
Los gates oscilan entre corridas porque otros workers editan los mismos archivos.

**Decisión.** Antes de despachar cualquier tarjeta de implementación nueva:

1. Commit por área desde el árbol actual (`sii`, `ui`, `migrations`, `docs`, `scripts/ci`) — sin mezclar áreas.
2. Checkout de una rama nueva **desde `main`** (o merge de `main` en la rama actual) para que la base incluya
   `f0af69e` y `87aa8f9`.
3. `git push` sólo con autorización explícita del dueño.
4. Re-medir el gate (tsc/jest/build) sobre el árbol commiteado y dejar la salida fechada.

Criterio de salida del congelamiento: `git status --short` sin entradas de trabajo huérfano + HEAD contiene `main`.

**Consecuencias.** El paralelismo se limita a archivos disjuntos; las zonas rojas se serializan (§ADR-005).
Se acepta perder velocidad de despacho a cambio de que los gates signifiquen algo.

---

## ADR-003 — Numeración y propiedad única de migraciones

**Fecha:** 2026-11-23 · **Estado:** ACEPTADA

**Contexto.** `041` fue reclamada dos veces (SII la usó para `dte_documents_lifecycle`; la auditoría RLS la propuso
para `rls_role_scoped_policies`). `042` quedó para `stores.domain_verified`. `043`/`044` fueron anunciadas en un
comentario y nunca se escribieron. Dos policies permisivas sobre la misma tabla se combinan con `OR` y **reabren**
el agujero que se quería cerrar.

**Decisión.** Numeración reservada y con un solo dueño por archivo:

| Rango | Contenido | Dueño |
|---|---|---|
| `041_dte_documents_lifecycle.sql` | ciclo de vida DTE (SII) | sii |
| `042_stores_domain_verified.sql` | columna `domain_verified` | backend |
| **`043_rls_role_scoped_policies.sql`** | **gates de rol + RLS por comando** (P0-4, P1-2, P1-7, P1-8, P1-11) y `handle_new_user` (P0-3) | **uno solo** |
| `044_storage_buckets_and_policies.sql` | buckets/policies de Storage (P2-9) | backend |
| `045+` | reproducibilidad de esquema (P0-6) y contenciones posteriores | infra |

Reglas: (a) ninguna migración se escribe desde dos tarjetas; (b) toda migración nueva lleva post-condición
fail-closed y rollback manual; (c) `041`/`042` **no se aplican** hasta que exista acceso a la base del dueño.

**Consecuencias.** `t_aadbf4ee` pasa a `044` (no `042`, como proponía su comentario). La auditoría RLS deja de
proponer `041`.

---

## ADR-004 — `withAuth({ roles })` es la única matriz de autorización intra-tenant

**Fecha:** 2026-11-23 · **Estado:** PROPUESTA · **Origen:** P1-9

**Contexto.** `src/lib/api-utils.ts:41` implementa `withAuth({ roles })` con `STAFF_ROLES`/`MANAGEMENT_ROLES`, pero
**sólo 2 de las 31 rutas** que usan `withAuth` pasan roles (`orders`, `settings`). El resto valida sesión+tienda y
deja pasar a un `customer` a operaciones de POS, catálogo y pagos (P0-3 del análisis, probado en vivo).

**Decisión.** Los roles se declaran **en la ruta**, siempre con `withAuth({ roles: ... })` y las constantes del
módulo. Ninguna ruta implementa comparaciones de rol inline ni listas propias. La RLS es la segunda capa, no la
única: `043` reproduce la misma matriz en SQL.

**Consecuencias.** El trabajo de `t_f91f8a8b` se re-despacha con alcance "19 rutas mutantes", criterio medible
(`grep -rl "withAuth({ *roles" src/app/api | wc -l` pasa de **2 a 21**: las 19 nuevas + `orders` y `settings`) y un
test negativo por ruta crítica.

---

## ADR-005 — Zonas rojas: un dueño a la vez y golden test byte-idéntico

**Fecha:** 2026-11-23 · **Estado:** ACEPTADA

**Contexto.** `src/proxy.ts` recibió 4 cambios simultáneos (config raíz, CSP, tenant, rate limit) y
`src/lib/sii/engine.ts` cambió 42 líneas "sin que el worker tocara el archivo". Ambos son zonas rojas.

**Decisión.** `proxy.ts`, `middleware.ts`, `lib/supabase.ts`, `SaaSProvider.tsx` y `lib/sii/engine.ts`:

- tienen **un solo dueño por ola**; ninguna otra tarjeta los edita en paralelo;
- cualquier cambio exige **autorización explícita del dueño** (la de `D-008` se dio y el cambio se aplicó en
  `2ee9c84`; `proxy.ts` sigue siendo zona roja con un dueño por ola);
- en `engine.ts`/`signer.ts` el cambio exige **golden test byte-idéntico** del XML firmado y del sobre semilla/token
  **antes y después**; sin eso el release es NO-GO.

**Consecuencias.** El parche de `TRUSTED_PROXY_HOPS` (`D-008`) se aplicó en `2ee9c84`; queda como prerrequisito de
deploy `TRUSTED_PROXY_HOPS=1` en Vercel (ver `docs/env.md` §5).

---

## ADR-006 — `D-006` es un NO-GO externo, no una tarea de agente

**Fecha:** 2026-11-23 · **Estado:** ACEPTADA

**Contexto.** El registro describía `D-006` como "PFX no cargado y CAF 39 agotada". La verificación en vivo del
2026-11-23 lo desmiente: el `.pfx` descifra (RUT 21012281-8, vigente), el CAF 39 es real (folios 1–10) y el E2E
contra maullín **se ejecutó** (5 boletas `STATUS 0`). El `folio_actual=11` era contabilidad local contaminada por
68 documentos de prueba. Lo que falta es habilitación del RUT en el portal del SII (error `106`) y CAF de 33/41/52/56/61.

**Decisión.** No se planifica ninguna tarea de agente para "certificar el motor". El estado de `D-006` es
`BLOQUEADO_EXTERNO` y su cierre depende de dos gestiones del dueño. El motor **no se re-implementa** ni se migra a
un engine externo (ver spike `docs/operacion/sii-spike-reporte.md`).

**Consecuencias.** Las tarjetas SII se cierran como "hecho hasta el borde externo" con evidencia, no como bloqueadas.
El release puede ser GO con SII en NO-GO parcial **sólo si** el dueño lo acepta por escrito.

---

## ADR-007 — Un solo veredicto de release, medido sobre el árbol commiteado

**Fecha:** 2026-11-23 · **Estado:** ACEPTADA

**Contexto.** Hoy existen un gate estático (`t_606f79a8`) que corrió sobre un baseline de las 02:21 ya obsoleto y
seis auditorías nuevas que miden lo mismo en paralelo. Ningún resultado describe el entregable.

**Decisión.** Sólo `t_5c1aa730` emite veredicto GO/NO-GO, y lo hace **después** de ADR-002, con: commit hash, fecha,
salida cruda de `tsc`, `jest`, `build` y smoke; migraciones aplicadas verificadas contra catálogo. El resto de las
mediciones son informativas y no se citan como gate.

**Consecuencias.** `t_606f79a8` se cierra como superado. Los gates se miden **por delta** (0 fallos nuevos), no por
total absoluto, porque el baseline de lint/test preexistente no está limpio.

---

## ADR-008 — Triage de tarjetas `blocked` por crash

**Fecha:** 2026-11-23 · **Estado:** ACEPTADA

**Contexto.** 14 de 21 tarjetas `blocked` lo están por `managed worker lost` / `Kanban owner refused` / `No reply`.
Sus comentarios afirman trabajo terminado que en unos casos existe (`042`, design system, informe de certificación)
y en otros no (`043`/`044`).

**Decisión.** Una tarjeta `blocked` por crash no se cierra ni se re-despacha por lo que dice su comentario: se
verifica el **artefacto en el árbol** (archivo, migración, test, salida de comando) y se clasifica en
*hecho* / *parcial* / *perdido*. Sólo las *perdidas* se re-despachan; las *parciales* se re-despachan con alcance
corregido y criterio medible.

**Consecuencias.** Triage cerrado el 2026-11-23: 5 hechas, 4 parciales, 3 perdidas (§3.1 del backlog consolidado).
Ninguna tarjeta se cierra "porque el worker dijo que sí".

---

## ADR-009 — `service_role` es plano de plataforma, no de tenant

**Fecha:** 2026-11-23 · **Estado:** PROPUESTA · **Origen:** P0-1 f3

**Contexto.** 30 instanciaciones de `service_role` en 21 archivos; 11 rutas de API y el motor SII operan con él.
En esas rutas el aislamiento depende de `.eq('store_id', …)` manual: no hay red de RLS. La clave vigente, además,
está comprometida (historial público de GitHub).

**Decisión.** Regla de diseño: `service_role` se usa **sólo** para operaciones de plataforma (administración de
auth, jobs cross-tenant explícitos, provisión). Toda lectura/escritura de datos de un tenant dentro de una request
de usuario va con el **cliente de sesión** y RLS. Excepciones se documentan en el propio archivo con el motivo.

**Consecuencias.** Habilita reducir la superficie a un número medible (objetivo: `createAdminClient()` sólo en
`lib/supabase.ts` y rutas de plataforma). Requiere `043` primero: sin gates de rol, mover rutas al cliente de sesión
las deja **más** expuestas. Orden obligatorio: `043` → ADR-009.

---

## ADR-010 — Esquema de `products`: soft-delete + `updated_at`, y el umbral NO es una columna

**Fecha:** 2026-11-23 · **Estado:** ACEPTADA · **Origen:** `t_36f8d1f7` (drift de `t_21ce5d15`)

**Contexto.** `/api/products` pedía `low_stock_threshold`, `is_active` y `updated_at`; ninguna existe en la base
real (`42703` de PostgREST, catálogo entero en 0). `t_21ce5d15` derivó las tres en código para desbloquear el
catálogo, pero la tabla quedó con dos problemas: (a) el `DELETE` del admin falla con `23503` en cualquier producto
con `inventory` o `order_items` (ambas FKs sin `ON DELETE`), y borrar de verdad rompe `/api/admin/reports`;
(b) el admin muestra cuatro campos que nunca se guardan (`lowStockThreshold`, `isActive`, `isFeatured`, `discount`).
Además `settings.pos_low_stock_threshold` (default de tienda) no se usa en ningún lado: el catálogo cae a un `5`
hardcodeado y los INSERT de `inventory` no siembran `min_stock`.

**Decisión.**

1. **`products.is_active`** (`boolean not null default true`) → `045`. Soft-delete: el `DELETE` del admin pasa a
   `update is_active = false`; ningún lector de venta muestra inactivos; el admin sí los ve y puede reactivarlos.
   Es neutral en comportamiento (todas las filas nacen activas), así que puede aplicarse antes de que los
   consumidores adopten el filtro.
2. **`products.updated_at`** (`timestamptz not null default now()` + trigger `products_touch_updated_at`) → `045`.
   Backfill `updated_at = created_at`. La app deja de exponer `created_at` como `updatedAt`.
3. **`products.low_stock_threshold` NO se agrega.** El umbral es un dato operativo **por sucursal** y ya vive en
   `inventory.min_stock` (único por `product_id+branch_id`). `settings['pos_low_stock_threshold']` es el **default de
   tienda** que se siembra al crear la fila de `inventory`, y es el fallback de lectura antes del `5` constante.
   Un tercer lugar para el mismo número es exactamente el drift que causó el bug.
4. **`isFeatured` y `discount` se eliminan** de `ProductModal` y de `productPatchSchema`: no hay columna ni feature.

**Consecuencias.** Contrato completo en `docs/arquitectura/CONTRATO-PRODUCTS.md` (incluye checklist de los 12
lectores que deben filtrar `is_active`). `045` reserva el rango de numeración de infra (ADR-003) y **no se aplica**
sin autorización del dueño; el rollback está en `supabase/rollbacks/045_*.down.sql` y dropear `is_active` pierde
qué productos estaban retirados. El cableado de código se despacha a backend (API) y frontend (modal) como hijas.

---

## ADR-011 — El techo de un monto CLP lo fija su columna, no el `MontoType`

**Fecha:** 2026-11-28 · **Estado:** ACEPTADA · **Origen:** `t_b15772fe` (sonda de `t_c769f119`, H-14)

**Contexto.** `MONTO_CLP_MAXIMO = 9_999_999_999` (`src/lib/validations/dinero.ts:16`) se presenta como "tope de
`MontoType` (12 dígitos)". La premisa es falsa: `MontoType` es `base="xs:nonNegativeInteger"` con
`totalDigits 18` (`fixtures/dte/schemas/SiiTypes_v10.xsd:563-569`; igual en `EnvioBOLETA_v11.xsd:1218-1224`).
El 9.999.999.999 es un **techo de producto** —4,66× el máximo de un `int32` y cuatro órdenes de magnitud bajo el
límite exacto de JS/JSON (`2^53−1`)—, no un techo legal. Sobre esa confusión, `src/lib/validations/api.ts:33,48,55-61`
valida la caja con el esquema del DTE (`pesosCoercible`), cuyas 7 columnas en `cash_sessions` son `int32`: un payload
de 3.000.000.000 pasa zod y revienta en la DB con `22003` → **500** (`api/cash-sessions/[id]/route.ts:83`). El mismo
desajuste existe en `sii_documents.monto_total` (`INTEGER`, `006:103`), escrito por el motor desde un `MntTotal`
validado a 9.999.999.999 (`engine.ts:543`): el motor firma y después falla al persistir.

**Decisión.** El techo de cada monto CLP se ancla a su dominio, y `max(esquema zod) ≤ max(columna)` es invariante:

1. **Caja = `2_147_483_647`** (capacidad real de la columna). Nuevos `pesosCaja`/`pesosCajaCoercible` para
   `cashSessionOpenSchema`, `cashSessionCloseSchema` y `cashMovementSchema` —este último incluido porque
   `total_incomes`/`total_expenses` (int32) agregan `cash_movements.amount`. **Permanente, sin DDL**: un turno de
   caja no mueve 2.147 millones; si algún día lo hiciera, se pasa la columna a `numeric` + CHECK (la doctrina de
   §1.4), no se sube el validador. Efecto: 500 (`22003`) → 400 con mensaje de campo.
2. **DTE = `numeric` + CHECK en la DB** (`051`): `sii_documents.monto_total` y `mnt_neto|mnt_exe|mnt_iva` pasan de
   `integer` a `numeric` sin escala, con `CHECK (col = trunc(col) AND 0 ≤ col ≤ 9.999.999.999)`. Es el único dominio
   donde > 2,1 mil millones es legítimo y el borde ya lo acepta. **La conversión es a `numeric`, no a `bigint`, por
   el motivo de §1.4 de la propuesta: un tipo entero no puede ser fail-closed con dinero** — el cast de asignación
   `numeric → int4/int8` **redondea en silencio** (`1490.5 → 1491`), así que el CHECK nunca ve el centavo; `numeric`
   es el único tipo que puede representar el valor inválido y, por eso, rechazarlo con `23514`. El cast
   `int4 → numeric` es exacto (un entero no tiene decimales que perder).
3. **`MONTO_CLP_MAXIMO` sigue en 9.999.999.999** para DTE, catálogo, órdenes y pagos, pero su comentario se corrige
   a 18 dígitos y se documenta como techo de producto (10 dígitos por documento).
4. **`shifts`, `products.price_per_kg`, `subscription_tiers.price_clp`: sin cambios** — no tienen escritor. Un
   escritor nuevo o respeta `int32` o ensancha la columna en el mismo handoff. **Medido el 2026-12-01
   (`t_40630ed0`): las tres son `int4` en vivo.** `price_clp` responde `22P02 invalid input syntax for type
   integer` a un literal con decimales vía PostgREST y el OpenAPI la publica como `int32`, mientras
   `products.price` y `ai_usage_logs.cost_usd` (`numeric`) aceptan el mismo literal: el hueco de H-4 (aceptar
   `0.5`) **no existe en el esquema vivo**. Lo que sí existe es **drift de historia**: `012:10` la declara
   `NUMERIC` sin typmod, así que una base reconstruida desde el repo nace `numeric` y sin CHECK, y ahí sí
   acepta `0.5` y negativos. Eso es reproducibilidad (**P0-6**), no dinero: al reconciliar el baseline,
   `price_clp` debe quedar `integer NOT NULL DEFAULT 0 CHECK (price_clp >= 0)` (el `int4` ya prohíbe centavos
   y topa en 2.147.483.647; el CHECK agrega el signo) o `numeric` + CHECK de §1.4 si alguna vez necesita
   centavos. Medición y sondas: `docs/operacion/H4_PRICE_CLP_MEDICION.md`.

**Consecuencias.** `050-B` **no se reescribe** (su tope de 9.999.999.999 sobre las 9 columnas `numeric` sigue vigente
y ya está probado con 68 PASS); `050-A` se retira por `ADR-013`. Queda aceptada una asimetría explícita:
`orders.total` (9.999.999.999) > `cash_sessions.total_*` (2.147.483.647), es decir se puede vender algo que no se
puede cerrar en caja; se acepta porque la brecha está muy por encima de cualquier turno real, el fallo es un 400
accionable y la salida está nombrada (pasar la columna a `numeric` + CHECK).
Propuesta completa y medición: `docs/propuestas/dinero-columnas-contrato.md` §1. Tarjetas: backend (caja) e infra (`051`).

---

## ADR-012 — Semántica de las columnas de dinero sin contrato: unidad explícita y una sola fuente de verdad

**Fecha:** 2026-11-28 · **Estado:** ACEPTADA · **Origen:** `t_b15772fe`

**Contexto.** `050` dejó fuera a propósito 5 columnas de dinero porque no tenían contrato en el código. La
ambigüedad no es de tipos: es de **unidad** y de **propietario**. El caso testigo es `subscription_tiers`: `price`
(`numeric`, sin DDL en el repo, leída por `/upgrade` y `lib/subscriptions.ts`) convive con `price_clp`
(`int32`, creada en `012:10`, leída por `/api/subscriptions` y el admin) y **los valores difieren** (`price` hasta
89.990 en vivo; `price_clp` 45.220/67.830/113.050 según `015`): dos pantallas del mismo producto muestran precios
distintos. En el resto, la duda era si el número es CLP o USD y si admite centavos.

**Decisión.** Unidad declarada por columna, con la acción que corresponde:

| Columna | Unidad | Escala | Acción |
|---|---|---|---|
| `subscription_tiers.price` | CLP | entero | **Deprecada.** Fuente de verdad: `price_clp` (está en el DDL del repo, el nombre lleva la unidad y la lee el que cobra). Congelada: ningún lector nuevo, sin CHECK. `DROP` junto con P0-6, no como tarjeta suelta. |
| `admin_finances.amount` | CLP | entero, ≥ 0 | Signo en `type`, igual que `cash_movements.amount`. Zod en los 2 writers (`financial.ts:88`, `stores.ts:117`) **y** CHECK en la misma ventana. |
| `master_catalog_products.reference_price` | CLP | entero | Informativo. CHECK ya (1.742/1.742 filas enteras). El ingest futuro valida con `pesosCoercible`. |
| `orders.picker_incentive` | CLP | entero, ≥ 0 | **Sin acción**: ya cubierta por 050. Sin writer ni lector ⇒ reservada. |
| `ai_usage_logs.cost_usd` | USD | decimales | **No se toca** (control negativo de los CHECK CLP). |

**Razón de `admin_finances.amount` en CLP.** `getFinancialStatsAction` suma `income` y `expense` en un solo
`profit` (`financial.ts:43-60`) — la aritmética ya asume una moneda, y el ingreso es CLP (suscripciones), así que el
gasto tiene que serlo. El único writer de gastos inserta `data.amount` **sin validar**.

**Razón de `reference_price` en CLP entero.** El argumento que la dejó fuera de 050 ("posible feed con centavos")
no resiste los datos: 0 centavos en 1.742 filas. Y se muestra al lado de `products.price` (CLP entero por
contrato): dos escalas en la misma tabla de la UI es una trampa.

**Consecuencias.** El `DROP` de `price` arrastra el mismo agujero que `limit_products`/`limit_users` (no existen en
ninguna migración) y que la forma de `features` (array en `012:12`, objeto en `lib/subscriptions.ts:9-16`): es
reproducibilidad de esquema (P0-6), no una limpieza de dinero. Los valores comerciales que sobreviven son un dato
del negocio: la tarjeta de migración de lectores **no se aplica** sin confirmación del dueño. Propuesta:
`docs/propuestas/dinero-columnas-contrato.md` §2.

---

## ADR-013 — Una sola `050`: se retira la conversión a `bigint` y queda la de `numeric` + CHECK

**Fecha:** 2026-11-28 · **Estado:** PROPUESTA (la ratifica el dueño) · **Origen:** `t_b15772fe`

**Contexto.** Existen **dos migraciones distintas numeradas `050`**, ambas aprobadas, ambas sin aplicar:

| | `050-B` · `t_c769f119` | `050-A` · `t_6b66bbdb` |
|---|---|---|
| Archivo | `050_dinero_clp_escala.sql` | `050_money_columns_integer_pesos.sql` |
| Efecto | `numeric` + `CHECK (col = trunc(col) AND 0 ≤ col ≤ 9.999.999.999)` en 9 columnas | `numeric → bigint` en 12 columnas (`using round(col)::bigint`), **sin ningún CHECK** |
| Centavos por escritura | `23514` (rechazo) | redondeo silencioso |
| Lab | 68 PASS (PG real) | 49 PASS + 22 PASS (PG real) |
| Aplicación | pendiente del dueño | gated en `t_ffc3fd86` (blocked) |

Es el caso exacto que `ADR-003` prohíbe (dos dueños, un número). Y el desacuerdo no es cosmético: **las dos
implementan filosofías opuestas de fail-closed**.

**Decisión.** Se conserva **`050-B`** y se retira **`050-A`**, porque:

1. **Un tipo entero no puede rechazar un centavo.** El cast de asignación `numeric → int4/int8/numeric(p,0)` redondea
   en silencio (probado en el lab de `050-B`: `1.5 → 2`, `1990.4 → 1990`). Si la columna es entera, el CHECK nunca ve
   el valor original: para cuando evalúa, ya es un entero válido. `050-A` cambia un `numeric` que *rechaza* por un
   `bigint` que *redondea*, y lo documenta como "la base deja de mentir pero tampoco avisa". Para dinero eso es una
   regresión de observabilidad, no una mejora.
2. **`numeric` sin escala es el único tipo que puede representar el valor inválido y, por eso, rechazarlo.** Es la
   doctrina de la casa (fail-closed en las dos capas) y la que `ADR-011` aplica también al DTE.
3. **`050-B` no necesita rewrite ni ACCESS EXCLUSIVE sobre 12 columnas** (sólo `add … not valid` + `validate`), y su
   rollback es trivial (dropear 9 CHECK). `050-A` reescribe 12 columnas y su preflight puede abortar por vistas o
   columnas generadas dependientes.
4. Lo único que `050-A` aportaba —que `MONTO_CLP_MAXIMO` (9.999.999.999) no cabe en `int4`— **no aplica**: `050-B`
   no convierte a `int4`, deja `numeric`, que lo soporta.

**Qué se pierde.** La garantía *de tipo* sobre la integralidad: con `numeric` la integralidad la sostiene un CHECK,
no el tipo. Se acepta a cambio de que el rechazo sea visible (§1.4 de la propuesta).

**Consecuencias.** `t_ffc3fd86` (aplicación de `050-A`) **no debe aplicarse**; la aplicación pendiente pasa a ser la
de `050-B`. La brecha que `050-A` cubría y `050-B` no —`admin_finances.amount`, `master_catalog_products.reference_price`— se
cierra con `052` (ADR-012), y `subscription_tiers.price` queda sin CHECK a propósito (deprecada). El header de
`050-A` y el comentario de `dinero.ts:15` repiten "12 dígitos" para `MontoType`, que en realidad es de 18
(`SiiTypes_v10.xsd:563-569`): corregir al tocar cualquiera de las dos. Propuesta y comparación completa:
`docs/propuestas/dinero-columnas-contrato.md` §0.1 y §1.4.

---

## ADR-014 — El plano 2D guarda centímetros y una sola fuente de dimensión

**Fecha:** 2026-12-01 · **Estado:** ACEPTADA (ratificada por el dueño el 2026-12-01) · **Origen:** `t_512b3341`

**Contexto.** El doc `docs/operacion/futuro/floor-plan-2d-review.md` proponía guardar el layout con columnas
`width_cm`/`depth_cm`, `x`/`y` como esquina **sin rotar** y una grilla de 25 cm. Eso obliga a convertir coordenadas en
cada hit-test y deja dos fuentes de dimensión (columnas + JSON) que pueden divergir. Además, la tarjeta de geometría
(`t_af81bd1e`) describía `rotate90` como "intercambia ancho/alto", que con un render que rota el nodo duplica la
transformación: el fixture no cambia de huella.

**Decisión.** El contrato canónico es `layout JSONB` en **centímetros enteros** con `room.ancho_cm`/`room.alto_cm` como
única fuente de dimensión. `x_cm`/`y_cm` son la esquina del **AABB ya rotado**; `ancho_cm`/`alto_cm` son dimensiones
locales y **no** se intercambian al rotar (el AABB se deriva con `rotacion_deg ∈ {90,270}`). La grilla del MVP es
**10 cm**. `store_floor_plans` usa `branch_id NOT NULL`, FK compuesta `(branch_id, store_id)`, un índice único parcial
para un solo plano publicado por sucursal, versión optimista y RLS con `get_store_id()` + `has_store_role()`.

**Consecuencias.** Los tipos en inglés del doc base quedan superados. Cualquier consumidor que necesite la esquina sin
rotar la calcula desde el centro; no se agregan `width_cm`/`depth_cm`/`grid_cm`. Contrato completo, esquema zod,
DDL/RLS/RPC y evidencia de laboratorio (zod 4.6.7 10/10; PostgreSQL 18 embebido 24/24 en el contrato y 95/95 en la
migración real) en `docs/operacion/futuro/floor-plan-2d-mvp-spec.md`. Nada se aplicó en ningún entorno.

---

## ADR-015 — El plano 2D lo editan solo `owner` y `admin`

**Fecha:** 2026-12-01 · **Estado:** ACEPTADA · **Origen:** `t_9a2f034d` (D-02 del acta de decisiones)

**Contexto.** El contrato de la feature había nacido con la matriz de `MANAGEMENT_ROLES`
(`owner`/`admin`/`manager`, `src/lib/api-utils.ts:10`), mientras el dueño respondió que "owner y admin editan,
trabajadores solo ven". `manager` es *encargado de turno* (`src/lib/constants/roles.ts`), es decir, un trabajador: la
matriz `owner`/`admin`/`manager` le daba escritura y publicación sobre el plano del local.

**Decisión.** La escritura y la publicación del plano usan `owner`/`admin` (más `developer` por el bypass de
plataforma de `has_store_role`, que es soporte, no staff de tienda). `manager`, `cashier` y `warehouse` leen; `customer`
no ve el plano. Se aplica en tres capas con la misma lista: policy `FOR ALL` de `057_store_floor_plans.sql`, guard de la
RPC `publish_store_floor_plan` y `FLOOR_PLAN_WRITE_ROLES` de `src/lib/floorplan/access.ts`.

**Consecuencias.** Es una matriz **más estricta** que la de `branches` y el catálogo: no se puede reutilizar
`MANAGEMENT_ROLES` para esta feature. Si el dueño quiere devolver la escritura a `manager`, hay que cambiar los tres
lugares en el mismo commit (la migración 057 todavía no se aplicó en ningún entorno, así que el cambio es gratis).

---

## ADR-016 — El export PDF del plano 2D: jsPDF perezoso, A4→A3 y exportable sin permiso de edición

**Fecha:** 2026-12-01 · **Estado:** ACEPTADA · **Origen:** `t_9a2f034d` (D-05 del acta) → `t_20762d95`

**Contexto.** D-05 pidió "PNG + PDF". El PNG ya existía (2×, sin grilla ni selección, nombre
`plano-<sucursal>-<fecha>.png`). Para el PDF había tres caminos: imprimir el canvas desde el servidor
(`puppeteer`/print-to-PDF), generar el archivo en el cliente con una librería, o escribir los operadores PDF a mano. El
proyecto ya declara `jspdf` (usada por el PDF del DTE) y `pdf-lib` no estaba en el árbol.

**Decisión.** El PDF se genera **en el cliente con jsPDF** (`^4.2.1`, MIT, ya declarada) como **función pura** sobre el
layout en cm: `renderFloorPlanPdf` no lee el `Stage`, el store ni la cámara. Una sola página: **A4 horizontal**
(841,89 × 595,28 pt) por defecto y **A3 horizontal** (1.190,55 × 841,89 pt) cuando en A4 la escala quedaría bajo
0,2 pt/cm (≈1:142); A3 es el techo y nunca se recorta ni se pagina. Base `CM_TO_PT` = 1 cm = 28,3465 pt, escala contra
el área útil (margen 36 pt, cabecera 40 pt, pie 30 pt) con tope de ampliación 2,5 pt/cm, rotulada `1:N` en el pie.
Metadatos con sucursal, plano y fecha; nombre `plano-<slug-sucursal>-<YYYYMMDD>.pdf` con el mismo helper que el PNG.
El botón **no** se gatea por `canEdit`: exportar es lectura, y el PNG tampoco se gatea; D-02 sólo restringe
mutaciones.

**Consecuencias.** No se agrega dependencia ni se toca el servidor: el PDF es una descarga local, igual que el PNG, así
que tampoco pasa por Storage ni por la API. Payload medido de la librería: 251.586 B gzip / 209.953 B brotli
(`pdf-lib` habría sido 206.632 B gzip); si el chunk integrado supera 300 kB gzip o el `next build` lo arrastra a la
primera carga por un import estático, se cambia a `pdf-lib` sin tocar el contrato de geometría. Queda como deuda
explícita la trazabilidad de quién exporta (marca de agua usuario/fecha), que sería Fase C. Acta completa y mediciones
reproducibles en `docs/operacion/futuro/decision-export-pdf-plano.md`; contrato en
`docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §6.6bis.

