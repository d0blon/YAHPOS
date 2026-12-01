# Notas de ejecución — migración `052_dinero_clp_consolidada`

**Tarjeta:** `t_09afbd95` (infra) · **Fecha:** 2026-12-01
**Archivos entregados:**

| Archivo | Rol | sha256 |
|---|---|---|
| `supabase/migrations/052_dinero_clp_consolidada.sql` | migración (up) | `8bf16a0ce886bbdf1580827c46a8362cc468cf6862c3ea7ac3be7e71be8e93c1` |
| `supabase/rollbacks/052_dinero_clp_consolidada.down.sql` | rollback (down) | `b8d9e33372d887842cb3e7c56c75ab9a881b4a7eca74c8824bb152274e702958` |
| `supabase/verify/052/{00_baseline,10_seed}.sql` + `run_local.mjs` | lab PostgreSQL 18 | — |

**Estado:** escrita y probada en laboratorio (86 checks PASS). **NO aplicada en vivo.**
Aplicarla exige autorización del dueño + respaldo (DEPLOY.md §7) y una ventana de
despliegue junto al código con los validadores (`f913812` + `c04d728` + `0383b46`).

---

## 1. Qué hace la migración (una sola transacción)

1. Crea una allowlist temporal con las **15 columnas** (nunca descubre columnas por
   catálogo: `ai_usage_logs.cost_usd` es USD y debe seguir aceptando decimales).
2. **Preflight fail-closed:** columnas presentes; snapshot de
   `information_schema.columns` (`data_type`, `numeric_precision`, `numeric_scale`,
   `is_nullable`, `column_default`); tipos soportados; dependientes (vistas,
   matviews y columnas generadas) de las columnas que se van a convertir.
3. **ALTER TYPE** idempotente `integer | bigint | numeric(p,s) → numeric` sin
   escala, con `USING col::numeric` (exacto).
4. **Drift** sobre el 100 % de las filas: centavos, negativos y sobre-tope.
5. **15 CHECK** `chk_<tabla>_<columna>_clp` con
   `drop constraint if exists` + `add ... not valid` + `validate constraint`.
6. **POST:** 15 columnas en `numeric`, 15 CHECK `convalidated` con la fórmula
   `trunc + tope`, 0 filas con centavos; `notify pgrst, 'reload schema'`.

Cobertura exacta (15 columnas / 15 CHECK / 4 ALTER TYPE):

| Grupo | Columnas |
|---|---|
| 9 de la `050-B` (normalizables con opt-in) | `products.price`, `order_items.price`, `orders.total\|discount\|shipping_cost\|service_fee\|picker_incentive`, `payments.amount`, `cash_movements.amount` |
| 2 de la `052` de rama (sin normalización) | `admin_finances.amount`, `master_catalog_products.reference_price` |
| 4 del DTE (`int4 → numeric`) | `sii_documents.monto_total\|mnt_neto\|mnt_exe\|mnt_iva` |

**No toca:** `subscription_tiers.price` (deprecada, ADR-012),
`ai_usage_logs.cost_usd` (USD, control negativo), las 12 columnas `int32` fuera del
DTE (ADR-011 c.4), nulabilidad, defaults, RLS/policies, grants, triggers, índices
ni datos (salvo el opt-in de redondeo, apagado por defecto). De `sii_documents`
sólo toca las 4 columnas monetarias.

## 2. Prerrequisitos

1. `041_dte_documents_lifecycle` aplicada (en el proyecto vivo lo está desde
   2026-12-01; si faltan `mnt_neto/mnt_exe/mnt_iva`, el preflight aborta y lo dice).
2. Código con los validadores desplegado en la **misma ventana**: con el código
   viejo, un formulario con centavos recibiría `23514` → 500 en vez del 400 actual.
3. Respaldo verificado + autorización del dueño (DEPLOY.md §7). El rollback no
   recupera datos redondeados con el opt-in; el respaldo es la única vuelta atrás.
4. Ejecutar el archivo **completo, como un solo script y en una sola transacción**.
   Usa tablas temporales `ON COMMIT DROP`; si se parte en sentencias sueltas
   (autocommit), la segunda sentencia no ve la allowlist y falla. Las tres vías
   válidas son: SQL Editor de Supabase (pegar todo y ejecutar), `psql
   --single-transaction -v ON_ERROR_STOP=1`, o `scripts/db-migrate.mjs --apply`
   (que ya usa `--single-transaction`).

## 3. Ejecución

### 3.1 Preflight manual (opcional pero recomendado antes de aplicar)

