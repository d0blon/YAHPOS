# Auditoría Integral de Proyecto — YAHPOS!

**Fecha:** 2026-12-01 06:23 (HSP)
**Auditor:** perfil `arquitecto` · tarea `t_bf575fa1`
**Repositorio:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next`
**Remoto:** `https://github.com/d0blon/YAHPOS.git`
**Rama auditada:** `backend/t_c409b21f` · **HEAD:** `a919f63`
**Modo:** READ-ONLY. No se modificó, movió ni borró código, migraciones ni configuración. Este documento es el único artefacto creado.

> **Advertencia de instantánea.** El árbol auditado estaba *sucio* en el momento de la auditoría: **128 entradas** (`53 M`, `74 ??`, `1 D`). Otros workers (perfil `backend`, rama `t_c409b21f`) estaban operando sobre este mismo directorio. Los conteos de "sin versionar" reflejan ese estado y pueden variar minuto a minuto. Para números de código versionado se usó `git ls-files` (índice), que es estable; para "archivos sueltos" se usó el disco.

---

## 0. Resumen ejecutivo

El proyecto está **funcionalmente sano y bien estructurado en `src/`**, pero arrastra una deuda seria de **reproducibilidad**: parte del código y de los scripts que *sí* están versionados depende de archivos que **no** lo están. Un `git clone` limpio no arranca ni pasa CI.

| # | Hallazgo | Prioridad | Impacto |
|---|---|---|---|
| P0-1 | 7 imports de código versionado resuelven a **9 archivos sin versionar** | **P0** | Commit con `-a` rompe el build |
| P0-2 | **6 scripts de `package.json`** apuntan a archivos sin versionar (`dev` incluido) | **P0** | `npm run dev` falla en clone limpio |
| P0-3 | CI step *Script tests* depende de tests sin versionar | **P0** | CI rojo en clone limpio |
| P1-1 | **129 documentos sin versionar** y sin ignorar, incluido el ADR vivo `DECISIONES.md` | **P1** | Pérdida de decisiones de arquitectura |
| P1-2 | Ref git corrupta + worktree en estado `(error)` rompe `git fsck`/`git log --all` | **P1** | Integridad del repo |
| P1-3 | `public/data` = **181 MB / 1.743 archivos** versionados | **P1** | Coste de clone y de object store |
| P1-4 | Huecos de numeración en migraciones: **016, 041, 045, 046, 047** | **P1** | Estado aplicado indeterminable |
| P1-5 | `playwright.config.ts` ignorado pero `test:e2e` expuesto | **P1** | E2E no reproducible |
| P1-6 | `src/proxy.ts` (zona roja) con +12/−1 sin commitear junto a otras tareas | **P1** | Handoff sin revisión de zona roja |
| P2-1 | **32 archivos muertos, 4.362 LOC** | **P2** | Mantenibilidad |
| P2-2 | `ProductCardSuper` duplicado *inline* en `page.tsx:616` | **P2** | Divergencia de UI |
| P2-3 | **Dos registros ADR** compitiendo como fuente de verdad | **P2** | Ambigüedad documental |

**Lo que está bien** (ver §9): 0 imports rotos en HEAD, 0 rutas API huérfanas detectadas, `certs/` correctamente ignorado (sin fuga de secretos), separación RLS/SII razonable, y `docs/` ya tiene taxonomía útil.

---

## 1. Alcance, método y límites

### 1.1 Alcance
- Árbol completo (`src`, `docs`, `scripts`, `supabase`, `public`, `tests`, `fixtures`, `pruebas-local`, `screenshots`, `scratch`, raíz).
- Duplicados (contenido byte a byte y duplicación semántica).
- Código muerto (archivos inalcanzables y exports no referenciados).
- Archivos sueltos y con patrón de parcheo/copia.
- Riesgos de mantenimiento (imports rotos, nombres inconsistentes, carpetas fuera de convención).

### 1.2 Método
1. `git ls-files` para el universo **versionado** (2.429 archivos).
2. Recorrido del disco excluyendo `.git`, `node_modules`, `.next`, `coverage`, `.swc`, `test-results`, `playwright-report`, `.worktrees`, `.vercel`, `.obsidian` → 2.812 archivos presentes.
3. **Grafo de imports** propio (estático) sobre 524 archivos TS/JS: `import`, `export … from`, `import()`, `require()`, `jest.mock()`, resolviendo `@/`, `~/` y relativos contra **archivos en disco** (no solo versionados, para no producir falsos positivos).
4. **Reachability** desde *entry points* Next.js App Router (`page`, `layout`, `route`, `template`, `loading`, `error`, `not-found`, `sitemap`, `robots`, `manifest`, `instrumentation`) + `proxy`/`middleware` + tests + scripts.
5. Hash SHA-256 para duplicados exactos; comparación de paths para duplicados estructurales.
6. Verificación cruzada en `HEAD` (`git show HEAD:<file>`) para cada hallazgo de "dependencia no versionada".

### 1.3 Límites explícitos
- **No** se ejecutó `tsc`, `jest`, `next build` ni ningún gate: habría competido con el worker de `t_c409b21f` sobre el mismo directorio y árbol sucio. La verificación estática sustituye aquí al gate, y **no** se afirma que el build esté verde.
- `unused exports` (§6.2) es un **heurístico** de nombre, no un análisis de tipos: puede tener falsos positivos.
- La detección de rutas huérfanas es textual (fragmento de path), no de tráfico en runtime.
- No se evaluó seguridad de negocio, RLS ni SII (fuera de alcance).

