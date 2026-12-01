# Migración 052 — runbook de autorización, ejecución y rollback

**Estado:** borrador operativo. **NO autoriza ejecutar nada**: la aplicación en vivo requiere el
checklist firmado de §11. Redactado por el perfil `docs` (tarjeta `t_01f7896c`) a partir de la
evidencia de `t_09afbd95`.

| Dato | Valor |
|---|---|
| Migración (up) | `supabase/migrations/052_dinero_clp_consolidada.sql` |
| sha256 del up | `8bf16a0ce886bbdf1580827c46a8362cc468cf6862c3ea7ac3be7e71be8e93c1` |
| Rollback (down) | `supabase/rollbacks/052_dinero_clp_consolidada.down.sql` |
| sha256 del down | `b8d9e33372d887842cb3e7c56c75ab9a881b4a7eca74c8824bb152274e702958` |
| Lab | `supabase/verify/052/{00_baseline,10_seed}.sql` + `run_local.mjs` → **86 PASS / 0 FAIL** (PostgreSQL 18.7) |
| Rama / commit de origen | `infra/t_09afbd95` @ `a3a33a6`, base `main@442bbbb` |
| Documentos que manda | `docs/propuestas/dinero-auditoria-columnas-2026-12-01.md`, `docs/propuestas/dinero-columnas-contrato.md`, `docs/arquitectura/DECISIONES.md` (ADR-011, ADR-012, ADR-013) |
| Deploy / rollback de app | [`DEPLOY.md`](DEPLOY.md) §3 y §7 |
| Fecha del documento | 2026-12-01 |

> **Regla de la huella.** Los dos `sha256` de arriba son el contrato de este runbook. Si el archivo
> en disco no coincide, **parar**: se está por aplicar algo que no pasó el laboratorio. Esta regla
> existe porque `052` **no está en `main`**: vive sólo en `infra/t_09afbd95` (verificado el
> 2026-12-01 en este checkout). Ver §2 P-03.

---

## 0. Cómo se usa este documento

**Roles** (en producción, EJECUTOR y VERIFICADOR tienen que ser personas distintas; la única
excepción está explicada abajo):

| Rol | Quién | Qué hace | Qué NO hace |
|---|---|---|---|
| **DUEÑO** | Blaz Baez | Autoriza (§11), decide en los abortos, decide entre R-1 y R-2 | No ejecuta comandos |
| **EJECUTOR** | infra / quien tenga el cliente PostgreSQL | Corre los comandos de §3, §5 y §8, y pega la salida real en §12 | No se autoriza a sí mismo |
| **VERIFICADOR** | segunda persona | Contrasta cada salida esperada de §6 contra la real | No escribe en la base |

Si no hay segunda persona disponible, el DUEÑO firma también como VERIFICADOR y la sesión queda
grabada (o el log completo se adjunta a §12). **No** se acepta "yo revisé después".

**Convención de identificadores** (se usan en §12 para el registro):

| Prefijo | Es | Bloquea si falla |
|---|---|---|
| `P-xx` | Precondición (§2) | Sí, todas |
| `E-xx` | Paso de ejecución (§5) | Sí |
| `V-xx` | Validación posterior (§6) | Sí |
| `A-xx` | Criterio de aborto (§7) | — |
| `R-xx` | Paso de rollback (§8) | — |
| `C-xx` | Comunicación (§9) | No |

**Las cuatro reglas del día:**

1. Una sola ventana, un solo ejecutor, un solo archivo. Si hay que reintentar, se vuelve a §5 desde
   `E-05` (la migración es idempotente), nunca se edita el archivo sobre la marcha.
2. Todo comando se corre desde la raíz del repo y con la salida `tee`-ada a un log (§5, E-01).
   Sin log no hay evidencia y el paso se considera no hecho.
3. Cada "salida esperada" de este documento se compara **carácter por carácter** con la real. Si no
   está en el documento, no se improvisa: se aborta con `A-08`.
4. El reloj y la zona horaria son `TZ=America/Santiago` en toda la ventana (el repo ya lo usa así en
   `docs/certificacion/PROCEDIMIENTO_CERTIFICACION.md`). Un log con hora UTC sin avisar no sirve
   para correlacionar con Vercel ni con el SII.

---

## 1. Qué cambia y por qué (resumen para decidir)

- **15 columnas de dinero** pasan a `numeric` **sin escala** con un CHECK CLP:
  `col is null or (col = trunc(col) and col >= 0 and col <= 9999999999)`. De esas 15, **4** además
  cambian de tipo base (`sii_documents.monto_total|mnt_neto|mnt_exe|mnt_iva`: `integer → numeric`) y
  **11** pierden cualquier typmod `numeric(p,s)` que tengan hoy.
- **Por qué `numeric` sin escala y no `bigint`/`numeric(p,0)`:** el cast de asignación redondea en
  silencio antes de que el CHECK evalúe, así que el cliente recibe éxito y la base guarda otro
  número. `numeric` sin escala es el único tipo que puede *representar* el valor inválido y por eso
  *rechazarlo* con SQLSTATE `23514`.
- **El DTE es el único dominio donde > 2.147.483.647 es legítimo** (el SII firma hasta
  9.999.999.999). Con `integer` el motor firma y después falla al persistir con `22003`: el DTE
  queda sin documento.
- **Qué NO toca:** datos (salvo el opt-in de redondeo, apagado por defecto), nulabilidad, defaults,
  RLS/policies, grants, triggers, índices, `subscription_tiers.price` (deprecada, ADR-012),
  `ai_usage_logs.cost_usd` (USD, control negativo) y las 12 columnas `int32` fuera del DTE
  (ADR-011 c.4).
- **Qué sale mal si sale mal:** (a) el DDL bloquea escrituras de POS mientras dure el
  `ACCESS EXCLUSIVE`; (b) un escritor que hoy manda centavos empieza a recibir `23514` → 500 en vez
  de 400 si el código con validadores no está desplegado; (c) el rollback lógico **no** recupera
  datos redondeados ni datos escritos después del respaldo.

**Números medidos por `t_09afbd95` (no re-medidos acá):** 1.764 filas máx. por tabla, 73 filas en
`sii_documents`, 0 centavos / 0 negativos / 0 sobre-tope en las 29 columnas monetarias
(auditoría `t_326f3c50`, 2026-12-01). **Se vuelven a medir en la ventana** (§5 E-03/E-04): si
cambiaron, valen los números de la ventana, no los de este párrafo.

---

## 2. Precondiciones (todas bloqueantes)

Ninguna se puede saltear. Cada una tiene un comando o una evidencia; "me acuerdo" no es evidencia.

