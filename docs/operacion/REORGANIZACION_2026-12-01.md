# Reorganización de archivos sueltos — 2026-12-01

**Tarea:** `t_88ed5c97` — Ordenar archivos sueltos y documentación del repo.
**Repo:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next`
**Rama:** `backend/t_c409b21f` (checkout compartido).
**HEAD al iniciar:** `e47125f docs(seo): auditoria tecnica de sitemap, robots, metadata y placeholders (t_451a3f7a)`.
**HEAD al cerrar:** `3bc5585 docs(oauth): asset de logo 1:1 para la pantalla de consentimiento (t_679e13ff)` — commit de otro worker; no incluye estos cambios.
**Estado:** cambios **en el working tree**, sin commit ni push (regla del dueño). No se ejecutó deploy.

---

## 1. Resumen

| Métrica | Antes | Después |
|---|---:|---:|
| Archivos sueltos en la raíz (`find . -maxdepth 1 -type f`) | 46 | 27 |
| Documentos/artefactos movidos | — | 17 |
| Archivos eliminados | — | 2 (locks de Word) |
| Referencias funcionales actualizadas | — | `.vercelignore` (3 líneas) + `docs/README.md` + `README.md` (1 fila) |

La raíz quedó con configuración del proyecto, los 6 archivos vivos del protocolo y dos artefactos
ignorados que se regeneran (`tsconfig.tsbuildinfo`, `next-env.d.ts`). `convert-icons.js` se dejó a
propósito porque depende de `__dirname` (ver §7).

**Destino elegido para los antecedentes SII:** `docs/certificacion/documentos-sii/`. El alcance
mencionaba `docs/operacion/`, `docs/arquitectura/` o `docs/archivo/`; se eligió
`docs/certificacion/` porque ya existe y es el hogar natural de los antecedentes y la evidencia
SII. Si el dueño prefiere `docs/operacion/`, es mover una sola carpeta.

---

## 2. Árbol antes / después (solo archivos de la raíz)

### Antes — 46 archivos

```text
.env.example
.env.local
.eslintignore
.gitignore
.nvmrc
.vercelignore
~$rtificado_cesion.docx
~$scripcion_actividad_yahpos.docx
AGENTS.md
BITACORA.md
build_output.txt
certificado.pdf
certificado_cesion.docx
certificado_cesion.pdf
CLAUDE.md
components.json
convert-icons.js
descripcion_actividad_yahpos.docx
descripcion_actividades_yahpos.pdf
eslint.config.mjs
eslint_output.json
eslint_output.txt
factura_prueba.pdf
file_list.txt
jest.config.ts
jest.setup.ts
lint_results.txt
lint_results_v2.txt
lint_results_v3.txt
next.config.ts
next-env.d.ts
opencode.json
package.json
package-lock.json
playwright.config.ts
postcss.config.mjs
products_debug.json
README.md
supabase_setup.sql
TASK_HANDOFF.md
test_order.mjs
test-supabase.mjs
tsconfig.json
tsconfig.tsbuildinfo
vercel.json
YAHPOS Kanban.md
```

### Después — 27 archivos

```text
.env.example
.env.local
.eslintignore
.gitignore
.nvmrc
.vercelignore
AGENTS.md
BITACORA.md
CLAUDE.md
components.json
convert-icons.js
eslint.config.mjs
jest.config.ts
jest.setup.ts
next.config.ts
next-env.d.ts
opencode.json
package.json
package-lock.json
playwright.config.ts
postcss.config.mjs
README.md
TASK_HANDOFF.md
tsconfig.json
tsconfig.tsbuildinfo
vercel.json
YAHPOS Kanban.md
```

Los directorios (`src/`, `supabase/`, `docs/`, `scripts/`, `public/`, `coverage/`,
`playwright-report/`, `test-results/`, `graphify-out/`, `scratch/`, `screenshots/`,
`pruebas-local/`, `fixtures/`, `.worktrees/`, etc.) no se tocaron.

**Nota de concurrencia:** el árbol de 27 archivos es el estado inmediatamente después de las
mudanzas (06:42). A las 06:46 otro worker creó `scratch-probe-env.mts` en la raíz (ajeno a esta
tarea; ya retirado); no se tocó.

---

## 3. Archivos movidos (17)

### 3.1 Documentos a `docs/certificacion/` (6)

| Origen (raíz) | Destino | Git antes | SHA-256 (idéntico después) |
|---|---|---|---|
| `certificado.pdf` | `docs/certificacion/documentos-sii/certificado.pdf` | untracked | `035f1d432e3d63c40cd0d4dc9f36f39ca140ca4afc1ae7441d05fb913c7343ad` |
| `certificado_cesion.docx` | `docs/certificacion/documentos-sii/certificado_cesion.docx` | untracked | `b2ee92a8fc4f59e93068a09e656fbe0826c0d311705bf11fe41fea459ac4583d` |
| `certificado_cesion.pdf` | `docs/certificacion/documentos-sii/certificado_cesion.pdf` | untracked | `d8ff7e02a285369dded48b6def68e5d6108201825d47d7aeaa10ea401e211235` |
| `descripcion_actividad_yahpos.docx` | `docs/certificacion/documentos-sii/descripcion_actividad_yahpos.docx` | untracked | `ae514f37edc9eb135c7f192d8bd50181a860dc592a99b6877b3c30d855395433` |
| `descripcion_actividades_yahpos.pdf` | `docs/certificacion/documentos-sii/descripcion_actividades_yahpos.pdf` | untracked | `f915d13125260a1fd1be5680f43daac5de775fda4c80d2496773f76b371b9fe2` |
| `factura_prueba.pdf` | `docs/certificacion/ejemplos/factura_prueba.pdf` | **tracked** | `49092ff0144e71f67a896324f7444dd6b035c85a41dbb2061ba34737ef5944e8` |

Los cinco antecedentes SII contienen datos personales (RUT, domicilio). Siguen **sin trackear**;
no se agregó nada al índice de git. Ver advertencia en `docs/certificacion/documentos-sii/README.md`.

**Duplicados de contenido (no byte-idénticos):** `certificado.pdf` y `certificado_cesion.pdf`
contienen el mismo certificado de cesión (texto idéntico, hashes distintos: 103 KB vs. 5 KB; el
primero parece la versión firmada/exportada). `descripcion_actividad_yahpos.docx` y
`descripcion_actividades_yahpos.pdf` son la misma descripción en editable y PDF. Se conservaron
ambos formatos juntos en `documentos-sii/`; no se movió ninguno a `docs/archivo/` para no separar
el antecedente de su versión firmada. No hay archivos byte-idénticos.

### 3.2 Diagnósticos históricos a `docs/archivo/diagnosticos-2026-04-26_2026-05-04/` (8)

| Origen (raíz) | Git antes | SHA-256 (idéntico después) |
|---|---|---|
| `eslint_output.json` | **tracked** | `2b79e4b24bf6c8c7106df14f5e2563e0adba4dee2ac244ba58244abb3559d034` |
| `eslint_output.txt` | **tracked** | `7498332c5c78f71395e94738030a578a7cc8caf8a78ac5817600393f75149a33` |
| `lint_results.txt` | ignorado | `402324b77fdbdc76cdfd0d7d3e3eb9850d9e14024252067bc811372bbcde8f41` |
| `lint_results_v2.txt` | ignorado | `c42fe9148891879d2bed89e22bf6fab89ebd32e891de8dff96f67e86efaf1849` |
| `lint_results_v3.txt` | ignorado | `283c4480c341033633ada5f6875bb5fd9bfc59ff557db692be56d0997bb35674` |
| `build_output.txt` | ignorado | `813254dbaaf04d0c0055941659d56a2c3dfe0b7a7e523f23233b3196cb951908` |
| `file_list.txt` | ignorado | `da857dd4cc5efb2c273c67de49f680e0258f7c58497b45f3b20a68ec3256517d` |
| `products_debug.json` | ignorado | `516bc1d0096dd0de2c861a8279dd0392deff9df051a5bd423ea44aedd7364d5b` |

Se agregó `README.md` en la carpeta con la procedencia y la fecha de cada volcado. Los patrones de
`.gitignore` (`lint_results*.txt`, `build_output.txt`, `file_list.txt`, `products_debug.json`)
siguen aplicando dentro de `docs/archivo/`.

### 3.3 Scripts a `scripts/` (3)

| Origen (raíz) | Destino | Git antes | SHA-256 (idéntico después) |
|---|---|---|---|
| `test-supabase.mjs` | `scripts/test-supabase.mjs` | **tracked** | `a7a5a5a0549bb57e6a4c25c0e921298edf11d9b6640d83e2054abf296657293d` |
| `test_order.mjs` | `scripts/test_order.mjs` | untracked | `8d10fe011316246fac24861948737fe96be50fdbaf44b38b9d59ec9337361775` |
| `supabase_setup.sql` | `scripts/supabase_setup.sql` | **tracked** | `8171c0c14f0295f2d2bc26a3d450135a7e0e97e898035dee2eedbf52a619f2f7` |

Ninguno tenía imports relativos ni referencias en `package.json`. `node --check` pasa en los dos
`.mjs` (ver §6). No se modificó el contenido de los scripts.

`supabase_setup.sql` es un one-off de `pos_drafts` y `cash_sessions.user_id`; el esquema
`pos_drafts` ya aparece en las migraciones 001 y 022. Se movió a `scripts/` porque no lo referencia
nadie, pero **no debe ejecutarse como migración vigente**.

---

## 4. Archivos eliminados (2)

| Archivo | Tamaño | Estado en git | Verificación |
|---|---:|---|---|
| `~$rtificado_cesion.docx` | 162 B | untracked (`??`), **no ignorado** | `git ls-files -- '~$*'` devolvió vacío antes de borrar |
| `~$scripcion_actividad_yahpos.docx` | 162 B | untracked (`??`), **no ignorado** | idem |

Son archivos lock huérfanos de Word (los `.docx` reales existen). Fueron los **únicos** archivos
que se borraron; ningún documento con contenido se eliminó.

---

## 5. Referencias actualizadas

| Archivo | Cambio |
|---|---|
| `.vercelignore` | `test_order.mjs` → `scripts/test_order.mjs`; `test-supabase.mjs` → `scripts/test-supabase.mjs`; se agregó `scripts/supabase_setup.sql` |
| `docs/README.md` | Encabezado de última reorganización; nueva sección `certificacion/`; fila de diagnósticos en `archivo/`; 8 filas nuevas en el mapa de rutas viejas→nuevas; sección «Scripts sueltos movidos»; actualización de «Pendiente» |
| `README.md` (raíz) | Fila nueva para `docs/certificacion/` en la tabla de carpetas de documentación |
| `docs/operacion/REORGANIZACION_2026-12-01.md` | Este informe |
| `docs/certificacion/documentos-sii/README.md` | Procedencia y advertencia de datos personales |
| `docs/archivo/diagnosticos-2026-04-26_2026-05-04/README.md` | Procedencia y fecha de cada volcado |
| `package.json` | **Sin cambios**: no referenciaba ninguno de los archivos movidos |

Referencias que **no** se tocaron y quedan anotadas:

- `AGENTS.md:254` menciona `test-supabase.mjs` sin ruta (tabla de scripts que usan service key).
  Es un archivo protegido y no se editó; la ruta correcta ahora es `scripts/test-supabase.mjs`.
- `BITACORA.md`, `TASK_HANDOFF.md` y `docs/auditorias/PROJECT_AUDIT_2026-12-01.md` mencionan
  rutas viejas en contexto histórico. No se reescribieron: son registros, no instrucciones vivas.
- Los generadores `scripts/crear-word-carta.js`, `scripts/crear-pdf-carta.js`,
  `scripts/crear-descripcion-actividad*.js` y `scripts/generate_test_invoice.js` siguen
  escribiendo en la raíz (cwd o `../`). No se editaron porque es código y la tarea es de docs.

---

## 6. Verificación ejecutada

| Chequeo | Resultado |
|---|---|
| `sha256sum` antes vs. después de los 17 movidos | **17/17 idénticos** |
| `node --check scripts/test-supabase.mjs` | OK |
| `node --check scripts/test_order.mjs` | OK |
| `git ls-files -- '~$*'` antes de borrar | vacío (ninguno trackeado) |
| `git diff --check -- docs/README.md .vercelignore` | OK (solo warnings LF→CRLF preexistentes) |
| `grep` de rutas viejas en archivos activos | solo `AGENTS.md` (protegido) y generadores que escriben en la raíz |
| `tsc` / tests | **No ejecutados**: no se tocó código ni `package.json`. Además el checkout es compartido y tiene decenas de archivos de `src/` modificados por otras tareas, así que un `tsc` no aislaría este cambio |
| Ejecución real de los scripts movidos | **No verificada**: requieren `.env.local`, base de datos y/o servidor en `localhost:3000`; solo se validó sintaxis |

`git status` sigue mostrando los movimientos como `D` (tracked) + `??` (nueva ruta), porque no se
hizo `git mv` ni commit. Cuando el dueño autorice, un `git add -A` consolida las mudanzas. El conteo
global de entradas sucias no sirve como métrica de esta tarea: el checkout es compartido y pasó de
263 a 289 durante la ejecución por cambios de otros workers, además de nuestros archivos nuevos.
Mientras se trabajaba, otro worker commiteó `3bc5585` (logo OAuth) y creó `scratch-probe-env.mts` en
la raíz; ninguno de esos cambios es parte de este informe.

---

## 7. Qué no se movió y por qué

| Elemento | Motivo |
|---|---|
| `convert-icons.js` | Usa `path.join(__dirname, 'public', 'icons')`; si se mueve a `scripts/`, apunta a `scripts/public/icons` y falla. Moverlo exige editar código (fuera de alcance) |
| `AGENTS.md`, `CLAUDE.md`, `README.md`, `BITACORA.md`, `TASK_HANDOFF.md`, `YAHPOS Kanban.md` | Archivos vivos/protegidos del protocolo; `YAHPOS Kanban.md` además depende de la vista de Obsidian |
| `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `jest.config.ts`, `postcss.config.mjs`, `vercel.json`, `components.json` | Configuración del proyecto; no son documentos sueltos |
| `tsconfig.tsbuildinfo` | Caché incremental de TypeScript, ignorado por git y regenerable |
| `next-env.d.ts`, `playwright.config.ts` | Ignorados por git; los genera/necesita el tooling |
| `opencode.json`, `AGENTS.md`, `CLAUDE.md` | Configuración local de agentes, ignorada por git |
| Directorios `coverage/`, `playwright-report/`, `test-results/`, `graphify-out/`, `scratch/`, `screenshots/`, `pruebas-local/`, `fixtures/`, `.worktrees/` | No son «archivos sueltos»; muchos están ignorados y otros son de tareas concurrentes. No se tocaron |