```sql
-- Catálogo real: la escala no la expone PostgREST.
select table_name, column_name, data_type, numeric_precision, numeric_scale,
       is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public'
   and (table_name, column_name) in (
     ('products','price'), ('order_items','price'), ('orders','total'),
     ('orders','discount'), ('orders','shipping_cost'), ('orders','service_fee'),
     ('orders','picker_incentive'), ('payments','amount'), ('cash_movements','amount'),
     ('admin_finances','amount'), ('master_catalog_products','reference_price'),
     ('sii_documents','monto_total'), ('sii_documents','mnt_neto'),
     ('sii_documents','mnt_exe'), ('sii_documents','mnt_iva')
   )
 order by table_name, column_name;
```

La migración imprime este mismo snapshot en el log (notices). Si alguna de las 11
CLP tiene `numeric_scale = 0`, la 052 le quita el typmod automáticamente; si el
dueño no autoriza ese `ALTER TYPE`, no ejecutar (sobre `numeric(p,0)` el CHECK
sería inerte).

### 3.2 Drift

La auditoría `t_326f3c50` midió **0 centavos, 0 negativos y 0 fuera de tope** en
las 29 columnas monetarias (100 % de las filas, 2026-12-01). La 052 **vuelve a
medir** y aborta si aparece drift:

- negativos o `> 9.999.999.999`: aborta siempre;
- centavos en las 9 columnas de la `050-B`: aborta salvo opt-in explícito del
  dueño. Para autorizarlo, descomentar **dentro de la misma transacción** (justo
  después de `begin;`) la línea que ya está en el archivo:
  `select set_config('yahpos.dinero_normalizar', 'on', true);`
  y documentar el ajuste. Redondea half-up con `round()`;
- centavos en `sii_documents`, `admin_finances` o `master_catalog_products`:
  aborta siempre (dato legal/contable o informativo; no hay total derivado que
  haga defendible un redondeo).

### 3.3 Bloqueos

`lock_timeout = 5s` y `statement_timeout = 120s`. El `ALTER TYPE` de las 4
columnas DTE toma `ACCESS EXCLUSIVE` (73 filas hoy); el `VALIDATE` toma
`SHARE UPDATE EXCLUSIVE` y no bloquea lecturas. Si el ALTER se encola detrás de
una transacción larga, la migración aborta limpia: reintentar en una ventana de
baja actividad. No hay reintento automático.

### 3.4 Verificación posterior (consultas de cierre)

```sql
-- 15 CHECK validados y con la fórmula esperada
select conrelid::regclass as tabla, conname, convalidated,
       pg_get_constraintdef(oid) as definicion
  from pg_constraint
 where conname in (
   'chk_products_price_clp','chk_order_items_price_clp','chk_orders_total_clp',
   'chk_orders_discount_clp','chk_orders_shipping_cost_clp','chk_orders_service_fee_clp',
   'chk_orders_picker_incentive_clp','chk_payments_amount_clp','chk_cash_movements_amount_clp',
   'chk_admin_finances_amount_clp','chk_master_catalog_products_reference_price_clp',
   'chk_sii_documents_monto_total_clp','chk_sii_documents_mnt_neto_clp',
   'chk_sii_documents_mnt_exe_clp','chk_sii_documents_mnt_iva_clp'
 )
 order by 1, 2;
```

El POST de la migración ya falla si falta un CHECK, si no está validado, si la
definición no contiene `trunc` y `9999999999`, o si queda una fila con centavos.

**Prueba de frontera** (después de aplicar, en una transacción que se revierte):

```sql
begin;
-- debe fallar con 23514:
update public.products set price = 1990.5 where id = (select min(id) from public.products);
rollback;
```

### 3.5 Aplicación con el runner o con el SQL Editor

`npm run db:migrate -- --target <target> --apply` requiere `SUPABASE_DB_URL` y,
para producción, `--i-have-a-backup` y `--allow-prod` (o las variables
`BACKUP_CONFIRMED=1` / `ALLOW_PROD_MIGRATIONS=1`). El runner aplica cada archivo
con `psql --single-transaction` e inserta el tracking `052`. **No aplicado en esta
tarjeta.**

Si se pega en el SQL Editor de Supabase (también vale: el archivo es un solo
script transaccional), el editor **no** inserta el tracking. Después de verificar
el POST, registrar la versión para que `db:migrate` no la reintente:

```sql
insert into supabase_migrations.schema_migrations (version, name)
values ('052', '052_dinero_clp_consolidada.sql')
on conflict (version) do nothing;
```

(o `supabase migration repair --status applied 052`). La migración es idempotente,
así que un reintento accidental no rompe nada, pero el tracking es lo que evita
que el runner la vuelva a ejecutar.

## 4. Rollback

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction \
  -f supabase/rollbacks/052_dinero_clp_consolidada.down.sql