| ID | Precondición | Cómo se verifica | Estado 2026-12-01 |
|---|---|---|---|
| **P-01** | Autorización escrita del DUEÑO | §11 completo y firmado, con la frase de autorización textual | ⛔ pendiente |
| **P-02** | Respaldo registrado (§3) | `pg_restore --list` exit 0 + sha256 + conteos de §3.3 | ⛔ no existe ningún respaldo hoy (`docs/infra-propuesta.md`: "no existe ningún backup automatizado") |
| **P-03** | Archivo correcto | `sha256sum` == `8bf16a0c…` (up) y `b8d9e333…` (down) | ⛔ `052` no está en `main`; hay que integrar `infra/t_09afbd95` |
| **P-04** | `041_dte_documents_lifecycle` aplicada (las columnas `mnt_neto/mnt_exe/mnt_iva` existen) | §5 E-03 devuelve 15 filas; si devuelve menos, el preflight aborta nombrando la columna | ❓ no verificado en vivo (en el proyecto vivo 041 está desde 2026-12-01 según `t_09afbd95` §2) |
| **P-05** | **La única migración pendiente es 052** | `node scripts/db-migrate.mjs --target production --plan` | ❓ no verificado: el tracking real no está expuesto por PostgREST, y el runner aplica *todas* las pendientes en orden (§5 E-02) |
| **P-06** | Código con los validadores (`f913812`, `c04d728`, `0383b46`) compilado y listo para publicar en la misma ventana | esos 3 commits existen (`git log -1 <sha>`, verificado); el artefacto se construye en E-08 | ❓ build de la ventana no ejecutado |
| **P-07** | Cliente PostgreSQL (`psql` **y** `pg_dump`) en PATH | `psql --version` y `pg_dump --version` (≥ 15) | ⛔ **no están instalados** en esta máquina (verificado 2026-12-01: `psql`, `pg_dump` y `supabase` no se encuentran; sólo `node`/`npm`) |
| **P-08** | Cadena de conexión de **sesión/directa**, no transaction pooler | host `db.<ref>.supabase.co:5432` o *Session pooler*; **nunca** `:6543` | ❓ `docs/env.md` §5 registra que en `t_54403882` **no había `SUPABASE_DB_URL`** en `.env.local` |
| **P-09** | Confirmación de que el target es producción | el DUEÑO confirma por escrito que `bddpzqayurvhgpllykku` es producción y que **no hay staging separado** (`t_09afbd95` §7) | ❓ no verificado |
| **P-10** | Ventana sin operación: 0 sesiones de caja abiertas, 0 DTE en vuelo, nadie cargando precios | §5 E-04 | — |
| **P-11** | VERIFICADOR designado y presente | nombre en §11.3 | — |
| **P-12** | Canal de comunicación abierto con quien opera el POS | §9 C-01 enviado y confirmado | — |
| **P-13** | Lab local re-corrido **con el archivo exacto** que se va a aplicar | `node supabase/verify/052/run_local.mjs` → 86 PASS / 0 FAIL | ✅ 2026-12-01 en `t_09afbd95` (hay que repetirlo con el archivo integrado) |
| **P-14** | Plan de Supabase confirmado (¿Free o Pro?) y, si aplica, backups nativos disponibles | dashboard → Database → Backups | ❓ `docs/infra-propuesta.md`: Pro es **propuesta**, no hecho; PITR es fase 2 |
| **P-15** | `TZ=America/Santiago` exportado y log abierto | `date` en el log | — |

**Si `P-07` u `P-08` fallan, no hay ventana**: sin `psql` no hay respaldo, no hay preflight y el
runner no arranca (`scripts/db-migrate.mjs:170` muere con "psql no está en PATH"). Esto no es
burocracia: es el único camino técnico que existe hoy.

---

## 3. Respaldo obligatorio (`P-02`)

### 3.1 Por qué el respaldo es la única vuelta atrás real

El `down` (§8.2) devuelve **tipos y constraints**, pero por diseño **no** puede devolver:

- los typmods `numeric(p,s)` que la 052 quitó a las 11 columnas CLP (restaurarlos reintroduciría el
  redondeo silencioso que la migración elimina);
- los valores redondeados con el opt-in `yahpos.dinero_normalizar` (si se activó);
- **ninguna escritura posterior al respaldo** (pedidos, pagos, DTE emitidos en la ventana).

Por eso el respaldo se toma **después** del freeze y **antes** de la migración, y se verifica antes
de tocar nada.

### 3.2 Freeze y snapshot

1. `C-02` enviado: POS cerrado, nadie carga precios, nadie emite DTE, nadie corre importadores.
2. Confirmar que no hay escrituras en curso (§5 E-04) y esperar 60 s.
3. Tomar el snapshot. **Guardarlo fuera del repo** (`docs/infra-propuesta.md` deja claro que no hay
   carpeta ni job de backups; `.gitignore` no cubre `backups/`, así que un dump dentro del repo
   sería un riesgo de commitear datos reales):

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
set -o pipefail
export TZ=America/Santiago
export PGSSLMODE=require          # requiere SUPABASE_DB_URL exportada (§4)
STAMP=$(date +%Y%m%dT%H%M%S)
DEST="$HOME/yahpos-backups/052"; mkdir -p "$DEST"

# ¿existe el schema de tracking? (decide el comando de abajo)
psql "$SUPABASE_DB_URL" -At -v ON_ERROR_STOP=1 -X \
  -c "select to_regclass('supabase_migrations.schema_migrations') is not null;"
```

Si la respuesta es `t`:

```bash
pg_dump "$SUPABASE_DB_URL" \
  --format=custom --no-owner --no-privileges \
  --schema=public --schema=supabase_migrations \
  --file="$DEST/${STAMP}_pre052.dump" \
  --verbose 2>&1 | tee "$DEST/${STAMP}_pre052.pg_dump.log"
echo "exit=$?"
```

Si la respuesta es `f`, quitar `--schema=supabase_migrations` (el tracking se reconstruye con
`--plan`; no hay nada que respaldar ahí).

### 3.3 Verificación del respaldo (bloqueante)

```bash
DUMP="$DEST/${STAMP}_pre052.dump"
ls -lh "$DUMP"
sha256sum "$DUMP" | tee "$DEST/${STAMP}_pre052.dump.sha256"
pg_restore --list "$DUMP" > "$DEST/${STAMP}_pre052.dump.list"; echo "pg_restore --list exit=$?"
grep -c "TABLE DATA" "$DEST/${STAMP}_pre052.dump.list"
```

Criterios de aceptación:

| Check | Esperado |
|---|---|
| `pg_restore --list` | exit `0` (el dump es legible por la misma versión de `pg_restore`) |
| Tamaño | > 1 MB y coherente con el histórico (si son 100 KB, se dumpó otra cosa) |
| `TABLE DATA` | incluye las 8 tablas del fingerprint de §6 V-00 |
| sha256 | registrado en §12 y en el nombre del archivo |

Y el fingerprint de filas **antes y después** del dump (deben ser iguales porque hay freeze):

```sql
select 'products' t, count(*) n from public.products
union all select 'order_items', count(*) from public.order_items
union all select 'orders', count(*) from public.orders
union all select 'payments', count(*) from public.payments
union all select 'cash_movements', count(*) from public.cash_movements
union all select 'admin_finances', count(*) from public.admin_finances
union all select 'master_catalog_products', count(*) from public.master_catalog_products
union all select 'sii_documents', count(*) from public.sii_documents
order by 1;
```

**Límite honesto:** un dump que nunca se restauró es un *respaldo registrado*, no un *respaldo
verificado*. Ensayo de restauración recomendado (no bloqueante si no hay destino): restaurar el dump
en un proyecto Supabase descartable y comparar el fingerprint. Si el DUEÑO exige "respaldo
verificado" en el sentido estricto, ese ensayo pasa a **bloqueante** y hay que agendarlo antes.

**Qué NO cubre el dump** (y no importa para 052): objetos de Storage, `auth.*`, roles/grants
(`--no-owner --no-privileges`), extensiones del proyecto. La 052 no toca ninguno de esos.

**Custodia:** `%USERPROFILE%\yahpos-backups\052\`, 30 días mínimo, sin cifrado adicional sólo si el
disco está cifrado; si se mueve a la nube, cifrar (age/gpg). Nunca a `reportes/`, nunca al repo.

---

## 4. Ventana de mantenimiento

| Parámetro | Valor propuesto (lo fija el DUEÑO) |
|---|---|
| Franja | domingo o lunes **00:30–02:00** `America/Santiago` (fuera de horario POS y de emisión DTE) |
| Duración esperada del DDL | **< 1 minuto** (tablas de ≤ 1.764 filas; `ALTER TYPE` + `VALIDATE` en segundos) |
| Presupuesto máximo | **15 min** desde `E-06`; pasado eso → `A-05` |
| Freeze de escrituras | desde `C-02` hasta `V-09` (≈ 20–30 min) |
| Ventana de decisión de rollback | **60 min** después de `V-09`. Pasada esa hora, un rollback exige nueva ventana + nuevo respaldo |
| Quién declara terminada la ventana | el EJECUTOR, con `C-03` o `C-04` |

**Condiciones de entrada** (si alguna falla, no se abre la ventana): `P-01`…`P-15` en verde, `C-01` y
`C-02` confirmados, `TZ` y log abiertos, `psql` probado contra la base **sin escribir**:

```bash
# 1) Exportar la cadena de conexión (copiarla del dashboard en el momento, no del historial):
#    Project Settings → Database → Connection string → URI
#    Tiene que ser la de sesión/directa, NO la del transaction pooler (P-08).
export SUPABASE_DB_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres?sslmode=require'

