# Propuesta — Contrato de las columnas de dinero fuera del validador

**Origen:** `t_b15772fe` (hija de la sonda de `t_c769f119`, auditoría de dinero CLP `t_745b9eb6`, H-14).
**Fecha:** 2026-11-28 · **Rol:** arquitecto · **Estado:** decisiones en `ADR-011`, `ADR-012` y `ADR-013`.
**Alcance:** decisión, no implementación. Las tarjetas de ejecución se listan en §3.

---

## 0. Resumen

| # | Pregunta de la tarjeta | Decisión |
|---|---|---|
| 1 | ¿Ensanchar las columnas `int32` (a), acotar el validador (b), o tope por dominio (c)? | **(c), con alcance partido**: la **caja** adopta un techo propio de `2_147_483_647` (capacidad real de su columna, sin DDL); el **DTE** pasa `sii_documents` a `numeric` + `CHECK (col = trunc(col))`, porque el `int32` no puede representar el techo del app. Catálogo, tiers y `shifts` no cambian. |
| 2 | Semántica de `subscription_tiers.price`, `admin_finances.amount`, `master_catalog_products.reference_price`, `orders.picker_incentive` | Las cuatro son **CLP entero**, cada una con una acción distinta: `price` → **deprecada** (`price_clp` es la fuente de verdad); `admin_finances.amount` → validar + CHECK; `reference_price` → CHECK; `picker_incentive` → **ya cubierta por 050-B**, reservada y sin tocar. `ai_usage_logs.cost_usd` sigue siendo USD y no se toca. |

### 0.1 Hallazgo P0: hay dos migraciones `050` contradictorias

| | **`050-B`** · `t_c769f119` | **`050-A`** · `t_6b66bbdb` |
|---|---|---|
| Archivo | `050_dinero_clp_escala.sql` | `050_money_columns_integer_pesos.sql` |
| Qué hace | deja `numeric` y agrega `CHECK (col = trunc(col) AND 0 ≤ col ≤ 9.999.999.999)` en 9 columnas | convierte **12** columnas `numeric → bigint` con `using round(col)::bigint`; **no agrega ningún CHECK** |
| Ante una escritura con centavos | **`23514`**: rechazo visible | **redondea en silencio** y guarda otro número |
| Lab | 68 PASS (PostgreSQL real) | 49 PASS + bundle 22 PASS (PostgreSQL real) |
| Estado | `done`, pendiente de aplicar | `done`, aplicación gated en `t_ffc3fd86` (blocked) |

Es exactamente el escenario que `ADR-003` existe para impedir: dos dueños, un número, dos verdades. Y no da igual cuál gane, porque tienen filosofías opuestas (§1.4). Resolución propuesta: **`ADR-013`** — se conserva `050-B`, se retira `050-A`. Hasta que el dueño lo ratifique, **ninguna de las dos se aplica**.

### 0.2 Dos correcciones de premisa

1. `MontoType` del SII **no es de 12 dígitos**: es `totalDigits 18` (`fixtures/dte/schemas/SiiTypes_v10.xsd:563-569`). El tope `9_999_999_999` es una decisión de producto del repo, no un techo legal.
2. Se confirma que un cierre de caja con 3.000.000.000 revienta con `22003` → **500**: `src/app/api/cash-sessions/[id]/route.ts:83` devuelve el `error.message` de la DB tal cual.

---

## 1. Punto 1 — El techo de un monto CLP

### 1.1 Los hechos, medidos

| Hecho | Evidencia |
|---|---|
| `MONTO_CLP_MAXIMO = 9_999_999_999` con el comentario "tope de `MontoType` (12 dígitos)" | `src/lib/validations/dinero.ts:15-16` |
| `MontoType` real: `restriction base="xs:nonNegativeInteger"` + `totalDigits value="18"` | `fixtures/dte/schemas/SiiTypes_v10.xsd:563-569` (igual en `EnvioBOLETA_v11.xsd:1218-1224`) |
| El tope del app es 4,66× el máximo de un `int32`; ambos son números de 10 dígitos | `2147483647` vs `9999999999` |
| El tope del app está 4 órdenes de magnitud bajo el límite exacto de JS/JSON (`2^53−1 = 9007199254740991`) | aritmética |
| 13 columnas de dinero `numeric`; 13 `int32` | sonda de `t_c769f119` (§3.1 de `EVIDENCIA_t_c769f119.md`) |
| Datos limpios: 0 centavos, 0 negativos, 0 fuera de tope en las 9 columnas de `050-B` | `sonda_datos_2026-11-28.json` |
| **Dos migraciones `050` contradictorias, ninguna aplicada** | §0.1 |

