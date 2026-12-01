# Contrato de datos — tabla `products`

**Estado:** vigente · **Dueño del esquema:** infra · **Origen:** `t_36f8d1f7` (decisión) + `t_21ce5d15` (drift original)
**Última verificación contra la base real:** 2026-11-23 20:1x HSP

Este documento fija **qué columnas existen**, **quién es la fuente de verdad de cada dato** y
**qué está prohibido asumir** en el catálogo. Existe porque el catálogo de `austral-market`
devolvió 0 productos durante días: la ruta pedía `low_stock_threshold`, `is_active` y
`updated_at`, y PostgREST respondía `42703` (columna inexistente) en cada request.

> Regla de oro: **antes de escribir un `select(...)` o un `update({...})` contra `products`,
> verificar la columna contra la base real.** Comando en §7. No confiar en `scripts/*.sql`
> (el `database_master_init.sql` es del esquema single-tenant y lista columnas que ya no existen).

---

## 1. Columnas reales de `products` (catálogo `austral-market`)

`id, store_id, name, slug, description, price, image, category, stock, sku, barcode, brand,
volume, unit, is_exempt, nutritional_seals, is_realtime_tracked, created_at,
aisle_location, expiration_date, price_per_kg, scale_plu, sold_by_weight,
supplier_name, supplier_metadata`

Más, a partir de la migración `045` (§4 y §5): `is_active`, `updated_at`.

**No existen y no se van a agregar:** `low_stock_threshold`, `is_featured`, `discount`.
La tabla no tiene soft-delete por `deleted_at` ni columna de stock por sucursal (eso es `inventory`).

---

## 2. Fuente de verdad por dato

| Dato | Fuente de verdad | Dónde se escribe | Notas |
|---|---|---|---|
| Metadatos del producto (nombre, precio, categoría, imagen, marca, volumen, sellos, exención) | `products` | `POST /api/products`, `PATCH /api/products/[id]` | Una fila = un producto de la tienda. |
| Visibilidad del producto | **`products.is_active`** | `PATCH /api/products/[id]` (admin) | Ver §4. |
| Fecha de última modificación | **`products.updated_at`** | trigger `trg_products_touch_updated_at` | No se escribe desde la app; la mantiene la base. |
| Fecha de alta | `products.created_at` | default `now()` | No usar como `updated_at`. |
| Stock disponible por sucursal | **`inventory.stock`** | `POST/PATCH /api/products` (`branchStocks`), ventas POS, ajustes | `products.stock` es **legado** (nivel tienda) y la API ya lo ignora cuando hay sucursal. |
| Umbral de stock bajo por sucursal | **`inventory.min_stock`** | `POST /api/products` al crear `inventory`, edición por sucursal | Único por (`product_id`,`branch_id`) — índice `uq_inventory_product_branch` (038). |
| Umbral de stock bajo *default de la tienda* | **`settings`**, fila `key = 'pos_low_stock_threshold'` | `POST /api/settings` (panel Configuración → POS) | `settings` es **key/value**, no una tabla de columnas. `settings.pos_low_stock_threshold` **no es una columna**: `select=pos_low_stock_threshold` devuelve 42703 (verificado). |

### 2.1 Resolución del umbral de stock bajo (contrato único)

```
1. inventory.min_stock de la sucursal pedida      ← fuente real, editable por sucursal
2. settings['pos_low_stock_threshold']            ← default de tienda (5 si la fila no existe)
3. 5                                               ← constante de seguridad del código
```

Consecuencias obligatorias:

- El catálogo público, el POS y el admin **deben resolver el mismo número** con ese orden.
  Hoy `src/app/api/products/route.ts` salta del paso 1 al 3 (usa `DEFAULT_LOW_STOCK_THRESHOLD = 5`
  hardcodeado) → una tienda que configura `pos_low_stock_threshold = 8` sigue viendo alertas en 5.
- Al crear una fila de `inventory` (`POST /api/products` con `branchStocks`, alta de sucursal),
  `min_stock` se **siembra con el valor de `settings`**, no con el default 5 de la columna.
  Hoy el INSERT no envía `min_stock` → la columna aplica su default 5 y el setting nunca se usa.