# 2) Probar sin escribir
psql "$SUPABASE_DB_URL" -At -v ON_ERROR_STOP=1 -X -c "select current_database(), version();"
```

**Esperado:** el nombre de la base y `PostgreSQL 1x.x`. Si el host es `:6543`, parar: es el pooler de
transacciones y este runbook no funciona ahí (`A-08`).

> La cadena **no** se pega en §12 ni en el log: en §12 va sólo el host y la base.

---

## 5. Ejecución up (`E-01`…`E-10`)

### E-01 · Abrir el log de la ventana

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
set -o pipefail
export TZ=America/Santiago PGSSLMODE=require
DEST="$HOME/yahpos-backups/052"; mkdir -p "$DEST"
STAMP=$(date +%Y%m%dT%H%M%S)
LOG="$DEST/${STAMP}_052_window.log"
exec > >(tee -a "$LOG") 2>&1
echo "== inicio ventana 052 $(date -Is) =="
git rev-parse --abbrev-ref HEAD; git rev-parse --short HEAD
sha256sum supabase/migrations/052_dinero_clp_consolidada.sql \
          supabase/rollbacks/052_dinero_clp_consolidada.down.sql
# Windows: este checkout tiene core.autocrlf=true, así que el archivo en disco
# está en CRLF y su sha256 NO coincide con el de la cabecera (que es el del blob
# en LF: 3edc43aa… en vez de 8bf16a0c…). No es drift de contenido: normalizar y
# volver a comparar contra los valores de la cabecera.
tr -d '\r' < supabase/migrations/052_dinero_clp_consolidada.sql    | sha256sum
tr -d '\r' < supabase/rollbacks/052_dinero_clp_consolidada.down.sql | sha256sum
```

**Esperado:** los dos sha256 de la cabecera. **Si no coinciden → `A-01`** (no seguir: el archivo no
es el probado). La comprobación válida en Windows es la de `tr -d '\r'`; la de `sha256sum` directo
sólo coincide en un checkout con `core.autocrlf=false` (Linux/CI).

### E-02 · Gate del runner: ¿qué está pendiente?

```bash
export SUPABASE_DB_URL_PRODUCTION="$SUPABASE_DB_URL"
node scripts/db-migrate.mjs --target production --plan
```

**Esperado:** una lista de pendientes que contiene **sólo** `052_dinero_clp_consolidada.sql`.

**Si aparece cualquier otra** (`041`…`051`) → **`A-02`**: el runner las aplicaría todas en orden
(`scripts/db-migrate.mjs:203-218`, verificado) y esta ventana no está dimensionada ni autorizada para
eso. Salidas válidas: (a) regularizar el tracking antes con el dueño, o (b) aplicar **sólo** la 052
por `psql -f` (E-06 opción A), que no toca el resto. **No** usar `npm run db:migrate` para
producción: está fijado a `--target staging` en `package.json:25` (verificado).

### E-03 · Preflight de catálogo (evidencia, no opcional)

```sql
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
 order by 1, 2;
```

Guardar la salida en §12. **Esperado:** 15 filas con las 4 DTE en `integer` y las 11 CLP en
`numeric`. Leer con atención la columna `numeric_scale`:

- `numeric_scale = 0` (typmod `numeric(p,0)`) en una de las 11 CLP → la 052 le quita el typmod. Es
  **necesario** (sobre `numeric(p,0)` el CHECK sería inerte) pero es un `ALTER TYPE` que el DUEÑO
  tiene que autorizar explícitamente. Si no lo autoriza → **`A-03`**.
- Menos de 15 filas → falta `041` u otra migración → **`A-04`** (el preflight del archivo también
  aborta, nombrando la columna).
- Si una DTE ya es `numeric(p,s)` con `s > 0` → el archivo aborta (`A-04`).

### E-03b · Snapshot del control negativo (lo que la 052 NO puede tocar)

```sql
select table_name, column_name, data_type, numeric_precision, numeric_scale
  from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'ai_usage_logs' and column_name = 'cost_usd')
     or (table_name = 'subscription_tiers' and column_name = 'price'))
 order by 1, 2;
```

**Esperado:** 1 o 2 filas, y **el mismo resultado después de la migración** (`V-06`). No se exige una
forma concreta: se exige que sea *idéntica*. `ai_usage_logs.cost_usd` es USD con decimales (control
negativo de los CHECK CLP) y `subscription_tiers.price` está deprecada y congelada sin CHECK
(ADR-012).

> **Ojo con la reproducibilidad:** ninguna de las dos columnas tiene DDL en el repo (`002` crea
> `ai_usage_logs.cost`, no `cost_usd`; `012` crea `subscription_tiers.price_clp`, no `price`).
> Existen en el proyecto vivo por fuera de las migraciones. Si alguna **no aparece** en
> `information_schema`, no es un fallo de la 052: registrar la diferencia en §12 y seguir (la 052 no
> las toca). Si aparece con un tipo raro, tampoco bloquea: lo que bloquea es que **cambie** tras la
> migración.

### E-04 · Gate de la ventana: sin operación en curso

```sql
-- 1) cajas abiertas (debe dar 0)
select count(*) as sesiones_abiertas from public.cash_sessions where status = 'open';

-- 2) DTE en movimiento: documentos creados en los últimos 30 minutos (debe dar 0)
select count(*) as dte_ult_30min
  from public.sii_documents
 where created_at > now() - interval '30 minutes';

-- 3) escrituras concurrentes (nada en 'active' sobre las tablas del 052)
select pid, usename, application_name, state, wait_event_type, left(query, 80) as q
  from pg_stat_activity
 where datname = current_database() and state <> 'idle'
 order by query_start;
```

**Esperado:** `0`, `0` y sólo la propia sesión de `psql` en la tercera. Cualquier otro valor →
**`A-05`** (se espera a que cierre la caja / termina el DTE y se repite desde E-04).

### E-05 · Drift (lo mide el archivo, pero se mira antes para decidir)

El propio archivo mide el 100 % de las filas y aborta. Antes de correrlo, el EJECUTOR tiene que
saber qué va a pasar y el DUEÑO tiene que haber decidido si hay centavos:

| Drift detectado | Qué hace la 052 | Qué hace el runbook |
|---|---|---|
| Negativos o `> 9.999.999.999` (cualquiera de las 15) | **Aborta siempre** | `A-06`: corregir filas y repetir (no hay corrección automática defendible) |
| Centavos en las 9 de la `050-B` (`products.price`, `order_items.price`, `orders.total/discount/shipping_cost/service_fee/picker_incentive`, `payments.amount`, `cash_movements.amount`) | Aborta **salvo** opt-in | **Default `A-06`**: abortar. Autorizar el redondeo half-up es decisión del DUEÑO, por escrito, sabiendo que **cambia totales de ventas y arqueos ya cerrados** |
| Centavos en `sii_documents.mnt_*`, `admin_finances.amount`, `master_catalog_products.reference_price` | **Aborta siempre** (no hay opt-in) | `A-06`: exportar/corregir esas filas a mano; re-aplicar |

Si —y sólo si— el DUEÑO autoriza el redondeo de las 9, el opt-in va **dentro de la misma
transacción** del archivo (línea 156 de la migración):

```sql
-- descomentar la línea que ya existe en el archivo, justo después de `begin;`
select set_config('yahpos.dinero_normalizar', 'on', true);
```

Dejar constancia en §12 y en §11 (firma específica). Sin esa firma, **no** se descomenta.

### E-06 · Ejecutar la migración (elegir UNA vía)

**Opción A — `psql` directo (recomendada: deja los NOTICE en el log, que son la evidencia del
preflight).** El archivo es un único script transaccional con tablas `ON COMMIT DROP`; si se parte en
sentencias sueltas (autocommit) la segunda sentencia no ve la allowlist y falla.

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction -X \
  -f supabase/migrations/052_dinero_clp_consolidada.sql
