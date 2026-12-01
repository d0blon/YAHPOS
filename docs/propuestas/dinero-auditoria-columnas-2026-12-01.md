# Auditoría de columnas monetarias y normalización CLP

**Tarea:** `t_326f3c50` · **Perfil:** backend · **Fecha:** 2026-12-01
**Proyecto vivo sondeado:** `bddpzqayurvhgpllykku` ("supermercado-sf")
**Alcance:** auditoría de esquema + datos + dependencias, y propuesta técnica para que infra escriba la migración.
**No se aplicó ningún cambio:** todas las sondas fueron `GET` (PostgREST/OpenAPI). Cero `INSERT`/`UPDATE`/DDL.

---

## 0. Resumen ejecutivo

| Pregunta | Respuesta verificada |
|---|---|
| ¿Cuántas columnas monetarias hay? | **29** en 12 tablas: 13 `numeric` (12 CLP + 1 USD de control negativo), 12 `int32` CLP fuera de DTE y 4 `int32` DTE. |
| ¿Existen `orders.subtotal` / `orders.tax`? | **No.** `orders` sólo tiene `total`, `discount`, `shipping_cost`, `service_fee` y `picker_incentive`. El subtotal de línea (`quantity × price`) se deriva y no se persiste; `order_items.price` es el precio unitario. `payments` sólo tiene `amount`. |
| ¿Hay datos sucios? | **No.** Se leyeron 3.750 filas (100% de cada tabla): **0 con centavos, 0 negativas, 0 fuera del tope** en las 29 columnas. Nulos legítimos: 1.761 en `price_per_kg`, 25 en `reference_price`, 2 en `closing_amount`, 73/73 en `mnt_*`. |
| ¿Qué tipo objetivo? | **`numeric` sin escala + `CHECK (col IS NULL OR (col = trunc(col) AND 0 ≤ col ≤ 9.999.999.999))`.** **No** `bigint` ni `numeric(14,0)`: los dos redondean en silencio y vuelven el contrato fail-open (ADR-011/ADR-013). |
| ¿Cuántos CHECK? | **15**: 9 de la `050-B` + 4 de la `051` + 2 de la `052` (todos los `numeric` CLP). |
| ¿La `050` de dinero está en `main`? | **No.** `main` tiene `050_cookie_consents` (aplicada en vivo) y `051_legal_archive`. La `050` de dinero quedó sólo en ramas de infra. El runner filtra por prefijo numérico (`scripts/db-migrate.mjs:151`): una `050_dinero` **se saltaría en silencio**. Hay que renumerar. |
| ¿La `051` de dinero está lista? | Escrita y probada en rama, pero su header está desactualizado: dice que `mnt_neto/mnt_exe/mnt_iva` no existen en vivo. **Hoy existen** (la `041` ya está aplicada). |
| ¿Se puede verificar la escala real (`numeric_precision/scale`)? | **No** desde PostgREST. El OpenAPI no la expone y la sonda de comparación con decimales es inconclusa. El preflight de la migración **debe** imprimir `information_schema` y abortar si `numeric_scale = 0` (CHECK inerte). |

**Decisión propuesta:** una sola migración **`052_dinero_clp_consolidada.sql`** (próximo número libre en `main`) que absorba la `050-B`, la `051` y la `052` de las ramas, con 4 `ALTER COLUMN TYPE` y 15 CHECK. Las ramas `050_dinero_clp_escala`, `051_dinero_dte_numeric` y `052_dinero_columnas_sin_contrato` **no se mergean como están**: sus números chocan con `main`/el tracking vivo.

---

## 1. Método y fuentes

### 1.1 Sondas de solo lectura

| Fuente | Qué aporta |
|---|---|
| `GET /rest/v1/` (OpenAPI de PostgREST) | 39 tablas/vistas expuestas; tipo (`type`/`format`), `required` (proxy de `NOT NULL`), `default` y FKs declaradas en las descripciones. |
| `GET /rest/v1/<tabla>?select=<col>::text` paginado | 100% de las filas, valor exacto como texto (sin pérdida de float). Se agregó en Python con `Decimal`: `min`, `max`, nulos, centavos (`v != trunc(v)`), negativos y ceros. |
| `GET /rest/v1/<tabla>?...&<col>=eq.<literal>` | Intento de detectar el typmod `numeric(p,0)` por comparación con decimales. **Inconcluso** (§11). |
| `git log`/`git show`/`git ls-tree` | Reconstrucción de la `050` perdida, la `051`, la `052`, la rama retirada y el registro de numeración. |
| DDL del repo (`supabase/migrations/**`, `scripts/database_master_init.sql`) | Referencia histórica y dependencias. **No es fuente de verdad del vivo** (§3.3). |

### 1.2 Volumen leído

| Tabla | Filas leídas / total |
|---|---|
| `products` | 1.764 / 1.764 |
| `order_items` | 111 / 111 |
| `orders` | 50 / 50 |
| `payments` | 5 / 5 |
| `cash_movements` | 0 / 0 |
| `cash_sessions` | 2 / 2 |
| `shifts` | 0 / 0 |
| `sii_documents` | 73 / 73 |
| `admin_finances` | 0 / 0 |
| `subscription_tiers` | 3 / 3 |
| `master_catalog_products` | 1.742 / 1.742 |
| `ai_usage_logs` | 0 / 0 |
| **Total** | **3.750 filas** |

### 1.3 Advertencias de lectura

- `required` del OpenAPI se usa como **`NOT NULL` inferido**; no reemplaza a `information_schema.columns.is_nullable`. Se contrastó con el DDL donde existe y coincide (`payments.amount`, `cash_movements.amount`, `sii_documents.monto_total`, `admin_finances.amount`).
- En tablas vacías (`cash_movements`, `shifts`, `admin_finances`, `ai_usage_logs`), “0 centavos / 0 negativos” es trivialmente cierto: no hay filas que violen nada.
- Los `default` son los que expone PostgREST; un `None` significa “sin default”, no “default NULL” necesariamente.