- Editar el umbral de un producto desde el admin debe escribir `inventory.min_stock` de la
  sucursal, **no** una columna de `products`.

---

## 3. Campos fantasma del admin (lo que el usuario edita y no se guarda)

`ProductModal` (`src/components/admin/ProductModal.tsx`) muestra y envía cuatro campos que no
tienen columna. `productPatchSchema` los **declara**, `PATCH /api/products/[id]` los **descarta
en silencio** (`ProductUpdate` no los mapea) y `productSchema` (POST) los ignora por no declararlos.
El usuario edita, guarda, y no pasa nada. Resolución definitiva:

| Campo UI | Columna destino | Decisión |
|---|---|---|
| `lowStockThreshold` ("Alerta de Stock Bajo") | `inventory.min_stock` de la sucursal activa | **Se cablea**, no se dropea: el dato es real, sólo cambia de tabla. Requiere extender `branchStocks[]` con `minStock` en `PATCH`/`POST`. |
| `isActive` ("Producto Activo") | `products.is_active` | **Se cablea** con la migración `045`. |
| `isFeatured` ("Destacar en Catálogo") | — | **Se elimina de la UI y del schema.** No hay columna, no hay feature, no hay consumidor. |
| `discount` (% descuento) | — | **Se elimina de la UI y del schema.** El precio con descuento no existe en el modelo; si se quiere, es una tabla de promociones, no un campo huérfano. |

Mientras el cableado no esté, el modal **debe dejar de mostrar** los campos fantasma: mostrar un
control que no persiste es peor que no mostrarlo.

---

## 4. Soft-delete (`is_active`) — contrato

**Motivo medido:** el `DELETE` real del admin (`DELETE /api/products/[id]`) **falla** en cualquier
producto con inventario o con ventas, porque las dos FKs son `NO ACTION`:

```
23503: update or delete on table "products" violates foreign key constraint
       "inventory_product_id_fkey" on table "inventory"
23503: update or delete on table "products" violates foreign key constraint
       "order_items_product_id_fkey" on table "order_items"
```

(`inventory.product_id` viene de `supabase/migrations/006_consolidate_schema.sql:61`;
`order_items.product_id` de `scripts/database_master_init.sql:89`; ninguna declara `ON DELETE`.)
Prueba ejecutada en PostgreSQL (PGlite 0.5.17): §8, tests A1.

> **Límite de la verificación:** las definiciones de las FKs son las del DDL del repo; PostgREST no
> expone `ON DELETE` y no hay acceso directo (psql/CLI) a la base del dueño. Si en la base viva las FKs
> se hubieran creado con `ON DELETE CASCADE`/`SET NULL`, el `DELETE` no fallaría — pero aun así
> `order_items` perdería el vínculo con el producto y `/api/admin/reports` rompería el nombre/categoría
> del ítem vendido. Antes de dar por buena la diagnosis, correr:
> `select conname, confdeltype from pg_constraint where conrelid = 'public.products'::regclass;`
> (`a` = NO ACTION, `c` = CASCADE, `n` = SET NULL).

Además, `/api/admin/reports` joinea `order_items → products(name, category)`: borrar la fila
**rompe los reportes de ventas históricos**.

**Contrato:**

- `is_active = false` = producto retirado. La fila **nunca se borra** si tiene `inventory` o `order_items`.
- `DELETE /api/products/[id]` pasa a ser **soft-delete**: `update products set is_active = false`.
  El borrado físico queda sólo para productos sin inventario ni ventas (o se elimina del todo).
- **Todo lector de catálogo debe filtrar `is_active = true`.** Lista obligatoria (§6).
- El admin sí ve los inactivos (con `include_inactive`, §5.1) y puede reactivarlos.
- `is_active` no reemplaza a la RLS: la RLS sigue siendo por `store_id`. Un producto inactivo
  sigue existiendo para la tienda, sólo se oculta en las superficies de venta.

---

## 5. `updated_at` — contrato

- `timestamptz NOT NULL DEFAULT now()`, mantenido por `trg_products_touch_updated_at`
  en cada `UPDATE` (mismo patrón que `sii_documents_touch_updated_at` de `041`).