Y lo que importa para elegir: **quién escribe cada grupo**.

| Grupo `int32` | Escritor en el código | ¿Riesgo de `22003` hoy? |
|---|---|---|
| `cash_sessions` (7 columnas) | `POST /api/cash-sessions` (`route.ts:95`) y `PATCH /api/cash-sessions/[id]` (`route.ts:67-77`), validados con `pesosCoercible` (`api.ts:48,55-61`) | **Sí, real.** Totales y montos llegan del cliente; un valor de 3.000.000.000 pasa zod y la DB responde `22003` → 500. |
| `sii_documents.monto_total` | `SiiEngine.emitirDte` → `engine.ts:543`, desde un `MntTotal` validado con `pesos` (`sii.ts:36-40`) y sólo acotado por `Number.isSafeInteger` (`engine.ts:417`) | **Sí.** El motor firma y al insertar revienta. `engine.ts:625` devuelve el folio si lo había reservado el RPC; si el folio venía preasignado por el POS, no hay nada que devolver. |
| `shifts.opening_cash`, `closing_cash`, `total_sales` | **Ninguno.** El único writer de `shifts` inserta `user_id, register_id, status, store_id` y actualiza `status, end_time` (`mis-turnos/page.tsx:86-112`) | No (columnas muertas) |
| `products.price_per_kg` | **Ninguno** (no aparece en `src/` ni en `supabase/`) | No (columna muerta) |
| `subscription_tiers.price_clp` | **Ninguno**; sólo se lee (`api/subscriptions/route.ts:16,23-24`, `admin/configuracion/page.tsx:327`) | No (sólo lectura) |

Conclusión de la medición: de las 13 columnas `int32`, **8 tienen un borde HTTP que hoy puede desbordarlas** (7 de caja + `monto_total`), y son las dos únicas que hay que decidir.

### 1.2 Por qué ninguna de las tres opciones, tal como están planteadas, alcanza

- **(a) ensanchar todo a `bigint`** resuelve el desborde, pero deja el `500` vivo hasta que el dueño aplique el DDL, y el DDL está bloqueado por la misma compuerta que 050 (sin `psql`, sin CLI, sin `SUPABASE_DB_URL`: `EVIDENCIA_t_c769f119.md` §6). Un fix que no se puede desplegar no es un fix. Y peor: `bigint` **redondea en silencio** toda escritura con centavos (§1.4), así que compra el rango al precio de perder el fail-closed.
- **(b) acotar *todos* los validadores a `2_147_483_647`** arregla la caja, pero le pone a una factura un techo de 2.147 millones que no tiene por qué tener: una factura mayorista de 2.500 millones de pesos es un documento legalmente válido y el borde ya lo acepta. Bajar el techo del DTE es degradar el contrato para adaptarlo a un tipo de columna mal elegido.
- **(a) y (b) comparten el error de fondo**: tratan "el monto" como una sola cosa. `pesos` se creó para el `MontoType`, y `api.ts` lo reutilizó para la caja. **Ese préstamo es el bug**: el techo de un DTE no tiene nada que ver con el efectivo de un turno.

### 1.3 Decisión: (c), un techo por dominio, cada uno anclado a algo distinto

**(c.1) Caja → techo propio = capacidad de la columna (`2_147_483_647`). Permanente, sin DDL.**