echo "exit=$?"
```

**Opción B — runner del repo.** Aplica con `psql --single-transaction` e inserta el tracking `052`,
pero **no imprime los NOTICE en éxito** (`spawnSync` captura stdout/stderr; sólo los muestra si
falla). Si se usa esta vía, la evidencia sale de §6, no del log del runner.

```bash
node scripts/db-migrate.mjs --target production --apply --i-have-a-backup --allow-prod
```

**Opción C — SQL Editor de Supabase.** Pegar el archivo completo y ejecutar. **No inserta el
tracking**: después de `V-01`…`V-06`, registrarlo (si no, el runner la vuelve a aplicar):

```sql
insert into supabase_migrations.schema_migrations (version, name)
values ('052', '052_dinero_clp_consolidada.sql')
on conflict (version) do nothing;
```

(alternativa: `supabase migration repair --status applied 052`).

### E-07 · Salida esperada (los NOTICE son el contrato)

En orden, el archivo imprime (texto literal de la migración):

```
NOTICE:  052 preflight: las 15 columnas objetivo existen
NOTICE:  052 preflight information_schema: ...
NOTICE:  052 preflight: tipos soportados (11 clp numeric, 4 dte entero/numeric sin escala > 0)
NOTICE:  052 preflight: ALTER TYPE en ...
NOTICE:  052 preflight: sin vistas/matviews ni columnas generadas dependientes de las columnas a convertir
NOTICE:  052: public.<tabla>.<columna> <tipo> -> numeric
NOTICE:  052: CHECK chk_<tabla>_<columna>_clp validado en public.<tabla>
NOTICE:  POST OK: 15 columnas en numeric con CHECK CLP validado (trunc + tope), 0 filas con centavos
```

Al final, `COMMIT` sin error y `exit=0`.

**Abortos que el archivo produce solo** (no son bugs, son gates):

| Mensaje | Significa | Acción |
|---|---|---|
| `…no existe` (columna) | falta `041` u otra | `A-04` |
| `MIGRACIÓN 052 ABORTADA: hay centavos en las 9 columnas de la 050-B` | drift | `A-06` (o opt-in firmado) |
| `canceling statement due to lock timeout` / SQLSTATE `55P03` | había una transacción larga adelante | `A-05`: reintentar en otra franja; el archivo ya revirtió todo |
| `POST 052 FALLÓ: …` | el DDL no dejó el estado esperado | `A-07`: no hay daño (misma transacción), investigar log |

**Duración:** si a los **15 min** el comando no terminó, `A-05` (ver §7 para cancelar la sesión).

### E-08 · Build del código de la ventana

En la misma ventana, antes de publicar:

```bash
node scripts/deploy.mjs --target production --dry-run   # opcional: pasos 1–2 sin publicar
npm run build
```

**Esperado:** build verde. Si falla → **`A-08`**: no se publica. La base ya migrada queda operable
con el código viejo salvo el caso de §7 E-09 (borde HTTP), por eso el POS sigue cerrado.

### E-09 · Publicar en la misma ventana (y por qué el orden importa acá)

Orden del repo (`DEPLOY.md` §3): `build → migraciones → deploy → smoke`. Para la 052 se mantiene:
migrar **antes** de publicar evita la ventana de 500 en lecturas, y el código nuevo convive con
`numeric` (los validadores devuelven 400 antes de llegar a la base).

El riesgo residual es el inverso: **con el código viejo todavía arriba**, un formulario que manda
centavos ya no recibe el 400 del validador sino el `23514` de la base → 500. Por eso:

- el POS está cerrado (`C-02`),
- la publicación ocurre **inmediatamente** después de `V-01`…`V-06`, y
- si la publicación no se puede hacer en la misma ventana → **`A-09`**: se evalúa `R-1` (rollback
  lógico) antes de dejar la base migrada con código que no la entiende.

```bash
node scripts/deploy.mjs --target production --i-have-a-backup --allow-prod
node scripts/smoke-deploy.mjs https://<dominio-de-produccion> --expect-env production
```

**Esperado del smoke:** `/api/ping` → 200 `{"message":"pong"}`, `/api/health` → 200 `ok:true`,
headers de seguridad presentes, `env` = `production` (ver `scripts/smoke-deploy.mjs`).

### E-10 · Cerrar el tracking y el log

```bash
psql "$SUPABASE_DB_URL" -At -v ON_ERROR_STOP=1 -X \
  -c "select version, name, inserted_at from supabase_migrations.schema_migrations where version = '052';"
echo "== fin ventana 052 $(date -Is) =="
```

**Esperado:** una fila `052 | 052_dinero_clp_consolidada.sql | <timestamp>`. Cero filas sólo si se
usó la Opción C y todavía no se registró → hacerlo ahora.

---

## 6. Validaciones post-migración (`V-00`…`V-09`)

Todas se corren **dentro de la ventana**, con el POS todavía cerrado. Cualquier desvío → §7.

### V-00 · Fingerprint de filas (no cambió nada)

Repetir el query de §3.3. **Esperado:** idéntico al del respaldo (la 052 no inserta ni borra filas;
si se activó el opt-in de redondeo cambian valores, **no** conteos).

### V-01 · Los 15 CHECK existen y están validados

```sql
select count(*) as total, count(*) filter (where convalidated) as validadas
  from pg_constraint
 where connamespace = 'public'::regnamespace
   and conname in (
     'chk_products_price_clp','chk_order_items_price_clp','chk_orders_total_clp',
     'chk_orders_discount_clp','chk_orders_shipping_cost_clp','chk_orders_service_fee_clp',
     'chk_orders_picker_incentive_clp','chk_payments_amount_clp','chk_cash_movements_amount_clp',
     'chk_admin_finances_amount_clp','chk_master_catalog_products_reference_price_clp',
     'chk_sii_documents_monto_total_clp','chk_sii_documents_mnt_neto_clp',
     'chk_sii_documents_mnt_exe_clp','chk_sii_documents_mnt_iva_clp'
   );
```

**Esperado:** `total = 15`, `validadas = 15`. Un `convalidated = false` significa `VALIDATE` a medias.

### V-02 · La fórmula es la correcta (no un CHECK cualquiera)

```sql
select conname, pg_get_constraintdef(oid) as definicion
  from pg_constraint
 where connamespace = 'public'::regnamespace
   and contype = 'c'
   and conname like 'chk\_%\_clp'
   and not (pg_get_constraintdef(oid) like '%trunc(%'
            and pg_get_constraintdef(oid) like '%9999999999%');
```

**Esperado:** **0 filas**. Si aparece alguna, el CHECK no es el de este documento → `A-07`.

### V-03 · Las 15 columnas son `numeric` sin typmod

```sql
select table_name, column_name, data_type, numeric_precision, numeric_scale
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
   and (data_type <> 'numeric'
        or numeric_precision is not null
        or numeric_scale is not null);
