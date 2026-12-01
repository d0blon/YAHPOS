# Migración 052 — decisión de track y estado de integración

**Decide:** tarjeta paraguas `t_d0f20700` (root de la iniciativa de dinero CLP), 2026-12-01.
**No autoriza ejecutar nada:** la aplicación en vivo sigue necesitando el checklist firmado de
[`MIGRACION_052_RUNBOOK.md`](MIGRACION_052_RUNBOOK.md) §11 + respaldo verificado.

---

## 1. El problema: dos implementaciones de la misma migración

La iniciativa produjo dos veces el mismo DDL, en dos ramas:

| | **Track A — consolidada** | **Track B — pila de tres** |
|---|---|---|
| Migraciones | `052_dinero_clp_consolidada.sql` | `053_dinero_clp_escala.sql`, `054_dinero_dte_numeric.sql`, `055_dinero_columnas_sin_contrato.sql` |
| Ramas / commits | `infra/t_09afbd95` @ `a3a33a6` (base `main@442bbbb`) | `infra/t_3d7b93c0` @ `60409fe` (base `2e61d4f`) |
| Cobertura | 15 columnas: 9 CHECK + 4 `ALTER TYPE` + 2 CHECK | idéntica (9 + 4 + 2) |
| Laboratorio | `supabase/verify/052/` → 86 checks | `supabase/verify/053..055/` → 68 + 75 + 81 = 224 checks |
| QA independiente | `t_0a5dfada`: 288 checks + segunda opinión SQL crudo (10/10) | no hubo |
| Runbook de ejecución | `docs/operacion/MIGRACION_052_RUNBOOK.md` (1.072 líneas, probado en PG 18) | no hubo |
| Base de integración | `main@442bbbb`: **sin** 041–051 | `2e61d4f`: con 041–051 consolidados |

Mergear las dos no es una opción: `scripts/db-migrate.mjs` resuelve la versión por prefijo numérico y
**saltea en silencio** una migración cuya versión ya figura aplicada. Dos archivos de dinero con el
mismo número = una que nunca corre (es exactamente el P0 que describió la auditoría `t_326f3c50`).

## 2. Decisión

**El track A es el canónico: `052_dinero_clp_consolidada.sql` es la única migración de dinero que se
integra. El track B no se mergea: queda como referencia y laboratorio.**

De B se porta **una sola pieza, de tooling, sin DDL**: `scripts/check-migration-numbering.mjs`
(detecta duplicados de prefijo, que el runner no detecta).

## 3. Por qué A (criterios, con evidencia)

| Criterio | A | B | Pesó |
|---|---|---|---|
| Atomicidad | **1 transacción** para las 15 columnas: o quedan todas con contrato, o no queda nada | 3 transacciones: si `053` pasa y `054` aborta, la base queda con 9 columnas endurecidas y el DTE todavía en `int4` (estado intermedio que hay que razonar en plena ventana) | A |
| Preflight | snapshot de `information_schema` de las 15 (la escala real **no** la expone PostgREST: es el gate que no se puede saltear), tipos, typmod, dependientes bloqueantes de `ALTER`, dependientes no bloqueantes de `CHECK` | equivalente **por archivo**; `053` sólo advierte dependientes (correcto: un CHECK no los rompe), `054` sí bloquea (correcto: `ALTER TYPE`) | empate |
| `numeric(p,0)` preexistente | lo convierte a `numeric` sin typmod (si no, el CHECK queda **inerte** porque el typmod redondea antes) | aborta (`where data_type <> 'numeric' or numeric_scale = 0`) | A (avanza en vez de exigir una migración previa a mano; el aborto es igual de seguro) |
| Drift / normalización | distingue por columna las 9 normalizables (opt-in firmado, `round()` half-up) de las 6 que abortan siempre | misma semántica, repartida en 3 archivos | empate |
| Evidencia | 86 checks del implementador **+ 288 checks de QA independiente** (arnés distinto, esquema reconstruido desde migraciones reales) | 224 checks propios, sin segunda opinión | A |
| Runbook | 1.072 líneas: precondiciones, respaldo con `pg_dump` + verificación, ventana, salidas `NOTICE` esperadas, V-00…V-09, criterios de aborto, R-1/R-2, matriz de riesgos, checklist firmable | ninguno | A |
| Rollback | 1 `down.sql` con guardas de rango/decimales y borrado de tracking | 3 `down.sql` con las mismas guardas | A (una ventana, un rollback) |

Riesgo asumido al elegir A: su base (`main@442bbbb`) no trae 041–051, así que una base nueva creada
desde `main` **aborta en el preflight** hasta integrar la consolidación de 041–051. Eso no es un
defecto de la 052 (el preflight es fail-closed a propósito y en el proyecto vivo 041 ya está aplicada);
es una precondición de integración, detallada en §5.

## 4. Qué queda integrado (y con qué huella)

| Archivo | sha256 del blob (LF) |
|---|---|
| `supabase/migrations/052_dinero_clp_consolidada.sql` | `8bf16a0ce886bbdf1580827c46a8362cc468cf6862c3ea7ac3be7e71be8e93c1` |
| `supabase/rollbacks/052_dinero_clp_consolidada.down.sql` | `b8d9e33372d887842cb3e7c56c75ab9a881b4a7eca74c8824bb152274e702958` |
| `supabase/verify/052/{00_baseline,10_seed}.sql`, `run_local.mjs`, `NOTAS_EJECUCION.md` | (sin contrato de huella propio) |
| `scripts/check-migration-numbering.mjs` | (portado de B; exit 0 exigido en CI local) |