---

## 2. Inventario

### 2.1 Estructura y conteos

| Ámbito | Versionados | En disco | Notas |
|---|---:|---:|---|
| **TOTAL** | **2.429** | **2.812** | 384 presentes sin versionar |
| `public/` | 1.817 | — | 1.743 son `public/data/` |
| `src/` | 391 | 411 | 406 archivos de código TS/JS |
| `supabase/` | 57 | 97 | 46 migraciones + rollbacks + verify |
| `scripts/` | 52 | 59 | 7 sin versionar |
| `docs/` | 36 | 170 | **129 sin versionar y sin ignorar** |
| `pruebas-local/` | 29 | 32 | — |
| raíz (archivos) | 26 | 46 | 2 lock de Word |
| `screenshots/` | 14 | 14 | — |
| `fixtures/` | 0 | 15 | **todo sin versionar** |
| `scratch/` | 2 | 53 | ignorado en `.gitignore:56` |
| `graphify-out/` | 0 | 85 | cache generado, ignorado |
| `certs/` | 0 | 8 | correctamente ignorado (`.gitignore:90`) |

**Rutas Next.js:** 114 (`page`/`route`) → 70 API + 19 admin + 11 `(shop)` + 4 `(cart)` + 4 `(auth)` + 2 `developer` + 2 `(pos)` + 1 `upgrade` + 1 `(portal)`.

### 2.2 Volumen de código (LOC)

| Extensión | LOC |
|---|---:|
| `.ts` | 39.329 |
| `.tsx` | 38.196 |
| `.md` | 33.982 |
| `.css` | 13.186 |
| `.sql` | 10.413 |
| `.mjs` | 9.236 |
| `.js` | 1.823 |

Por ámbito: `src` 72.955 · `docs` 29.277 · `scratch` **14.886** · `supabase` 14.616 · `scripts` 10.076 · raíz 4.192.

> `scratch/tokens.out.css` (12.118 líneas) es un volcado generado y versionado → ver P3-1.

### 2.3 Raíz: archivos sueltos (46 presentes)

**Versionados y legítimos (16):** `.env.example`, `.eslintignore`, `.gitignore`, `.nvmrc`, `.vercelignore`, `components.json`, `eslint.config.mjs`, `jest.config.ts`, `jest.setup.ts`, `next.config.ts`, `next-env.d.ts`*, `package-lock.json`, `package.json`, `postcss.config.mjs`, `tsconfig.json`, `vercel.json`.

**Versionados y cuestionables (10):**

| Archivo | Tamaño | Problema |
|---|---:|---|
| `eslint_output.json` | 150 KB | Volcado de CI/lint versionado |
| `eslint_output.txt` | 71 KB | Idem, mismo dato en otro formato |
| `YAHPOS Kanban.md` | 80 KB | Export de tablero, no documentación |
| `TASK_HANDOFF.md` | 47 KB | Bitácora acumulativa (duplica `BITACORA.md`) |
| `BITACORA.md` | 121 KB | Bitácora acumulativa |
| `factura_prueba.pdf` | 8,7 KB | Factura de prueba en la raíz |
| `supabase_setup.sql` | 952 B | SQL de esquema fuera de `supabase/migrations/` |
| `test-supabase.mjs` | 851 B | Script de prueba suelto en la raíz |
| `convert-icons.js` | 752 B | One-off de conversión de iconos |
| `tailwind.config.ts` | — | **Borrado en el árbol pero aún en HEAD** (ver P2-8) |

**Sin versionar y sin ignorar (8):**

| Archivo | Tamaño | Nota |
|---|---:|---|
| `certificado.pdf` | 103 KB | Documento de negocio |
| `descripcion_actividades_yahpos.pdf` | 115 KB | Documento de negocio |
| `descripcion_actividad_yahpos.docx` | 17 KB | Documento de negocio |
| `certificado_cesion.docx` | 10 KB | Documento de negocio |
| `certificado_cesion.pdf` | 5 KB | Documento de negocio |
| `test_order.mjs` | 2,9 KB | Prueba suelta |
| `~$rtificado_cesion.docx` | 162 B | **Lock de Word huérfano** |
| `~$scripcion_actividad_yahpos.docx` | 162 B | **Lock de Word huérfano** |

**Ignorados pero presentes (11):** `AGENTS.md`, `CLAUDE.md`, `opencode.json`, `build_output.txt`, `file_list.txt`, `lint_results.txt`, `lint_results_v2.txt`, `lint_results_v3.txt`, `products_debug.json`, `tsconfig.tsbuildinfo`, `playwright.config.ts` (este último **no debería** estar ignorado: ver P1-5).

### 2.4 Directorios auxiliares

- `certs/` (8 archivos, `.pfx`/`.pem`) → **correctamente excluido**: `.gitignore:90 /certs/` + `91 *.pfx`. Sin fuga.
- `.worktrees/` → **4.804 archivos**; 2 worktrees registrados dentro del repo.
- `graphify-out/` (85) y `scratch/` (53) → cachés; `scratch/` tiene 2 archivos versionados que el ignore ya no protege.
- `fixtures/` (15) → **ninguno versionado**; incluye schemas DTE (`DTE_v10.xsd`, `EnvioDTE_v10.xsd`, …) usados por pruebas SII.
- `pruebas-local/` (29) → artefactos de certificación SII versionados (PDFs/XMLs de sets de prueba).

