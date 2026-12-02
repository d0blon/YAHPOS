# Cierre del MVP — Editor 2D de planos de sala de ventas

**Fecha:** 2026-12-01 · **Tarjeta raíz:** `t_9a2f034d` · **Rama de integración:** `merge/floorplan-mvp`
**Base:** `4402e58` (`frontend/t_3220a53e`) · **HEAD:** punta de `merge/floorplan-mvp` (incluye este documento)

Este documento cierra la iniciativa: dice qué quedó construido, dónde vive cada pieza, qué se verificó de verdad, qué
decidió el dueño y qué queda pendiente. **No se aplicó ninguna migración ni hubo deploy**: todo el DDL se probó en
PostgreSQL 18 embebido y el editor en un navegador local con la API mockeada.

---

## 1. Estado

| Pieza | Dónde | Estado |
|---|---|---|
| Contrato (layout JSONB en cm, zod, DDL/RLS/RPC, API) | `docs/operacion/futuro/floor-plan-2d-mvp-spec.md` (1.336 líneas) | Cerrado y versionado; decisiones del dueño ratificadas (§9) |
| Geometría pura en cm | `src/lib/floorplan/{types,constants,geometry,index}.ts` + `geometry.test.ts` (64 tests, cobertura 100 %) | Entregado (`a9619e3`) |
| Editor Konva + zustand | `src/components/floorplan/*`, ruta `/admin/planos/[planId]` con `next/dynamic ssr:false` | Entregado (`7f70c8a`); verificado en navegador real |
| Persistencia por sucursal | `/api/floor-plans` (lista, alta, GET/PATCH/DELETE, publish), adapter, estados 403/409/422/413 | Entregado (`b3425b3`); round-trip byte a byte verificado |
| Publicar (draft → published) | `publishPlan` en el adapter, `planStatus`/`markPublished`, botón con confirmación y badge | Entregado (`e50df91`) |
| Export **PDF** (D-05, Fase B) | `planRenderPdf.ts` (generador vectorial) + `planExport.ts` (nombre/descarga) + `Toolbar.tsx`; contrato en §7 y en `decision-export-pdf-plano.md` | Entregado y verificado en Chromium real (`t_f3cb7620`: `5494052`, `ddd6f9f`, `86b0533`, `cab72186`) |
| Migración `057_store_floor_plans` | `supabase/migrations/057_store_floor_plans.sql` + rollback + lab `supabase/verify/057/` | Entregada y probada (`0140cce` + D-02); **no aplicada** |
| Verificación QA | `docs/operacion/verificacion-floor-plan-mvp.md` | APROBADO CON OBSERVACIONES; B-01 corregido en el cierre |

La rama de integración acumula **52 archivos** sobre `4402e58` y contiene las 24 entradas de historial (13 previas, 7
de D-05 y 4 merges de integración), más los ajustes editoriales de este mismo documento:

```
cb72186 perf(floorplan): carga diferida de jsPDF al exportar el PDF (D-05)
86b0533 feat(floorplan): EditorShell exporta el PDF con el generador vectorial y comparte nombre con el PNG (t_67978ae2)
ddd6f9f feat(floorplan): generador de PDF del plano 2D con jsPDF (A4/A3)
5494052 feat(floorplan): boton Exportar PDF en Toolbar con nombre compartido y estado de carga (t_67978ae2)
fae5b5e test(floorplan): cubre el generador PDF con dimensiones, escala cm->pt, metadatos y sin grilla
1b50221 feat(floorplan): generador de PDF del plano 2D con jsPDF (A4/A3)
624e095 docs(floorplan): acta de D-05 (export PDF), contrato A4/A3 y ADR-016 (t_20762d95)
6c6e1ab docs(floorplan): actualiza el runbook de 057 al estado integrado (96 checks, D-02)
a2bf577 docs(floorplan): cierre del MVP — estado, decisiones ratificadas, evidencia y pendientes
a707eaf docs(floorplan): ratifica las 6 decisiones del dueno y actualiza ADR-014/ADR-015
4b06cea feat(floorplan): D-02 owner/admin editan — RLS 057, RPC publish y API (lab 96/96)
6e01d1c fix(floorplan): el aviso de reubicacion al soltar es alcanzable (B-01 de t_52e75b29)
3faa9dd docs(floorplan): versiona el spec del MVP y el review de origen (t_512b3341)
7235925 docs(qa): verificacion del MVP de planos 2D — gates, RLS 40/40 y smoke 34/34 (t_52e75b29)
0c9edec chore(floorplan): integra migracion 057 y lab RLS de backend/t_479f0a46
e50df91 feat(floorplan): publicar plano desde el editor con badge, 409 y 422 (t_c9d43134)
b3425b3 feat(floorplan): persistencia por sucursal con RLS y versionado optimista (t_a936873e)
7f70c8a feat(floorplan): editor konva + zustand con grilla, drag y export PNG (t_3f04967a)
a9619e3 feat(floorplan): módulo de geometría en cm con snap, rotación, resize y colisión (t_af81bd1e)
```