Nuevos `pesosCaja` / `pesosCajaCoercible` en `dinero.ts`, usados por `cashSessionOpenSchema`, `cashSessionCloseSchema` y `cashMovementSchema`. Por qué incluye el movimiento de caja: los totales de cierre (`total_incomes`, `total_expenses`, int32) se alimentan de `cash_movements.amount`; dejar el movimiento con techo de 9.999 millones permitiría un movimiento que después no se puede agregar en el total. El techo del dominio es uno solo.

Por qué es **permanente y no un puente**: un turno de caja no mueve 2.147 millones de pesos (~US$ 2,2 M entre efectivo y tarjeta en un turno). Si algún día el negocio tuviera turnos de ese tamaño, lo que se cambia es la columna — no se sube el validador. Y mientras la columna sea `int32`, un validador más ancho es exactamente el bug que esta tarjeta cierra. Que la caja conserve un techo más bajo que el resto **no rompe el invariante** (§1.5): lo cumple.

Efecto medible: un payload de 3.000.000.000 pasa de **500 (`22003`)** a **400 con mensaje de campo**.

**(c.2) DTE → `sii_documents` a `numeric` + CHECK CLP (migración `051`, dueño: infra).**

`monto_total` es `INTEGER NOT NULL` (`006_consolidate_schema.sql:103`) y `mnt_neto`/`mnt_exe`/`mnt_iva` son `integer` (`041_dte_documents_lifecycle.sql:47-49`), escritos por el motor desde un valor validado a 9.999.999.999. Es el único dominio donde el techo del app es *legítimo* y la columna no lo soporta.

**La conversión es `integer → numeric`, no `integer → bigint`.** El `int32` ya no puede representar el contrato; `numeric` sí, y además es el único tipo que puede *rechazar* un centavo en vez de redondearlo (§1.4). El cast `int4 → numeric` es exacto: un entero no tiene decimales que perder.

`mnt_neto`/`mnt_exe`/`mnt_iva` entran en la misma migración porque son el mismo bloque de dinero del mismo documento: migrar sólo `monto_total` dejaría el dominio a medio cerrar.

**(c.3) `MONTO_CLP_MAXIMO` se queda en 9.999.999.999 para DTE, catálogo, órdenes y pagos**, pero se corrige su comentario: son **18 dígitos** en el SII, no 12, y el número es un **techo de producto** (10 dígitos ≈ 10 mil millones de pesos por documento), no un techo legal. Que el comentario de un módulo que existe para ser *el* contrato del dinero diga un dato falso del SII es parte del problema, no un detalle cosmético.

**(c.4) `shifts`, `products.price_per_kg`, `subscription_tiers.price_clp`: sin cambios.** No tienen escritor. `int32` es su techo y no hay nada que acotar. Si aparece un escritor, o respeta `int32` o cambia la columna **en el mismo handoff** — la regla que rige el resto del repo para RLS/auth.

> **Medición 2026-12-01 (`t_40630ed0`), cierra H-4:** las tres son `int4` en vivo. `subscription_tiers.price_clp`
> devuelve `22P02 invalid input syntax for type integer` ante un literal con decimales (OpenAPI `format=int32`),
> con `products.price` y `ai_usage_logs.cost_usd` (`numeric`) como controles que sí aceptan el literal. Es decir:
> el `int32` de este apartado deja de ser una asunción y queda medido, y el hueco de aceptar `0.5` no existe en
> vivo. El `012:10`, que declara `price_clp NUMERIC`, es drift de historia (una base reconstruida sí nacería
> `numeric` sin CHECK): se cierra con P0-6, no con DDL de dinero.

### 1.4 Por qué `numeric` + CHECK y no `bigint` (y por qué esto decide también el 050 en disputa)

Un tipo entero **no puede** ser fail-closed con dinero. PostgreSQL aplica cast de asignación al escribir, y `numeric → int4`/`int8`/`numeric(p,0)` **redondea** (`1490.5 → 1491`, `1990.4 → 1990`), sin error y sin aviso. Está probado en PostgreSQL real por el lab de `050-B` (`supabase/verify/050/run_local.mjs`, escenario A: `1.5 → 2`, `1990.4 → 1990`).

Consecuencia, que es el corazón de esta decisión:

| Tipo de columna | Escritura de `1490.5` | Qué ve el cliente | ¿Se puede detectar después? |
|---|---|---|---|
| `int4` / `int8` / `numeric(p,0)` | se guarda `1491` | **éxito** | no: el valor original desapareció |
| `numeric` sin escala + `CHECK (col = trunc(col))` | **`23514`** | error | sí: no se guardó nada |

Un CHECK sobre una columna entera **no puede** atajar el centavo: para cuando el CHECK evalúa, el cast ya redondeó y el valor es un entero perfectamente válido. **Sólo `numeric` sin escala puede representar el valor inválido y, por eso, rechazarlo.**

De ahí la doctrina, que es una sola y vale para todo el dinero CLP:

> **Un monto CLP vive en `numeric` sin escala con `CHECK (col IS NULL OR (col = trunc(col) AND col >= 0 AND col <= 9999999999))`.**
> Un tipo entero no es una alternativa más estricta: es una alternativa **más débil**, porque convierte el error en un redondeo silencioso.
> `ai_usage_logs.cost_usd` (USD con decimales reales) es la única excepción y no lleva CHECK CLP.

Esto es lo que decide `ADR-013`: entre las dos `050`, la que implementa esta doctrina es **`050-B`**. `050-A` convierte a `bigint` y **no agrega ningún CHECK**: cambia un `numeric` que rechaza por un `bigint` que redondea, y lo documenta como "la base deja de mentir pero tampoco avisa". Para dinero eso es una regresión: el fail-closed es el requisito, no el tipo.

### 1.5 El invariante que hay que poder testear

> **Para todo campo de dinero: `máximo del esquema zod` ≤ `máximo de la columna`.**
> Y el número que se declare en el código debe tener un dueño explícito: capacidad de columna (caja), techo de producto (DTE/catálogo), o contrato legal (hoy ninguno, porque `MontoType` es 18 dígitos y JS no puede representarlos de todos modos).

Es la regla que hace que este bug no vuelva por otra columna. Se verifica en un test (`dinero.test.ts`) y en el preflight de cada migración (imprimir `information_schema.columns`).

### 1.6 Lo que NO se hace

- No se reescribe ninguno de los dos `050`: uno se retira (`ADR-013`), el otro se conserva tal cual y ya está probado (68 PASS).
- No se convierte nada a `bigint` (§1.4). En particular, `sii_documents` va a `numeric`, no a `bigint`.
- No se toca `cash_sessions`: no hay caso de uso para turnos > 2.147 millones y el DDL está bloqueado. Queda como salida documentada si algún día lo hay.
- No se toca `folio` (`integer`) aunque `rcof.ts:164` lo valide hasta 9.999.999.999: es la misma familia de desajuste, pero **no es dinero** y merece su propia tarjeta (§4.4).

---

## 2. Punto 2 — Semántica de las 4 columnas sin contrato

Método: para cada columna, (i) quién escribe, (ii) quién lee, (iii) qué dice el DDL del repo, (iv) qué dicen los datos. La unidad se decide por **cómo se usa el número**, no por su nombre.

| Columna | Unidad | Escala | Acción |
|---|---|---|---|
| `subscription_tiers.price` | CLP | entero | **Deprecada.** Fuente de verdad: `price_clp`. Migrar los 2 lectores; el `DROP` va con P0-6. |
| `admin_finances.amount` | CLP | entero, ≥ 0 (signo en `type`) | Validar los 2 writers + CHECK (paridad de capas). |
| `master_catalog_products.reference_price` | CLP | entero, informativo | CHECK ya (datos limpios); el ingest futuro valida con `pesosCoercible`. |
| `orders.picker_incentive` | CLP | entero, ≥ 0 | **Sin acción**: ya cubierta por `050-B`. Reservada. |
| `ai_usage_logs.cost_usd` | USD | decimales | **No se toca** (control negativo: si un CHECK CLP le cae encima, el bug es del CHECK). |

### 2.1 `subscription_tiers.price` — no es una columna de dinero, es una columna duplicada

No hay que decidir si `price` es CLP o USD: hay que decidir que **hay dos columnas para el mismo número y sólo una puede sobrevivir**.