```

**Esperado:** **0 filas** (sobre `numeric` sin escala, `information_schema` devuelve
`numeric_precision = null` y `numeric_scale = null`).

### V-04 · 0 filas con centavos en las 15 columnas

```sql
select 'products.price' c, count(*) n from public.products where price is not null and price <> trunc(price)
union all select 'order_items.price', count(*) from public.order_items where price is not null and price <> trunc(price)
union all select 'orders.total', count(*) from public.orders where total is not null and total <> trunc(total)
union all select 'orders.discount', count(*) from public.orders where discount is not null and discount <> trunc(discount)
union all select 'orders.shipping_cost', count(*) from public.orders where shipping_cost is not null and shipping_cost <> trunc(shipping_cost)
union all select 'orders.service_fee', count(*) from public.orders where service_fee is not null and service_fee <> trunc(service_fee)
union all select 'orders.picker_incentive', count(*) from public.orders where picker_incentive is not null and picker_incentive <> trunc(picker_incentive)
union all select 'payments.amount', count(*) from public.payments where amount is not null and amount <> trunc(amount)
union all select 'cash_movements.amount', count(*) from public.cash_movements where amount is not null and amount <> trunc(amount)
union all select 'admin_finances.amount', count(*) from public.admin_finances where amount is not null and amount <> trunc(amount)
union all select 'master_catalog_products.reference_price', count(*) from public.master_catalog_products where reference_price is not null and reference_price <> trunc(reference_price)
union all select 'sii_documents.monto_total', count(*) from public.sii_documents where monto_total is not null and monto_total <> trunc(monto_total)
union all select 'sii_documents.mnt_neto', count(*) from public.sii_documents where mnt_neto is not null and mnt_neto <> trunc(mnt_neto)
union all select 'sii_documents.mnt_exe', count(*) from public.sii_documents where mnt_exe is not null and mnt_exe <> trunc(mnt_exe)
union all select 'sii_documents.mnt_iva', count(*) from public.sii_documents where mnt_iva is not null and mnt_iva <> trunc(mnt_iva)
order by 1;
```

**Esperado:** 15 filas, todas con `n = 0`.

### V-05 · Prueba de frontera (centavos, negativos y sobre-tope rechazados con 23514)

Se corre en una transacción que **se revierte siempre**, sobre una fila real:

```sql
begin;
do $$
declare v_id public.products.id%type; v_valor numeric;
begin
  select id into v_id from public.products order by id limit 1;
  if v_id is null then
    raise notice 'products vacío: prueba de frontera no aplicable en esta tabla';
    return;
  end if;
  foreach v_valor in array array[1990.5, -1, 10000000000] loop
    begin
      update public.products set price = v_valor where id = v_id;
      raise exception 'FALLO: el CHECK aceptó % (debería rechazarlo)', v_valor;
    exception when check_violation then
      raise notice 'OK: % rechazado con SQLSTATE 23514', v_valor;
    end;
  end loop;
  raise notice 'frontera OK: centavos, negativos y sobre-tope rechazados';
end $$;
rollback;
```

**Esperado:** tres `OK: … rechazado con SQLSTATE 23514`, el `frontera OK` y `ROLLBACK`. Si aparece
`FALLO: …`, el CHECK no está activo → `A-07` (y el rollback ya deshizo la escritura).

### V-06 · Control negativo: lo que NO se tocó

**(a) Los tipos de las dos columnas de control no cambiaron** (comparar con `E-03b`):

```sql
select table_name, column_name, data_type, numeric_precision, numeric_scale
  from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'ai_usage_logs' and column_name = 'cost_usd')
     or (table_name = 'subscription_tiers' and column_name = 'price'))
 order by 1, 2;
```

**Esperado:** exactamente el mismo resultado que `E-03b`. Si alguna columna no existe en el proyecto
vivo, `E-03b` tampoco la trajo: no es un fallo (ver la nota de `E-03b`).

**(b) Ningún CHECK CLP sobre `ai_usage_logs.cost_usd`:**

```sql
select conname, pg_get_constraintdef(oid) as definicion
  from pg_constraint
 where connamespace = 'public'::regnamespace
   and contype = 'c'
   and conrelid in ('public.ai_usage_logs'::regclass)
   and (pg_get_constraintdef(oid) like '%9999999999%'
        or pg_get_constraintdef(oid) like '%trunc(%');
```

**Esperado:** **0 filas**. Si querés cubrir también `subscription_tiers.price`, agregá
`'public.subscription_tiers'::regclass` a `conrelid in (…)`.

**(c) Opcional — prueba de comportamiento de `cost_usd`** (USD debe seguir aceptando decimales). Se
corre en una transacción que **se revierte siempre**; si se corta la conexión, el servidor también la
revierte:

```sql
begin;
update public.ai_usage_logs set cost_usd = 0.5
 where id = (select min(id) from public.ai_usage_logs);
-- Esperado: UPDATE 1 sin 23514 (con integer/bigint esto no compilaría)
rollback;   -- NO quitar
```

Si el `update` devuelve `UPDATE 0` (tabla vacía), no prueba nada: anotarlo y seguir. Si devuelve
error, el tipo de `cost_usd` cambió (no lo hizo la 052: revisar quién más escribió en la ventana) →
`A-08`.

### V-07 · El DTE grande ya cabe (prueba en transacción revertida)

```sql
begin;
update public.sii_documents
   set monto_total = 3000000000
 where id = (select min(id) from public.sii_documents where monto_total is not null);
-- Esperado: UPDATE 1 (antes de la 052 esto era 22003)
rollback;
```

**Esperado:** `UPDATE 1` y `ROLLBACK`, sin `22003`.

### V-08 · PostgREST ve el esquema nuevo

La migración termina con `notify pgrst, 'reload schema'`. Confirmar desde la app:

```bash
node scripts/smoke-deploy.mjs https://<dominio-de-produccion> --expect-env production
```

**Esperado:** `/api/health` 200 `ok:true` y una lectura real de `products` (catálogo) que devuelva
datos. Si la app sigue viendo tipos viejos, esperar 30 s y repetir; si persiste → `A-09`.

### V-09 · Cierre de la ventana

- `V-00`…`V-08` en verde.
- Log completo adjunto a §12 y al ticket.
- `C-03` enviado: "ventana cerrada, operación normal".
- POS reabierto **después** de `C-03`.

**Monitoreo 60 min post-cierre:** buscar `23514` en los logs de Vercel y en `sii_logs`
(`select count(*) from public.sii_logs where created_at > now() - interval '1 hour' and error is not null;`).
Un `23514` en producción significa un escritor que no pasó por los validadores → ticket, no pánico:
el dato quedó rechazado, no corrupto.

---

## 7. Criterios de aborto

**Antes del `COMMIT` de la migración, abortar es gratis**: el archivo es una sola transacción y el
rollback es automático. **Después del `COMMIT`** empieza el territorio de §8 y lo decide el DUEÑO.

| ID | Se detecta en | Condición | Acción | Quién decide |
|---|---|---|---|---|
| **A-01** | E-01 | sha256 distinto del documentado | No ejecutar. Reintegrar el archivo correcto y volver a empezar | EJECUTOR (automático) |
| **A-02** | E-02 | Hay migraciones pendientes además de la 052 | No usar el runner. Regularizar tracking o aplicar sólo 052 por `psql -f` | DUEÑO |
| **A-03** | E-03 | Hay typmod `numeric(p,0)` y el DUEÑO no autoriza quitarlo | Abortar la ventana | DUEÑO |
| **A-04** | E-03 / E-07 | Faltan columnas (falta `041`) o tipo inesperado | Abortar, aplicar prerrequisito, repetir otro día | EJECUTOR |
| **A-05** | E-04 / E-07 | Caja abierta, DTE en vuelo, o `lock_timeout`/`statement_timeout` | Abortar (ya revertido). Reintentar en franja de baja actividad | EJECUTOR |
| **A-06** | E-05 / E-07 | Drift: negativos, sobre-tope, centavos en las 6 no normalizables, o centavos en las 9 sin firma de redondeo | Abortar (ya revertido). Corregir filas o firmar el opt-in | DUEÑO |
| **A-07** | V-01…V-06 | Un `POST 052 FALLÓ`, CHECK no validado, fórmula distinta o frontera no rechaza | Investigar sin tocar la base (el DDL ya revirtió si el error fue del archivo); si el commit ocurrió, §8 | DUEÑO |
| **A-08** | Cualquiera | Aparece una situación que **no** está en este documento | Parar. No improvisar. Registrar en §12 y escalar al DUEÑO | EJECUTOR |
| **A-09** | E-09 / V-08 | El deploy o el smoke falla con la base ya migrada | Rollback de app primero (`DEPLOY.md` §7.1); evaluar `R-1` si el problema es el tipo nuevo | DUEÑO |
| **A-10** | E-06 | 15 min sin terminar | Cancelar la sesión (abajo) y abortar | EJECUTOR |

**Cancelar una sesión colgada** (no matar `pg_terminate_backend` de entrada: cortar la transacción
es suficiente y más limpio):

```sql
select pid, usename, application_name, state, wait_event_type, left(query, 100)
  from pg_stat_activity
 where datname = current_database() and state <> 'idle';