---

## 2. Inventario completo (29 columnas)

### 2.1 `numeric` (12 CLP + 1 USD de control negativo)

| # | tabla.columna | tipo vivo | NOT NULL | default | filas | NULL | centavos | neg | min–max | cobertura |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `products.price` | numeric | sí | — | 1.764 | 0 | 0 | 0 | 0–36.990 | **050-B** |
| 2 | `order_items.price` | numeric | sí | — | 111 | 0 | 0 | 0 | 0–9.990 | **050-B** |
| 3 | `orders.total` | numeric | sí | — | 50 | 0 | 0 | 0 | 700–19.191 | **050-B** |
| 4 | `orders.discount` | numeric | sí | — | 50 | 0 | 0 | 0 | 0–0 | **050-B** |
| 5 | `orders.shipping_cost` | numeric | no | 0 | 50 | 0 | 0 | 0 | 0–0 | **050-B** |
| 6 | `orders.service_fee` | numeric | no | 0 | 50 | 0 | 0 | 0 | 0–0 | **050-B** |
| 7 | `orders.picker_incentive` | numeric | no | 0 | 50 | 0 | 0 | 0 | 0–0 | **050-B** |
| 8 | `payments.amount` | numeric | sí | — | 5 | 0 | 0 | 0 | 3.480–7.690 | **050-B** |
| 9 | `cash_movements.amount` | numeric | sí | — | 0 | 0 | 0 | 0 | — (vacía) | **050-B** |
| 10 | `admin_finances.amount` | numeric | sí | — | 0 | 0 | 0 | 0 | — (vacía) | **052** |
| 11 | `master_catalog_products.reference_price` | numeric | no | — | 1.742 | 25 | 0 | 0 | 239–36.990 | **052** |
| 12 | `subscription_tiers.price` | numeric | sí | — | 3 | 0 | 0 | 0 | 0–89.990 | — (deprecada) |
| 13 | `ai_usage_logs.cost_usd` | numeric | no | 0 | 0 | 0 | 0 | 0 | — (vacía) | — (USD) |

### 2.2 CLP en `int32` fuera de DTE (12)

| # | tabla.columna | tipo vivo | NOT NULL | default | filas | NULL | centavos | neg | min–max | cobertura |
|---|---|---|---|---|---|---|---|---|---|---|
| 14 | `products.price_per_kg` | int32 | no | — | 1.764 | 1.761 | 0 | 0 | 1.290–11.990 | — (ADR-011 c.4) |
| 15 | `cash_sessions.opening_amount` | int32 | no | 0 | 2 | 0 | 0 | 0 | 50.000–70.000 | — (ADR-011 c.4) |
| 16 | `cash_sessions.closing_amount` | int32 | no | — | 2 | 2 | 0 | 0 | — (sólo NULL) | — (ADR-011 c.4) |
| 17 | `cash_sessions.total_cash_sales` | int32 | no | 0 | 2 | 0 | 0 | 0 | 0–0 | — (ADR-011 c.4) |
| 18 | `cash_sessions.total_card_sales` | int32 | no | 0 | 2 | 0 | 0 | 0 | 0–0 | — (ADR-011 c.4) |
| 19 | `cash_sessions.total_transfer_sales` | int32 | no | 0 | 2 | 0 | 0 | 0 | 0–0 | — (ADR-011 c.4) |
| 20 | `cash_sessions.total_incomes` | int32 | no | 0 | 2 | 0 | 0 | 0 | 0–0 | — (ADR-011 c.4) |
| 21 | `cash_sessions.total_expenses` | int32 | no | 0 | 2 | 0 | 0 | 0 | 0–0 | — (ADR-011 c.4) |
| 22 | `shifts.opening_cash` | int32 | no | 0 | 0 | 0 | 0 | 0 | — (vacía) | — (ADR-011 c.4) |
| 23 | `shifts.closing_cash` | int32 | no | 0 | 0 | 0 | 0 | 0 | — (vacía) | — (ADR-011 c.4) |
| 24 | `shifts.total_sales` | int32 | no | 0 | 0 | 0 | 0 | 0 | — (vacía) | — (ADR-011 c.4) |
| 25 | `subscription_tiers.price_clp` | int32 | no | 0 | 3 | 0 | 0 | 0 | 45.220–113.050 | — (ADR-011 c.4) |

### 2.3 DTE en `int32` (4)

| # | tabla.columna | tipo vivo | NOT NULL | default | filas | NULL | centavos | neg | min–max | cobertura |
|---|---|---|---|---|---|---|---|---|---|---|
| 26 | `sii_documents.monto_total` | int32 | sí | — | 73 | 0 | 0 | 0 | 1.000–16.900 | **051** |
| 27 | `sii_documents.mnt_neto` | int32 | no | — | 73 | 73 | 0 | 0 | — (sólo NULL) | **051** |
| 28 | `sii_documents.mnt_exe` | int32 | no | — | 73 | 73 | 0 | 0 | — (sólo NULL) | **051** |
| 29 | `sii_documents.mnt_iva` | int32 | no | — | 73 | 73 | 0 | 0 | — (sólo NULL) | **051** |

> Nota: `mnt_*` no están muertas: `src/lib/sii/dte-repository.ts:279-281` las escribe desde `Encabezado.MntNeto/MntExe/IVA` (con redondeo en la app). Los 73 documentos actuales se emitieron antes de ese camino, por eso están en NULL.

### 2.4 Lo que el inventario no encontró

- **No existe `orders.subtotal` ni `orders.tax`.** El desglose vive en el DTE (`sii_documents.mnt_*`) y en `order_items.price`; el subtotal de línea es derivado.
- **No hay otras columnas monetarias** en las 39 tablas expuestas: el barrido por nombre (`price|amount|total|subtotal|tax|discount|cost|fee|incentive|cash|monto|mnt_|salary|balance|credit|debit|payment|revenue|profit|gross|net`) devolvió 37 columnas, de las cuales 29 son dinero y las otras 8 son texto/estado (`payment_method`, `payment_status`, `cashier_name`, `cashier_id`, `next_payment_date`, `payment_months`, etc.).

