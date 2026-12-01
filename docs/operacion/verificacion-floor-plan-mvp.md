# Verificación QA — Editor 2D de planos de sala de ventas (MVP)

> **Tipo:** verificación independiente de QA (gate previo a la revisión del dueño). **No** implementa features,
> **no** aplica migraciones en ningún entorno y **no** hace deploy.
>
> **Tarjeta:** `t_52e75b29` · **Fecha:** 2026-12-01 · **Verificador:** perfil `qa`
>
> **Rama frontend verificada:** `frontend/t_a936873e` @ `b3425b3` (incluye `frontend/t_3f04967a` @ `7f70c8a`
> y `frontend/t_af81bd1e` @ `a9619e3`).
> **Migración verificada:** `backend/t_479f0a46` @ `0140cce` — `supabase/migrations/057_store_floor_plans.sql`
> (rama local, **sin push y sin aplicar**).
> **Entorno:** Windows 11, Node 24.14.1, npm 11.11.0; clon limpio + `npm ci` real. PostgreSQL 18.7.0-beta.19
> embebido para el laboratorio SQL. Chromium 1217 (Playwright) para el navegador.

---

## Veredicto

### ✅ APROBADO CON OBSERVACIONES

Los cuatro gates del MVP están verdes y **no se encontró ningún defecto bloqueante**. El laboratorio RLS
independiente pasó **40/40** y el smoke real del editor **34/34**, con 0 errores de consola y 0 errores de página.
Se reporta **1 bug reproducible de severidad baja** (B-01: mensaje de reubicación inalcanzable; no pierde datos)
y observaciones de alcance (API mockeada en el smoke, sin Supabase local disponible). Antes de un deploy real
debe ejecutarse un smoke de staging con la API y la base de datos reales (ver §9).

---

## 1. Alcance verificado

| Artefacto | Commit | Estado |
|---|---|---|
| Módulo de geometría + contrato zod (`src/lib/floorplan`) | `a9619e3` | Verificado por Jest y cobertura |
| Editor react-konva + store zustand (`src/components/floorplan`) | `7f70c8a` | Verificado en navegador real |
| Persistencia y API (`/api/floor-plans`, `/admin/planos`) | `b3425b3` | Gates + API tests + smoke con API interceptada |
| Migración `057_store_floor_plans` + rollback | `0140cce` | Laboratorio PostgreSQL 18 embebido |

**Qué NO se tocó:** no se aplicó la migración 057 en ningún entorno, no hubo deploy, no se usó
`service_role` en las rutas, no se modificó `.env.local` ni archivos de otro perfil.

---

## 2. Gates de código (clon limpio `frontend/t_a936873e` @ `b3425b3`)

`npm ci` → **exit 0** (instalación real, no junction de `node_modules`).

| Gate | Comando | Resultado | Evidencia |
|---|---|---|---|
| Typecheck | `npx tsc --noEmit` | ✅ exit 0, 0 errores | log de 0 bytes (PASS) |
| Lint | `npm run lint` | ✅ exit 0, **0 errores**, 1 warning preexistente | `supabase/verify/043_048/live_matrix.mjs:31` (`randomUUID` sin usar), ajeno al feature |
| Jest (suite completa) | `npm test -- --ci` | ✅ **56/56 suites, 530/530 tests**, 24.7 s | log `gates/jest.log` |
| Jest (geometría + API) | `npx jest src/lib/floorplan src/app/api/floor-plans --ci` | ✅ **3/3 suites, 97/97 tests** | — |
| Cobertura geometría | `npx jest src/lib/floorplan --coverage` | ✅ `geometry.ts`, `types.ts`, `index.ts` **100 %** stmts/branch/lines; `constants.ts` 100 % salvo “Funcs” (artefacto: no tiene funciones) | 84 tests en 2 suites |
| Build Next | `npm run build` con `NEXT_PUBLIC_*` dummy | ✅ **exit 0**, “Compiled successfully in 41s”, 104/104 páginas | log `gates/build.log` |