select pg_cancel_backend(<pid>);      -- primero
-- select pg_terminate_backend(<pid>); -- sólo si cancel no alcanza (p. ej. esperando un lock)
```

Después de cancelar, verificar que **no** quedó nada aplicado, comparando con el estado pre-052:

- `V-01` → `total = 0` (la 052 no llegó a crear ningún CHECK);
- `V-03` → devuelve **exactamente 4 filas**, las del DTE en `integer` (más las 11 CLP que tuvieran
  typmod). Si devuelve 0 filas, la migración sí se aplicó: entonces no fue un aborto limpio y se
  decide con §8.

---

## 8. Plan de rollback (Parte B)

### 8.1 Árbol de decisión

| Escenario | Camino | Costo |
|---|---|---|
| El DDL rompió un flujo y **no** se redondeó nada (opt-in apagado) y no hay filas DTE fuera de `int4` | **R-1** lógico (`down.sql`) | Bajo: segundos, sin pérdida de datos |
| Se redondeó con opt-in (totales históricos alterados) | **R-2** restauración desde dump | Alto: se pierde todo lo escrito desde el respaldo |
| Hay filas DTE con decimales o `> 2147483647` (la guarda del down aborta) | **R-2** restauración (o corregir filas y R-1) | Alto |
| El problema es de aplicación, no de datos | Rollback de app (`DEPLOY.md` §7.1) y **no** tocar la base | Nulo |
| Falla el deploy con la base migrada pero el DDL es correcto | Dejar la base, arreglar el deploy | Nulo |

**Regla:** R-1 es el default. R-2 sólo con `GO` explícito del DUEÑO, porque descarta escrituras.

### 8.2 R-1 · Rollback lógico (`down.sql`)

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
set -o pipefail
export TZ=America/Santiago PGSSLMODE=require
DEST="$HOME/yahpos-backups/052"
STAMP=$(date +%Y%m%dT%H%M%S)
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction -X \
  -f supabase/rollbacks/052_dinero_clp_consolidada.down.sql \
  2>&1 | tee "$DEST/${STAMP}_052_down.log"
echo "exit=$?"
```

**Salida esperada (NOTICE literales):**

```
NOTICE:  rollback 052: guarda OK — ninguna fila del DTE con decimales ni > 2147483647
NOTICE:  rollback 052: public.sii_documents.monto_total numeric -> integer
… (mnt_neto, mnt_exe, mnt_iva)
NOTICE:  rollback 052: fila de tracking version=052 eliminada (si existía)
NOTICE:  rollback 052 OK: 0 CHECK de la 052 y las 4 columnas DTE en integer
```

Si la guarda aborta (`ROLLBACK 052 ABORTADO: hay filas del DTE que no caben exactas en integer`),
**no se tocó nada** (los CHECK siguen puestos): exportar/corregir esas filas y reintentar, o pasar a
R-2.

**Validación post-R-1:**

```sql
-- 1) no queda ningún CHECK de la 052 (esperado 0)
select count(*) from pg_constraint
 where connamespace='public'::regnamespace and contype='c' and conname like 'chk\_%\_clp';

-- 2) las 4 DTE volvieron a integer (esperado integer x4)
select column_name, data_type from information_schema.columns
 where table_schema='public' and table_name='sii_documents'
   and column_name in ('monto_total','mnt_neto','mnt_exe','mnt_iva')
 order by 1;

-- 3) el tracking ya no tiene 052 (esperado 0)
select count(*) from supabase_migrations.schema_migrations where version='052';
```

**Límites de R-1 (leer antes de decidir):**

- **No** restaura los typmods `numeric(p,s)` de las 11 CLP. Es a propósito: restaurarlos devuelve el
  redondeo silencioso.
- **No** revierte ningún redondeo hecho con el opt-in. Para eso, R-2.
- Reabre el bug del DTE: con las columnas en `integer`, un DTE `> 2.147.483.647` vuelve a fallar con
  `22003`. Si se hizo R-1, **el código también vuelve atrás** en la misma ventana.
- La base vuelve a aceptar centavos, negativos y sobre-tope desde cualquier escritor. El borde HTTP
  sigue devolviendo 400, pero `master_catalog_products.reference_price` no tiene writer en el código:
  ahí la base era la única capa.

### 8.3 R-2 · Restauración desde el dump

Sólo con `GO` del DUEÑO y con el POS cerrado.

1. **Detener la app** (mantenimiento) para que no escriba durante el restore.
2. Restaurar (una sola transacción: si falla, la base queda como estaba):

```bash
DUMP="$HOME/yahpos-backups/052/<stamp>_pre052.dump"
pg_restore --dbname="$SUPABASE_DB_URL" \
  --single-transaction --clean --if-exists \
  --no-owner --no-privileges --schema=public --verbose \
  "$DUMP" 2>&1 | tee "$HOME/yahpos-backups/052/<stamp>_restore.log"
echo "exit=$?"
```

3. **Validar** que la base volvió al estado pre-052:
   - `V-01` → `total = 0` (no hay CHECK de la 052) y `V-03` → 0 filas (ninguna de las 15 en `numeric`
     sin typmod);
   - las 4 DTE en `integer`;
   - fingerprint de §3.3 igual al registrado en el respaldo (menos los datos posteriores, que se
     perdieron a propósito).
4. **Redeploy del código pre-052** (`scripts/rollback.mjs --target production --to <url-anterior>` o
   `git revert`) y `smoke-deploy` verde.
5. Registrar en §12: hora del restore, dump usado, conteos, quién autorizó.

**Pérdida de datos:** todo lo escrito entre el fin del dump y el momento del restore. Por eso el
restore se hace en la misma ventana, con el POS cerrado. Si el DUEÑO necesita ese dato, la vía es
exportar esas tablas antes de restaurar (`pg_dump --data-only --table=<tabla>`), no improvisar un
merge.

**PITR** (restore a un instante, sin pérdida): **no está disponible hoy**. `docs/infra-propuesta.md`
lo deja en fase 2 (+US$100/mes, desactiva los daily backups) y el plan Pro es una propuesta, no un
hecho. Si algún día existe, este runbook se actualiza: no se usa "de memoria".

### 8.4 Qué NO hacer

- **No** "desaplicar" borrando la fila de `schema_migrations`: eso sólo hace que el runner la
  reintente (`DEPLOY.md` §7.2). El `down.sql` ya borra el tracking correctamente.
- **No** correr el `down.sql` para "probar": dropea los CHECK y devuelve el DTE a `int4`.
- **No** restaurar el dump "por si acaso" con la app escribiendo.
- **No** editar el `down.sql` para saltear la guarda de rango/decimales: esa guarda existe porque
  `numeric → int4` redondea en silencio o falla con `22003`, y las dos cosas pierden el dato.

### 8.5 Criterio de cierre del rollback

La ventana de rollback termina cuando: base validada (§8.2/§8.3), app en la versión anterior con
smoke verde, tracking consistente con `--plan`, y `C-04` enviado con el motivo y la hora.

---

## 9. Comunicación a stakeholders

| ID | Cuándo | A quién | Canal | Contenido |
|---|---|---|---|---|
| **C-01** | T-48 h | DUEÑO + VERIFICADOR | directo | Fecha/hora propuesta, duración, qué se congela, qué se espera de cada uno |
| **C-02** | T-15 min | Quien opera POS + facturación | WhatsApp/llamada | "Cerrá caja, no cargues precios, no emitas DTE hasta nuevo aviso" |
| **C-03** | Fin OK | Todos | mismo canal | "Ventana cerrada, operación normal" |
| **C-04** | Fin con rollback | Todos + DUEÑO | mismo canal | Qué pasó, qué se revirtió, si se perdió algo, próxima ventana |
| **C-05** | T+60 min | DUEÑO | directo | Monitoreo de `23514`, incidencias, decisión de cerrar el riesgo |

**Plantillas (copiar y completar):**

> **C-02** — "Hola, hoy a las __:__ hacemos una mantención de 30 minutos en la base. Por favor
> cerrá la caja y no cargues ni modifiques precios ni emitas boletas/facturas hasta que te avise.
> Si algo falla, te aviso y volvemos atrás. Gracias."