**Windows y la huella.** Este checkout tiene `core.autocrlf=true`: el archivo en disco queda con
CRLF (`sha256sum` = `3edc43aa…`) y **no** coincide con la huella del blob (`8bf16a0c…`, LF). No es
drift de contenido (`tr -d '\r' | sha256sum` devuelve la huella del contrato). La verificación
correcta está en el runbook, E-01.

## 5. Orden de integración (bloqueante, y por qué no lo hace esta tarjeta)

`main`, hoy:

```
… 040_lints_hardening.sql, 050_cookie_consents.sql
```

Le faltan **041–051** (10 migraciones que **sí** están aplicadas en el proyecto vivo). La
consolidación existe en `infra/t_bf2d1a93` / `infra/t_292b8943` (`2e61d4f`, tarjeta `t_bf2d1a93`
**en curso**), no en `main`.

Orden obligatorio:

1. Integrar la consolidación **041–051** (dueño de esa integración: `t_bf2d1a93`; no se toca desde acá
   para no pisar una rama en vuelo).
2. Integrar **052** (track A).
3. `node scripts/check-migration-numbering.mjs` → exit 0 (sin duplicados, sin desorden; los huecos se
   reportan como informativos).
4. Recién entonces la 052 es aplicable a una base nueva; en el proyecto vivo ya es aplicable hoy
   porque 041 está aplicada.

## 6. Consecuencias para otras ramas y tarjetas

- **`infra/t_3d7b93c0` (track B):** se deja como referencia/lab. Aplicarla **después** de la 052 es
  redundante pero idempotente (`drop constraint if exists` + `add … not valid` + `validate`); no hay
  que mergearla. Si se mergeara por error, la 052 quedaría re-aplicada sin cambiar el resultado, pero
  se suma ruido y dos rollbacks posibles para el mismo contrato.
- **`sii/t_3bad983e` (guard de membresía en `get_next_folio`):** se renumeró `055 → 056` porque la
  pila B ocupaba 053–055. Con esta decisión, **053–055 quedan libres**; `056` puede quedarse como está
  (el hueco 053–055 es informativo para el validador y renumerar otra rama no aporta nada). No se tocó
  esa rama.
- **Tarjetas obsoletas de dinero:** `t_937df620` ("aplicar 050 — CHECK de escala CLP") y `t_ffc3fd86`
  ("APLICAR 050 — numeric→bigint") quedan superadas por la 052 consolidada; la segunda además
  contradice ADR-011 (bigint redondea en silencio). Se comentaron para que el dueño las archive.
- **`t_2088374a`** ("retirar la 050-A numeric→bigint") ya quedó reflejada en la auditoría
  (`t_326f3c50`): la 050-A está retirada del árbol de ramas; la 052 no la necesita.

## 7. Verificación hecha en esta corrida (root, 2026-12-01)

Sobre los **bytes exactos** que se integran, no sobre un reporte ajeno:

| Verificación | Resultado |
|---|---|
| sha256 del up/down vs. las copias que validó QA (`t_0a5dfada`) | idénticas (`8bf16a0c…`, `b8d9e333…`) |
| `node supabase/verify/052/run_local.mjs` (lab del implementador) | `TODO OK · 86 checks`, exit 0 |
| `node qa_052_lab.mjs` (arnés independiente de QA, base efímera PG 18.7) | `288 checks · 288 PASS · 0 FAIL`, exit 0 |
| `node scripts/check-migration-numbering.mjs` | exit 0 (sin duplicados ni desorden) |
| Contenido en disco vs. blob | idéntico módulo CRLF (`tr -d '\r'`) |

## 8. Lo que sigue bloqueado (no es trabajo de esta tarjeta)

1. **Autorización firmada** del dueño (runbook §11) y **ventana** con el código de validadores ya
   desplegado (si no, un formulario con centavos pasa de 400 a 500).
2. **Respaldo verificado** (`pg_dump` + `pg_restore --list` + sha256 + fingerprint). Hoy **no hay
   backups** y `pg_dump` **no está instalado** en la máquina; sin esto no se ejecuta nada.
3. `SUPABASE_DB_URL` ausente en `.env.local`; sin `psql`, la única vía de ejecución es el SQL Editor
   (runbook E-06, Opción C) — y esa vía **no registra el tracking**, hay que insertarlo a mano (E-06).
4. Gate de **escala real** de las 15 columnas: lo imprime el preflight en la ventana; es el único dato
   que PostgREST no expone.

## 9. Brechas residuales conocidas (documentadas, no bloqueantes)

| ID | Brecha | Estado |
|---|---|---|
| H-1 | Un `NaN` preexistente aborta la migración, pero el drift lo reporta como "sobre tope" (mensaje impreciso; aborto seguro, 0 CHECK, DTE en `integer`) | documentado; la auditoría midió 0 `NaN` en el vivo |
| H-2 | El preflight no detecta **policies RLS** que usen una columna a `ALTER TYPE`: el `ALTER` falla con `0A000` y la transacción aborta limpia | en el repo las policies de `sii_documents` usan `store_id`, no montos |
| H-3 | El `down` devuelve un DTE `bigint` a `integer` (no restaura `bigint`) | en el vivo las 4 DTE son `integer` |
| H-4 | `subscription_tiers.price_clp` es `NUMERIC` en `012` (no `int4`): aceptaría `0.5` sin contrato | fuera de alcance ADR-011; tarjeta de seguimiento creada desde `t_d0f20700` |
| H-5 | El header del `down` promete "estado exacto pre-052" pero no restaura typmods ni el redondeo opt-in | el respaldo es la única vuelta atrás real (runbook §3.1) |