- Semántica: **última modificación de la fila**, incluidos cambios de stock. No es "última
  edición de metadatos". Para "cuándo se creó" usar `created_at`.
- Backfill de la migración `045`: `updated_at = created_at` (no `now()`), para no inventar
  actividad reciente en 1742 filas históricas.
- La app no debe escribir `updated_at`: el trigger lo pisa.

### 5.1 API: cómo distinguir catálogo público de admin

`GET /api/products` sirve **las dos superficies** (tienda pública sin sesión y admin con sesión,
mismo endpoint, tienda resuelta por `Host`). Por eso el filtro no puede ser incondicional:

- sin sesión de staff → `is_active = true` siempre;
- con sesión de staff y `?include_inactive=1` → devuelve activos + inactivos (vista admin);
- cualquier otro caso → activos.

El param `include_inactive` debe ser **ignorado** (no error, no filtración) si no hay sesión de staff.

---

## 6. Checklist de adopción de `is_active` (lectores que deben filtrar)

Archivos que hoy consultan `products` para superficies de venta o métricas:

| Archivo | Cambio |
|---|---|
| `src/app/api/products/route.ts` | filtro por defecto `is_active`; `include_inactive` para staff; devolver `is_active` y `updated_at` reales (dejar de derivarlos) |
| `src/app/api/products/[id]/route.ts` | `PATCH` mapea `isActive → is_active`; `DELETE` = soft-delete; `select` incluye `is_active, updated_at`; `branchStocks[]` acepta `minStock` |
| `src/app/api/categories/route.ts` | conteo por categoría sólo de activos |
| `src/app/api/orders/route.ts` | rechazar venta de producto inactivo (400) en POS y checkout |
| `src/app/api/v1/bot/products/route.ts` | sólo activos |
| `src/app/api/v1/bot/inventory/pending/route.ts` | sólo activos |
| `src/app/api/dashboard/route.ts` | métricas: decidir explícitamente (recomendado: sólo activos en "productos en catálogo") |
| `src/app/api/admin/inventory/adjustments/[id]/approve/route.ts` | no reactivar por accidente un inactivo |
| `src/app/(shop)/page.tsx` | usa `MOCK_PRODUCTS` y pide `is_active/updated_at` (tarjeta frontend `t_b7ca5a29`) |
| `src/components/pos/QuickStockPanel.tsx` | consulta directa a Supabase: filtrar activos |
| `src/providers/EditorProvider.tsx` | consulta directa a Supabase: filtrar activos |
| `src/components/admin/ProductModal.tsx` | borrar `isFeatured`/`discount`; `lowStockThreshold` → `branchStocks[].minStock`; `isActive` queda cableado |

---

## 7. Cómo verificar una columna antes de usarla

```bash
# Esperado: HTTP 400 + 42703 si la columna NO existe; 200/401 si existe.
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/products?select=<columna>&limit=1"
```

PostgREST valida la lista de `select` **antes** de la RLS, así que un `42703` es concluyente
aunque el rol no tenga permisos (un `401`/`403` significa "la columna existe, el rol no puede leer").

---

## 8. Evidencia de esta decisión (2026-11-23)

- **Base real:** `select=low_stock_threshold` → `42703`; `select=is_active` → `42703`;
  `select=updated_at` → `42703` ("Perhaps you meant products.created_at");
  `select=pos_low_stock_threshold` sobre `settings` → `42703` (es una fila key/value, no una columna).
- **Migración `045`** probada en PostgreSQL 18 (PGlite 0.5.17) con la forma real de `products`:
  **18/18 tests PASS** — aplica sobre tabla sin las columnas, backfill `updated_at = created_at`,
  trigger en UPDATE de metadatos y de stock, defaults en INSERT, idempotente en segunda corrida,
  rollback idempotente, preserva `is_active=false` y `updated_at` existentes en el esquema legado,
  y la post-condición **aborta** la migración cuando no queda `updated_at NOT NULL`.
- **DELETE real** reproducido con las definiciones del repo: `23503` en producto con inventario
  y en producto vendido; sólo funciona en producto sin inventario ni ventas.