> **C-03** — "Listo, mantención terminada. La base quedó con el control de montos CLP activo y el
> DTE ya acepta montos grandes. Podés reabrir caja y operar normal. Si ves un error al guardar un
> monto, avisame con la pantalla."

> **C-04** — "La mantención no salió como esperábamos y volvimos atrás (__motivo__). La base y la
> app están como antes de las __:__. __No se perdió información / Se perdió lo cargado entre las
> __:__ y las __:__.__ Próximo intento: __fecha__."

---

## 10. Matriz de riesgos

`P` = probabilidad, `I` = impacto. Residual = después de las mitigaciones de este runbook.

| ID | Riesgo | P | I | Detección | Mitigación | Residual |
|---|---|---|---|---|---|---|
| **R-01** | No existe respaldo automatizado ni job que lo haga; el repo sólo *declara* el respaldo (`--i-have-a-backup`) | Alta | Crítico | §3.2/3.3 manual | Respaldo manual verificado antes de la ventana; `docs/infra-propuesta.md` es la iniciativa que lo cierra | Medio-alto: un dump manual no es un backup continuo |
| **R-02** | `ALTER TYPE` toma `ACCESS EXCLUSIVE` y bloquea POS durante la ventana | Media | Alto | `A-05`, `55P03` | `lock_timeout=5s` + ventana sin caja abierta + tablas ≤ 1.764 filas | Bajo |
| **R-03** | Un escritor legacy (importador, SQL Editor, script) manda centavos y recibe `23514` → 500 | Alta | Medio | Logs de Vercel / `sii_logs` post-V-09 | Código con validadores en la misma ventana + `C-02` + monitoreo 60 min | Medio (intencional: es el contrato nuevo) |
| **R-04** | Drift con centavos y se autoriza redondeo: cambian totales de ventas/arqueos cerrados | Baja | Crítico | E-05 / `A-06` | Default abortar; redondeo sólo con firma del DUEÑO y respaldo previo | Alto si se firma (irreversible sin restore) |
| **R-05** | Escala real distinta a la esperada (`numeric(p,0)`) y el `ALTER TYPE` no fue autorizado | Media | Medio | E-03 | Gate explícito `A-03`; el archivo lo resuelve si se autoriza | Bajo |
| **R-06** | El runner aplica migraciones adicionales (`041`…`051`) porque el tracking está atrasado | Media | Alto | E-02 (`--plan`) | Gate: si hay otra pendiente, no se usa el runner (Opción A de E-06) | Bajo |
| **R-07** | Rollback lógico reabre el bug DTE `> 2.1B` (`22003`) | Media | Alto | §8.2 límites | Bajar también el código en la misma ventana | Medio |
| **R-08** | Restauración desde dump descarta pedidos/pagos posteriores | Media | Crítico | §8.3 | Preferir R-1; R-2 sólo con GO explícito y POS cerrado; exportar tablas antes | Alto (es el costo de R-2) |
| **R-09** | Se aplica al proyecto equivocado (no hay staging) | Media | Crítico | P-08/P-09 + `current_database()` | Confirmación escrita del DUEÑO y chequeo de host antes de E-06 | Bajo |
| **R-10** | Cliente `psql`/`pg_dump` ausente o versión vieja | Alta | Bajo | P-07 | Instalar antes (hoy **no** están) | Nulo |
| **R-11** | Cadena con transaction pooler (`:6543`) rompe temp tables/transacción | Media | Alto | E-01/E-06 | P-08: session/direct; `PGSSLMODE=require` | Bajo |
| **R-12** | Se aplica un archivo distinto al probado (052 no está en `main`) | Media | Alto | E-01 sha256 | Regla de la huella + integrar `infra/t_09afbd95` | Bajo |
| **R-13** | Ventana de 500 por desalineación código/base | Media | Medio | V-08 / smoke | Orden de §5 E-09 + POS cerrado + publicar en la misma ventana | Bajo |
| **R-14** | PostgREST con caché de esquema viejo | Baja | Bajo | V-08 | `notify pgrst, 'reload schema'` en la migración; reintento 30 s | Bajo |
| **R-15** | Una sola persona ejecuta y verifica | Media | Alto | §0 | Regla de dos roles; si no hay segunda, sesión grabada + log adjunto | Medio |

---

## 11. Checklist de aprobación explícita

### 11.1 Antes de autorizar (lo completa el DUEÑO)

- [ ] Leí §1 y entiendo qué cambia y qué **no** cambia.
- [ ] Leí §3 y acepto que el respaldo de hoy es **manual** (no hay backup automático).
- [ ] Confirmé que `bddpzqayurvhgpllykku` es producción y que **no** hay staging (`P-09`).
- [ ] Confirmé el plan de Supabase y si hay backups nativos (`P-14`).
- [ ] Decidí qué pasa si hay centavos: **abortar** / autorizar redondeo de las 9 columnas de la
      050-B (firmar abajo).
- [ ] Autorizo el `ALTER TYPE` que quita typmod a las columnas CLP que lo tengan (`P-04`/`A-03`).
- [ ] Acepto el riesgo residual de §10, en particular R-01, R-04 y R-08.
- [ ] Designé EJECUTOR y VERIFICADOR con nombre y apellido.

### 11.2 Antes de ejecutar (lo completa el EJECUTOR, en la ventana)

- [ ] `P-01`…`P-15` verificadas una por una; salida pegada en §12.
- [ ] `sha256sum` del up y del down coinciden con la cabecera (`A-01`).
- [ ] `--plan` muestra **sólo** la 052 pendiente (`A-02`).
- [ ] Respaldo tomado, `pg_restore --list` exit 0, sha256 y fingerprint registrados (`P-02`).
- [ ] 0 sesiones de caja abiertas y 0 DTE en vuelo (`E-04`).
- [ ] Preflight de catálogo guardado: 15 columnas, tipos y `numeric_scale` leídos (`E-03`).
- [ ] Decisión sobre drift tomada y firmada (abortar o opt-in) (`E-05`).
- [ ] Log de la ventana abierto con `TZ=America/Santiago` (`E-01`).
- [ ] `C-02` confirmado por quien opera el POS.
- [ ] VERIFICADOR presente y con acceso de lectura a la base.

### 11.3 Firmas

| Rol | Nombre | Decisión | Fecha/hora (`America/Santiago`) | Evidencia |
|---|---|---|---|---|
| DUEÑO | | ☐ GO ☐ NO-GO | | |
| EJECUTOR | | ☐ GO ☐ NO-GO | | |
| VERIFICADOR | | ☐ GO ☐ NO-GO | | |

**Frase de autorización** (el DUEÑO la escribe tal cual, con los datos completos; sin esta frase no
hay `P-01`):

> "Yo, ______________________, dueño de YAHPOS, autorizo aplicar la migración 052
> (sha256 `8bf16a0c…`) en producción el ____/____/______ entre las ____:____ y las ____:____, con el
> respaldo `<archivo>` (sha256 `__________`) registrado, **sin** / **con** opt-in de redondeo para
> las 9 columnas de la 050-B. Acepto el riesgo residual de §10."

**Definición de GO:** las tres firmas en GO **y** todas las casillas de §11.1 y §11.2 marcadas **y**
la salida real (no resumida) de `P-03`, `P-05` y §3.3 pegada en §12.
**NO-GO automático:** cualquier casilla sin marcar, cualquier salida distinta a la esperada, o
cualquier `A-xx` activado.

---

## 12. Registro de ejecución (se completa en la ventana)

