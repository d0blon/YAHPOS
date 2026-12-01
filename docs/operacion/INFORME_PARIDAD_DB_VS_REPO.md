# INFORME DE PARIDAD — DB viva vs repo (migraciones 041–051)

**Tarjeta:** `t_3a6b2af7` (perfil `docs`) · **Fecha:** 2026-12-01 07:57 HSP (UTC−03) · **Estado:** entregable de sólo documentación
**Insumos:** `INFORME_INVENTARIO_MIGRACIONES.md` (`t_b2d63377`, sonda a la DB 06:39) e `INFORME_REPRODUCIBILIDAD.md` (`t_ed2d0813`, 07:36); ambos viven como adjuntos de sus tarjetas, no en el repo
**Repo:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next`
**`main`:** `442bbbb2b43f6ac83c7eaba803496a973bab3996` (sin cambios durante esta tarjeta)
**Rama consolidada auditada por QA:** `infra/t_292b8943` @ `2e61d4f80c93cd62fab62f1185c470e38648bab4`
**Rama consolidada más reciente (pusheada a `origin`):** `infra/t_3d7b93c0` @ `60409feff39548458c675fed26ef9b95456259c3` (2026-12-01 07:36)
**DB viva:** proyecto Supabase `bddpzqayurvhgpllykku` («supermercado-sf»)

> **Actualización post-merge — `t_d2e28993` (2026-12-01 08:20 HSP).** Este informe es la foto previa
> al merge y se conserva como evidencia de auditoría. El merge ya ocurrió en `main`:
> `f5fed7c44115b41374b37fc6488c0be26b29a657` (`merge --no-ff` de `infra/t_bf2d1a93` @ `d243fe7`, que
> incluye `2e61d4f` más los fixes de `t_bf2d1a93`). Cambios de estado respecto de §0: **R-01/R-02/R-04
> resueltos** — `main` tiene los 11 archivos `041–051` (50 migraciones en total), el rollback de `042`
> se rescató de `60409fe`, y `051_legal_archive` ya revoca `service_role` (aplicable; **no aplicada en
> vivo**). Siguen abiertos: R-03 (052 vs 053/054/055; decisión track A de `t_d0f20700`), R-05
> (`043_get_next_folio` sigue sólo en `sii/t_92c29417`, número duplicado) y R-07 (`000_baseline.sql`
> ausente: un replay desde cero sigue sin ser reproducible). Verificación post-merge en clon limpio
> sobre PostgreSQL 18.7 efímero con default privileges de Supabase: `verify/051`, `verify/idempotencia`
> y `verify/050` → **TODO OK**. La DB viva no se tocó. Sonda de sólo lectura 2026-12-01 08:22 HSP
> (`service_role`, GET): `041` (`sii_document_events`), `042` (`stores.domain_verified`), `045`
> (`products.is_active`/`updated_at`), `048` (`stores.supervisor_pin_hash`), `049`
> (`store_supervisor_pin_attempts`) y `050` (`cookie_consents`) presentes; `051`
> (`legal_documents`/`legal_archive_events`) ausentes. Confirma que el merge no cambió la DB.

> **Declaración de alcance.** Esta tarjeta **no ejecutó nada contra la DB viva**: no hubo DDL, DML, ni
> llamadas de escritura. No se aplicó ninguna migración, no se hizo commit, merge ni push. La
> verificación propia de esta tarjeta es **`git` de sólo lectura** (identidad de blobs, ramas, rollbacks)
> más el contraste de los dos informes de entrada. La paridad «aplicada en la DB viva» se **hereda** de
> las sondas de `t_b2d63377` (06:39) y `t_ed2d0813`; no se re-probó (prohibido por la tarjeta).

---

## 0. Resumen ejecutivo

1. **`main` no cambió y no contiene la consolidación.** Tiene **40 archivos** de migración (`001–015`,
   `017–040`, `050`; el hueco `016` es histórico) y **1 rollback** (el de `050`). De `041–051` sólo está
   `050_cookie_consents.sql`. Un deploy desde `main` hoy **no reproduce** el esquema vivo.
2. **La consolidación vive en ramas, no en `main`.** `infra/t_292b8943` @ `2e61d4f` tiene los
   11 archivos `041–051` y 10 rollbacks; es la que auditó QA. Una rama posterior,
   `infra/t_3d7b93c0` @ `60409fe` (07:36), agrega el rollback de `042`, un checker de numeración y
   **renumera la pila de dinero a `053/054/055`**. Ninguna de las dos está mergeada.
3. **Paridad de estado (corrige el enunciado original):** de los 14 archivos que cubren las 11 versiones
   `041–051`, **9 tienen evidencia directa** de aplicación en vivo, **`046` es probable (indirecta)**,
   **`051_legal_archive` NO está aplicada**, **`051_dinero` NO está aplicada**,
   **`050_dinero` no es verificable** (sólo agrega CHECKs) y **`043_get_next_folio` no es determinable**
   (número duplicado, sin evidencia).
4. **El SQL del repo coincide con lo aplicado en las 10 versiones con evidencia de aplicación (9 directas + `046` probable).** Los 11 blobs de la
   consolidación son **idénticos a su fuente**: `041/045/047` rescatadas de archivos sin trackear,
   `043` con el hotfix `::text` (`df7ceaa9`), `042/044/048/049` desde `backend/t_c409b21f`,
   `046` desde `infra/t_fce43491`, `050` desde `main` y `051` desde `backend/t_c409b21f`.
   **No hay drift de texto en `041–050`.**
5. **`051_legal_archive` no es aplicable tal como está (P0).** No revoca `service_role`; su propia
   postcondición (`051:977-979`) salta siempre con los default privileges de Supabase y, como va de
   `begin;` (69) a `commit;` (1067), **revierte todo**. El fix está en la tarjeta `t_bf2d1a93` (infra,
   en curso). No hay urgencia operativa: **no está aplicada**.
6. **Numeración: nada se renumeró en la consolidación `041–051`.** La pila de dinero
   (`050_dinero`, `051_dinero`, `052_dinero_columnas`) fue **renumerada a `053/054/055`** en
   `infra/t_3d7b93c0`, dejando `052` para `052_dinero_clp_consolidada.sql` (`infra/t_09afbd95`, con
   runbook ya escrito). Consecuencia: **hay dos representaciones de la misma pila de dinero en ramas
   distintas**; mergear ambas duplica el DDL. **Decisión pendiente del dueño.**
7. **Trampa de hash (hallazgo nuevo).** Los `sha256` de los dos informes difieren **sólo por CRLF**:
   el repo tiene `core.autocrlf=true` y **no** tiene `.gitattributes`. El hash LF del blob y el hash
   CRLF del checkout son ambos «correctos» para su representación. El contrato de huella del
   `MIGRACION_052_RUNBOOK.md` usa el hash **LF**; un checkout Windows produce otro número. Verificado
   comparando el sha256 del blob con el de la misma secuencia convertida a CRLF en las 11 migraciones
   (§4 y Anexo B).
8. **Riesgo estructural intacto.** La consolidación mejora el versionado, pero **no cierra P0-6**:
   21 de las 39–40 tablas vivas no tienen DDL en ningún archivo versionado, `040` no compila en
   PostgreSQL 18 y 7 migraciones no son idempotentes (QA, veredicto **FALLA**).
9. **Dos discrepancias entre los informes de entrada, no re-probadas:** columnas de
   `sii_document_events` y conteo de tablas vivas (**40** en el inventario vs **39** en QA). Se marcan
   como riesgo abierto R-13/R-14; no afectan la conclusión de paridad de `041–051`.

---

## 1. Cómo leer la tabla (definiciones y evidencia)

| Columna | Significado |
|---|---|
| **Versión** | Prefijo numérico del archivo. Hay 11 versiones y **14 archivos** porque `043`, `050` y `051` están duplicados. |
| **Archivo** | Nombre exacto en el repo consolidado (`infra/t_3d7b93c0`). Si la versión no está en esa rama, se indica dónde vive. |
| **¿En `main`?** | `git ls-tree -r main -- supabase/migrations`. `main` = `442bbbb`. |
| **¿En consolidado?** | `git ls-tree -r infra/t_3d7b93c0 -- supabase/migrations`, contrastado con `2e61d4f` (los `041–051` son idénticos salvo el comentario de `042`). |
| **Aplicada en DB viva** | Evidencia de la sonda de sólo lectura (06:39). «Directa» = objeto o comportamiento observado; «probable» = sólo inferencia; «no verificable» = el objeto no es observable por PostgREST. **No** es la fila de `schema_migrations` (inaccesible). |
| **¿Coincide el SQL?** | Identidad del blob del repo contra el artefacto que se aplicó, más el efecto observado. «Byte a byte» = mismo blob/hash; «procedencia» = el único archivo existente es el que se aplicó (sin ref); «efecto» = el comportamiento vivo sólo se explica por ese SQL. |
| **Observaciones** | Duplicados, rollbacks, riesgos y decisiones pendientes. |

**Niveles de evidencia usados:**

- **Sí — byte a byte + efecto:** el blob del repo es idéntico al de la rama/archivo fuente y el efecto
  está verificado en vivo.
- **Sí — byte a byte (efecto indirecto):** identidad de blob, pero el efecto sólo se infiere.
- **Sí — procedencia + efecto:** no existe blob de referencia en ninguna ref (el archivo estaba sin
  trackear); el archivo rescatado es el único candidato y el efecto vivo coincide.
- **No verificable:** el objeto no es observable por PostgREST y no hay conexión SQL directa.
- **No:** el SQL no es aplicable o no se aplicó.
- **N/A — absorbida:** la migración fue reemplazada por otra consolidada; no debe mergearse.

**Lo que no se pudo verificar (heredado y aceptado):** filas de `supabase_migrations.schema_migrations`,
políticas RLS, índices, triggers, cuerpos de funciones y ACLs de la DB viva. Sin `psql`, sin `pg_dump`,
sin `SUPABASE_DB_URL` y con el schema `supabase_migrations` no expuesto por PostgREST (`406 PGRST106`),
no hay forma de leerlos. Se declara como límite; **no se infiere**.

---

## 2. Tabla de paridad final `041–051`

> `main` = `442bbbb`. Consolidado = `infra/t_3d7b93c0` @ `60409fe` (idéntico a `2e61d4f` en `041–051`
> salvo el comentario de `042`). Viva = sonda 2026-12-01 06:39 HSP.

| Versión | Archivo | ¿En `main`? | ¿En consolidado? | Aplicada en DB viva | ¿Coincide el SQL? | Observaciones |
|---|---|---|---|---|---|---|
| **041** | `041_dte_documents_lifecycle.sql` | No | Sí (`b356e9bb`) | **Sí — directa** | **Sí — procedencia + efecto.** Blob = archivo sin trackear (sha256 LF `97e9d85b…`). Efecto: 14 columnas en `sii_documents`, tabla `sii_document_events`, 9 columnas en `sii_logs` | Rescatada de un archivo **sin trackear** (0 refs). Rollback rescatado. La lista exacta de columnas de `sii_document_events` discrepa entre informes (R-13) |
| **042** | `042_stores_domain_verified.sql` | No | Sí (`1b7fc11a`; en `60409fe` es `841af80c`) | **Sí — directa** | **Sí — byte a byte + efecto.** `1b7fc11a` = `backend/t_c409b21f`; efecto: `stores.domain_verified boolean NOT NULL default false` | `841af80c` (**sólo `60409fe`**) cambia 4 líneas de comentario y referencia el rollback versionado; **el DDL es idéntico**. El `.down.sql` de `042` existe **sólo** en `60409fe`, no en la rama auditada por QA (R-10) |
| **043** | `043_rls_role_scoped_policies.sql` | No | Sí (`df7ceaa9`) | **Sí — comportamiento** | **Sí, pero sólo el hotfix.** La consolidación commitea `df7ceaa9` (4× `auth.uid())::text`), el único blob aplicable; las otras 42 refs conservan `d24c87c0` (sin cast, inaplicable) | Efecto: RPCs `current_store_role`/`has_store_role`/`is_store_member` + `anon` en `orders` → `200 []`. Mergear cualquier rama con `d24c87c0` reintroduce `operator does not exist: text = uuid` (R-04) |
| **043** | `043_get_next_folio_membership_guard.sql` | No | **No** (excluida) | **No determinable** | **No verificable.** No hay evidencia de aplicación; el número está duplicado | Vive sólo en `sii/t_92c29417` (`783ffeb0`). Renumerar al siguiente libre (**056** si se mergea `053/054/055`; **053** si se descarta la pila renumerada) o retirar si el `get_next_folio` vivo ya lo supersede (R-05) |
| **044** | `044_storage_buckets_and_policies.sql` | No | Sí (`80ab852d`) | **Sí — directa (buckets)** | **Sí — byte a byte + efecto parcial.** Blob = `backend/t_c409b21f`; los 5/5 buckets convergen con el `on conflict do update` | Las policies de `storage.objects` **no** son verificables por PostgREST. La rama trae el bucket, no el estado de sus policies |
| **045** | `045_products_soft_delete_and_updated_at.sql` | No | Sí (`af6bbddd`) | **Sí — directa** | **Sí — procedencia + efecto.** Blob = archivo sin trackear (sha256 LF `7c1a5c5f…`). Efecto: `products.is_active` + `products.updated_at` | Rescatada de un archivo **sin trackear**; rollback rescatado |
| **046** | `046_products_search_indexes.sql` | No | Sí (`4d5c7f39`) | **Probable — indirecta** | **Sí — byte a byte (efecto indirecto).** Blob = `infra/t_fce43491`; la única migración que crea `pg_trgm`, y `show_trgm`/`show_limit` están expuestos | Los índices no son observables por PostgREST. No hay prueba directa de que los 4–5 índices existan (R-15) |
| **047** | `047_anon_catalog_fail_closed.sql` | No | Sí (`2f485a93`) | **Sí — comportamiento** | **Sí — procedencia + efecto.** Blob = archivo sin trackear (sha256 LF `b2a40880…`); el `revoke` es el único que explica `anon` → `401 42501` en `products` y `categories` | Rescatada de un archivo **sin trackear**; rollback rescatado |
| **048** | `048_stores_supervisor_pin_hash.sql` | No | Sí (`e7bc42b5`) | **Sí — directa** | **Sí — byte a byte + efecto.** Blob = `backend/t_c409b21f`; `supervisor_pin_hash` presente, `supervisor_pin` ausente, 3 RPCs expuestas | — |
| **049** | `049_store_supervisor_pin_lockout.sql` | No | Sí (`5e3ce78c`) | **Sí — directa** | **Sí — byte a byte + efecto.** Blob = `backend/t_c409b21f`; tabla `store_supervisor_pin_attempts` con sus 7 columnas | — |
| **050** | `050_cookie_consents.sql` | **Sí** (`e0b495fd`) | Sí (idéntico, `e0b495fd`) | **Sí — directa** | **Sí — byte a byte + efecto.** La conducta viva (`PATCH` de `service_role` → `403 42501`) coincide con el `revoke update` de la variante de `main` | **3 variantes** en ramas: `200c430d` (11 refs), `e0b495fd` (15, incluye `main`) y `f2b684a1` (1). `main` y la consolidación usan la correcta. Rollback en `main` y en la consolidación |
| **050** | `050_dinero_clp_escala.sql` | No | **No** — renombrada a `053_dinero_clp_escala.sql` en `60409fe`; absorbida por `052_dinero_clp_consolidada.sql` en `t_09afbd95` | **No verificable** (sólo CHECKs) | **N/A — absorbida.** No hay evidencia de aplicación; el DDL no cambió al renumerar (sólo número, mensajes y rutas de `verify/`) | **No mergear por separado.** El header de `052` afirma que el vivo hoy acepta centavos y negativos en las 11 columnas CLP: los CHECK de escala **no** están (R-16) |
| **051** | `051_legal_archive.sql` | No | Sí (`5527f2eb`) | **No** | **No — inaplicable tal como está.** No revoca `service_role`; la postcondición `051:977-979` salta siempre con los default privileges de Supabase y el `begin;` (69) → `commit;` (1067) revierte todo | QA lo probó con prueba causal (`acl051-probe.json`). Fix en `t_bf2d1a93` (infra, en curso). No hay urgencia: no está aplicada (R-02) |
| **051** | `051_dinero_dte_numeric.sql` | No | **No** — renombrada a `054_dinero_dte_numeric.sql` en `60409fe`; absorbida por `052_dinero_clp_consolidada.sql` | **No** (`monto_total`/`mnt_*` siguen `int4`) | **N/A — absorbida.** El DDL no cambió al renumerar | Defecto vivo: un DTE con monto > 2.147.483.647 se firma y **falla al persistir** (`22003`). Se corrige con `052` (o `054`), pendiente de autorización (R-16) |

**Totales:** 11 versiones · 14 archivos · **1 en `main`** (`050_cookie`) · **11 en la rama consolidada**
(`041–051`, incluida la `051` legal) · **9 con evidencia directa** en vivo · **1 probable** (`046`) ·
**2 no aplicadas** (`051_legal`, `051_dinero`) · **1 no determinable** (`043_get_next_folio`) ·
**1 no verificable** (`050_dinero`).

**Numeración duplicada (estado al 07:57):**

| Número | Archivos | Estado |
|---|---|---|
| `043` | `043_rls_role_scoped_policies.sql` (canónico, consolidado) · `043_get_next_folio_membership_guard.sql` (`sii/t_92c29417`) | **Abierto.** El de RLS ganó por uso; el de folio sigue huérfano |
| `050` | `050_cookie_consents.sql` (`main` + consolidado) · `050_dinero_clp_escala.sql` (`t_1d2fcde7`) | **Resuelto por renumeración** a `053` en `60409fe`; el `050` de dinero no debe mergearse |
| `051` | `051_legal_archive.sql` (consolidado) · `051_dinero_dte_numeric.sql` (`t_1d2fcde7`) | **Resuelto por renumeración** a `054` en `60409fe`; el `051` de dinero no debe mergearse |
| `052` | `052_dinero_clp_consolidada.sql` (`t_09afbd95`) · `052_dinero_columnas_sin_contrato.sql` (`t_1d2fcde7`) | **Resuelto por renumeración** del segundo a `055` en `60409fe`; **pero la relación entre `052` y `053/054/055` sigue siendo una decisión abierta** (R-03) |

---

## 3. Estado de la consolidación: qué estaba fuera, qué se recuperó y qué se renumeró

### 3.1 Qué estaba fuera de `main`

Antes de la consolidación, de `041–051` **sólo `050_cookie_consents.sql` estaba en `main`**. Faltaban
**10 migraciones** (`041–049` y `051`) y **9 rollbacks** (el de `050` ya estaba). Las fuentes estaban
dispersas:

- **3 archivos no existían en ninguna ref:** `041`, `045` y `047` sólo vivían como archivos **sin
  trackear** en el árbol compartido (`backend/t_c409b21f`). Un `git clean -fd` o un checkout limpio las
  borraba para siempre. Estaban aplicadas en producción.
- **`046`** sólo existía en `infra/t_fce43491` (rama no mergeada) más una copia sin trackear.
- **`043`** existía en 42 refs, pero **con el blob roto** (`d24c87c0`, sin cast a `text`); el hotfix
  (`df7ceaa9`) sólo estaba **sin commitear**. La versión que corrió en producción no estaba en ninguna
  ref.
- **`042/044/048/049`** estaban en `backend/t_c409b21f` y en 24–48 refs, con un solo blob por archivo.
- **`051_legal_archive`** estaba en `backend/t_c409b21f` e `infra/t_798a0a46`.
- **Pila de dinero** (`050_dinero`, `051_dinero`, `052_dinero_columnas`) sólo en `infra/t_1d2fcde7`
  (y dos ramas `infra/*` más), fuera del alcance de `041–051`.

### 3.2 Qué se recuperó (y con qué garantía)

La consolidación `infra/t_292b8943` @ `2e61d4f` agregó **10 migraciones + 9 rollbacks**. La identidad de
cada archivo se verificó por **blob de git**, no por copia a ojo:

| Archivo consolidado | Blob en `2e61d4f` / `60409fe` | Fuente | Garantía |
|---|---|---|---|
| `041_dte_documents_lifecycle.sql` | `b356e9bb` | Archivo sin trackear del árbol compartido | sha256 LF `97e9d85b…` = archivo en disco; rollback rescatado |
| `042_stores_domain_verified.sql` | `1b7fc11a` (`60409fe`: `841af80c`) | `backend/t_c409b21f` | Blob idéntico; `841af80c` sólo cambia el comentario del header |
| `043_rls_role_scoped_policies.sql` | `df7ceaa9` | Hotfix sin trackear | 4× `auth.uid())::text`; **ninguna** de las otras 42 refs lo tiene |
| `044_storage_buckets_and_policies.sql` | `80ab852d` | `backend/t_c409b21f` | Blob idéntico en todas las refs que lo tienen |
| `045_products_soft_delete_and_updated_at.sql` | `af6bbddd` | Archivo sin trackear | sha256 LF `7c1a5c5f…` = archivo en disco; rollback rescatado |
| `046_products_search_indexes.sql` | `4d5c7f39` | `infra/t_fce43491` | Blob idéntico; no había otra variante |
| `047_anon_catalog_fail_closed.sql` | `2f485a93` | Archivo sin trackear | sha256 LF `b2a40880…` = archivo en disco; rollback rescatado |
| `048_stores_supervisor_pin_hash.sql` | `e7bc42b5` | `backend/t_c409b21f` | Blob idéntico |
| `049_store_supervisor_pin_lockout.sql` | `5e3ce78c` | `backend/t_c409b21f` | Blob idéntico |
| `050_cookie_consents.sql` | `e0b495fd` | `main` | Sin cambios; la variante con `revoke update` a `service_role` |
| `051_legal_archive.sql` | `5527f2eb` | `backend/t_c409b21f` = `infra/t_798a0a46` | Blob idéntico en las dos fuentes |

**Rollbacks:** la consolidación trae 10 (`041`, `043–051`). **`042` no tenía rollback en `2e61d4f`**;
`infra/t_3d7b93c0` lo agrega (`supabase/rollbacks/042_stores_domain_verified.down.sql`, commit
`60409fe`). La pila de dinero tampoco tenía los suyos en `main`; `60409fe` trae `053/054/055.down.sql`.

### 3.3 Qué se renumeró y por qué

**En la consolidación `041–051` no se renumeró nada.** Los 11 archivos quedaron con su número original.
La única decisión de numeración dentro de la consolidación fue **excluir** dos cosas para no arrastrar
colisiones:

1. **La pila de dinero** (`050_dinero_clp_escala`, `051_dinero_dte_numeric`,
   `052_dinero_columnas_sin_contrato`): se dejó fuera porque `050` y `051` ya estaban tomados por
   `050_cookie_consents` y `051_legal_archive`, y porque su dueño era `infra/t_1d2fcde7`.
2. **`043_get_next_folio_membership_guard`**: se dejó fuera porque comparte el número `043` con la
   migración de RLS. Sigue sin resolver.

Después, en **`infra/t_3d7b93c0` (07:36)**, la pila de dinero se **renumeró a `053/054/055`**:

| Original | Nuevo | Por qué |
|---|---|---|
| `050_dinero_clp_escala.sql` | `053_dinero_clp_escala.sql` | `050` ya es `050_cookie_consents` (en `main`) |
| `051_dinero_dte_numeric.sql` | `054_dinero_dte_numeric.sql` | `051` ya es `051_legal_archive` |
| `052_dinero_columnas_sin_contrato.sql` | `055_dinero_columnas_sin_contrato.sql` | `052` lo reclama `052_dinero_clp_consolidada.sql` (`infra/t_09afbd95`); duplicarlo haría que `db-migrate.mjs` saltee una migración en silencio |

**No se eligió `052/053/054`** (la recomendación literal del inventario) porque `052` ya estaba
reclamado por la **migración consolidada de dinero** `052_dinero_clp_consolidada.sql`. Esa migración
(604 líneas, `infra/t_09afbd95`) **absorbe** las tres anteriores: su header dice, textualmente,
«absorbe la 050-B de dinero, la 051_dinero_dte_numeric y la 052 de columnas sin contrato; **no se
mergean esos archivos por separado**» (`052:3-4`, `052:93-95`). Tiene runbook propio:
[`MIGRACION_052_RUNBOOK.md`](MIGRACION_052_RUNBOOK.md).

> **Decisión abierta (R-03).** Hoy conviven **dos representaciones de la misma pila**:
> `052_dinero_clp_consolidada.sql` (una migración, 15 columnas, lab 86 PASS/0 FAIL) y
> `053/054/055` (las tres originales renumeradas, con el mismo DDL). **No se deben mergear ambas**:
> aplicarían el mismo cambio dos veces y `052` + `053/054/055` quedarían como cuatro versiones para un
> solo efecto. El dueño tiene que elegir **una** antes de mergear. Mi lectura técnica (no una decisión):
> `052` consolidada es la variante preferible —está probada, tiene runbook y evita el orden
> `053 → 054 → 055`—; de `t_3d7b93c0` conviene **salvar** el rollback de `042` y el checker de
> numeración, no la pila renumerada.

### 3.4 Verificación de identidad byte a byte

Verifiqué en esta tarjeta, con `git cat-file -p <blob> | sha256sum`, que los hashes LF de la
consolidación **coinciden con los del inventario** (su Anexo C) y que los hashes CRLF **coinciden con
los de QA** (su §1.1). No son dos archivos distintos: es el **mismo blob** con distinto fin de línea.

| Archivo | Blob | sha256 LF (blob / inventario) | sha256 CRLF (checkout / QA) |
|---|---|---|---|
| `041` | `b356e9bb` | `97e9d85b13fe…bd508` | `89221bc6a326…febfcf` |
| `042` | `1b7fc11a` | `a5b840741847…b03579` | `2ae53d7dd9fb…1663075` |
| `042` (`60409fe`) | `841af80c` | `eef6a249bb43…9eeba4` | `ddfbf954966b…3d3a91` |
| `043` | `df7ceaa9` | `4151a2d8d952…ae446e` | `e467ce4a2162…71a9d67` |
| `044` | `80ab852d` | `c2fa0329ca30…e54b5c` | `3732a833d367…76bd0b` |
| `045` | `af6bbddd` | `7c1a5c5fac4c…39aee96` | `77d051fea9f5…d4115e3` |
| `046` | `4d5c7f39` | `4bd35c3cdb15…e08e1616` | `c274fa5a317f…d9fdeed` |
| `047` | `2f485a93` | `b2a408808021…1030cb1` | `dd75af735233…c9c0ba126` |
| `048` | `e7bc42b5` | `f81294053dd9…423e71a1` | `102279e336ab…93066a02` |
| `049` | `5e3ce78c` | `968a96a77425…cbbc1fe9e` | `6cacef1679b9…6b3af352` |
| `050` | `e0b495fd` | `fd2d0f7eba53…3f3b28757` | `7a72283e9150…605fa02a0` |
| `051` | `5527f2eb` | `a127b63ca580…300c6d0d4` | `29952967d021…046882e03` |

**Causa:** `git config core.autocrlf` = `true` y **no hay `.gitattributes`**. El checkout convierte
LF→CRLF; el blob sigue en LF. Los dos hashes son correctos para su representación, pero **no son
intercambiables**. Esto afecta directamente la «regla de la huella» del runbook `052` (R-09).

---

## 4. Riesgos pendientes

> Orden por severidad. «Dueño sugerido» es una propuesta de asignación, no una decisión.

| ID | Sev. | Riesgo | Evidencia | Dueño sugerido | Mitigación |
|---|---|---|---|---|---|
| **R-01** | **P0** | `main` no contiene `041–049` ni `051`; un deploy desde `main` no reproduce la DB viva | `git ls-tree main`: 40 archivos, sólo `050` del tramo | dueño + infra | Mergear la rama consolidada **con autorización**; decidir antes `2e61d4f` vs `60409fe` |
| **R-02** | **P0** | `051_legal_archive` es inaplicable: no revoca `service_role` y su postcondición salta siempre | QA §4.1 + `acl051-probe.json`; `051:922-929`, `051:977-979`, `begin;` 69 / `commit;` 1067 | infra (`t_bf2d1a93`) | `revoke update, delete on table public.legal_documents from service_role;` antes del `grant select, insert`; re-test en PG efímero |
| **R-03** | **P0** | Dos representaciones de dinero (`052` consolidada vs `053/054/055`); mergear ambas duplica el DDL | `052:3-4`, `052:93-95`; `053:4-9`; commits `60409fe` y `46ad248` | **dueño** (decisión) + infra | Elegir **una** ruta antes de mergear. Si se elige `052`, **no** traer `053/054/055`; si se elige `053/054/055`, retirar el runbook `052` |
| **R-04** | **P1** | 42 refs conservan el `043` roto (`d24c87c0`, sin cast); mergear/cherry-pickear una reintroduce `text = uuid` | `git rev-parse` en todas las refs; inventario §4.1 | infra + backend | Sólo el `043` con `df7ceaa9` es canónico; no aceptar el blob viejo en merges |
| **R-05** | **P1** | `043_get_next_folio_membership_guard` sigue con número duplicado y sin dueño claro | Sólo `sii/t_92c29417` (`783ffeb0`) | `sii` + infra | Renumerar a **056** (o **053** si se descarta la pila renumerada) si sigue vigente; si el `get_next_folio` vivo ya tiene la guarda, retirarla |
| **R-06** | **P1** | No se puede leer `supabase_migrations.schema_migrations`: no se sabe qué versiones registrará/salteará `db:migrate` | Inventario §1: `406 PGRST106`, sin `psql`/CLI/`DB_URL` | dueño | Conseguir `SUPABASE_DB_URL` de sólo lectura o correr el `select` en el SQL Editor |
| **R-07** | **P1** | El repo no reproduce el esquema desde cero: 21 tablas vivas sin DDL versionado, `040` no compila en PG 18, 7 migraciones no idempotentes | QA §2.3, §4.2, §3.1 | infra | `000_baseline.sql` + fix de `040:96/:334` + `DROP POLICY IF EXISTS` en las 7 |
| **R-08** | **P1** | `052_dinero_clp_consolidada` vive en `infra/t_09afbd95`, **no pusheada**; si se borra el worktree, se pierde | `git rev-parse origin/infra/t_09afbd95` → no existe | infra | `git push origin infra/t_09afbd95` (requiere autorización) |
| **R-09** | **P2** | La huella `sha256` del runbook `052` no coincide en un checkout Windows (`autocrlf=true`) | Runbook §0: `8bf16a0c…`; medido LF `8bf16a0c…` vs CRLF `3edc43aa…`; ídem down | docs + infra | Verificar con `git show <ref>:<path>` canalizado a `sha256sum`; o `core.autocrlf=false`; documentar la regla en el runbook |
| **R-10** | **P2** | `042` no tiene rollback en la rama auditada (`2e61d4f`); sí en `60409fe` | `git diff 2e61d4f..60409fe` | infra | Incorporar `042_stores_domain_verified.down.sql` a la rama que se mergee |
| **R-11** | **P2** | `supabase/verify/050/run_local.mjs:38` referencia `verify/047/00_baseline.sql`, ausente en la rama | QA §4.4 (`ENOENT`) | infra | Commitear el baseline o quitar la dependencia |
| **R-12** | **P2** | `refs/heads/infra/t_b728a431` está corrupta y rompe `git log --all` | Inventario §1 y R5 | infra | `git worktree remove --force` + `git worktree prune` de ese worktree |
| **R-13** | **P2** | Discrepancia entre informes sobre las columnas de `sii_document_events` | Inventario Anexo B.1: `id/document_id/store_id/tipo_evento/created_at`; QA §5.5: `tipo_evento/estado_*/document_id/origen/detalle` | qa (re-probar) | Sonda de sólo lectura al OpenAPI; no se re-probó en esta tarjeta |
| **R-14** | **P2** | Discrepancia de conteo de tablas vivas: **40** (inventario §1) vs **39** (QA §5.2) | Dos sondas del mismo día | qa (re-probar) | Contar el OpenAPI y listar los nombres; no afecta `041–051` |
| **R-15** | **P2** | `046` (índices trgm) y `050_dinero`/`052` (CHECKs CLP) no son observables por PostgREST | Inventario R6 | dueño con SQL | `pg_indexes` y `pg_constraint` vía SQL Editor o `DB_URL` de sólo lectura |
| **R-16** | **P2** | El vivo no tiene los CHECK de escala CLP ni el `numeric` del DTE: acepta centavos/negativos y el DTE > 2.147.483.647 falla al persistir | Header `052:11-25`; inventario §5 (`int32` en `mnt_*`) | dueño + infra | Aplicar `052` (o `054`) con su runbook y autorización; no es urgente para `041–051`, sí para el DTE |

### 4.1 Discrepancias de esquema no explicadas (o explicadas a medias)

Las siguientes diferencias están **documentadas pero no resueltas**; se listan para que nadie las
confunda con drift de la consolidación:

1. **Columnas de `sii_document_events` (R-13).** Los dos informes discrepan. La tabla existe (ambos
   coinciden), pero no se re-probó su lista de columnas. **Abierto.**
2. **Conteo de tablas vivas (R-14).** 40 vs 39. **Abierto.**
3. **`subscription_tiers.price_clp`: `numeric` (repo/012) vs `int32` (vivo).** QA lo clasifica como
   drift real de tipos; la migración `012` falla en la reconstrucción. **Explicado, no corregido.**
4. **`store_settings.store_id`: ausente en el vivo.** El `ALTER` de `setup_multi_tenancy.sql:15` nunca
   corrió en producción. **Explicado, no corregido.**
5. **`orders`/`order_items`/`products`: PK `uuid` en el script base vs `integer`/`int64` en el vivo;
   `products.price` `integer` vs `numeric`.** El DDL base versionado es de un modelo viejo. **Explicado
   por P0-6, no corregido.**
6. **`040:96` y `:334` no compilan en PostgreSQL 18** (`'{}'::oidvector` → `22P02`). **Explicado y
   reproducible; fix pendiente en `t_bf2d1a93`.**
7. **`044` (buckets) y `047` (comportamiento anon):** QA no los pudo verificar porque sólo usó
   PostgREST; el inventario sí, con `/storage/v1/bucket` y la anon key. **No es una contradicción: es
   distinto método.** La evidencia más fuerte es la del inventario.
8. **`042` tiene dos blobs** (`1b7fc11a` y `841af80c`): **sólo difieren en un comentario**, no en DDL.
   **Explicado; el riesgo es de merge, no de esquema.**

### 4.2 Migraciones que requieren aplicación manual

| Migración | ¿Requiere manual? | Por qué | Estado |
|---|---|---|---|
| `041–050` (10 versiones: 9 con evidencia directa y `046` probable) | **No** | Ya están en el vivo. Re-aplicarlas es innecesario; `043` sin el cast falla y varias no son idempotentes | No tocar |
| **`051_legal_archive`** | **Sí** | No está aplicada y **no es aplicable** hasta el fix de ACL; no está en `main` | **Bloqueada por R-02** |
| **`052_dinero_clp_consolidada`** | **Sí** | No está aplicada; requiere ventana, respaldo y autorización. Tiene runbook propio | **Pendiente de autorización** |
| `053/054/055` (pila renumerada) | **Sí, sólo si se elige esa ruta** | No están aplicadas; son la alternativa a `052`. Requieren runbook propio (no existe) | **Decisión R-03** |
| `043_get_next_folio` | **Sí, si se adopta** | No hay evidencia de aplicación; número duplicado | **Decisión R-05** |
| Registro en `schema_migrations` | **Sí, si se aplicó a mano** | Las migraciones se aplicaron por SQL Editor; si no hay fila, `db:migrate` las re-aplica | **Verificar antes de cualquier `db:migrate`** |

> **El registro en `supabase_migrations.schema_migrations` es el punto más delicado.** La tabla es
> `(version text primary key, name text)` (`scripts/db-migrate.mjs:191-192`). Si las filas `041–050`
> no existen (porque se aplicaron a mano), un `db:migrate` desde `main` intentará aplicarlas otra vez:
> `043` falla sin el cast, `042/044/048/049/050` son idempotentes, `041/045/046/047` tienen guardas
> parciales. **No ejecutar `db:migrate` contra producción sin leer primero esa tabla.**

---

## 5. Plan de aplicación en vivo — **PENDIENTE DE AUTORIZACIÓN**

> ## ⛔ ESTE PLAN NO ESTÁ AUTORIZADO Y NO SE EJECUTÓ
>
> Nada de lo que sigue se corrió en esta tarjeta ni en las tarjetas de entrada. **Requiere autorización
> escrita del dueño** (§5.2, P-01) y **no sustituye** al runbook de `052`
> ([`MIGRACION_052_RUNBOOK.md`](MIGRACION_052_RUNBOOK.md)), que tiene su propio checklist firmable.
> Este plan cubre **la única migración del tramo `041–051` que falta aplicar: `051_legal_archive`**.
> Las otras 10 ya están aplicadas; no se re-aplican.

### 5.1 Alcance

| Se aplicaría | No se aplicaría |
|---|---|
| `051_legal_archive.sql` (una transacción, tras el fix de ACL) | `041–050`: ya están en el vivo |
| Registro de `051` en `schema_migrations` **sólo si** se aplica a mano y se verifica | `052`/`053/054/055`: tienen su propia decisión y runbook |
| Verificación de postcondiciones y smoke de sólo lectura | Cualquier `DROP`, `TRUNCATE` o migración de dinero |

### 5.2 Precondiciones bloqueantes

| ID | Precondición | Estado al 07:57 | Quién |
|---|---|---|---|
| **P-01** | Autorización escrita del dueño, con la frase textual y la fecha | ⛔ **pendiente** | dueño |
| **P-02** | Fix de ACL de `051` commiteado en la rama que se va a aplicar y probado en PostgreSQL 18 efímero (postcondición pasa) | ⛔ **pendiente** (`t_bf2d1a93`) | infra |
| **P-03** | Decidir qué rama se aplica (`2e61d4f` o `60409fe`) y **mergearla a `main`** antes de aplicar | ⛔ **pendiente** (R-01) | dueño + infra |
| **P-04** | Método de verificación de huella acordado (`git show ref:path` canalizado a `sha256sum`, no el archivo del checkout Windows) | ⛔ **pendiente** (R-09) | docs + infra |
| **P-05** | Conexión directa a la DB (`psql`/`pg_dump`/`SUPABASE_DB_URL`) o acceso al SQL Editor con permisos de DDL | ❓ **no disponible** hoy | dueño |
| **P-06** | Respaldo completo **verificado** (no sólo ejecutado) y restauración probada en un entorno desechable | ⛔ **pendiente** | infra |
| **P-07** | Lectura de `supabase_migrations.schema_migrations` y reconciliación de `041–050` | ❓ **no verificable** (R-06) | dueño/infra |
| **P-08** | Sonda de 1 línea: `select has_table_privilege('service_role','public.store_supervisor_pin_attempts','update');` | ❓ **sin correr** | dueño |
| **P-09** | Confirmar que `bddpzqayurvhgpllykku` es producción y que no hay staging separado | ❓ **no verificado** | dueño |
| **P-10** | Ventana acordada con quien opera el POS (sin ventas en curso) | ⛔ **pendiente** | dueño |
| **P-11** | VERIFICADOR designado (persona distinta del EJECUTOR, o dueño + grabación) | ⛔ **pendiente** | dueño |
| **P-12** | Plan de comunicación y criterio de aborto leídos por EJECUTOR y VERIFICADOR | ⛔ **pendiente** | infra + dueño |

**Sobre P-08:** el resultado decide si `051` fallaría incluso sin el fix. `true` confirma el modelo de
default privileges antiguo (fallaría); `false` indica grants explícitos (podría pasar). **El fix de
P-02 se hace igual**, porque el repo debe quedar correcto y el laboratorio ya reprodujo el fallo con los
default privileges documentados.

### 5.3 Ventana propuesta

| Parámetro | Propuesta | Nota |
|---|---|---|
| Día/hora | **Domingo 02:00–04:00 America/Santiago (UTC−3)** | Fuera de horario de POS; **confirmar con el dueño**, no asumido |
| Duración estimada | 30–60 min de ejecución + 60 min de verificación | `051` crea 3 tablas, 8 índices, 4 triggers y 1 bucket; en el laboratorio tardó ~74 ms, pero el tiempo real depende de locks |
| Ventana de congelamiento | 15 min antes y 15 min después | Anunciar a operaciones |
| Rollback disponible | Hasta el respaldo + PITR (si el plan lo incluye) | Ver §5.8 |

### 5.4 Respaldo previo (obligatorio)

1. **Respaldo lógico completo** con `pg_dump -Fc --no-owner --no-privileges` desde una conexión directa
   (no PostgREST). Guardar fuera del repo, cifrado, con `sha256` y fecha.
2. **Verificar el respaldo**, no sólo generarlo: `pg_restore --list` debe listar todas las tablas del
   esquema `public` (39–40 según R-14) y el schema `storage`; probar una restauración en una base
   desechable.
3. **Respaldo del estado de Storage** si el proyecto ya tiene objetos en `sii-xml-archive`: el respaldo
   de Postgres **no incluye Storage**. Para la primera aplicación de `051` el bucket `legal-archive`
   todavía no existe, así que no hay datos legales que perder; sí hay XML en `sii-xml-archive` que
   `051` no toca.
4. **Registrar** ruta, tamaño, `sha256`, hora y quién ejecutó el respaldo.
5. Si el plan de Supabase lo permite, **snapshot nativo** adicional. Si es Free, **no** hay PITR: el
   respaldo lógico es la única red.

### 5.5 Pasos de ejecución (todos **NO EJECUTADOS**)

> Los comandos son el contrato propuesto. `$DB_URL` es una variable de entorno que **no existe hoy** en
> el repo ni en Vercel; no se debe pegar en texto plano ni commitear.

**Paso 0 — Congelar y anunciar.** Detener escrituras del POS/checkout; confirmar con operaciones.
Criterio de aborto: sigue habiendo ventas o jobs de escritura.

**Paso 1 — Snapshot de estado (sólo lectura).**

```sql
-- Ejecutar con psql o SQL Editor. NO escribir.
select version, name from supabase_migrations.schema_migrations order by version;
select to_regclass('public.legal_documents') as legal_documents,
       to_regclass('public.legal_archive_outbox') as outbox,
       to_regclass('public.legal_archive_events') as events;