---

## 8. Riesgos y pendientes

1. **Checkout compartido / concurrencia.** Durante esta tarea aparecieron archivos de otro worker
   (`docs/operacion/GOOGLE_OAUTH_LOGIN.md`, `docs/operacion/futuro/plan-qa-vouchers.md`,
   `docs/arquitectura/PAYMENTS-ARCHITECTURE.md`). No se tocaron. `docs/README.md` es un hotspot:
   dos tareas pueden editarlo a la vez.
2. **Sin commit.** Las mudanzas de archivos trackeados quedan como borrado + archivo nuevo sin
   trackear. No se commiteó ni pusheó (regla del dueño).
3. **Datos personales.** `docs/certificacion/documentos-sii/` contiene RUT, nombres y domicilio.
   Sigue sin trackear; no agregar al índice sin decisión del dueño.
4. **Regeneración.** Si se vuelven a correr los `crear-*.js` o `generate_test_invoice.js`, los
   archivos reaparecen en la raíz. Conviene actualizar sus rutas de salida en una tarea de código.
5. **Mensaje interno obsoleto.** `scripts/test-supabase.mjs` dice
   `node --env-file=.env.local test-supabase.mjs`; ahora el comando correcto es
   `node --env-file=.env.local scripts/test-supabase.mjs`. No se editó el script.
6. **`docs/certificacion/` no está en HEAD.** Todo ese árbol sigue sin trackear (hallazgo P1-1 de
   la auditoría). El índice ahora lo documenta, pero un clone limpio no lo verá hasta que se
   commitee.
7. **`AGENTS.md:254`** quedó con la referencia vieja a `test-supabase.mjs` (archivo protegido).
8. **HEAD móvil.** El checkout saltó de `e47125f` a `3bc5585` durante la tarea por un commit de otro
   worker (logo OAuth). Los cambios de esta reorganización siguen sin commit y no están en ese HEAD.

---

## 9. Cumplimiento de límites

- No se tocó `src/`, `supabase/migrations/`, `supabase/rollbacks/`, `supabase/verify/`.
- No se tocaron zonas rojas, `.env.local`, `AGENTS.md`, `BITACORA.md`, `TASK_HANDOFF.md`,
  `reportes/**`, `REGISTRO_BUGS.md` ni `YAHPOS Kanban.md`.
- No se ejecutó SQL, deploy ni migraciones.
- No se corrigió ni reescribió contenido de documentos movidos.