---

## 3. Hallazgos P0 — Reproducibilidad rota

### P0-1 · Código versionado que importa archivos no versionados (7 imports → 9 archivos)

`HEAD` es internamente consistente; el **árbol de trabajo** no. Si `backend/t_c409b21f` se commitea con `git commit -am`, el build se rompe.

| Importador (versionado) | Línea | Especificador | Destino (sin versionar) |
|---|---:|---|---|
| `src/app/layout.tsx` | 4 | `@/components/ui` | `src/components/ui/index.ts` |
| `src/app/layout.tsx` | 55 | `@/components/layout/DevelopmentBanner` | `src/components/layout/DevelopmentBanner.tsx` |
| `src/components/admin/SectionCard.tsx` | 5 | `@/components/ui` | `src/components/ui/index.ts` |
| `src/components/shop/NewsletterForm.tsx` | 5 | `@/components/ui` | `src/components/ui/index.ts` |
| `src/components/pos/WeightInputModal.tsx` | 5 | `@/components/ui` | `src/components/ui/index.ts` |
| `src/components/pos/ManagerPinModal.tsx` | 13 | `./supervisorPin` | `src/components/pos/supervisorPin.ts` |
| `src/components/pos/PosSettingsModal.tsx` | 35 | `./supervisorPin` | `src/components/pos/supervisorPin.ts` |

**Archivos que deben entrar en el mismo commit** (9): `src/components/ui/index.ts`, `field.tsx`, `modal.tsx`, `select.tsx`, `skeleton.tsx`, `table.tsx`, `toast.tsx`, `src/components/layout/DevelopmentBanner.tsx`, `src/components/pos/supervisorPin.ts`.

**Evidencia de que HEAD está limpio:** `git show HEAD:src/app/layout.tsx | grep components/ui` → sin coincidencias; `git show HEAD:src/components/admin/SectionCard.tsx` → sin coincidencias. El import existe **solo** en el working tree.

**Recomendación:** antes de cerrar `t_c409b21f`, `git add` explícito de los 9 archivos y verificar `git status` sin `??` en `src/`. Añadir a la checklist de handoff: *"ningún import de `src/` debe resolver a un archivo `??`"*.

### P0-2 · `package.json` referencia 6 archivos no versionados

| `package.json` | Script | Destino | Estado |
|---:|---|---|---|
| 6 | `dev` | `scripts/dev/dns-localhost.mjs` | existe, **no versionado** |
| 7 | `dev:dns:check` | `scripts/dev/dns-localhost.mjs` | idem |
| 11 | `design:check` | `scripts/check-contrast.mjs` | existe, **no versionado** |
| 18 | `sii:env:check` | `scripts/sii-env-check.mjs` | existe, **no versionado** |
| 19 | `sii:env:check:net` | `scripts/sii-env-check.mjs` | idem |
| 20 | `sii:dev:fixtures` | `scripts/sii-dev-fixtures.mjs` | existe, **no versionado** |

**Impacto:** el comando de desarrollo principal (`npm run dev`) **no funciona en un clone limpio**. El `dev` también es la vía documentada de `docs/operacion/DEV_LOCALHOST_WINDOWS.md`.

**Recomendación:** versionar los 4 archivos (`scripts/dev/dns-localhost.mjs`, `scripts/check-contrast.mjs`, `scripts/sii-env-check.mjs`, `scripts/sii-dev-fixtures.mjs`). Si alguno es local por diseño, **no** debe ser invocado desde `package.json` versionado: moverlo a un script `:local` documentado como no reproducible.

### P0-3 · CI depende de tests no versionados

- `package.json:17` → `"test:scripts": "node --test \"scripts/lib/__tests__/*.test.mjs\""`
- `.github/workflows/ci.yml` → paso **`Script tests (node --test, contrato de env:check)`**
- En disco: `scripts/lib/__tests__/env-parity.test.mjs` y `env-schema.test.mjs` → **ambos sin versionar**.

**Impacto:** en un clone limpio el glob no expande a ningún archivo y `node --test` falla → **CI rojo** en el paso que el propio CI declara como contrato de `env:check`.

**Recomendación:** versionar `scripts/lib/__tests__/` (2 archivos). Es el mismo patrón que P0-1/P0-2: el artefacto que da valor está fuera del control de versiones.

---

## 4. Hallazgos P1 — Integridad y riesgo de pérdida

### P1-1 · 129 documentos sin versionar y sin ignorar (incluido el ADR vivo)

`docs/` en disco tiene 170 archivos; solo **36** están versionados. De los 134 sin versionar, **129 no están ignorados** → son pérdida real si se limpia el working tree.

Lo crítico:

| Documento | Tamaño | Estado |
|---|---:|---|
| `docs/arquitectura/DECISIONES.md` | 22,8 KB | **NO en HEAD, NO en `origin/main`** |
| `docs/arquitectura/CONTRATO-PRODUCTS.md` | — | sin versionar |
| `docs/legal/POLITICA_DE_PRIVACIDAD.md` | — | sin versionar |
| `docs/legal/POLITICA_DE_COOKIES.md` | — | sin versionar |
| `docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md` | — | sin versionar |
| `docs/planes/BACKLOG_CONSOLIDADO_2026-11-23.md` | — | sin versionar |
| `docs/planes/SPRINT_PLAN_2026-11-23.md` | — | sin versionar |
| `docs/propuestas/*` (3) | — | sin versionar |
| `docs/certificacion/evidencias/**` (~100) | — | sin versionar |