| Hora | Paso | Quién | Salida real (resumen + ruta del log) | OK |
|---|---|---|---|---|
| | P-01 autorización (§11.3) | | | ☐ |
| | P-03 sha256 | | | ☐ |
| | P-05 `--plan` | | | ☐ |
| | §3.2 dump | | | ☐ |
| | §3.3 verificación | | | ☐ |
| | E-01 log abierto | | | ☐ |
| | E-03 preflight | | | ☐ |
| | E-03b control negativo | | | ☐ |
| | E-04 ventana | | | ☐ |
| | E-05 drift | | | ☐ |
| | E-06 migración | | | ☐ |
| | E-07 NOTICEs | | | ☐ |
| | E-08 build | | | ☐ |
| | E-09 deploy + smoke | | | ☐ |
| | V-00 fingerprint | | | ☐ |
| | V-01…V-03 | | | ☐ |
| | V-04…V-06 | | | ☐ |
| | V-07, V-08 | | | ☐ |
| | E-10 tracking | | | ☐ |
| | C-03 / C-04 | | | ☐ |

**Logs de la ventana:** `%USERPROFILE%\yahpos-backups\052\` (dump, `.sha256`, `.list`, `_052_window.log`,
`_052_down.log` si hubo rollback). Adjuntar al ticket de la tarjeta.

---

## 13. Límites de este documento (no verificado)

| Punto | Por qué | Cómo se cierra |
|---|---|---|
| Plan real de Supabase (Free/Pro) y backups nativos | no hay acceso al dashboard desde acá | `P-14`, dashboard → Database → Backups |
| Que `bddpzqayurvhgpllykku` sea producción | no hay URL de staging separada (`t_09afbd95` §7) | `P-09`, confirmación escrita del DUEÑO |
| Migraciones aplicadas en vivo (`041`, `050`, `051`) | `supabase_migrations` no está expuesto por PostgREST | `E-02` con `psql`/runner |
| Escala real de las 15 columnas | PostgREST no la expone | `E-03` (bloqueante) |
| Conteos de filas y drift al momento de la ventana | medidos el 2026-12-01 por `t_09afbd95`, no ahora | `E-04`/`V-00`/`V-04` |
| `psql`, `pg_dump`, `supabase` CLI | no están instalados en la máquina del repo (verificado 2026-12-01) | `P-07`: instalar cliente PostgreSQL ≥ 15 |
| `SUPABASE_DB_URL` en `.env.local` | `docs/env.md` §5 registra que en `t_54403882` no existía | `P-08`: obtener del dashboard |
| Ensayo de restauración del dump | requiere un proyecto descartable | §3.3 (recomendado; bloqueante si el DUEÑO exige "verificado") |
| Que el lab de 86 checks siga verde con el archivo integrado | el lab corrió en `infra/t_09afbd95`, no en `main` | `P-13` re-ejecutado con los sha256 de la cabecera |
| `ai_usage_logs.cost_usd` y `subscription_tiers.price` **no tienen DDL en el repo** (`002` crea `cost`, `012` crea `price_clp`) | existen en el proyecto vivo por fuera de las migraciones (ADR-012 lo documenta para `price`) | `E-03b`/`V-06`: se comparan contra sí mismas antes/después; la 052 no las toca |

---

## Apéndice A — Las 15 columnas y sus CHECK

| # | Tabla | Columna | Grupo | CHECK |
|---|---|---|---|---|
| 1 | `products` | `price` | 050-B (normalizable con opt-in) | `chk_products_price_clp` |
| 2 | `order_items` | `price` | 050-B | `chk_order_items_price_clp` |
| 3 | `orders` | `total` | 050-B | `chk_orders_total_clp` |
| 4 | `orders` | `discount` | 050-B | `chk_orders_discount_clp` |
| 5 | `orders` | `shipping_cost` | 050-B | `chk_orders_shipping_cost_clp` |
| 6 | `orders` | `service_fee` | 050-B | `chk_orders_service_fee_clp` |
| 7 | `orders` | `picker_incentive` | 050-B | `chk_orders_picker_incentive_clp` |
| 8 | `payments` | `amount` | 050-B | `chk_payments_amount_clp` |
| 9 | `cash_movements` | `amount` | 050-B | `chk_cash_movements_amount_clp` |
| 10 | `admin_finances` | `amount` | 052 (sin normalización) | `chk_admin_finances_amount_clp` |
| 11 | `master_catalog_products` | `reference_price` | 052 (sin normalización) | `chk_master_catalog_products_reference_price_clp` |
| 12 | `sii_documents` | `monto_total` | DTE (`int4 → numeric`) | `chk_sii_documents_monto_total_clp` |
| 13 | `sii_documents` | `mnt_neto` | DTE | `chk_sii_documents_mnt_neto_clp` |
| 14 | `sii_documents` | `mnt_exe` | DTE | `chk_sii_documents_mnt_exe_clp` |
| 15 | `sii_documents` | `mnt_iva` | DTE | `chk_sii_documents_mnt_iva_clp` |

Fórmula: `col is null or (col = trunc(col) and col >= 0 and col <= 9999999999)`.
Tope = `MONTO_CLP_MAXIMO` (`src/lib/validations/dinero.ts`). Piso 0: el signo vive en `type` en
`cash_movements`/`admin_finances`.

## Apéndice B — Cheat sheet de la ventana

```bash
# 0) entorno
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
export TZ=America/Santiago PGSSLMODE=require
DEST="$HOME/yahpos-backups/052"; mkdir -p "$DEST"; stamp=$(date +%Y%m%dT%H%M%S)

# 1) huella
sha256sum supabase/migrations/052_dinero_clp_consolidada.sql supabase/rollbacks/052_dinero_clp_consolidada.down.sql

# 2) plan (sólo 052 pendiente)
SUPABASE_DB_URL_PRODUCTION="$SUPABASE_DB_URL" node scripts/db-migrate.mjs --target production --plan

# 3) respaldo
pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges \
  --schema=public --file="$DEST/${stamp}_pre052.dump"
pg_restore --list "$DEST/${stamp}_pre052.dump" >/dev/null && echo "dump OK"
sha256sum "$DEST/${stamp}_pre052.dump"

# 4) aplicar
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction -X \
  -f supabase/migrations/052_dinero_clp_consolidada.sql 2>&1 | tee "$DEST/${stamp}_052_up.log"

# 5) publicar en la misma ventana
node scripts/deploy.mjs --target production --i-have-a-backup --allow-prod
node scripts/smoke-deploy.mjs https://<dominio> --expect-env production

# 6) rollback lógico (si hace falta)
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 --single-transaction -X \
  -f supabase/rollbacks/052_dinero_clp_consolidada.down.sql 2>&1 | tee "$DEST/${stamp}_052_down.log"
```

Alternativa PowerShell (sólo lectura/huella): `Get-FileHash .\supabase\migrations\052_dinero_clp_consolidada.sql -Algorithm SHA256`.

## Apéndice C — Cómo se validó este documento

Cada bloque SQL del runbook se ejecutó contra un **PostgreSQL 18 real** (harness
`embedded-postgres` del repo, el mismo de `supabase/verify/052/run_local.mjs`), aplicando
`00_baseline.sql` + `10_seed.sql` + la migración 052 y después el `down.sql`. Resultado:
**22/22 checks**, sin fallas. Incluye `E-03`, `E-03b`, `E-04`, `V-00`…`V-07` y las consultas de
validación de `R-1`.

Esa corrida encontró y corrigió tres defectos que este apéndice deja registrados para que no se
repitan:

1. `V-06` filtraba constraints por nombre y matcheaba `subscription_tiers_price_not_null` (falso
   positivo). Ahora filtra por `contype = 'c'`, que es lo único que un CHECK puede ser.
2. `V-06` afirmaba que `cost_usd` tenía que tener escala. **No**: el requisito es que su tipo sea
   *idéntico antes y después* (`E-03b` → `V-06a`), no una forma concreta.
3. `V-05` declaraba `v_id uuid`. En el esquema vivo `products.id` es `uuid`
   (`scripts/database_master_init.sql:36`), pero un runbook no debe depender de eso: ahora usa
   `public.products.id%type`.

**Lo que este apéndice NO prueba:** que las consultas funcionen contra el proyecto vivo. El lab tiene
un esquema reducido; el vivo puede tener columnas de más (por ejemplo `sii_documents.created_at`, que
existe en `006_consolidate_schema.sql:110` y el lab no trae). Por eso las validaciones son
*comparativas* (antes/después) y no afirmaciones absolutas sobre el catálogo.