---

## 3. Dependencias (índices, FKs, vistas, funciones, RLS)

**Resultado neto: ninguna de las 29 columnas monetarias tiene un índice, FK, vista o función que dependa de ella.** Las dependencias relevantes son de tabla (FK de otras columnas, RLS, grants) y de código (writers/validadores). Detalle:

### 3.1 Índices

- **Ningún índice del repo apunta a una columna monetaria** (`grep -rniE "create (unique )?index.*(price|amount|total|discount|fee|incentive|cost)" supabase/ supabase_setup.sql` → 0 resultados).
- Los índices vivos no son enumerables por PostgREST (no hay acceso a `pg_indexes`). Si existiera alguno, `ALTER COLUMN TYPE` lo reconstruye solo; no es un bloqueante, sí un costo de rewrite.
- El preflight de la `050-B` verifica vistas y columnas generadas, **no índices**. La `052` consolidada debe mantener ese alcance y agregar el gate de tipo/escala (§7).

### 3.2 Foreign keys

Ninguna FK involucra una columna monetaria como origen ni destino. Las FK de las tablas involucradas son:

| Tabla | FK |
|---|---|
| `order_items` | `order_id → orders.id`, `product_id → products.id` |
| `payments` | `order_id → orders.id`, `store_id → stores.id` |
| `cash_movements` | `session_id → cash_sessions.id`, `store_id → stores.id` |
| `cash_sessions` | `terminal_id → terminals.id`, `cashier_id → profiles.id` |
| `shifts` | `store_id → stores.id` |
| `orders` | `branch_id → branches.id`, `sii_document_id → sii_documents.id` |
| `admin_finances` | `store_id → stores.id` |
| `ai_usage_logs` | `store_id → stores.id` |
| `master_catalog_products`, `subscription_tiers` | sin FK |

Consecuencia: `ALTER COLUMN TYPE` sobre `orders.total`/`products.price`/`payments.amount` **no** toca ninguna FK. `sii_documents.monto_total` tampoco es destino de FK; `orders.sii_document_id` referencia `sii_documents.id` (uuid), no el monto.

### 3.3 Vistas

- Las dos vistas expuestas, `catalogo_global` y `catalogo_global_distribuidores`, **no exponen ninguna columna monetaria** (revisadas sus 9 y 8 columnas en el OpenAPI).
- `legal_documents_current` (creada por `051_legal_archive`, **no aplicada** en vivo) lee sólo `legal_documents`; no toca `sii_documents` (la 051 legal usa vínculo blando `document_id`, sin FK).
- No hay ninguna vista conocida que lea `sii_documents.monto_total` ni las 9 columnas de la `050-B`. Aun así, el preflight de la migración debe consultar `pg_depend`/`pg_rewrite` y **abortar** si aparece una vista o columna generada sobre las 4 columnas del DTE (el `ALTER TYPE` no es binary-coercible y las rompería).

### 3.4 Funciones y triggers

- **Ninguna función/trigger del repo lee o escribe columnas monetarias.** `grep -rniE "sum\s*\(" supabase/migrations/*.sql` → 0; `grep -rniE "(update|insert into) (public\.)?orders"` → sólo un `UPDATE` de `store_id` en `001`; no hay triggers sobre `orders`/`payments`/`cash_movements`/`cash_sessions`.
- Los 20 RPC expuestos (`reserve_folios`, `get_next_folio`, `increment_product_stock`, `delete_store`, PIN, roles, `purge_expired_cookie_consents`, etc.) **no tocan dinero**.
- `security_audit_log` (035) audita `profiles`, `stores` y `sii_config`; no audita tablas de dinero.

### 3.5 RLS y grants

- Las tablas tienen RLS a nivel de tabla; no hay policies por columna. La migración **no debe** tocar policies, `GRANT`/`REVOKE`, `FORCE RLS` ni `SECURITY DEFINER`.
- `service_role` bypassa RLS; el borde HTTP usa `createClient()`/`createAdminClient()` según el caso. El CHECK es la última capa y aplica a todos los roles, incluido `service_role`.

### 3.6 Dependencias de código (contrato de aplicación)

| Grupo | Validador / writer | Estado |
|---|---|---|
| 9 columnas `050-B` | `src/lib/validations/dinero.ts` (`pesos`, `pesosCoercible`, `pesosPositivos`) + rutas de productos/órdenes/pagos/caja | `f913812` (H-01..H-03) endureció el borde; `0383b46` separó el techo de caja (`MONTO_CAJA_MAXIMO`) |
| `admin_finances.amount` | `financial.ts:88` y `stores.ts:117` con `pesosPositivos`/`pesos` | `c04d728` (t_62270a38) mergeado: prerequisito de la `052` cumplido |
| `sii_documents.monto_total` | `engine.ts:543` desde `MntTotal` validado con `pesos`; `dte-repository.ts` para `mnt_*` | `f913812` + `pesos` |
| `subscription_tiers.price_clp` | `api/subscriptions/route.ts`, admin | sólo lectura; `price` deprecada (ADR-012) |
| `ai_usage_logs.cost_usd` | logging de IA | USD; **exenta** de CHECK CLP (control negativo) |

---

## 4. La `050` perdida: reconstrucción desde git

### 4.1 Qué pasó

Existieron **dos migraciones distintas numeradas `050`**, ambas aprobadas y ninguna aplicada:

| | `050-B` (se conserva) | `050-A` (se retira) |
|---|---|---|
| Archivo | `050_dinero_clp_escala.sql` | `050_money_columns_integer_pesos.sql` |
| Rama / commit | `infra/t_c769f119` @ `8198213` | `infra/t_6b66bbdb` @ `8de77df` (rama rebobinada a `2fffe23`) |
| Efecto | `numeric` + `CHECK (col = trunc(col) AND 0 ≤ col ≤ 9.999.999.999)` en 9 columnas | `numeric → bigint` en 12 columnas con `using round(col)::bigint`, **sin CHECK** |
| Ante centavos | `23514` (rechazo visible) | redondeo silencioso |
| Lab | 68 PASS en PostgreSQL real | 49 PASS + 22 PASS |
| Estado | escrito, probado, **sin aplicar** | retirado; el commit sigue existiendo como objeto colgante, ninguna ref contiene el archivo |

**Verificación ejecutada:**

```text
git log --oneline -3 infra/t_c769f119   → 8198213 (050-B) ← f913812
git log --oneline -3 infra/t_b4a67944   → d49e14f (051) ← 8198213
git log --oneline -3 infra/t_1d2fcde7   → 7cfe4d9 (052) ← d49e14f
git cat-file -t 8de77df                 → commit (050-A, colgante)
# barrido de todas las refs buscando 050_money_columns_integer_pesos.sql → sin salida
```

`ADR-013` (en `docs/arquitectura/DECISIONES.md`, **untracked**) decide conservar `050-B` y retirar `050-A`. Su estado formal es **PROPUESTA** (la ratifica el dueño), pero la operación ya se ejecutó: la rama `infra/t_6b66bbdb` fue rebobinada y el registro de numeración de `infra/t_2088374a` (`supabase/migrations/README.md`) declara a `050-B` como la única `050` válida. **Ese README no está en `main`.**

### 4.2 Convenciones reconstruidas (las que debe heredar la `052`)

1. **Nombre del CHECK:** `chk_<tabla>_<columna>_clp`.
2. **Expresión única:** `col is null or (col = trunc(col) and col >= 0 and col <= 9999999999)`.
3. **Alta idempotente:** `drop constraint if exists` + `add constraint ... not valid` + `validate constraint`. El `VALIDATE` toma `SHARE UPDATE EXCLUSIVE` (no bloquea lecturas) y es la prueba de que las filas existentes cumplen.
4. **Transacción única:** `begin; ... commit;` (convención del repo, p. ej. `049:35/327`).
5. **Preflight fail-closed:** columnas presentes; catálogo `information_schema` al log; aborta si falta una columna; en la `051`/`052` además aborta si el tipo no puede representar el centavo (`numeric_scale = 0` o tipo entero ⇒ CHECK inerte).
6. **Dependientes:** en la `050-B` (sólo CHECK) las vistas/columnas generadas son **warning** (un CHECK no las rompe); en la `051` (`ALTER TYPE`) son **bloqueantes**.
7. **Drift:** mide centavos (`col <> trunc(col)`), negativos y fuera de tope.
   - `050-B`: centavos → aborta salvo opt-in explícito del dueño (`set_config('yahpos.dinero_normalizar','on',true)` en la misma transacción), en cuyo caso redondea half-up con `round()`; negativos/fuera de tope → aborta siempre.
   - `051`/`052`: **abortan siempre** (no hay un total derivado que haga defendible el redondeo; en DTE y finanzas admin el dato es legal/contable).
8. **Postcondición:** constraints `convalidated`, 0 filas con centavos, `notify pgrst, 'reload schema'`.
9. **Rollback:** dropea los CHECK; en la `051` revierte el tipo con guarda (aborta si hay decimales o valores > `2147483647`, porque `numeric → int4` redondearía o fallaría perdiendo el dato).

### 4.3 El choque de numeración (hallazgo P0)

`main` (HEAD `3bc5585` al momento de la auditoría) contiene:

```text
050_cookie_consents.sql   (2a00334, t_54403882)  → APLICADA en vivo (tabla + RPC purge_expired_cookie_consents)
051_legal_archive.sql     (a919f63, t_c409b21f)  → escrita, NO aplicada en vivo (no hay legal_documents)
```

Las ramas de dinero contienen `050_dinero_clp_escala`, `051_dinero_dte_numeric` y `052_dinero_columnas_sin_contrato`. El runner (`scripts/db-migrate.mjs`):

```js
const versionOf = (file) => { const m = file.match(/^(\d+)/); return m ? m[1] : null }   // :94
const pending = localVersions.filter((m) => !applied.has(m.version))                      // :151
// tracking: insert into supabase_migrations.schema_migrations (version, name) ... on conflict (version) do nothing  // :205
```

Es decir: **la versión es sólo el prefijo numérico**. Si el tracking vivo ya tiene `050` (cookie_consents), una `050_dinero_clp_escala.sql` se considera aplicada y **se salta sin error**. Si se aplican dos archivos con el mismo prefijo en la misma corrida, el segundo se ejecuta pero su `insert` de tracking es no-op (`on conflict do nothing`). En modo CLI (`supabase db push`) el choque de versiones es aún más frágil.

**Conclusión:** no alcanza con “renombrar el archivo”; hay que **asignar un número libre en `main`** y no mergear las ramas de dinero con sus números actuales.

---

## 5. Tipo objetivo para CLP

### 5.1 Decisión

> **Un monto CLP vive en `numeric` sin escala (sin `typmod`) con `CHECK (col IS NULL OR (col = trunc(col) AND col >= 0 AND col <= 9999999999))`.**

Para las 4 columnas DTE (`int32`), el tipo se cambia a `numeric` con `USING col::numeric` (cast exacto: un entero no tiene decimales que perder).

### 5.2 Por qué NO `bigint` ni `numeric(14,0)`

Los dos son **fail-open** con dinero: el cast de asignación redondea en silencio antes de que el CHECK evalúe.

| Tipo de columna | Escritura de `1490.5` | Qué ve el cliente | ¿Se puede detectar después? |
|---|---|---|---|
| `int4` / `int8` / `numeric(p,0)` | se guarda `1491` | **éxito** | no: el valor original desapareció |
| `numeric` sin escala + `CHECK (col = trunc(col))` | **`23514`** | error | sí: no se guardó nada |