**Verificación:** `git cat-file -e HEAD:docs/arquitectura/DECISIONES.md` → *"exists on disk, but not in 'HEAD'"*; idem contra `origin/main`.

**Impacto:** el registro de decisiones arquitectónicas (ADR-001…, con estados `ACEPTADA`/`PROPUESTA`/`SUPERADA`) existe **solo en este equipo**. Todo el trabajo de arquitectura de las últimas sesiones no está respaldado. Lo mismo aplica a las políticas legales, que son obligación normativa.

**Recomendación:** commit inmediato y prioritario de `docs/arquitectura/`, `docs/legal/`, `docs/planes/` y `docs/propuestas/`. Para `docs/certificacion/evidencias/**` decidir explícitamente: o se versiona (evidencia auditable SII, justificable) o se añade a `.gitignore` con un README que explique cómo regenerarla. Hoy está en el peor estado posible: **ni versionada ni ignorada**, y aparece en cada `git status`.

### P1-2 · Ref git corrupta y worktree en estado `(error)`

```
$ git branch -a
warning: ignoring broken ref refs/heads/infra/t_b728a431
$ git log --all --oneline        → fatal: bad object refs/heads/infra/t_b728a431
$ git fsck --connectivity-only   → error: refs/heads/infra/t_b728a431: badRefContent
                                   error: invalid sha1 pointer 0000000000000000000000000000000000000000
                                   fatal: index file corrupt
$ git worktree list
.../workspaces/t_b728a431/repo   0000000 (error)
```

- El archivo `.git/refs/heads/infra/t_b728a431` contiene **40 bytes NUL** (sha1 todo ceros).
- El índice principal **no** está corrupto (`DIRC`, versión 2, 2.429 entradas = `git ls-files | wc -l`); el `fatal` de `fsck` proviene de recorrer los worktrees, uno de los cuales quedó a medias.
- Hay **13 worktrees registrados**: 2 dentro de `.worktrees/` (tracked-adyacente, 4.804 archivos) y 11 bajo `AppData/Local/hermes/kanban/.../workspaces/*/repo`.

**Impacto:** cualquier tooling que use `git log --all`, `git fsck`, `git gc` o `git branch -a` falla o emite warnings. `git gc` con refs corruptas puede abortar.

**Recomendación (requiere al dueño o a `infra`):** `git worktree prune`, borrar `.git/refs/heads/infra/t_b728a431` y la entrada `.git/worktrees/repo` asociada, luego `git fsck`. **No** lo ejecuté: es escritura sobre `.git` y hay worktrees potencialmente activos de otros workers. Añadir limpieza periódica de worktrees al protocolo de Kanban.

### P1-3 · `public/data` = 181 MB / 1.743 archivos versionados

- `public/data/images/` → **1.742 imágenes** (`.webp/.jpg/.png`) versionadas.
- `public/data/catalog.json` → **7,6 MB**.
- `.git` pesa **213 MB**; `public/` versionado ≈ 202 MB.
- El único consumidor es `src/app/developer/catalog/CatalogViewer.tsx:32` (`fetch('/data/catalog.json')`), una pantalla de panel de desarrollo; `src/proxy.ts:89` solo lo exceptúa del matcher.

**Impacto:** cada clone, cada worktree de Kanban (¡13!) y cada runner de CI paga 181 MB. Con worktrees por tarea, el coste se multiplica.

**Recomendación:** sacar el catálogo de imágenes de `public/` (Supabase Storage o bucket externo) y dejar `catalog.json` como semilla pequeña. Si se decide mantenerlo, documentarlo como deuda explícita. **No mover en esta tarea** (ver tarea hermana `t_88ed5c97`, que excluye `public/`).

### P1-4 · Huecos en la numeración de migraciones

- 46 archivos, numerados 001–051.
- **Faltan: 016, 041, 045, 046, 047.**

**Impacto:** no se puede reconstruir qué se aplicó en cada entorno; `scripts/db-migrate.mjs` ordena por nombre y puede asumir continuidad. Un hueco suele significar migración aplicada a mano y no versionada (o borrada).

**Recomendación:** documentar en `docs/operacion/DEPLOY.md` el estado de esos 5 números (nunca existieron / aplicadas manualmente / retiradas) y añadir un test de continuidad de numeración en `scripts/lib/__tests__/`. No renumerar jamás migraciones ya aplicadas.

### P1-5 · `playwright.config.ts` ignorado pero `test:e2e` expuesto

- `.gitignore:64` → `playwright.config.ts`
- `package.json:16` → `"test:e2e": "playwright test"`
- `.github/workflows/ci.yml` → **no** ejecuta E2E (no hay paso de Playwright).

**Impacto:** `npm run test:e2e` falla en clone limpio (sin config, Playwright usa defaults y no encuentra `tests/e2e` correctamente). Además, los 2 specs E2E nunca corren en CI, así que su valor protector es nulo hoy.

**Recomendación:** versionar `playwright.config.ts` (no contiene secretos). Decidir si E2E entra en CI o si se declara fuera de alcance; en cualquier caso, alinear `.gitignore` y `package.json`.

### P1-6 · Zona roja modificada en el árbol sucio (riesgo de handoff)