| Superficie | Columna que lee | Archivo |
|---|---|---|
| API de suscripciones de la tienda | `price_clp` (+ `max_products`, `max_users`, `max_terminals`) | `api/subscriptions/route.ts:16,23-24` |
| Admin → Configuración | `price_clp` | `admin/configuracion/page.tsx:327` |
| Página pública `/upgrade` | **`price`** (+ `limit_products`, `limit_users`) | `upgrade/page.tsx:83`, `lib/subscriptions.ts:25,54` |

Y los valores **difieren**: `price` tiene 0 / 29.990 / 89.990 en vivo (`sonda_datos_2026-11-28.json`; coincide con el hallazgo abierto de `t_6b66bbdb`); `price_clp` se pobló con 45.220 / 67.830 / 113.050 (`015_standardize_saas_tiers.sql:25,33,41`). Dos pantallas del mismo producto muestran precios distintos. No es un problema de tipo: es un problema de fuente de verdad.

**Decisión: `price_clp` es la fuente de verdad** — (a) está en el DDL del repo (`012:10`) y una base nueva la tiene; `price` no está en ninguna migración, así que un entorno reconstruido rompe `/upgrade`; (b) el nombre lleva la unidad, en un repo donde también hay USD (`ai_usage_logs.cost_usd`) — `price` a secas es exactamente la ambigüedad que originó esta tarjeta; (c) el que cobra es `/api/subscriptions`, y ese lee `price_clp`.

`price` queda **congelada**: ningún lector nuevo, ningún escritor, sin CHECK (un CHECK legitimaría una columna que tiene que morir). El `DROP` **no** va como tarjeta suelta: va con la reproducibilidad del esquema (P0-6), porque arrastra el mismo agujero que `limit_products`/`limit_users`, que tampoco existen en ninguna migración.

⚠️ **Compuerta del dueño:** cuáles son los precios comerciales (45.220/67.830/113.050 vs. 0/29.990/89.990) es un dato del negocio, no una decisión de arquitectura. La tarjeta de migración de lectores debe dejar la conciliación explícita y no puede aplicarse sin que el dueño confirme el número que sobrevive.

### 2.2 `admin_finances.amount` — CLP entero, signo en `type`

- **Escritores:** `recordAdminExpenseAction` (`developer/actions/financial.ts:88`) inserta `data.amount` **sin validar** (server action con `{ amount: number }` a secas); `createStoreAction` (`developer/actions/stores.ts:117`) calcula `Math.round(UF × 38.000 × 1,19) × meses` — siempre entero CLP.
- **Lector:** `getFinancialStatsAction` (`financial.ts:43-60`) suma `income` y `expense` en un solo `profit`. **Esa aritmética asume una sola moneda.** Si `amount` fuera USD en algunos movimientos, el `profit` sería basura. Como el ingreso es CLP (suscripciones), el gasto tiene que ser CLP.
- **DDL:** `amount NUMERIC NOT NULL` (`011_admin_enhancements.sql:16`). 0 filas en vivo.
- **Mismo patrón que `cash_movements.amount`**, que `050-B` ya cerró: monto no negativo y la dirección en `type`. No hace falta inventar nada.

**Decisión:** CLP entero, `>= 0`, `<= MONTO_CLP_MAXIMO`, dirección en `type`. Requiere (i) zod en los dos writers y (ii) el CHECK, **en la misma ventana**: el validador sin el CHECK deja la DB abierta a cualquier otro writer; el CHECK sin el validador convierte un formulario con decimales en 500. Es la misma regla que el repo ya aplica a RLS y auth.

### 2.3 `master_catalog_products.reference_price` — CLP entero, informativo

- **DDL:** `reference_price NUMERIC` con el comentario "precio distribuidor, **solo informativo, no se autofillea al store**" (`024_master_catalog.sql:16`).
- **Escritores:** ninguno en el código (los 1.742 registros entraron por fuera: seed/import).
- **Lectores:** panel de developer (`catalog.ts:144`, `DeveloperPanel.tsx:1416`), que lo muestra formateado al lado del precio de tienda.
- **Datos:** 1.742/1.742 filas, **0 con centavos**, 25 nulos, rango 239–36.990.