```

- **Guarda previa:** si alguna de las 4 columnas DTE tiene decimales o valores
  `> 2147483647`, aborta **antes** de dropear ningún CHECK (el cast
  `numeric → int4` redondearía en silencio o fallaría con `22003`). Corregir esas
  filas y reintentar.
- Dropea los 15 CHECK, vuelve las 4 DTE a `integer` con `USING col::integer`
  (exacto tras la guarda), borra la fila `version = '052'` de
  `supabase_migrations.schema_migrations` (si la tabla existe) y es idempotente.
- **No restaura** los typmods `numeric(p,s)` que la 052 quitó a las 11 CLP:
  restaurarlos reintroduciría el redondeo silencioso. Tampoco revierte datos
  redondeados con el opt-in; para eso hace falta el respaldo.

## 5. Evidencia del laboratorio (PostgreSQL 18 real)

```bash
node supabase/verify/052/run_local.mjs
# ──────── TODO OK · 86 checks ────────
```

Cubre: redondeo silencioso de `numeric(12,0)`/`bigint` (1.5 → 2); aplicación
limpia con 15 CHECK validados; idempotencia (segunda aplicación sin ALTER TYPE);
frontera 23514 para centavos/negativos/sobre-tope/NaN en las 15 columnas; NULLs y
`1990.00` aceptados; `cost_usd` (USD) y `subscription_tiers.price` intactos;
DTE de 3.000.000.000 aceptado; typmod `numeric(p,0)` removido y DTE
`numeric(p,2)` abortada; drift con y sin opt-in; negativos/sobre-tope/centavos no
normalizables abortan siempre sin dejar CHECK; columna ausente y tipo `text`
abortan con nombre; vista sobre columna a alterar bloquea y columna generada sobre
columna estable sólo avisa; rollback con guarda `> int4` y con decimales, dropeo,
vuelta a `integer`, borrado de tracking, idempotencia y re-aplicación.

El log completo de la corrida queda como adjunto de la tarjeta (`t_09afbd95`).

### 5.1 Gates del repo (worktree `infra/t_09afbd95` @ `442bbbb` + este commit)

| Gate | Resultado |
|---|---|
| `node --check supabase/verify/052/run_local.mjs` | OK |
| `node node_modules/typescript/bin/tsc --noEmit` | exit 0, 0 errores |
| `node node_modules/eslint/bin/eslint.js .` | exit 0 (sólo el warning de `.eslintignore` deprecado) |
| `node supabase/verify/052/run_local.mjs` | exit 0, 86 PASS / 0 FAIL en PostgreSQL 18 real |
| `npm run build` | no ejecutado a propósito: el diff es SQL + lab `.mjs` + notas, no toca código Next/TS; el gate real de este entregable es el lab |

## 6. Numeración y registro (pendiente fuera de esta tarjeta)

`scripts/db-migrate.mjs` toma la versión del prefijo numérico y **salta en
silencio** una versión ya aplicada. Por eso:

- el único archivo válido es `052_dinero_clp_consolidada.sql`; **no mergear**
  `050_dinero_clp_escala.sql`, `051_dinero_dte_numeric.sql` ni
  `052_dinero_columnas_sin_contrato.sql` como archivos;
- el registro `supabase/migrations/README.md` vive sólo en `infra/t_2088374a` y
  está desactualizado (declara 050/051/052 de dinero). Al integrar, corregirlo:
  `050` = cookie_consents, `051` = legal_archive, **`052` = dinero consolidado**,
  `053+` libres. Esta tarjeta no lo edita para no pisar el archivo de otra rama.

**Observación de estado del repo (no bloquea la 052):** en `main` (HEAD
`442bbbb`, 2026-12-01) sólo están 001–040 + `050_cookie_consents`; `041`–`049` y
`051_legal_archive` no están en main (viven en ramas/working tree). En una base
construida desde main, la 052 aborta en el preflight porque faltan las columnas
`mnt_*`; en el proyecto vivo 041 ya está aplicada y las columnas existen. Aplicar
052 **después** de incorporar 041.

## 7. No verificado

| Punto | Por qué | Cómo se cierra |
|---|---|---|
| Escala real (`numeric_precision/scale`) de las 15 columnas | PostgREST no la expone | preflight de la 052 (`information_schema`), obligatorio |
| Índices/triggers/funciones vivos que lean las columnas | sin `psql`/`pg_catalog` desde este entorno | el preflight cubre vistas y columnas generadas; el resto se revisa en la ventana de aplicación |
| Versiones aplicadas en `supabase_migrations.schema_migrations` | el schema no está expuesto por PostgREST | `select version, name from supabase_migrations.schema_migrations order by version` con el runner/psql |
| Que `bddpzqayurvhgpllykku` sea producción | no hay URL de staging/producción separada | confirmación del dueño |
| Aplicación real | prohibida sin autorización + respaldo | tarjeta de aplicación (bloqueada) |