`src/proxy.ts` (zona roja) tiene **+12/−1 sin commitear**: añade `isTenantAgnosticApiRoute` para eximir `/api/ping` y `/api/health` de la resolución de tenant (justificado en el propio comentario: las sondas de liveness deben responder en cualquier host para que `scripts/smoke-deploy.mjs` con `redirect:'manual'` pueda validar el despliegue).

No es un defecto —es trabajo en curso del worker de `backend/t_c409b21f`—, pero es un riesgo de proceso: una zona roja editada convive en el mismo árbol con cambios de UI y SII de otras tareas. Si el commit se hace con `git commit -a`, el cambio de proxy entra **sin la revisión de handoff que la regla de zonas rojas exige**.

**Recomendación:** commit atómico y separado para `src/proxy.ts`, con revisión explícita de auth/tenant en el mismo handoff.

---

## 5. Duplicados

### 5.1 Duplicados exactos de contenido (SHA-256) — 6 grupos, todos en `public/`

| Tamaño | Archivo A | Archivo B |
|---:|---|---|
| 765 KB | `public/images/offers.png` | `public/premium_offer_bg_1777248447917.png` |
| 20 KB | `public/icons/icon_512x512.png` | `public/logos/yahpos_logo_square_master_512.png` |
| 10 KB | `public/logos/logo-light.png` | `public/logos/yahpos_logo_master_512.png` |
| 8,5 KB | `public/logos/logo-dark.png` | `public/logos/yahpos_logo_master_dark_512.png` |
| 7,0 KB | `public/icons/icon_192x192.png` | `public/logos/yahpos_logo_square_master_192.png` |
| 571 B | `public/favicon.ico` | `public/logos/yahpos_logo_master_32.png` |

**Recomendación:** conservar un nombre canónico por activo y dejar un alias solo si una ruta pública lo exige. Bajo riesgo (son estáticos), pero 765 KB duplicados en un repo de 213 MB no ayudan.

### 5.2 Duplicación semántica de componentes

**`ProductCardSuper` está definido dos veces:**

| Ubicación | Línea | Estado |
|---|---:|---|
| `src/app/(shop)/page.tsx` | **616** | **definición local** (usada en 322, 363, 385) |
| `src/components/shop/ProductCardSuper.tsx` | **40** | **export default muerto** (221 LOC, nadie lo importa) |

**Impacto:** dos implementaciones de la misma tarjeta de producto. La de `components/` está mantenida pero no se usa; la de `page.tsx` es la real. Cualquier arreglo de UI aplicado a la componente versionada **no tendrá efecto**. Es el hallazgo de duplicación con mayor riesgo de divergencia.

**Recomendación:** consolidar en `src/components/shop/ProductCardSuper.tsx`, importarlo desde `page.tsx` y borrar la copia local. Requiere verificar props (`ProductCardSuperProps` vs la firma inline).

### 5.3 Dos registros ADR compitiendo

| Documento | Tamaño | mtime | Versionado |
|---|---:|---|---|
| `docs/arquitectura/DECISIONES.md` | 22,8 KB | 2026-12-01 | **NO** |
| `docs/guias/DECISIONES_ARQUITECTURA.md` | 27,6 KB | 2026-10-12 | sí |

Ambos se presentan como el registro de decisiones ("Registro de decisiones (ADR-ligero)" vs "el *por qué* de cada decisión técnica grande"). El de `arquitectura/` es el vivo (ADR-001…, estados), el de `guias/` el antiguo.

**Recomendación:** declarar `docs/arquitectura/DECISIONES.md` como fuente única, mover el de `guias/` a `docs/archivo/` con una nota de superación, y corregir enlaces. Requiere ratificación del dueño (§Zonas: cambia estructura de `docs/`).

### 5.4 Colisión módulo archivo/carpeta

- `src/lib/constants.ts` (242 B) **y** `src/lib/constants/roles.ts` (2,3 KB).

`@/lib/constants` resuelve a `constants.ts`; `@/lib/constants/roles` es otra ruta. TS lo tolera, pero es una trampa: quien escriba `@/lib/constants/roles` obtiene el módulo equivocado si lo que buscaba era el barrel, y reorganizar `constants.ts` a `constants/index.ts` cambiaría la resolución de todos sus importadores silenciosamente.

**Recomendación:** fusionar en una sola forma (`constants/index.ts` con `roles.ts` dentro) en un cambio coordinado, o renombrar `constants.ts` a `constants/core.ts`.

### 5.5 Scripts que hacen lo mismo

| Grupo | Archivos |
|---|---|
| Descripción de actividad | `scripts/crear-descripcion-actividad.js` **+** `scripts/crear-descripcion-actividad-v2.js` |
| Generación de PDF | `scripts/crear-pdf-carta.js`, `generar-pdf-carta.ts`, `generar-pdf-prueba.ts`, `generar-pdf-real.ts` |
| Gestión de claves | `scripts/debug_master_key.js`, `reset_master_key.js`, `generate_api_key.js` |
| SQL de esquema | `scripts/database_master_init.sql`, `setup_multi_tenancy.sql`, `setup_saas_table.sql`, `smoke_test_isolation.sql`, `supabase_setup.sql` (raíz), `supabase/smoke_test_isolation.sql` |

**Verificado:** `supabase/smoke_test_isolation.sql` ≠ `scripts/smoke_test_isolation.sql` (hashes distintos) → **no** son duplicados exactos, pero sí dos copias divergentes del mismo concepto. Idem `supabase_setup.sql` vs `scripts/database_master_init.sql`: diferentes y ambos candidatos a fuente de verdad del esquema → riesgo de drift real.