select count(*) from storage.buckets where id = 'legal-archive';
select has_table_privilege('service_role','public.store_supervisor_pin_attempts','update');
select policyname from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname = 'tenant_manage_sii_xml';
```

**Paso 2 — Respaldo y verificación** (§5.4). Criterio de aborto: el respaldo no restaura o no lista las
tablas.

**Paso 3 — Preflight de `051` (lo hace la propia migración).** `051` aborta si falta `stores`,
`storage.buckets/objects`, `gen_random_uuid()` o los roles `anon`/`authenticated`/`service_role`
(`051:72-91`). Verificar además que `tenant_manage_sii_xml` exista: `051` la **dropea** (`051:908`) y su
postcondición falla si sigue viva (`051:1058-1060`). Si no existe, es un aviso, no un bloqueo: el
`drop policy if exists` es idempotente.

**Paso 4 — Aplicar `051`.** Una sola transacción (el archivo ya trae `begin;`/`commit;`). Con `psql`:

```bash
# NO EJECUTAR SIN AUTORIZACIÓN. $DB_URL no está configurada hoy.
psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/051_legal_archive.sql
```

Si se usa el SQL Editor: pegar el archivo completo, verificar que el `begin;`/`commit;` estén incluidos
y ejecutar una sola vez. **No** ejecutar por partes: el rollback atómico depende de la transacción.

**Paso 5 — Verificación de postcondiciones (sólo lectura).** `051` ya las corre dentro de la
transacción (`051:935-1063`), pero el VERIFICADOR las repite fuera:

```sql
select to_regclass('public.legal_documents'), to_regclass('public.legal_archive_outbox'),
       to_regclass('public.legal_archive_events');