Rutas del feature presentes en el build:

```
├ ƒ /admin/planos
├ ƒ /admin/planos/[planId]
├ ƒ /api/floor-plans
├ ƒ /api/floor-plans/[id]
├ ƒ /api/floor-plans/[id]/publish
```

> Nota: el gate de la tarjeta pedía **vitest**; el runner real del repo es **Jest** (`package.json:13`, C-05)
> y vitest no está instalado. Se ejecutó el equivalente exacto con Jest. Ver O-01.

---

## 3. Laboratorio SQL de RLS (PostgreSQL 18 embebido, LOCAL)

- Motor: `embedded-postgres@18.7.0-beta.19` + `pg@8.23.1` (del `node_modules` del repo); **no** se usó
  docker, psql ni Supabase CLI (no están disponibles en esta máquina), y **no** se tocó staging ni producción.
- Arnés propio de QA (`labs/qa_057_lab.mjs`), no el del implementador: bootstrap Supabase-like propio
  (roles `anon/authenticated/service_role`, `auth.uid()` por `request.jwt.claim.sub`, `stores`, `branches`,
  `profiles`, `user_stores`, default privileges de Supabase y helpers **literales** de `025:10-18` y
  `043:78-92`), aplicación de la migración `057` completa y matriz de casos.
- **Resultado: 40/40 PASS, 0 FAIL, exit 0.**

| Grupo | Casos ejecutados | Resultado observado |
|---|---|---|
| Preflight | Migración sin `has_store_role` | Aborta `P0001 057 PREFLIGHT`; no crea tabla ni constraint a medias |
| Estructura | `pg_class` | `relrowsecurity=true`, `relforcerowsecurity=true` |
| Policies | `pg_policies` | 2 policies, **ninguna para `anon`** |
| Grants | `has_table_privilege` | `anon`: sin SELECT/INSERT; `authenticated`: SELECT/INSERT/UPDATE/DELETE; `service_role`: SELECT |
| DEFAULT | Fila recién insertada | `layout.room = 1000×1000 cm`, `version=1`, `status='draft'`, `published_at=null` |
| CHECKs | layout sin `room`; `published` sin `published_at` | `23514` en ambos |
| **Miembro lee** | `owner A` SELECT | 3/3 planos propios; 0 filas de la tienda B |
| **Miembro escribe** | `owner A` INSERT en su sucursal | OK (rollback del caso: no persiste); `cashier A` → `42501` |
| Staff read | `cashier A` SELECT | 3/3 (lectura permitida) |
| No-staff | `customer A` SELECT | 0 filas |
| **Otra tienda** | `owner B` SELECT / UPDATE / DELETE sobre A | 0 filas / `rowCount=0` / `rowCount=0`; el plano A1 queda intacto |
| FK compuesta | `store B` + `branch A1` | `23503` |
| **Anon** | SELECT / INSERT / RPC publish | `42501` en los tres |
| **Unique published** | 2.º `published` en la misma sucursal | `23505`; tras rollback A1 sigue `draft` |
| RPC publish | `expected_version=1` | Publica A1b y desmarca A1; exactamente **1** `published` en la sucursal; `version +1` por trigger |
| RPC negativa | versión incorrecta / `cashier` / `owner B` / `anon` | `P0002` / `42501` / `P0002` / `42501` |
| Trigger | UPDATE de fila | `version` +1 y `updated_at` avanza |
| Idempotencia | Re-aplicar el up | Sin error, 2 policies, datos intactos |
| Rollback | Down ×2 + re-up | Dropea tabla/funciones/constraint; segunda corrida no falla; el up re-aplica |

Evidencia: `labs/qa_057_lab.log` (40 líneas `PASS`, resumen final y JSON).

---

## 4. Smoke real del editor (Chromium + Playwright)