## 2. Decisiones del dueño (2026-12-01) y qué cambió

| ID | Respuesta | Efecto en el código |
|---|---|---|
| D-01 | Plano por **tienda y sucursal** (`store` = negocio, `branch` = local físico) | Sin cambios: `branch_id NOT NULL`, FK compuesta `(branch_id, store_id)` y único parcial por sucursal ya lo implementaban |
| D-02 | **`owner` y `admin` editan; los trabajadores solo ven** | **Cambio aplicado en este cierre**: policy de escritura de 057, guard de la RPC `publish_store_floor_plan` y `FLOOR_PLAN_WRITE_ROLES`. `manager` (encargado de turno) pasa a solo lectura; `developer` se mantiene por el bypass de plataforma de `has_store_role` (soporte, no staff). Registrado en ADR-015 |
| D-03 | **Borrador + publicado** | Sin cambios: `status`, índice único parcial, RPC atómica y botón Publicar ya existían |
| D-04 | **No** importar imagen/PDF en el MVP | Sin cambios (Fase B) |
| D-05 | **PNG + PDF recomendado**, JSON interno | PNG entregado (2×, sin grilla ni selección). **PDF (Fase B) entregado**: `planRenderPdf.ts` dibuja vectorialmente fondo + fixtures en A4L con fallback A3L, botón "Exportar PDF" en la Toolbar (exportable también en solo lectura) y jsPDF cargado con `import()` dinámico, fuera del First Load. Acta en `decision-export-pdf-plano.md` (ADR-016) |
| D-06 | **Sin plantillas por rubro**; opcional duplicar plano entre sucursales | Sin cambios; el catálogo de 6 tipos con tamaños default sí existe. Duplicar queda como mejora opcional |

ADR-014 (centímetros + AABB sin swap) pasó de **PROPUESTA** a **ACEPTADA**; ADR-015 registra la matriz de edición y
ADR-016 el export PDF de D-05. Los tres en `docs/arquitectura/DECISIONES.md`.

## 3. Verificación real (no declarativa)

En la rama de integración, con el árbol commiteado:

| Gate | Resultado |
|---|---|
| `npx tsc --noEmit` | exit 0, 0 errores |
| `npx eslint "src/**/*.{ts,tsx}"` | exit 0, 0 errores (solo el warning de `.eslintignore` deprecado) |
| `npx jest` | **58 suites / 561 tests PASS** (incluye los 23 tests nuevos de `access.test.ts`, el caso `manager` en la API y los dos de B-01) |
| `npx next build --webpack` | exit 0 con env dummy (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_ROOT_ORIGIN`) |
| Lab RLS `node supabase/verify/057/run_local.mjs` | **96/96 PASS, 0 FAIL** (93 del backend + 3 nuevos: `manager` lee, no escribe y no publica) |

Evidencia de las tarjetas hijas que este cierre reutiliza (no repetida aquí):

- **QA `t_52e75b29`**: gates en clon limpio de `frontend/t_a936873e` (Jest 530/530, build exit 0), lab RLS propio 40/40
  y smoke real en Chromium **34/34** (crear por click y drag&drop, mover con snap, rotar ×4, 8 handles, solape
  marcado/rechazado, zoom/pan, PNG 2044×1494 sin grilla ni selección, guardar→recargar con PATCH byte-idéntico, 0
  errores de consola). Checklist en `docs/operacion/verificacion-floor-plan-mvp.md`.
- **Editor `t_3f04967a`**: verificación en navegador de mover, resize, rotar, solape y export PNG.
- **Persistencia `t_a936873e`**: round-trip guardar→recargar con `expected_version`, 403/409 visibles y lista de planos.
- **Publicar `t_c9d43134`**: badge Borrador→Publicado sin recargar, 409 con "Recargar plano", 403 y 422 visibles.

Limitación declarada: el smoke usa `/api/floor-plans` mockeado; **no se probó la API real contra un Postgres real**
(no hay Supabase local en el repo). El DDL/RPC sí se probaron en PostgreSQL 18 embebido.

## 4. Cómo probarlo localmente

```bash
git checkout merge/floorplan-mvp
npm ci
# 1) migración local (NO en staging/producción): aplicar supabase/migrations/057_store_floor_plans.sql
#    con el preflight de supabase/verify/057/NOTAS_EJECUCION.md; el rollback está en supabase/rollbacks/
# 2) editor
npm run dev -- --webpack
#    /admin/planos            -> lista por sucursal, crear plano
#    /admin/planos/<planId>   -> editor: grilla 10 cm, drag desde catálogo, mover, rotar (R), 8 handles, PNG, Guardar, Publicar
```

El editor requiere sesión con rol `owner` o `admin` para escribir; con `manager`/`cashier`/`warehouse` abre en solo
lectura y la API responde 403 al intentar guardar o publicar.

## 5. Lo que queda pendiente (no bloquea el MVP)

| Pendiente | Origen | Nota |
|---|---|---|
| Exportar **PDF** | D-05 del dueño | Decidido y especificado en `decision-export-pdf-plano.md` (ADR-016); falta integrar generador + botón + tests + evidencia (`t_f3cb7620`, §7) |
| Duplicar un plano entre sucursales del mismo dueño (opcional) | D-06 | Sin tarjeta: mejora futura, requiere decidir si duplica borrador o copia inmutable |
| E2E con API real + Postgres real | O-04 de QA | Requiere Supabase local o un entorno efímero; el lab RLS cubre la DB por separado |
| Paleta de fixtures distinta de §2.7 | O-03 de QA | La regla de paleta del frontend prohíbe sky/cyan/violet; se mantiene brand/magenta/teal/slate/tan |
| Contador de bytes de `metadata` mide caracteres | O-02 de QA | Fiel al zod de §2.9; si se quiere byte real, cambiar contrato (versión 2) |
| **Aplicar la migración 057** en un entorno real | Autorización del dueño | No se aplicó en staging ni producción; el número 057 evita colisión con 053–056 |

Fuera de alcance por decisión: 3D, planograma frontal, auditoría por cámara/IA y colaboración en tiempo real.

## 6. Cómo integrar

La rama `merge/floorplan-mvp` es lineal, está pusheada y no contiene código de otras tarjetas. Para llevarla a `main`:

1. Revisar el diff (`git diff 4402e58..merge/floorplan-mvp --stat`).
2. Merge normal (no hay merges intermedios ni conflictos esperados con `main` por la numeración 057 acordada en ADR-003).
3. La migración 057 se aplica **después**, con autorización explícita y el runbook de
   `supabase/verify/057/NOTAS_EJECUCION.md` (preflight fail-closed, rollback idempotente).

Nada de esto se ejecutó en este cierre.

## 7. Export PDF (D-05, Fase B)

Acta completa: **`docs/operacion/futuro/decision-export-pdf-plano.md`** (decisión, alternativas medidas, contrato de
página, gating y handoff). Resumen de lo que queda fijado:

| Punto | Decisión |
|---|---|
| Librería | **jsPDF `^4.2.1`** (MIT), ya declarada en `package.json` y usada por el PDF del DTE; se carga con `import()` dinámico para no tocar el `First Load JS` del editor. Payload medido: 821.819 B crudo / **251.586 B gzip** / 209.953 B brotli. `pdf-lib` 1.17.1 (también MIT) pesa 206.632 B gzip y queda como plan B si el chunk integrado supera 300 kB gzip |
| Página | **A4 horizontal** (841,89 × 595,28 pt) por defecto; **A3 horizontal** (1.190,55 × 841,89 pt) cuando en A4 la escala quedaría bajo **0,2 pt/cm** (≈1:142); A3 es el techo y nunca se recorta ni se pagina |
| Escala | **1 cm = 28,3465 pt** (`CM_TO_PT`); la escala impresa se calcula contra el área útil de la hoja (margen 36 pt, cabecera 40 pt, pie 30 pt), con tope de ampliación 2,5 pt/cm (≈1:11), y se rotula `1:N` |
| Nombre | `plano-<slug-sucursal>-<YYYYMMDD>.pdf`, con el mismo helper que el PNG (fecha local, sin acentos: `Ñuñoa` → `nunoa`) |
| Metadatos | `title` = `<Sucursal> · <Plano>`, `subject` = `Plano 2D de <Sucursal> · <dd-mm-yyyy>`, `author` = `YAHPOS`, `creator` = `YAHPOS · editor de planos 2D`, `keywords` = `plano,<sucursal>,<plano>,<YYYYMMDD>` |
| Contenido | Fondo + fixtures + cabecera/pie; **sin grilla, sin selección, sin handles** (regla del PNG, §6.6 del spec) |
| Gating | **Se permite exportar en solo lectura**: exportar es lectura, el PNG ya funciona sin `canEdit` y el generador es una función pura (no toca `Stage`, store ni cámara) |

Verificación hecha en este ítem (fuera de la rama): se ejecutó el **generador real** de `t_86c9b6b6` en node y el PDF se
reabrió con `pdf-lib` — 1 página, MediaBox A4 **841,89 × 595,28** para un local de 20 × 15 m (3.854 B, escala 1:94,
metadatos y nombre `plano-sucursal-providencia-20261201.pdf`), y MediaBox A3 **1.190,55 × 841,89** para 40 × 30 m
(`plano-sucursal-nunoa-20261201.pdf`). Peso de la librería: **251.586 B gzip** / 209.953 B brotli (`pdf-lib` habría
sido 206.632 B gzip). Escalas del criterio: 1:38 / 1:63 / 1:94 / 1:122 para 8×6, 12×10, 20×15 y 40×30 m.

**Verificación del cierre `t_f3cb7620`** (rama `qa/t_17b11ce4` + carga diferida): gates en verde — `tsc --noEmit` 0,
`eslint src` 0, `jest --ci` **61 suites / 599 tests**, `next build --webpack` exit 0. Descarga real en Chromium
(Playwright 1.59.1) del PDF `plano-sucursal-centro-20261201.pdf`: **1 página A4 horizontal** (MediaBox 841,89 × 595,28 pt,
4.071 B), metadatos completos, leyenda `Sucursal Centro · Plano sala principal · Fecha 01-12-2026 · Escala 1:50 · Hoja A4
horizontal · Local 12,00 × 8,00 m`, 4 muebles + perímetro vectoriales y **sin** los colores de grilla, selección ni handles
(36/36 checks, 0 errores de consola); idéntico con `can_edit=false`, lo que confirma el gating de lectura. Evidencias en los
adjuntos de `t_17b11ce4` (toolbar en edición y solo lectura, PDF abierto en Chrome, PDF descargado y JSON de checks).

**Carga diferida medida**: el `import()` de `EditorShell` deja jsPDF en un chunk propio de **330.286 B crudos / 104.781 B
gzip** que no aparece en el First Load de `/admin/planos/[planId]` (figura en `react-loadable-manifest.json` como chunk
bajo demanda); el PNG sigue siendo el único export que toca la cámara del `Stage`.