select relname, relrowsecurity, relforcerowsecurity
  from pg_class where oid in ('public.legal_documents'::regclass,
                              'public.legal_archive_outbox'::regclass,
                              'public.legal_archive_events'::regclass);
select count(*) from pg_policies
 where schemaname = 'public'
   and tablename in ('legal_documents','legal_archive_outbox','legal_archive_events');
select has_table_privilege('service_role','public.legal_documents','update'),
       has_table_privilege('service_role','public.legal_documents','delete'),
       has_table_privilege('anon','public.legal_documents','select');
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets where id = 'legal-archive';
select proname from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname like 'legal_archive_%';
```

Esperado: 3 tablas; RLS habilitada y forzada; **0 policies** en las 3 tablas; `service_role` con
`select/insert` y **sin** `update/delete` en `legal_documents`; `anon` sin privilegios; bucket privado,
`file_size_limit = 16777216`; 6 funciones `legal_archive_*` (`object_path`, `retention_until`, `prepare`,
`confirm`, `fail`, `log_access`) más las de trigger.

**Paso 6 — Smoke de sólo lectura.** Llamar las funciones puras (no escriben):

```sql
select public.legal_archive_object_path(
  '00000000-0000-0000-0000-000000000000'::uuid, current_date, 'boleta', 1, 'xml', 1,
  repeat('a', 64)
);
select public.legal_archive_retention_until(current_date);
```

Esperado: path `legal/{store}/{YYYY}/{MM}/boleta/1.xml` y retención ≥ 6 años. **No** llamar
`legal_archive_prepare/confirm` en producción sin una tienda de prueba: escriben en las tablas.

**Paso 7 — Registrar la aplicación.** Sólo si se aplicó a mano y el Paso 5 pasó:

```sql
insert into supabase_migrations.schema_migrations (version, name)
values ('051', '051_legal_archive.sql')
on conflict (version) do nothing;
```

Esto **no** es opcional si se quiere que `db:migrate` no la re-aplique. Requiere autorización explícita
(P-01) y debe quedar en el registro de la ventana.

**Paso 8 — Descongelar y monitorear.** Reanudar POS/checkout; observar errores 5xx y latencia durante
60 min. Criterio de aborto/rollback: cualquier `42501` inesperado en `legal_documents`, error de
PostgREST al recargar el esquema, o fallo de la app en el flujo de emisión.

### 5.6 Criterios de aborto

| Condición | Acción |
|---|---|
| El respaldo no se puede verificar o restaurar | **No aplicar**. Reprogramar |
| `051` lanza una excepción (preflight o postcondición) | **Ya revirtió todo** (transacción). No insistir; leer el mensaje, corregir y repetir en otra ventana |
| El VERIFICADOR no está presente | **No aplicar** |
| Hay escrituras en curso o locks bloqueantes | Esperar 60 s; si persiste, abortar |
| `tenant_manage_sii_xml` no existe y la app depende de ella para escribir en `sii-xml-archive` | Detener: `051` la elimina por diseño (R-17 del spike SII, no de la tabla de §4). Confirmar con el dueño antes de aplicar |
| Cualquier `42501` o `42P01` inesperado después del commit | Evaluar rollback (§5.8) |

### 5.7 Verificación funcional (post-ventana)

- Emitir **un DTE de prueba** en un entorno/staging, no en producción, y confirmar que
  `legal_archive_prepare/confirm` escriben una fila y suben el objeto. Si no hay staging, dejar el smoke
  de sólo lectura (§5.5 Paso 6) y declarar «no verificado en producción».
- Confirmar que `anon` no puede leer las 3 tablas (`401/42501`).
- Confirmar que `service_role` **no** puede `UPDATE`/`DELETE` en `legal_documents` (la postcondición ya
  lo exige; repetirlo desde el cliente).
- Confirmar que el bucket `legal-archive` es privado y sin policies.

### 5.8 Rollback

| Nivel | Cuándo | Qué hace | Costo |
|---|---|---|---|
| **1 — Automático** | La migración falla dentro de la transacción | `051` revierte todo: no quedan tablas, triggers ni bucket (probado por QA: `to_regclass` = null) | Ninguno |
| **2 — `down.sql`** | `051` aplicó y hay que deshacerla | `supabase/rollbacks/051_legal_archive.down.sql` dropea las 3 tablas, las 8 funciones, la vista y el bucket (`down:14-47`) | **Pérdida de los documentos legales cargados**; exportar antes |
| **3 — PITR / respaldo** | El `down` no alcanza o hay corrupción | Restaurar el respaldo verificado o PITR al punto previo | Pérdida de todas las escrituras posteriores; sólo si el plan lo permite |

**Advertencia del `down`:** **no recrea** `tenant_manage_sii_xml` (`down:10`, `down:40`). Es
intencional: esa policy era la vulnerabilidad R-17 del spike SII (cualquier `authenticated` podía borrar
XML legal).
Si se hace rollback de `051`, `sii-xml-archive` queda sin esa policy; **no re-aplicar `044` después de
`051`** sin corregir `044 §3.3` (el propio `051:60-63` lo advierte).

### 5.9 Cierre de la ventana

1. Pegar la salida real de §5.5 en el registro de la ventana (no «debería haber pasado»).
2. Actualizar `BITACORA.md` y `TASK_HANDOFF.md` **con autorización del dueño** (son archivos
   protegidos; ver §7).
3. Adjuntar el respaldo, el `sha256` y el log al ticket de la tarjeta.
4. Si `051` quedó aplicada, actualizar el estado de paridad de este informe (la fila `051` pasa a «Sí»).

---

## 6. Handoff (formato del protocolo de colaboración, §5.4)

## Handoff — `t_3a6b2af7` · Informe de paridad DB vs repo y plan de aplicación

**Rol:** `docs` · **Estado:** completed

### Resultado

- [x] **Tabla de paridad `041–051` con 11 versiones y 14 archivos** — cubre `041` a `051`, incluidos
  los duplicados `043/050/051`; cada fila declara archivo, presencia en `main`, presencia en la rama
  consolidada, evidencia en vivo, coincidencia de SQL y observaciones (§2).
- [x] **Resumen del estado** — qué estaba fuera de `main` (§3.1), qué se recuperó y con qué garantía de
  blob (§3.2), qué se renumeró y por qué (§3.3).
- [x] **Riesgos pendientes** — 16 riesgos con severidad, evidencia, dueño sugerido y mitigación (§4),
  más las discrepancias no explicadas (§4.1) y las migraciones de aplicación manual (§4.2).
- [x] **Plan de aplicación en vivo** — pasos, ventana, respaldo, aborto y rollback, **marcado como
  PENDIENTE DE AUTORIZACIÓN** y no ejecutado (§5).
- [x] **Handoff en el formato del protocolo** — este bloque + bitácora propuesta y próximos pasos (§7).
- [x] **Sin tocar la DB viva, sin migraciones aplicadas, sin commit/merge/push.**

### Metadata (para `kanban_complete`)

```yaml
summary: >-
  Informe de paridad 041–051 entregado en docs/operacion/INFORME_PARIDAD_DB_VS_REPO.md (728 líneas):
  main sigue sin la consolidación (40 migraciones, sólo 050 del tramo); la rama auditada 2e61d4f y la
  más reciente 60409fe tienen los 11 archivos, con blobs idénticos a su fuente. 9 versiones aplicadas
  con evidencia directa, 046 probable, 051_legal NO aplicada y además inaplicable por el ACL de
  service_role (P0), 050_dinero no verificable, 043_folio no determinable. Se documentan 16 riesgos,
  la trampa CRLF/sha256, la decisión abierta 052 vs 053/054/055 y un plan de aplicación de 051
  PENDIENTE DE AUTORIZACIÓN (no ejecutado).