**Recomendación:** un único SQL canónico (migraciones). Mover los `.sql` de `scripts/` a `scripts/archivo/` o borrarlos tras confirmar que no aportan DDL no cubierto por migraciones.

---

## 6. Código muerto

> Método: archivos bajo `src/` **no alcanzables** desde ningún entry point Next.js, test o script, resolviendo imports contra archivos en disco. Cifra conservadora: se excluyen los `page/route/layout/...` por convención.

**Total: 32 archivos muertos · 4.362 LOC.**

### 6.1 Archivos inalcanzables

| LOC | Archivo | Categoría |
|---:|---|---|
| 534 | `src/components/admin/sii/ManualEmissionTabs.tsx` | UI SII |
| 289 | `src/sections/OffersSlide.tsx` | Cluster `sections/` |
| 245 | `src/components/admin/sii/InvoiceHistoryTable.tsx` | UI SII |
| 244 | `src/sections/PacksSlide.tsx` | Cluster `sections/` |
| 241 | `src/lib/sii/emisor-config.ts` | Config SII |
| 227 | `src/sections/BestSellersSlide.tsx` | Cluster `sections/` |
| 223 | `src/sections/DeliverySlide.tsx` | Cluster `sections/` |
| 221 | `src/components/shop/ProductCardSuper.tsx` | Duplicado (§5.2) |
| 208 | `src/sections/PointsSlide.tsx` | Cluster `sections/` |
| 193 | `src/app/developer/SiiCertificationPanel.tsx` | Panel developer |
| 175 | `src/components/pos/PosHeader.tsx` | POS |
| 170 | `src/sections/OffersBannerClient.tsx` | Cluster `sections/` |
| 159 | `src/sections/CategoriesClient.tsx` | Cluster `sections/` |
| 155 | `src/app/developer/actions/sii.ts` | Server actions |
| 155 | `src/components/shop/TrendRanking.tsx` | Shop |
| 128 | `src/sections/FeaturedProductsClient.tsx` | Cluster `sections/` |
| 99 | `src/components/shop/NewsletterForm.tsx` | Shop |
| 91 | `src/config/ecommerce.ts` | Config |
| 89 | `src/sections/OfferSectionClient.tsx` | Cluster `sections/` |
| 83 | `src/sections/PointsClubSection.tsx` | Cluster `sections/` |
| 78 | `src/components/shop/BasketAddToCart.tsx` | Shop |
| 64 | `src/components/layout/TrustStrip.tsx` | Layout |
| 59 | `src/components/shop/HeroAddToCart.tsx` | Shop |
| 51 | `src/components/shop/CountdownTimer.tsx` | Shop |
| 49 | `src/components/shop/RecipeAddToCart.tsx` | Shop |
| 38 | `src/lib/totp-actions.ts` | Server actions |
| 30 | `src/lib/redis.ts` | **sin versionar** |
| 20 | `src/lib/payments/config.ts` | Pagos |
| 18 | `src/sections/Categories.tsx` | Cluster `sections/` |
| 10 | `src/sections/OffersBanner.tsx` | Cluster `sections/` |
| 9 | `src/sections/FeaturedProducts.tsx` | Cluster `sections/` |
| 7 | `src/sections/OfferSection.tsx` | Cluster `sections/` |

### 6.2 El cluster `src/sections/` (el más accionable)

**14 de 18 archivos muertos · 1.864 LOC.**

| Estado | LOC | Archivo |
|---|---:|---|
| VIVO | 426 | `PlatformLanding.tsx` — único import: `src/app/(shop)/page.tsx:14` |
| muerto | 289 | `OffersSlide.tsx` |
| muerto | 244 | `PacksSlide.tsx` |
| muerto | 227 | `BestSellersSlide.tsx` |
| muerto | 223 | `DeliverySlide.tsx` |
| muerto | 208 | `PointsSlide.tsx` |
| muerto | 170 | `OffersBannerClient.tsx` |
| muerto | 159 | `CategoriesClient.tsx` |
| muerto | 128 | `FeaturedProductsClient.tsx` |
| muerto | 89 | `OfferSectionClient.tsx` |
| muerto | 83 | `PointsClubSection.tsx` |
| muerto | 18 | `Categories.tsx` |
| muerto | 10 | `OffersBanner.tsx` |
| muerto | 9 | `FeaturedProducts.tsx` |
| muerto | 7 | `OfferSection.tsx` |
| solo-test | 435 | `HeroSlide.tsx` |
| solo-test | 200 | `PackSection.tsx` |
| solo-test | 64 | `DeliveryPromotion.tsx` |

Los patrones `X.tsx` (server) + `XClient.tsx` (client) son un refactor a medias: la landing real es `PlatformLanding.tsx`, y las secciones antiguas quedaron huérfanas junto con sus wrappers.

### 6.3 Módulos vivos **solo** porque un test los importa

Al descontar los tests como entry points, quedan 12 módulos de producción sin consumidor real:

`src/lib/sii/certificacion/` → `asercciones.ts`, `diagnostico.ts`, `fixtures.ts`, `mock-sii.ts`, `supabase-falso.ts`, `validacion-estructura.ts` (6 archivos; es el arnés de certificación viviendo en el árbol de producción) · `src/lib/sii/env-config.ts` · `src/components/editor/EditableText.tsx` · `src/components/ui/magnetic.tsx` · `src/sections/{HeroSlide,PackSection,DeliveryPromotion}.tsx`.