Evidencia del lab de la `050-B` (`supabase/verify/050/run_local.mjs`, escenario A, PostgreSQL real): `1.5 → 2`, `1990.4 → 1990`, sin error. `numeric(14,0)` no es una alternativa más estricta: es una alternativa **más débil** para el requisito de fail-closed.

La tarjeta pregunta “bigint o numeric(14,0) según convención del repo”. La respuesta es: **ninguno de los dos**. La convención del repo (ADR-011/ADR-013) es `numeric` sin escala + CHECK. `bigint`/`numeric(p,0)` quedaron explícitamente descartados por la `050-A` retirada.

### 5.3 Rango y paridad con la app

- Techo: `9.999.999.999` = `MONTO_CLP_MAXIMO` (`src/lib/validations/dinero.ts:27`), techo de producto (10 dígitos), no límite del SII (`MontoType` es 18 dígitos).
- Piso: `0` (el signo vive en `type` en `cash_movements`/`admin_finances`; los montos se guardan no negativos).
- `9.999.999.999 < 2^53−1`: el número viaja por JSON/JS sin pérdida.
- Caja (`cash_sessions`, `shifts`) queda en `int32` con techo `2.147.483.647` (`MONTO_CAJA_MAXIMO`, ADR-011). La asimetría “se puede vender 9.999 millones pero no cerrar caja de 9.999 millones” está aceptada y documentada; el borde de caja ya devuelve 400, no 500 (`0383b46`).

---

## 6. Reglas de normalización

| Regla | Decisión |
|---|---|
| **Centavos existentes** | Hoy: **0** en las 29 columnas (100% de filas). La migración **no debe hacer UPDATE**. Si apareciera drift entre esta auditoría y la aplicación: abortar; sólo para las 9 columnas de la `050-B` se admite el opt-in explícito del dueño con redondeo half-up (`round()`). Para `sii_documents` y `admin_finances`/`reference_price`: abortar siempre. |
| **Negativos** | Prohibidos en todo CLP. Si hay alguno: abortar (no hay corrección automática defendible). |
| **Fuera de tope** | Abortar siempre (`> 9.999.999.999`). |
| **NULL** | Se preserva. El CHECK usa `col is null or (...)`: NULL sigue siendo válido en las columnas nullable (`shipping_cost`, `service_fee`, `picker_incentive`, `price_per_kg`, `closing_amount`, totales de caja/turno, `mnt_*`, `reference_price`, `cost_usd`). **No** se hace `coalesce(col, 0)`. |
| **Defaults** | Se preservan. No se agregan ni se quitan defaults. |
| **NOT NULL** | Se preserva. `monto_total` sigue NOT NULL; `mnt_*` siguen nullable; no se hace `SET NOT NULL` en ninguna columna. |
| **Tipo** | `numeric` sin escala para las 15 columnas del contrato. Si el vivo tiene `numeric(p,0)`, se quita el typmod con `ALTER COLUMN TYPE numeric` (si no, el CHECK sería inerte). Si tiene `int4`/`int8` en las 4 del DTE, se convierte a `numeric`. Cualquier otro tipo: abortar. |
| **Redondeo en la app** | El borde ya exige enteros (`pesos.int()`); el DTE redondea en la app antes de persistir (`dte_lifecycle.test.ts:135`: IVA 190.4 → 190). El CHECK de la DB es la red de seguridad, no el mecanismo primario. |
| **Alcance** | No se tocan `subscription_tiers.price` (deprecada), `ai_usage_logs.cost_usd` (USD), ni las 12 columnas `int32` fuera del DTE (ADR-011 c.4). |

---

## 7. CHECK constraints propuestos

### 7.1 Los 15 CHECK

| # | Tabla | Columna | Constraint | Origen |
|---|---|---|---|---|
| 1 | `products` | `price` | `chk_products_price_clp` | 050-B |
| 2 | `order_items` | `price` | `chk_order_items_price_clp` | 050-B |
| 3 | `orders` | `total` | `chk_orders_total_clp` | 050-B |
| 4 | `orders` | `discount` | `chk_orders_discount_clp` | 050-B |
| 5 | `orders` | `shipping_cost` | `chk_orders_shipping_cost_clp` | 050-B |
| 6 | `orders` | `service_fee` | `chk_orders_service_fee_clp` | 050-B |
| 7 | `orders` | `picker_incentive` | `chk_orders_picker_incentive_clp` | 050-B |
| 8 | `payments` | `amount` | `chk_payments_amount_clp` | 050-B |
| 9 | `cash_movements` | `amount` | `chk_cash_movements_amount_clp` | 050-B |
| 10 | `sii_documents` | `monto_total` | `chk_sii_documents_monto_total_clp` | 051 |
| 11 | `sii_documents` | `mnt_neto` | `chk_sii_documents_mnt_neto_clp` | 051 |
| 12 | `sii_documents` | `mnt_exe` | `chk_sii_documents_mnt_exe_clp` | 051 |
| 13 | `sii_documents` | `mnt_iva` | `chk_sii_documents_mnt_iva_clp` | 051 |
| 14 | `admin_finances` | `amount` | `chk_admin_finances_amount_clp` | 052 |
| 15 | `master_catalog_products` | `reference_price` | `chk_master_catalog_products_reference_price_clp` | 052 |

### 7.2 Definición exacta (patrón único)

```sql
check (
  <col> is null
  or (<col> = trunc(<col>) and <col> >= 0 and <col> <= 9999999999)
)
```

Propiedades:
- `trunc(numeric)` devuelve numeric sin decimales; la igualdad numérica acepta `1990.00`.
- `NaN` e `Infinity` quedan rechazados por el tope (`NaN` ordena por encima de todo en `numeric`).
- El `is null or` permite NULL en las columnas nullable; en las NOT NULL es redundante pero inofensivo.

### 7.3 Alta idempotente sugerida

```sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('products','price'),
      ('order_items','price'),
      ('orders','total'),
      ('orders','discount'),
      ('orders','shipping_cost'),
      ('orders','service_fee'),
      ('orders','picker_incentive'),
      ('payments','amount'),
      ('cash_movements','amount'),
      ('sii_documents','monto_total'),
      ('sii_documents','mnt_neto'),
      ('sii_documents','mnt_exe'),
      ('sii_documents','mnt_iva'),
      ('admin_finances','amount'),
      ('master_catalog_products','reference_price')
    ) v(tabla, columna)
  loop
    execute format('alter table public.%I drop constraint if exists %I',
                   r.tabla, 'chk_' || r.tabla || '_' || r.columna || '_clp');
    execute format(
      'alter table public.%I add constraint %I check (%I is null or (%I = trunc(%I) and %I >= 0 and %I <= 9999999999)) not valid',
      r.tabla, 'chk_' || r.tabla || '_' || r.columna || '_clp',
      r.columna, r.columna, r.columna, r.columna, r.columna);
    execute format('alter table public.%I validate constraint %I',
                   r.tabla, 'chk_' || r.tabla || '_' || r.columna || '_clp');
  end loop;
end $$;
```

> El bloque de ejemplo **no** incluye el `ALTER TYPE` ni el preflight de drift; infra debe combinarlo con las secciones 7.4 y 9. No pegar esto solo en el SQL Editor.

### 7.4 `ALTER TYPE` de las 4 columnas DTE

```sql
alter table public.sii_documents
  alter column monto_total type numeric using monto_total::numeric,
  alter column mnt_neto   type numeric using mnt_neto::numeric,
  alter column mnt_exe    type numeric using mnt_exe::numeric,
  alter column mnt_iva    type numeric using mnt_iva::numeric;
```

- `int4 → numeric` es exacto; `monto_total` conserva NOT NULL, `mnt_*` conservan NULL.
- Toma `ACCESS EXCLUSIVE` sobre `sii_documents` (73 filas): milisegundos.
- Si una vista o columna generada depende de alguna de estas columnas, PostgreSQL falla; el preflight debe detectarlo antes y abortar con el nombre del objeto.

### 7.5 CHECK que **no** se proponen (y por qué)

| Columna(s) | Por qué no |
|---|---|
| `subscription_tiers.price` | Deprecada (ADR-012): un CHECK legitimaría una columna que debe morir. Se congela sin lectores nuevos; el `DROP` va con P0-6 (reproducibilidad), no con esta migración. |
| `ai_usage_logs.cost_usd` | USD con decimales reales. Es el **control negativo** de los CHECK CLP: debe seguir aceptando `0.5`. Un `DO` que descubra columnas “numeric” por catálogo la rompería; la migración debe usar **allowlist explícita**, nunca descubrimiento por tipo. |
| `products.price_per_kg`, 7 de `cash_sessions`, 3 de `shifts`, `subscription_tiers.price_clp` | `int32` no puede guardar centavos: el tipo ya garantiza la integralidad. ADR-011 c.4 decidió no tocarlas (sin writer o con techo de caja propio). Un `CHECK (col >= 0)` sería defensa en profundidad, pero cambia el contrato de columnas que hoy no lo tienen y no cierra ningún bug de centavos; va a una tarjeta aparte si el dueño lo quiere. |
| `orders.discount <= orders.total` | Invariante de negocio, no de escala. No hay evidencia de violaciones (todo 0) pero tampoco un caso de uso que lo exija; fuera de alcance. |

---

## 8. Riesgos identificados