changed_files:
  - docs/operacion/INFORME_PARIDAD_DB_VS_REPO.md   # nuevo
  - docs/README.md                                  # fila de índice
tests_run:
  - "git rev-parse main/origin/main → 442bbbb (sin cambios)"
  - "git ls-tree -r main -- supabase/migrations | wc -l → 40 archivos; rollbacks → 1"
  - "git ls-tree -r infra/t_292b8943 -- supabase/migrations | wc -l → 50 archivos; rollbacks → 10"
  - "git ls-tree -r infra/t_3d7b93c0 -- supabase/migrations | wc -l → 53 archivos (incluye 053/054/055); rollbacks → 14"
  - "git rev-parse infra/t_3d7b93c0:supabase/migrations/<11 archivos> → blobs listados en §3.2"
  - "git cat-file -p <blob> | sha256sum (LF) vs la misma secuencia con CRLF (sha256) → 11/11 coinciden con inventario y QA"
  - "git rev-parse origin/infra/t_09afbd95 → no existe; origin/infra/t_3d7b93c0 → 60409fe; origin/infra/t_292b8943 → 2e61d4f"
  - "git diff 2e61d4f..60409fe → 042 comentario + rollback, 053/054/055, checker de numeración, verify/042,053,054,055"
  - "No se ejecutó SQL contra la DB viva; no se aplicó ninguna migración"