**Decisión: CLP entero.** El argumento del "feed de proveedor con centavos" que dejó la columna fuera de 050 **no se sostiene contra los datos**: 1.742 de 1.742 filas son enteras. Además el número se compara a ojo contra `products.price` (CLP entero por contrato): dos escalas distintas en la misma tabla de la UI es una trampa, no una flexibilidad.

Poner el CHECK **ahora** no crea un punto de fallo: no hay escritor. Y si mañana aparece un ingest, la DB es la única capa que lo puede atajar, porque ese ingest todavía no tiene validador. Cuando lo tenga, valida con `pesosCoercible` — que es lo que el CHECK ya exige.

### 2.4 `orders.picker_incentive` — reservada, sin writer, ya cubierta

- **Escritores:** ninguno. **Lectores:** ninguno (grep en `src/` sólo devuelve la migración 050).
- **Datos:** 0 en las 50 órdenes.
- **DDL:** no existe en ninguna migración (columna creada fuera del repo).
- **Contexto:** el rol `picker` sí existe (`043:139`) y el dominio de despacho está en el roadmap (`PLAN_MOTOR_DTE_DICIEMBRE_2026.md`, guías de despacho tipo 52), pero **no hay feature de incentivo de repartidor en el código**.

**Decisión:** queda como **reservada**, con su CHECK de `050-B` ya puesto (CLP entero, ≥ 0, ≤ 9.999.999.999). No se dropea ni se cablea en esta tarjeta. Si el roadmap de picker no aparece, se dropea junto con las otras columnas muertas en la limpieza de esquema (P0-6). Es la única de las cuatro que **no** requiere trabajo: `050-B` ya tomó la decisión correcta al cubrirla.

### 2.5 La asimetría que queda aceptada (y por qué)

Después de estas decisiones: `orders.total` acepta hasta 9.999.999.999, pero `cash_sessions.total_*` sólo hasta 2.147.483.647. Es decir, el sistema puede **vender** algo que no puede **cerrar en caja**.

Se acepta de forma explícita, no por descuido:

1. La brecha (2.147 millones) está muy por encima de cualquier turno real de este negocio.
2. Si se cruzara, el cierre devuelve **400 con mensaje**, no 500: el fallo es visible y accionable.
3. La salida está nombrada: si el negocio necesita turnos mayores, se convierte `cash_sessions` a `numeric` + CHECK (misma doctrina de §1.4). No se sube el validador.

Lo que **no** se acepta es la asimetría de hoy: un validador más ancho que la columna, que es muda hasta que revienta en la DB.

---

## 3. Orden de trabajo y dependencias

```
[0] infra     resolver el 050 en disputa: retirar 050-A, fijar 050-B   t_2088374a  (ADR-013; ratifica el dueño)
                 └── bloquea cualquier aplicación de DDL
[1] backend   dinero.ts: pesosCaja + corrección MontoType + tests     t_4aa5f845  (sin dependencias)
[2] infra     051: sii_documents.monto_total|mnt_* -> numeric + CHECK t_b4a67944  (sin dependencias de código)
[3] backend   admin_finances: zod en los 2 writers                    t_62270a38  (sin dependencias)
        └──> [4] infra  052: CHECK CLP admin_finances + reference_price  t_1d2fcde7  (parent: t_62270a38)
[5] frontend  subscription_tiers: lectores de price -> price_clp      t_76901acf  (sin dependencias)
        └── (drop de price: va con P0-6, no es tarjeta propia)
```

> ⚠️ `t_b4a67944` se creó diciendo `bigint`; su **comentario #113 es la corrección vinculante** (`numeric` + CHECK). Leer el comentario antes de implementar.

Ninguna tarjeta comparte archivo con otra (regla del repo). `[1]` y `[3]` tocan `src/` en archivos distintos; `[2]`/`[4]` tocan `supabase/migrations/` con números distintos (ADR-003); `[5]` toca `src/lib/subscriptions.ts` y `src/app/upgrade/page.tsx`.