**Recomendación:** mover el arnés de `certificacion/` a `src/lib/sii/__tests__/support/` (o `fixtures/`) para que el grafo diga la verdad, y decidir el destino de las 3 secciones y de `EditableText`/`magnetic`.

### 6.4 Exports no referenciados (heurístico)

**67 archivos con ≥1 export nunca mencionado fuera de su archivo · 164 símbolos.** Los más cargados:

| Símbolos | Archivo | Ejemplos |
|---:|---|---|
| 11 | `src/lib/sii/rcof.ts` | `DocumentoRcof`, `RcofParams`, `TIPOS_RCOF` |
| 9 | `src/lib/blumi/client.ts` | `BlumiDteEmitido`, `BlumiResponse`, … |
| 9 | `src/lib/sii/dte-repository.ts` | `COLUMNAS_DOCUMENTO`, `LIMITE_LISTADO_MAX` |
| 7 | `src/lib/sii/certificacion/fixtures.ts` | `GIRO_EMISOR`, `RECEPTOR_CONSUMIDOR` |
| 6 | `src/lib/env.ts` | `EnvIssue`, `EnvRequirement`, … |
| 4 | `src/lib/utils.ts` | `calculateDiscount`, `getInitials`, `truncateText` |
| 3 | `src/lib/payments/config.ts` | `PaymentConfig`, `getPaymentConfig` |

> **Límite:** es un heurístico por nombre. `src/lib/utils.ts` y `src/lib/env.ts` muy probablemente re-exportan o se consumen vía barrels; **no** se debe borrar nada sin un chequeo con `tsc`/`knip`.

---

## 7. Archivos con patrón de parcheo o copia

Revisión de nombres con `_v2`, `_old`, `_backup`, `_fix`, `copy`, `-final`, `-new`.

**Confirmados como deuda real:**

| Archivo | Diagnóstico |
|---|---|
| `scripts/crear-descripcion-actividad-v2.js` | Par de `crear-descripcion-actividad.js`; conviven sin fecha ni nota |
| `lint_results.txt` / `_v2.txt` / `_v3.txt` | Tres iteraciones del mismo volcado (ignoradas, pero 894 KB en disco) |
| `eslint_output.json` + `eslint_output.txt` | Mismo dato en dos formatos, **versionados** |
| `docs/arquitectura/sii/DOCS_TECNICOS_FINAL.md` | Sufijo `FINAL` sin criterio de versión |
| `src/components/shop/ProductCardSuper.tsx` vs copia en `page.tsx:616` | Duplicación real (§5.2) |

**Falsos positivos (NO tocar):** `supabase/migrations/001_fix_multitenancy_rls.sql`, `012_fix_subscription_schema.sql`, `022_fix_drafts_session_id.sql`, `025_fix_get_store_id_live_lookup.sql`, `026_security_fix_rls_holes.sql`, `034_security_fix_cross_tenant_and_rls.sql`, `036_final_security_fixes.sql`, `019_killer_features_v1.sql` — son **historia de migraciones aplicadas**; renombrarlas rompe el orden y los entornos. Igual `fixtures/dte/schemas/*_v10.xsd` y `pruebas-local/dtes/ted-final.pdf` (versión de schema / nombre de artefacto SII).

**Ramas con sufijo de parcheo:** `backend/t_f91f8a8b-clean`, `backend/t_f91f8a8b-stale-20261123` — copias manuales de rama que ya no aportan; candidatas a limpieza por `infra`.

---

## 8. Nombres y convenciones

| # | Hallazgo | Ubicación | Prioridad |
|---|---|---|---|
| N-1 | Naming E2E inconsistente: `checkout.spec.ts` vs `checkout_flow.spec.ts` (kebab vs snake). **No son duplicados**: cubren seguridad de redirects vs flujo de compra | `tests/e2e/` | P3 |
| N-2 | Documentación dentro de `src/`: `AUDIT.md`, `README.md` (ambos sin versionar) | `src/components/ui/` | P3 |
| N-3 | `catalog.json` (7,6 MB) dentro de `public/` como si fuera asset estático | `public/data/` | P2 |
| N-4 | `fixtures/` es una carpeta de primer nivel no versionada ni ignorada; ¿su lugar es `tests/fixtures/`? | raíz | P2 |
| N-5 | `pruebas-local/` (29 versionados) mezcla artefactos de certificación con material de prueba | raíz | P3 |
| N-6 | `.sql` en `scripts/` (4 archivos) fuera de `supabase/migrations/` | `scripts/` | P1 (§5.5) |

---

## 9. Lo que está sano (verificado, para no sobre-corregir)