decisions:
  - "La tabla usa como 'consolidado' la rama más reciente (60409fe), no la auditada (2e61d4f); se declara que 041–051 son idénticos salvo el comentario de 042"
  - "No se re-probó la DB viva: la tarjeta lo prohíbe; la paridad en vivo se hereda con hora y método"
  - "El plan de aplicación cubre sólo 051; 052 y 053/054/055 tienen su propia decisión/runbook"
findings:
  - "051_legal_archive no es aplicable: el ACL no revoca service_role y la postcondición 051:977-979 salta siempre (P0)"
  - "El repo tiene core.autocrlf=true y no tiene .gitattributes: los sha256 LF y CRLF difieren; el contrato del runbook 052 usa LF"
  - "infra/t_09afbd95 (052_dinero_clp_consolidada) no está pusheada: riesgo de pérdida"
  - "Dos representaciones de la pila de dinero (052 vs 053/054/055): no mergear ambas"
  - "042 tiene dos blobs; sólo difieren en un comentario; el rollback de 042 existe sólo en 60409fe"
  - "Los informes de entrada discrepan en columnas de sii_document_events y en el conteo de tablas (40 vs 39)"
unverified:
  - "Filas de supabase_migrations.schema_migrations — sin psql/CLI/DB_URL; schema no expuesto por PostgREST"
  - "Políticas RLS, índices, triggers, cuerpos de funciones y ACLs de la DB viva — sin conexión directa"
  - "Estado en vivo de 044 (policies), 046 (índices) y 050_dinero (CHECKs) — no observables por PostgREST"
  - "Columnas exactas de sii_document_events y conteo de tablas — no re-probado en esta tarjeta"