| # | Riesgo | Severidad | Mitigación |
|---|---|---|---|
| R1 | **Choque de numeración `050`/`051`**: `main` ya tiene `050_cookie_consents` (aplicada) y `051_legal_archive`; las ramas de dinero usan esos mismos prefijos. El runner filtra por prefijo (`db-migrate.mjs:151`) y **salta en silencio** una `050_dinero`. | **P0** | Renumerar a **`052` consolidada**; no mergear `050_dinero`/`051_dinero`/`052_dinero` con sus nombres actuales; actualizar el registro `supabase/migrations/README.md` (hoy sólo existe en `infra/t_2088374a`, no en `main`). |
| R2 | **Escala real desconocida**: si alguna columna es `numeric(p,0)`, el CHECK es inerte (el typmod redondea antes). PostgREST no expone `numeric_scale` y la sonda de comparación fue inconclusa. | **P0** | Preflight obligatorio con `information_schema.columns` (`numeric_precision`, `numeric_scale`, `is_nullable`): si `numeric_scale = 0`, `ALTER COLUMN TYPE numeric` para quitar el typmod (o abortar). Nunca agregar el CHECK sin ese gate. |
| R3 | **Esquema vivo no reproducible desde el repo**: `products`, `orders`, `order_items`, `cash_sessions`, `ai_usage_logs.cost_usd` y `subscription_tiers.price` no tienen `CREATE TABLE` en `supabase/migrations/`. El init legacy (`scripts/database_master_init.sql`) declara `integer`/uuid y **no coincide** con el vivo (`numeric`/bigint). | Alta | El lab de la migración debe partir de un **baseline snapshot** del vivo (como `supabase/verify/050/00_baseline.sql`), no de las migraciones del repo. El preflight valida el catálogo real antes de tocar nada. |
| R4 | **`051_legal_archive` (main) y `051_dinero` (rama) comparten número.** Si se mergean ambas, el runner aplica las dos SQL en orden alfabético pero el tracking de la segunda es no-op. | Alta | La consolidada `052` elimina la `051_dinero` como archivo; `051_legal_archive` conserva su número y se aplica cuando corresponda. |
| R5 | **`052_dinero_columnas_sin_contrato` (rama) también usa `052`.** Si se mergea junto con la consolidada, choque de versión. | Alta | Retirar esa rama o renumerarla; su contenido (2 CHECK) se absorbe en la `052` consolidada. |
| R6 | **Drift entre auditoría y aplicación**: hoy 0 centavos/negativos, pero el POS sigue escribiendo. | Media | El preflight de la migración vuelve a medir el 100% de las filas y aborta si aparece drift; no confiar en este informe como snapshot eterno. |
| R7 | **Orden de despliegue**: si el CHECK entra antes que el código endurecido, un formulario con centavos recibe `23514` → 500 en vez del 400. | Media | Aplicar en la misma ventana que el código actual (HEAD ya tiene `f913812` + `c04d728` + `0383b46`). Con 0 drift el riesgo es bajo, pero la regla se mantiene. |
| R8 | **`ALTER TYPE` bloqueado por una vista/columna generada** no detectada en el OpenAPI. | Media | Preflight `pg_depend`/`pg_rewrite` bloqueante (como la `051`); nombrar el objeto y abortar. |
| R9 | **Descubrimiento por catálogo** que incluya `ai_usage_logs.cost_usd` (USD) o `subscription_tiers.price`. | Media | Allowlist explícita de 15 columnas; prohibido `FOR ... SELECT column_name FROM information_schema` sin filtro. |
| R10 | **Bloqueos**: `ALTER TYPE` toma `ACCESS EXCLUSIVE`; `VALIDATE` toma `SHARE UPDATE EXCLUSIVE`. Tablas chicas (máx. 1.764 filas), pero el lock puede encolarse detrás de una transacción larga. | Baja | `lock_timeout` corto + `statement_timeout`; una sola transacción; reintentar en ventana de baja actividad. |
| R11 | **Rollback del `ALTER TYPE`**: `numeric → int4` redondea o falla con `22003`; si se aplicó una `051-bigint` previa, el rollback debe aceptar `int8`. | Baja | Guarda en el rollback: abortar si hay decimales o valores > `2147483647`; documentar que quitar un `numeric(p,0)` no es reversible (restaurarlo reintroduce el redondeo). |
| R12 | **`subscription_tiers.price` NOT NULL sin default** y deprecada: un `INSERT` futuro que omita `price` falla. | Baja | Fuera de alcance; el `DROP` va con P0-6 y la migración de lectores a `price_clp` (ADR-012). |
| R13 | **`orders.picker_incentive` reservada sin writer/lector**: el CHECK es correcto pero la columna puede morir. | Baja | No se dropea acá; se documenta como reservada y se limpia con P0-6 si el roadmap de picker no aparece. |

---

## 9. Plan para infra: migración `052` consolidada

### 9.1 Archivo y número

- **Archivo:** `supabase/migrations/052_dinero_clp_consolidada.sql` (nombre a fijar; lo importante es el prefijo `052`).
- **Rollback:** `supabase/rollbacks/052_dinero_clp_consolidada.down.sql`.
- **Lab:** `supabase/verify/052/` reutilizando `verify/050/run_local.mjs` y `verify/051/run_local.mjs` como base.
- **Número:** `052` es el próximo libre en `main` (001–049 + `050_cookie_consents` + `051_legal_archive`). **No** usar `050`, `051` ni el `052` de la rama `t_1d2fcde7`.
- **Registro:** mergear/actualizar `supabase/migrations/README.md` (hoy sólo en `infra/t_2088374a`) con la tabla de números corregida: `052` = dinero consolidado, `053+` libres.

### 9.2 Contenido (una transacción)

1. **Preflight**
   - `information_schema.columns` de las 15 columnas: `data_type`, `numeric_precision`, `numeric_scale`, `is_nullable`, `column_default` → al log.
   - Abortar si falta una columna o si el tipo no es `numeric`/`integer`/`bigint`. Si una de las 11 `numeric` tiene `numeric_scale = 0`, el paso 2 le quita el typmod; si el dueño no autoriza ese `ALTER TYPE`, abortar (el CHECK sería inerte).
   - Abortar si una vista/matview o columna generada depende de las 4 columnas del DTE (bloqueante) y reportar como warning las de las 11 (un CHECK no las rompe).
   - Verificar que `041` está aplicada (las 4 columnas existen); en vivo ya lo está.
2. **Normalización de tipo** (sólo si hace falta):
   - 11 `numeric`: si `numeric_scale = 0` → `ALTER COLUMN TYPE numeric` (quita el typmod); si `numeric_scale IS NULL` → no-op; si no es `numeric` → abortar.
   - 4 `sii_documents`: `int4`/`int8` → `numeric` con `USING col::numeric`; `numeric` sin escala → no-op; `numeric` con escala > 0 → abortar (hay centavos en el dato).
3. **Drift** (100% de filas):
   - `col <> trunc(col)` → centavos: abortar salvo opt-in del dueño **sólo** para las 9 de la `050-B` (redondeo half-up con `round()`); para `sii_documents`, `admin_finances` y `reference_price` abortar siempre.
   - `col < 0` o `col > 9999999999` → abortar siempre.
4. **CHECK**: los 15 con `drop constraint if exists` + `add ... not valid` + `validate constraint` (§7.3).
5. **Postcondición**:
   - 15 constraints existen y `convalidated = true`.
   - Las 15 columnas son `numeric` (las 4 del DTE convertidas).
   - 0 filas con centavos en las 15.
   - `notify pgrst, 'reload schema';`
6. **Commit**.

### 9.3 Lo que la `052` NO debe hacer

- No tocar `subscription_tiers.price`, `ai_usage_logs.cost_usd`, ni las 12 `int32` fuera del DTE.
- No tocar RLS, policies, `GRANT`/`REVOKE`, defaults, nullability, nombres de columnas ni datos (salvo el opt-in de redondeo, que hoy no aplica: 0 centavos).
- No usar `bigint` ni `numeric(p,0)`.
- No mergear `050_dinero_clp_escala.sql`, `051_dinero_dte_numeric.sql` ni `052_dinero_columnas_sin_contrato.sql` como archivos: su contenido se absorbe; sus ramas quedan como evidencia histórica.
- No aplicar en vivo sin autorización del dueño y respaldo (DEPLOY.md §7); este informe no aplica nada.