**Montaje:** `next dev --webpack :3037` sobre el clon, con `SKIP_ENV_VALIDATION=1` y `NEXT_PUBLIC_*` dummy.
Como el proxy server-side bloquea `/admin/*` sin una sesión real de Supabase, se montó una **ruta-probe
temporal** (`/qa-planos-probe/<id>`) que renderiza el **mismo** `FloorPlanEditor`; la ruta se eliminó del árbol
antes del commit (no forma parte de la entrega). La persistencia `/api/floor-plans/<id>` se interceptó con
Playwright (GET/PATCH en memoria) para poder comparar el JSON; **nada salió a Supabase**.

**Resultado: 34/34 PASS**, `consoleErrors: []`, `pageErrors: []`.

| Ítem | Observado |
|---|---|
| SSR | El HTML del servidor (12.633 bytes) contiene `Cargando plano…` y **0** ocurrencias de `konva`; skeleton visible antes del GET |
| Cámara inicial | Fit al contenedor: `1 m = 69 px`; el centro del canvas corresponde a `(500,500) cm` |
| Crear desde sidebar (click) | Góndola → `(400,460)`, `200×90 cm`, rot 0°, snap de 10 cm |
| Crear desde sidebar (drag&drop) | Caja → `(610,150)`, `180×100 cm`, payload DnD `caja` |
| Mover con snap | `(400,460) + 173.7/43.2 cm` → **`(570,500)`** (snap al soltar) |
| Rotar 90° ×4 | `0→90→180→270→0`; posiciones `570,500 → 625,445 → 570,500 → 625,445 → 570,500`; vuelve exactamente al estado inicial |
| Resize 8 handles | `nw, n, ne, e, se, s, sw, w`: cada uno crece +20 cm en sus ejes y **restaura** `200×90` en `(570,500)` |
| Solape | Durante el gesto: fixture en **rojo** + texto `solape`; al soltar: `Edición rechazada: el fixture se solapa o no entra en el local` y posición intacta |
| Zoom | Rueda sobre el puntero: `69 → 77 px/m`; el cm bajo el cursor se conserva (`500,500 → 501,500`) |
| Pan | Botón medio `+80/+60 px` → el punto fijo pasa de `(501,500)` a `(397,422)` (esperado `397.1/422.1`) |
| Geometría vs cámara | Zoom/pan no alteran `x/y/ancho/alto` en cm (`570,500 / 200×90`) |
| Export PNG | Archivo real `plano-sucursal-centro-20261201.png`, **87.627 bytes**, `2044×1494` = 2× el stage (`1022×747`); abierto y verificado visualmente: 2 fixtures, **sin grilla y sin marco de selección** |
| Guardar | PATCH con layout en cm (claves `version/room/fixtures`; fixtures con `x_cm/y_cm/ancho_cm/alto_cm/rotacion_deg/z_index/metadata`, **sin claves px**), badge `Guardado` |
| Recargar | GET devuelve el layout guardado; la góndola conserva `(570,500) 200×90 0°`; footer `2 fixtures` |
| Round-trip JSON | Segundo PATCH **byte-idéntico** al primero (376 bytes) y `expected_version=2` |
| Restricciones UI | Layout en metros/cm (`Local 10.0 × 10.0 m`), sin 3D/planograma/colaboración |

Capturas: `evidence/01-loading.png` … `evidence/12-roundtrip.png`, `evidence/plano-qa.png`.
Resultado crudo: `evidence/smoke-result.json` y `evidence/smoke-result.summary.json`.

---

## 5. Restricciones del proyecto

| Restricción | Verificación | Resultado |
|---|---|---|
| `react-konva` 19.2.x | `npm ls --depth=0` | ✅ `react-konva@19.2.7` (konva 10.12.0, react 19.2.4) |
| Editor con `next/dynamic ssr:false` | `src/components/floorplan/FloorPlanEditor.tsx:27-30` (archivo `'use client'`); SSR sin `konva` | ✅ |
| Layout en cm, no px | `types.ts` (contrato `*_cm`), `store.ts` (`toLayout`), PATCH capturado | ✅ sin claves px persistidas; zoom/pan son cámara, no geometría |
| Sin 3D / planograma / colaboración | `package.json` + grep en `src/lib/floorplan`, `src/components/floorplan`, `src/app/api/floor-plans` | ✅ sin `three`, `@react-three`, `socket.io`, Yjs/Automerge ni `planograma` |
| Runner de tests | `package.json:13` | ✅ Jest (no vitest; ver O-01) |