artifacts:
  - "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next/docs/operacion/INFORME_PARIDAD_DB_VS_REPO.md"
```

### Riesgos / notas

- **La decisión más urgente es R-03:** elegir `052_dinero_clp_consolidada` **o** `053/054/055`, no
  ambas. Mergear las dos duplica el DDL de dinero.
- **La segunda es R-01:** sin merge de la rama consolidada, `main` sigue sin `041–049` ni `051`.
- **`051` no es urgente** (no está aplicada) pero **sí es bloqueante** para el archivo legal inmutable:
  sin el fix de ACL no se puede aplicar.
- **El contrato de huella del runbook 052 hay que corregirlo** (R-09) antes de usarlo en Windows; hoy
  fallaría en el primer `sha256sum` del checkout.

### Scope

- Archivos declarados: `docs/operacion/INFORME_PARIDAD_DB_VS_REPO.md` (nuevo) y `docs/README.md`
  (fila de índice).
- Archivos fuera de scope tocados: **ninguno**. No se tocó código, migraciones, `reportes/**`,
  `REGISTRO_BUGS.md`, `AGENTS.md` ni `YAHPOS Kanban.md`.
- `BITACORA.md` y `TASK_HANDOFF.md`: **no se editaron**; requieren autorización del dueño (§7.1).

---

## 7. Bitácora propuesta y próximos pasos

### 7.1 Entrada propuesta para `BITACORA.md` (append-only)

> **No aplicada.** `BITACORA.md` es un archivo protegido por el protocolo; esta tarjeta no lo edita sin
> autorización del dueño. Texto listo para pegar al cerrar la misión:

```markdown
### 2026-12-01 (migraciones: paridad 041–051 DB viva vs repo; 051 inaplicable y decisión de dinero abierta) — sin commit

Entrada redactada al cerrar la tarjeta `t_3a6b2af7` (perfil `docs`). Consolida el inventario
`t_b2d63377` y la reproducibilidad `t_ed2d0813`, sin re-probar la DB viva y sin aplicar nada.

- **`main` sigue sin la consolidación:** 40 migraciones (`001–015`, `017–040`, `050`; hueco `016`) y
  1 rollback. De `041–051` sólo `050_cookie_consents.sql`. Un deploy desde `main` no reproduce el
  esquema vivo.
- **La consolidación está en ramas:** `infra/t_292b8943` @ `2e61d4f` (11 archivos, 10 rollbacks; la
  auditada por QA) e `infra/t_3d7b93c0` @ `60409fe` (agrega el rollback de `042`, un checker de
  numeración y renumera la pila de dinero a `053/054/055`). Ninguna está mergeada.
- **Paridad:** 9 versiones aplicadas con evidencia directa, `046` probable, `051_legal` **no aplicada
  y además inaplicable** (no revoca `service_role`; `051:977-979` salta siempre), `051_dinero` no
  aplicada, `050_dinero` no verificable y `043_get_next_folio` no determinable.
- **Identidad de SQL:** los 11 blobs consolidados son idénticos a su fuente (`041/045/047` rescatadas
  de archivos sin trackear; `043` con el hotfix `::text`; `042/044/048/049` de `backend`; `046` de
  `infra`; `050` de `main`; `051` de `backend`). No hay drift de texto en `041–050`.
- **Hallazgo operativo:** `core.autocrlf=true` sin `.gitattributes` hace que los `sha256` LF (blob) y
  CRLF (checkout Windows) difieran; la «regla de la huella» del runbook `052` usa LF y fallaría en un
  checkout Windows. Verificado en las 11 migraciones.
- **Decisión abierta (dueño):** `052_dinero_clp_consolidada.sql` (`t_09afbd95`, con runbook y lab
  86 PASS) vs `053/054/055` (`t_3d7b93c0`, las tres originales renumeradas). No mergear ambas.
- **Plan de aplicación de `051`:** documentado y **no ejecutado**; requiere autorización, fix de ACL,
  respaldo verificado y ventana.
```

### 7.2 Próximos pasos

| # | Acción | Dueño sugerido | Depende de | Criterio de cierre |
|---|---|---|---|---|
| 1 | **Decidir la ruta de dinero:** `052` consolidada o `053/054/055`; no ambas | **dueño** | R-03 | Decisión escrita en el ticket; una de las dos ramas marcada como canónica |
| 2 | **Mergear la rama consolidada a `main`** (elegir `2e61d4f` o `60409fe`; incorporar el rollback de `042`) | dueño autoriza; infra ejecuta | R-01, R-10 | `main` tiene `041–051` + rollbacks; `git ls-tree main` lo prueba |
| 3 | **Cerrar `t_bf2d1a93`**: fix de ACL de `051`, `040` oidvector, 7 no idempotentes, harness | infra | R-02, R-07, R-11 | PG 18 efímero: `051` aplica y postcondición pasa; `040` aplica; 2ª pasada sin error en las 7 |
| 4 | **Pushear `infra/t_09afbd95`** | infra | R-08 | `origin/infra/t_09afbd95` existe y apunta al commit de `052` |
| 5 | **Corregir la regla de huella del runbook `052`** (LF vs CRLF) y verificar el hash con `git show` | docs | R-09 | Runbook §0 con el método y una comprobación reproducible |
| 6 | **Conseguir `SUPABASE_DB_URL` de sólo lectura** y leer `schema_migrations`; reconciliar `041–050` | dueño | R-06 | Tabla leída; filas faltantes identificadas (sin escribir) |
| 7 | **Re-probar las dos discrepancias** (`sii_document_events`, 40 vs 39 tablas) por OpenAPI | qa | R-13, R-14 | Informe de 1 página con la lista definitiva |
| 8 | **Limpiar el worktree/ref corrupta** `infra/t_b728a431` | infra | R-12 | `git log --all` funciona; `git worktree list` sin `0000000` |
| 9 | **Diseñar el `000_baseline.sql`** con las 21 tablas sin DDL versionado | infra | R-07 | Baseline aplicado en PG efímero; `db reset` llega a la última migración |
| 10 | **Decidir `043_get_next_folio`**: renumerar (056, o 053 si se descarta la pila renumerada) o retirar | `sii` + infra | R-05 | Archivo con número único o retirado con justificación |
| 11 | **Aplicar `051` en vivo** (sólo si el dueño autoriza) | infra ejecuta; qa verifica | §5 completo | Postcondiciones + smoke + registro en `schema_migrations` |

**Dueño sugerido del handoff:** `default` (tarjeta raíz `t_d2e28993`) para consolidar el resultado; la
**decisión** es del dueño humano (Blaz Baez); la **ejecución** es de `infra`; la **verificación** de
`qa`. `docs` queda para la actualización de `BITACORA.md`/`TASK_HANDOFF.md` y del runbook `052`, con
autorización.

---

## Anexo A — Comandos ejecutados en esta tarjeta (sólo lectura)

```bash
# Estado de main y de las ramas
git rev-parse main origin/main
git rev-parse HEAD
git ls-tree -r --name-only main -- supabase/migrations | wc -l          # 40
git ls-tree -r --name-only main -- supabase/rollbacks | wc -l            # 1
git ls-tree -r --name-only infra/t_292b8943 -- supabase/migrations       # 50
git ls-tree -r --name-only infra/t_3d7b93c0 -- supabase/migrations       # 53 (incluye 053/054/055)
git ls-tree -r --name-only infra/t_3d7b93c0 -- supabase/rollbacks        # 14 (incluye 042)

# Identidad de blobs
git rev-parse infra/t_3d7b93c0:supabase/migrations/<archivo>
git rev-parse backend/t_c409b21f:supabase/migrations/<archivo>
git rev-parse infra/t_fce43491:supabase/migrations/046_products_search_indexes.sql
git rev-parse infra/t_1d2fcde7:supabase/migrations/<archivo>
git rev-parse infra/t_09afbd95:supabase/migrations/052_dinero_clp_consolidada.sql
git cat-file -p <blob> | sha256sum        # LF
# CRLF: el mismo contenido con cada LF convertido en CRLF; o el archivo del checkout Windows

# Variantes por archivo en todas las refs (sin `git log --all`, que falla por la ref corrupta)
git for-each-ref --format='%(refname)' refs/heads refs/remotes | while read r; do
  git rev-parse -q --verify "$r:supabase/migrations/<archivo>" || true
done | sort | uniq -c

# Diferencias entre la rama auditada y la más reciente
git log --oneline 2e61d4f80c93cd62fab62f1185c470e38648bab4..infra/t_3d7b93c0
git diff --name-status 2e61d4f80c93cd62fab62f1185c470e38648bab4 infra/t_3d7b93c0
git diff 1b7fc11a78b6dfbab23dc050f800d31d071325e8 841af80c9e412a97aaa284b1bc3461b70faa4841
git diff <blob_053> <blob_050_dinero>   # sólo número/mensajes/rutas

# Remotos y worktrees
git rev-parse origin/infra/t_292b8943      # 2e61d4f
git rev-parse origin/infra/t_3d7b93c0      # 60409fe
git rev-parse origin/infra/t_09afbd95      # no existe
git worktree list | grep -iE '09afbd95|292b8943'
```

**Salidas clave:** `main` = `442bbbb`; `origin/main` = `442bbbb`; `origin/infra/t_292b8943` =
`2e61d4f`; `origin/infra/t_3d7b93c0` = `60409fe`; `origin/infra/t_09afbd95` **no existe**;
`core.autocrlf` = `true`; `.gitattributes` **no existe**.

## Anexo B — Blobs, hashes y variantes

| Archivo | Blobs vistos | Refs / fuente | Hash LF | Hash CRLF |
|---|---|---|---|---|
| `041` | `b356e9bb` | 0 refs; archivo sin trackear (`97e9d85b…`) | `97e9d85b…` | `89221bc6…` |
| `042` | `1b7fc11a` (48 refs) · `841af80c` (2 refs: `t_3d7b93c0` y su remoto) | `backend/t_c409b21f` | `a5b84074…` / `eef6a249…` | `2ae53d7d…` / `ddfbf954…` |
| `043` (RLS) | `d24c87c0` (42 refs) · `df7ceaa9` (7 refs) | Hotfix sin trackear; consolidado usa `df7ceaa9` | `4151a2d8…` | `e467ce4a…` |
| `043` (folio) | `783ffeb0` | `sii/t_92c29417` | — | — |
| `044` | `80ab852d` | `backend/t_c409b21f` (40 refs) | `c2fa0329…` | `3732a833…` |
| `045` | `af6bbddd` | 0 refs; archivo sin trackear (`7c1a5c5f…`) | `7c1a5c5f…` | `77d051fe…` |
| `046` | `4d5c7f39` | `infra/t_fce43491` (8 refs) | `4bd35c3c…` | `c274fa5a…` |
| `047` | `2f485a93` | 0 refs; archivo sin trackear (`b2a40880…`) | `b2a40880…` | `dd75af73…` |
| `048` | `e7bc42b5` | `backend/t_c409b21f` (46 refs) | `f8129405…` | `102279e3…` |
| `049` | `5e3ce78c` | `backend/t_c409b21f` (41 refs) | `968a96a7…` | `6cacef16…` |
| `050` (cookie) | `200c430d` (11 refs) · `e0b495fd` (15, `main`) · `f2b684a1` (1) | `main` usa `e0b495fd` | `fd2d0f7e…` | `7a72283e…` |
| `050` (dinero) | `c2f769ed` | `infra/t_1d2fcde7`; renombrado a `053` (`e970b555`) | — | — |
| `051` (legal) | `5527f2eb` | `backend/t_c409b21f` = `infra/t_798a0a46` (16 refs) | `a127b63c…` | `29952967…` |
| `051` (dinero) | `24456d28` | `infra/t_1d2fcde7`; renombrado a `054` (`827530a3`) | — | — |
| `052` (columnas) | `c77038d8` | `infra/t_1d2fcde7`; renombrado a `055` (`88efed18`) | — | — |
| `052` (consolidada) | `090f5ea6` | `infra/t_09afbd95` (no pusheada) | `8bf16a0c…` | `3edc43aa…` |

> Las tablas de conteo de refs son del momento de la consulta (07:58); el número exacto de refs
> cambia con el tablero. Lo estable es la **identidad del blob**.

## Anexo C — Archivos de entrada y artefactos

| Archivo | Origen | Uso en este informe |
|---|---|---|
| `INFORME_INVENTARIO_MIGRACIONES.md` | `t_b2d63377` (adjunto de la tarjeta) | Evidencia de la DB viva (06:39), ubicaciones por ref, hashes de disco, riesgos R1–R6 |
| `INFORME_REPRODUCIBILIDAD.md` | `t_ed2d0813` (adjunto de la tarjeta) | Veredicto de reproducibilidad, prueba causal del ACL de `051`, `040`, idempotencia, diff de esquema, hashes CRLF |
| `acl051-probe.json`, `oidvector-probe.json`, `repro-results.json`, `s3-results.json`, `schema-diff-live-vs-recon.json` | `t_ed2d0813` | Evidencia cruda citada; no re-ejecutada |

---

*Informe generado por el perfil `docs` (tarjeta `t_3a6b2af7`). Sin cambios en la DB viva, sin
migraciones aplicadas, sin commit, sin merge y sin push. Las únicas escrituras de esta tarjeta son este
documento y la fila de índice en `docs/README.md`.*