`[2]` no tiene prerrequisito de código: el motor ya valida con `pesos` y sólo cambia el tipo de la columna. Aplicarla no puede empeorar nada (hoy un DTE > 2.1B falla después de firmar; después, se guarda).

---

## 4. Hallazgos colaterales (no se arreglan acá; se reportan)

### 4.1 El comentario de `MontoType` es falso (12 vs 18 dígitos)

`dinero.ts:15` afirma "Tope de `MontoType` del SII (12 dígitos enteros)". El XSD del repo dice 18 (`SiiTypes_v10.xsd:563-569`). No cambia ninguna decisión —el techo del app es de producto— pero sí cambia **por qué**: hoy el número se justifica con una regla del SII que no existe. Se corrige en `[1]`. Los mismos "12 dígitos" aparecen en el header de `050-A` y en `050-B`; conviene replicar la corrección cuando se toque cualquiera de las dos.

### 4.2 `subscription_tiers` tiene dos generaciones de esquema conviviendo

Además de `price` vs `price_clp`: `features` es `jsonb` y `012:12` lo declara **array** (`'[]'`), mientras `lib/subscriptions.ts:9-16` lo tipa como **objeto** (`{ecommerce, sii, inventory}`); y `limit_products`/`limit_users` no existen en ninguna migración. Si `features` es array en vivo, `/upgrade` muestra todos los features apagados (`tier.features.sii` es `undefined`), y si `limit_products` no existe, la query falla con `42703` y la página queda vacía en silencio (`lib/subscriptions.ts:31-34` devuelve `[]`). **Verificarlo en el preflight de `[5]`**; no se asume.

### 4.3 Hay tablas/columnas de dinero que no están en el DDL del repo

`cash_sessions` no tiene `CREATE TABLE` en `supabase/migrations/` (sólo RLS en `001` y un `UPDATE`), `products.price_per_kg` no aparece en ningún `.sql`, y `012` declara `price_clp NUMERIC` cuando en vivo es `int4`. La base no se reproduce desde el repo: es P0-6, no esta tarjeta.

### 4.4 `sii_documents.folio` es `integer` y `rcof.ts` lo valida hasta 9.999.999.999

Misma familia de desajuste (validador más ancho que la columna), pero **no es dinero** y el rango real de folios del SII está muy por debajo de `int32`. Se deja anotado; si se toca, es en la migración de `051` (misma tabla) o en su propia tarjeta. No se mezcla acá para no ampliar el alcance del DDL.

---

## 5. Riesgos y lo que esta propuesta NO verifica

| Riesgo | Mitigación |
|---|---|
| **Dos `050` en disputa** y cualquiera de las dos puede aplicarse por error | `ADR-013` + comentario de bloqueo en `t_ffc3fd86` (la tarjeta que aplica `050-A`). Ninguna se aplica hasta que el dueño ratifique. |
| El DDL de `[2]`/`[4]` no se puede aplicar desde este entorno (sin `psql`/CLI/`SUPABASE_DB_URL`) | Las tarjetas entregan migración + rollback + preflight/postcondición, listas para SQL Editor, igual que 050. `[1]` y `[5]` no dependen de eso. |
| Cambiar `cash_sessions` a un techo menor podría romper un cliente que hoy manda montos grandes | No hay datos ni caso de uso: el máximo vivo es 70.000 (`sonda_datos_2026-11-28.json`). El cambio sólo convierte un 500 en un 400 para valores que hoy **no se pueden guardar**. |
| Los valores comerciales de los tiers (`price` vs `price_clp`) | Compuerta del dueño explícita en `[5]`; no se aplica sin confirmación. |
| Los tipos reales (`numeric_precision`/`scale`, `limit_products`, forma de `features`) no son visibles desde el OpenAPI | Cada migración y `[5]` imprimen el catálogo en el preflight y abortan si no coincide. No se decide a ciegas. |

No se re-sondeó la base: se usó `EVIDENCIA_t_c769f119.md` y `sonda_datos_2026-11-28.json` (2026-11-28, sólo lectura) como pide la tarjeta, más los artefactos de `t_6b66bbdb` (`050-A`).