---

## 6. Hallazgos

### B-01 — Bajo — El aviso de “fixture reubicado en el primer hueco libre” nunca se muestra

- **Archivo:** `src/lib/floorplan/store.ts:264` (dentro de `addFixture`).
- **Causa:** `findFreeSpot` conserva el `id` de `base`, así que `placed.id === wanted.id` siempre es verdadero;
  el mensaje `'Sin espacio en el punto de soltado: se ubicó en el primer hueco libre'` es inalcanzable.
- **Impacto:** solo UX/comunicación; el fixture se reubica igual y el plano queda válido. No hay pérdida de datos.
- **Pasos de reproducción:**
  1. Abrir el editor con un plano vacío.
  2. Insertar una Góndola (queda en `(400,460) 200×90 cm`).
  3. Arrastrar un Estante desde el sidebar y soltarlo exactamente sobre el centro de la góndola.
  4. **Esperado:** el estante aparece en el primer hueco libre **y** la barra de estado avisa que se reubicó.
  5. **Observado:** aparece en `(0,0)` en silencio; la barra solo muestra `2 fixtures` y `Cambios sin guardar`.
- **Evidencia:** `evidence/extra-result.json` (`reubicado=true`, `mensajePresente=false`, `bug=true`) y
  `evidence/13-reubicado-sin-aviso.png`.
- **Sugerencia (no aplicada por QA):** comparar coordenadas en vez de `id`
  (`placed.x_cm !== wanted.x_cm || placed.y_cm !== wanted.y_cm`).

### Observaciones (no bloqueantes)

- **O-01 — vitest vs Jest.** La tarjeta pedía “suite de geometría (vitest)”, pero el repo usa **Jest** y no tiene
  vitest instalado (C-05). Se ejecutó la suite equivalente con Jest (84 tests de `src/lib/floorplan`, 97 con API,
  100 % de cobertura en `geometry.ts`/`types.ts`/`index.ts`). No requiere acción de código.
- **O-02 — “bytes” vs caracteres en metadata.** `types.ts:96-101` mide `JSON.stringify(metadata).length`
  (caracteres, fiel a §2.9) pero el mensaje de error dice “bytes”. Solo el texto es inexacto; queda a la
  decisión del dueño ya registrada por el implementador.
- **O-03 — Paleta de fixtures.** El render usa familias brand/magenta/teal/slate/tan en vez de la paleta
  ámbar/celeste/violeta/turquesa de §2.7 porque la regla de paleta del frontend prohíbe sky/cyan/violet y
  reserva amber para advertencias. Desvío consciente ya documentado por el implementador; pendiente de firma.
- **O-04 — Sin E2E API ↔ base real.** En esta máquina no hay Supabase local (ni CLI, ni docker). El smoke del
  navegador usó `/api/floor-plans` interceptada y el laboratorio RLS probó la migración por separado; no se
  ejecutó el par API real + Postgres real en el mismo flujo. **No verificado**, y no debe asumirse para deploy.
  Antes de producción: aplicar 057 en staging y repetir el smoke sin mocks.
- **O-05 — Decisiones del dueño y UI de publicar.** Siguen pendientes D-01/D-02/D-03 y la UI de publicar quedó
  fuera de este gate (`t_c9d43134`). La RPC y el índice único sí están verificados a nivel de base.
- **O-06 — `/admin` no es smokeable en local sin sesión.** El proxy server-side exige sesión real de Supabase,
  por lo que el navegador se ejecutó sobre una ruta-probe que monta el mismo editor. El wrapper
  `/admin/planos/[planId]` solo se verificó de forma estática (página + `dynamic ssr:false`). Se eliminó la
  ruta-probe antes del commit; no forma parte del entregable.

---