### 9.4 Rollback

- Dropear los 15 CHECK (`drop constraint if exists`).
- Revertir las 4 columnas DTE a `integer` con guarda: abortar si hay decimales o valores > `2147483647`; `USING col::integer` sólo después de la guarda.
- Las 11 `numeric` no cambian de tipo (sólo se les quita el CHECK); si el preflight quitó un `numeric(p,0)`, el rollback **no** lo restaura (restaurarlo reintroduce el redondeo silencioso); documentarlo.
- No revertir datos: la `052` no los toca.

### 9.5 Orden de trabajo sugerido

```text
[0] dueño    ratificar ADR-013 (050-A retirada) y autorizar la ventana
[1] infra    escribir 052 consolidada + rollback + lab (baseline del vivo)
[2] infra    correr lab PostgreSQL real (reutilizar verify/050 y verify/051)
[3] dueño    respaldo + aplicar 052 vía SQL Editor/bundle (o psql con tracking)
[4] infra    postcondición + `notify pgrst` + verificar API
```

La `052` no depende de código nuevo: el HEAD actual ya tiene los validadores (`f913812`, `c04d728`, `0383b46`).

---

## 10. No verificado

| Punto | Por qué | Cómo se cierra |
|---|---|---|
| `numeric_precision` / `numeric_scale` reales de las 15 columnas del contrato | PostgREST no los expone; la sonda de comparación con decimales es inconclusa (el literal se resuelve como `numeric` sin typmod). | Preflight de la `052` con `information_schema` (obligatorio). |
| Índices vivos sobre columnas de dinero | Sin `pg_catalog`/`psql`/`SUPABASE_DB_URL`. | `select indexdef from pg_indexes where ...` en el preflight o en el SQL Editor. |
| Versiones aplicadas en `supabase_migrations.schema_migrations` | El schema no está expuesto por PostgREST (`PGRST205`). Se infiere por objetos vivos (`cookie_consents`, `sii_document_events`, `mnt_*`, `store_supervisor_pin_attempts`). | `select version, name from supabase_migrations.schema_migrations order by version` con psql/CLI. |
| Que `bddpzqayurvhgpllykku` sea producción | Es el único ref configurado en `.env.local`; no hay `SUPABASE_URL_STAGING`/`_PRODUCTION` ni `DB_URL`. | Confirmación del dueño; repetir la sonda en el proyecto que corresponda. |
| Definición exacta de las vistas `catalogo_global` / `catalogo_global_distribuidores` | Creadas fuera del historial de migraciones. | `pg_get_viewdef` en el SQL Editor; el OpenAPI ya confirma que no exponen dinero. |
| Funciones/triggers vivos fuera del repo | Sólo se ven los 20 RPC expuestos por PostgREST; `pg_proc` no es accesible. | `select proname from pg_proc ...` en el preflight; el OpenAPI no muestra RPCs de dinero. |
| Drift futuro | La sonda es un corte al 2026-12-01; el POS sigue escribiendo. | El preflight de la `052` vuelve a medir el 100% de las filas. |

---

## 11. Anexos

### 11.1 Artefactos de la sonda (adjuntos a la tarjeta)

| Archivo | Contenido |
|---|---|
| `sonda_datos_2026-12-01.json` | 29 columnas × 12 tablas: filas, nulos, centavos, negativos, min/max, errores. |
| `inventario_columnas_dinero.json` | Inventario estructurado (tipo, NOT NULL, default, cobertura, DDL repo, nota). |
| `openapi.json` | OpenAPI completo del proyecto vivo (39 tablas) al 2026-12-01; queda en el workspace (no se adjunta por tamaño). |
| `probe_data.py`, `probe_schema.py`, `build_inventory.py` | Scripts reproducibles (sólo GET). |

### 11.2 Consultas de preflight para infra

```sql
-- Catálogo real (la escala no la expone PostgREST)
select table_name, column_name, data_type, numeric_precision, numeric_scale,
       is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public'
   and (table_name, column_name) in (
     ('products','price'), ('order_items','price'), ('orders','total'),
     ('orders','discount'), ('orders','shipping_cost'), ('orders','service_fee'),
     ('orders','picker_incentive'), ('payments','amount'), ('cash_movements','amount'),
     ('sii_documents','monto_total'), ('sii_documents','mnt_neto'),
     ('sii_documents','mnt_exe'), ('sii_documents','mnt_iva'),
     ('admin_finances','amount'), ('master_catalog_products','reference_price')
   )
 order by table_name, column_name;
```

```sql
-- Drift (repetir por columna; ejemplo con products.price)
select count(*) filter (where price is null)                          as nulos,
       count(*) filter (where price <> trunc(price))                  as centavos,
       count(*) filter (where price < 0)                              as negativos,
       count(*) filter (where price > 9999999999)                     as fuera_de_tope,
       min(price), max(price)
  from public.products;
```

```sql
-- Dependientes de las 4 columnas del DTE (bloqueante para ALTER TYPE)
select distinct c.relname as objeto, c.relkind
  from pg_depend d
  join pg_rewrite r on r.oid = d.objid
  join pg_class c on c.oid = r.ev_class
  join pg_class t on t.oid = d.refobjid
  join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
 where t.relname = 'sii_documents'
   and a.attname in ('monto_total','mnt_neto','mnt_exe','mnt_iva');
```

### 11.3 Reproducción

```bash
# desde el workspace de la tarea
python3 probe_schema.py     # OpenAPI -> openapi.json + columnas_dinero_openapi.json
python3 probe_data.py       # 100% de filas -> sonda_datos_2026-12-01.json
python3 build_inventory.py  # inventario_columnas_dinero.json + tabla markdown
```

Las credenciales se leen de `.env.local` (`NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) sin imprimirlas. **Ningún script hace escrituras.**