1. **0 imports rotos en HEAD.** Los 2 únicos especificadores no resueltos son `next-env.d.ts` → `./.next/types/*` (generados por `next build`), comportamiento esperado.
2. **0 rutas API huérfanas** en el chequeo textual: las 70 rutas de `src/app/api/**/route.ts` encuentran al menos una referencia por fragmento de path en `src/`, `scripts/` o `docs/`. Es un matcher grueso (no prueba que el endpoint se llame en runtime); sirve para descartar endpoints olvidados, no para certificar uso.
3. **Secretos correctamente fuera de git:** `certs/` con 8 archivos (`.pfx`, `.pem`) está ignorado por `.gitignore:90-98`; ningún `.pfx`/`.pem` está versionado.
4. **`.env.local` no versionado** (`.gitignore:34 .env*` + `35 !.env.example`), y `.env.example` sí versionado y actualizado.
5. **Separación RLS/SII razonable:** 48 archivos en `src/lib/sii/` con `engine.ts`, `payload-pos.ts`, `dte-repository.ts`, `certificacion/` separados; `supabase/rollbacks/` existe para 5 migraciones recientes (buena práctica).
6. **CI con gates reales:** typecheck, jest, `node --test`, build y preflight de env; lint informativo y documentado como deuda.
7. **`docs/` ya tiene taxonomía** (`arquitectura`, `operacion`, `planes`, `propuestas`, `legal`, `seguridad`, `certificacion`, `guias`, `integraciones`, `archivo`): la estructura objetivo existe; el problema es que el contenido no está versionado, no que falte estructura.

---

## 10. Plan de remediación priorizado

### Ola 0 — Antes de cerrar cualquier tarea sobre esta rama (hoy)
1. **P0-1:** `git add` de los 9 archivos de `src/` no versionados.
2. **P0-2:** versionar los 4 scripts referenciados por `package.json`.
3. **P0-3:** versionar `scripts/lib/__tests__/` (2 archivos).
4. Gate de handoff nuevo: *"`git status` no debe mostrar `??` en `src/` ni en archivos referenciados por `package.json`/CI"*.

### Ola 1 — Integridad y respaldo (esta semana)
5. **P1-1:** commit de `docs/arquitectura/`, `docs/legal/`, `docs/planes/`, `docs/propuestas/`. Decidir política para `docs/certificacion/evidencias/**`.
6. **P1-2:** `git worktree prune` + eliminar la ref corrupta (requiere al dueño / `infra`).
7. **P1-5:** versionar `playwright.config.ts`; decidir si E2E entra en CI.

### Ola 2 — Higiene estructural (2 semanas)
8. **P2-2:** consolidar `ProductCardSuper` (única divergencia de UI real).
9. **P2-1:** retirar el cluster `src/sections/` muerto (1.864 LOC) y los 7 componentes `shop/` huérfanos; primero un PR de inventario, luego borrado.
10. **P2-3:** unificar ADR en `docs/arquitectura/DECISIONES.md` (requiere ratificación del dueño).
11. **P2-4:** resolver colisión `constants.ts` / `constants/`.
12. **P3-1/3-2:** mover volcados de lint, factura de prueba, documentos de negocio y borrar los 2 `~$*.docx`, actualizando `.gitignore`.

### Ola 3 — Deuda de plataforma (decisión del dueño)
13. **P1-3:** sacar `public/data` (181 MB) de git.
14. **P1-4:** documentar huecos 016/041/045/046/047 + test de continuidad.
15. **§5.5:** unificar los 4 `.sql` sueltos en migraciones.

> **Coordinación:** la tarea hija `t_88ed5c97` (perfil `docs`) ya cubre el movimiento de documentos sueltos de la raíz y el borrado de los `~$*.docx`. **No duplicar**: este documento es el inventario; `t_88ed5c97` ejecuta la Ola 2 punto 12 con las restricciones que ya tiene.

---

## 11. Anexo — Comandos reproducibles

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"

# Universo versionado vs presente
git ls-files | wc -l
git status --porcelain=v1 | cut -c1-2 | sort | uniq -c

# P0-1: imports que apuntan a archivos sin versionar
grep -n "@/components/ui\|DevelopmentBanner" src/app/layout.tsx
grep -n "@/components/ui" src/components/admin/SectionCard.tsx
grep -n "supervisorPin'" src/components/pos/ManagerPinModal.tsx
git status --porcelain=v1 | grep '^??' | grep 'src/'

# P0-2 / P0-3: targets de package.json
grep -n "scripts/" package.json

# P1-1: docs sin versionar ni ignorar
for f in $(cd docs && find . -type f | sed 's|^\./||'); do
  git ls-files --error-unmatch "docs/$f" >/dev/null 2>&1 || git check-ignore -q "docs/$f" || echo "docs/$f"
done | wc -l

# P1-2: integridad
git branch -a 2>&1 | grep broken
git worktree list
git fsck --connectivity-only

# P1-3: peso
du -sh .git public/data

# P1-4: huecos de migraciones
git ls-files supabase/migrations | sed 's#.*/##' | cut -d_ -f1 | sort -n

# P2-1: archivos muertos (ver graph en página 6 del informe)
grep -rn "ProductCardSuper" "src/app/(shop)/page.tsx" src/components/shop/ProductCardSuper.tsx
```

**Scripts de análisis usados** (fuera del repo, en el workspace de la tarea): `inv.py`, `graph2.py`, `checks2.py`, `final_checks.py`, `routes2.py`, `deadloc.py`.

---

## 12. Declaración de cumplimiento

- **No** se modificó, borró ni movió ningún archivo de código, migración, asset o configuración.
- **No** se tocó `src/proxy.ts` ni `src/lib/sii/engine.ts` (solo lectura de su contenido para comentarios obsoletos).
- **No** se ejecutaron migraciones, `deploy`, `git add`, `git commit`, `git checkout` ni `git worktree`.
- **No** se ejecutaron gates (`tsc`/`jest`/`build`) por riesgo de interferir con el worker activo de `t_c409b21f`.
- Único artefacto escrito: este documento.