## 7. Checklist de aceptación

| # | Criterio de la tarjeta | Estado |
|---|---|---|
| 1 | Ejecutar y reportar lint | ✅ 0 errores (1 warning preexistente ajeno) |
| 2 | Ejecutar y reportar typecheck | ✅ 0 errores |
| 3 | Suite de geometría (vitest → Jest, ver O-01) | ✅ 84/84 + cobertura 100 % |
| 4 | Build de Next | ✅ exit 0 |
| 5 | RLS: miembro lee/escribe | ✅ |
| 6 | RLS: otra tienda bloqueada (lee 0, no escribe) | ✅ |
| 7 | RLS: anon bloqueado (tabla y RPC) | ✅ 42501 |
| 8 | RLS: unique de `published` | ✅ 23505 |
| 9 | Crear fixtures desde el sidebar | ✅ click y drag&drop |
| 10 | Mover con snap | ✅ |
| 11 | Rotar 90° ×4 y volver al estado inicial | ✅ |
| 12 | Redimensionar desde los 8 handles | ✅ 8/8 crecen y restauran |
| 13 | Solapar dos fixtures: bloquear o marcar | ✅ rojo + rechazo + reversión |
| 14 | Zoom y pan | ✅ zoom al puntero y pan con botón medio |
| 15 | Exportar PNG y abrirlo | ✅ 2044×1494, sin grilla ni selección |
| 16 | Guardar y recargar comparando el JSON | ✅ byte-idéntico, `expected_version=2` |
| 17 | `react-konva` 19.2.x | ✅ 19.2.7 |
| 18 | Editor con `next/dynamic ssr:false` | ✅ |
| 19 | Layout en cm, no px | ✅ |
| 20 | Sin 3D / planograma / colaboración | ✅ |
| 21 | Checklist con evidencia, bugs y veredicto | ✅ este documento |

---

## 8. Reproducibilidad

```bash
# 1. Clon limpio de la rama integradora (contiene editor + geometría + persistencia)
git clone --single-branch --branch frontend/t_a936873e <repo> repo-frontend
cd repo-frontend && npm ci

# 2. Gates
npx tsc --noEmit
npm run lint
npm test -- --ci
npx jest src/lib/floorplan src/app/api/floor-plans --ci
npx jest src/lib/floorplan --coverage
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 \
NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy-anon-key \
NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000 npm run build

# 3. Laboratorio RLS (PostgreSQL 18 embebido; usa el node_modules del repo principal)
node labs/qa_057_lab.mjs

# 4. Smoke del editor (requiere next dev :3037 y la ruta-probe temporal)
SKIP_ENV_VALIDATION=1 \
NEXT_PUBLIC_SUPABASE_URL=https://qa.supabase.co \
NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy-anon-key \
NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3037 \
npm run dev -- -p 3037
node labs/qa_editor_smoke.cjs
node labs/qa_editor_extra.cjs   # caso negativo B-01
```

Los scripts de QA y sus logs viven en el workspace de la tarjeta (`labs/`, `gates/`, `evidence/`) y no se
versionan en `docs/`. La rama de este documento es `qa/t_52e75b29` (solo agrega este archivo).

---

## 9. Limitaciones y “no verificado”

- **No verificado:** API real (`/api/floor-plans`) contra PostgreSQL real en el mismo flujo. El smoke usó la API
  interceptada y el lab probó la base por separado. Requiere staging antes de deploy.
- **No verificado:** `/admin/planos/[planId]` con sesión real de Supabase (el proxy server-side bloquea sin
  sesión; se usó una ruta-probe equivalente que monta el mismo editor).
- **No verificado:** UI de publicar (fuera de alcance, `t_c9d43134`) y decisiones del dueño D-01/D-02/D-03.
- **No verificado:** comportamiento en Supabase cloud/PostgREST real (el lab emula `auth.uid()` con
  `request.jwt.claim.sub`, igual que los demás laboratorios del repo).
- **No aplicado:** migración 057, deploy, cambios en staging/producción.
