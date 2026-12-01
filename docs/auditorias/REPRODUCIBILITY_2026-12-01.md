# Reproducibilidad desde clon limpio — 2026-12-01

**Tarjeta:** `t_961c8b9c` (Fase 2) · **Rama:** `infra/t_961c8b9c` (base `origin/main` = `9d6a273`)
**Autor:** perfil `infra` · **DB viva:** no tocada · **Deploy:** no ejecutado

---

## 1. Veredicto

Un clon limpio de esta rama **instala, compila, tipa, pasa los tests, construye y arranca en dev**
con evidencia ejecutada (tabla en §6). Al empezar, el código de `origin/main` ya pasaba
`tsc`/`lint`/`jest`/`build`; lo que faltaba no era código sino **lo que rodea al código**:

| # | Hueco medido al empezar | Estado |
|---|---|---|
| H-1 | `package.json` (árbol compartido) apuntaba a 3 scripts sin versionar, e `origin/main` ya apuntaba a otros 2 sin versionar (`sii:env:check`, `sii:dev:fixtures`) | **cerrado** (§4.1) |
| H-2 | `playwright.config.ts` estaba en `.gitignore` con `tests/e2e/*.spec.ts` versionados | **cerrado** (§4.1) |
| H-3 | 245 archivos sin trackear (93 entradas), de los cuales 160 eran docs | **decidido y versionado / ignorado con motivo** (§4.4, §5) |
| H-4 | `main` no podía reconstruir el esquema desde cero: no existía `000_baseline.sql` | **cerrado** (§4.2) — replay `000→052` verificado |
| H-5 | La migración 052 de dinero existía sólo en una rama local sin push | **integrada** (§4.3) |
| H-6 | Los labs de 041/043/044/047 y las fixtures DTE no estaban versionados | **cerrado** (§4.5, §4.6) |
| H-7 | Los labs necesitan `pg` y `embedded-postgres`, que **no** están en `package.json` | **documentado** (§7, P1-1) |

Sin aplicar nada en vivo: la DB de producción no se consultó ni se modificó en esta tarjeta.

---

## 2. Método

- Worktree propio en `…/workspaces/t_961c8b9c/repo` (ruta sin puntos, para que el crawler de Jest
  no devuelva 0 tests) creado desde `origin/main` (`9d6a273`), con `node_modules` copiado del repo
  compartido para los gates intermedios.
- Clon final independiente: `git clone --single-branch --branch infra/t_961c8b9c`, `dirty = 0`,
  con su propio `node_modules` instalado por `npm ci` real.
- El checkout compartido (`…/austral-market-next`, en `sii/t_280f75c0`, 195 archivos sucios) **no se
  movió**: sólo se leyeron archivos sin trackear para copiarlos a la rama.
- La DB viva no se tocó. La paridad DB↔repo se hereda de `t_d2e28993`/`t_3a6b2af7` y del snapshot
  OpenAPI ya versionado; no se re-probó contra producción.

**Trampa evitada:** el `main` local (`442bbbb`) está checkouteado en
`cache/scratch/fix-privacidad` y está **12 commits atrás** de `origin/main` (`9d6a273`). Todo el
trabajo se hizo contra `origin/main`, no contra `main`.

---

## 3. Punto de partida (medido, no heredado)

En un worktree limpio de `origin/main` **antes** de mis cambios:

| Gate | Resultado |
|---|---|
| `tsc --noEmit` | exit 0, 0 errores |
| `eslint .` | exit 0 (sólo el aviso de `.eslintignore` deprecado) |
| `jest --ci` | 50 suites / 405 tests, exit 0 |
| `next build` | exit 0, `✓ Compiled successfully in 29.3s` |
| Migraciones | 50 archivos (001–051, hueco 016 histórico), **sin `000`** |
| Labs versionados | `verify/{000?}` no, `verify/{050,051,idempotencia}` sí |

Conclusión: el rojo no estaba en el código; estaba en los artefactos que el código necesita para
ser *operable* y *auditable* desde un clone.

---

## 4. Qué se versionó (6 commits)

```
a97a383 chore(infra): versionar las fixtures DTE sin material de clave
4fff713 docs(infra): versionar la documentación que existía sólo sin trackear
13cb15a chore(infra): versionar los laboratorios de 041/043_048/044/047
3def5fe merge(infra): migracion 052 consolidada de dinero CLP (track A, t_d0f20700)
5d9b044 merge(infra): 000_baseline.sql + parches para que 000->051 apliquen desde cero
7cc76ae chore(infra): versionar los scripts que package.json referencia
```

Total: **109 archivos, +53.717 / −47**.

### 4.1 Scripts y configuración de dev

- `scripts/dev/dns-localhost.mjs` (preload de DNS para `<tienda>.localhost` en Windows),
  `scripts/check-contrast.mjs`, `scripts/sii-env-check.mjs`, `scripts/sii-dev-fixtures.mjs`.
- `.github/workflows/sii-env-check.yml` (workflow manual; sólo lee `secrets.*`).
- `playwright.config.ts` versionado y **quitado de `.gitignore`**: `test:e2e` y `tests/e2e/` ya
  estaban trackeados, el config no.
- `package.json`: `dev` incorpora `--import=./scripts/dev/dns-localhost.mjs`, y se agregan
  `dev:dns:check` y `design:check`. **No** se agregó `test:scripts` (ver P1-2).
- `docs/operacion/DEV_LOCALHOST_WINDOWS.md` (guía del preload).

Verificación: `node --check` de los 4 `.mjs`, `npm run dev:dns:check` → exit 0,
`npm run design:check` → ejecuta (exit 1 por hallazgo de diseño, ver P1-3).

### 4.2 `000_baseline.sql` (H-4)

Merge `--no-ff` de `origin/infra/t_7eb8ff02` (tarea cerrada `t_7eb8ff02`): `000_baseline.sql`
(903 líneas, 39 tablas / 428 columnas desde el OpenAPI), los 10 parches de idempotencia que
necesita el replay desde cero, el lab `supabase/verify/000/` y los bundles del SQL Editor.

**Replay ejecutado en esta rama (PostgreSQL 18.7 embebido, clon limpio):**

```
OK  000_baseline.sql … OK  052_dinero_clp_consolidada.sql     (52/52 sin un solo error)
PASS pasada 2: 001..051 re-aplican sin error
PASS delta de esquema entre pasadas = 0
16 PASS / 1 FAIL
```

El único FAIL **es el efecto esperado de la 052**, no un defecto: compara contra el snapshot vivo
y las 4 columnas DTE (`monto_total`, `mnt_neto`, `mnt_exe`, `mnt_iva`) son `integer` en vivo y
`numeric` tras la 052, que **no está aplicada** en producción. Queda declarado y es exactamente el
delta que la ventana de aplicación debe producir.

### 4.3 Migración 052 de dinero (H-5)

Merge `--no-ff` de `infra/t_d0f20700` (`8f656ed`, 9 archivos nuevos): `052_dinero_clp_consolidada.sql`
(15 CHECK + 4 `ALTER TYPE`), su rollback, el lab `verify/052/`, el runbook, la decisión de track y
`scripts/check-migration-numbering.mjs`. Es el **track A**, ratificado en `t_d0f20700` con lab
86/86 y QA independiente 288/288. **No se aplicó en vivo**: sigue necesitando autorización +
respaldo (`t_3880555f`).

### 4.4 Documentación (H-3)

Se versionaron 39 entradas (arquitectura/ADR, auditorías de esta fase, operación, planes,
propuestas, guías, integraciones, legal, certificación `.md`, anexos de futuro y R2, y el README del
archivo de diagnósticos). Barrido previo de secretos sobre los 160 archivos candidatos: claves
privadas, JWT, PAT de GitHub/Supabase, claves Google/AWS/Stripe/Transbank y asignaciones
`password/secret/token` → **0 hallazgos reales** (3 falsos positivos, todos texto de auditoría).

`docs/` pasa de 41 a **82** archivos versionados.

### 4.5 Labs de migraciones (H-6)

`supabase/verify/{041,043_048,044,047}` (bundle del SQL Editor de 043/048, matrices por rol, probes
en vivo). Se excluyeron los artefactos generados (`*.log`, `last_run_before.json`). Sin secretos:
las credenciales se leen de `process.env`, y el barrido de patrones no encontró valores embebidos.

### 4.6 Fixtures DTE

`fixtures/dte/schemas/*.xsd`, `README.md`, `tools/ValidateXsd.java` y los dos XML firmados.
**No** se versionan los `caf*.xml` (llevan llave privada RSA embebida, `<RSASK>` en PEM o
componentes `<M><E><D>`) ni `emisor-prueba.pfx`: material de clave, aunque sea sintético. Ambos
quedan en `.gitignore` con el motivo escrito y se regeneran con `npm run sii:dev:fixtures`.

---

## 5. Qué se decidió NO versionar (y por qué)

| Archivo / carpeta | Decisión | Motivo |
|---|---|---|
| `docs/certificacion/documentos-sii/` | `.gitignore` | Datos personales (RUT, domicilio, nombres). Su README prohíbe `git add` sin decisión del dueño |
| `docs/certificacion/evidencias/` (103 XML/JSON) | `.gitignore` | Tráfico real contra el SII con el RUT del emisor |
| `docs/certificacion/ejemplos/*.pdf` | `.gitignore` | Factura de ejemplo con datos |
| `docs/operacion/{CONTEXT_FOR_CLAUDE, INSTRUCCIONES_PARA_OPENCODE}.md`, `task.md` | se dejan ignorados | Instrucciones por-usuario de agentes: exclusión deliberada preexistente |
| `docs/archivo/**/eslint_output.*` | `.gitignore` | Volcados de herramienta (217 KB) |
| `fixtures/dte/caf*.xml`, `*.pfx` | `.gitignore` | Material de clave (ver §4.6) |
| `src/components/ui/*`, `supervisorPin.ts`, `nueva-contrasena/`, 5 tests, `calculo-impuestos.ts` | **no se tocan** | Trabajo en vuelo de otros perfiles; ver P1-4 |

---

## 6. Verificación en clon limpio (evidencia)

`git clone --single-branch --branch infra/t_961c8b9c` → **`git status` = 0 archivos**.

| Paso | Comando | Resultado |
|---|---|---|
| Install | `npm ci --no-audit --no-fund` | **exit 0** — 1.359 paquetes en 51 s |
| Typecheck | `tsc --noEmit` | **exit 0** — 0 errores |
| Lint | `npm run lint` | **exit 0** — 0 errores, 1 warning (`043_048/live_matrix.mjs:31`, import sin usar) |
| Tests | `jest --ci` | **50 suites / 405 tests OK** (10.0 s) |
| Build | `next build --webpack` | **exit 0** — `✓ Compiled successfully in 23.7s` |
| Dev | `PORT=3311 npm run dev` | **Ready in 587 ms**; `GET /` → **200**; `/login` → 307 (routing por tenant, esperado con `ROOT_ORIGIN` local) |
| Preflight CI | `node scripts/check-env.mjs --target local` con dummies de `.github/workflows/ci.yml` | **exit 0** |
| Numeración | `node scripts/check-migration-numbering.mjs` | **exit 0** — 52 migraciones, 0 duplicados, 0 fuera de orden, hueco 016 histórico |

Notas de la corrida:
- El preload de DNS **hace falta**: sin `scripts/dev/dns-localhost.mjs` el `--import` del script
  `dev` revienta con `ERR_MODULE_NOT_FOUND`. Ya está versionado.
- `next-pwa` reescribe `public/sw.js` y `public/workbox-*.js` en cada build: se revirtieron; el
  clon queda limpio.
- `npm run env:check` sin variables falla cerrado (correcto); con las dummies del CI pasa.

---

## 7. Hallazgos abiertos

### P1-1 · Los labs de migraciones no corren tras `npm ci`
Los 9 labs de `supabase/verify/` importan `embedded-postgres` (11 veces) y `pg` (1), que **no están
declarados** en `package.json`. Vinieron de instalaciones `--no-save` de tareas anteriores
(`pg@8.23.1`, `embedded-postgres@18.7.0-beta.19`). En un clon limpio: `ERR_MODULE_NOT_FOUND`.
**No los agregué como devDependency** a propósito: `embedded-postgres` arrastra binarios por
plataforma (~100 MB) en cada `npm ci`, incluido CI. Queda documentado en `supabase/verify/README.md`
con el comando exacto (`npm install --no-save pg embedded-postgres`).
Decisión del dueño: declararlos (reproducibilidad total) o dejar el paso manual.

### P1-2 · `npm run test:scripts` no se pudo versionar
Los 2 tests (`scripts/lib/__tests__/{env-schema,env-parity}.test.mjs`) están acoplados a la versión
nueva de `scripts/lib/env-schema.mjs`, que sigue **sin commitear** en el árbol compartido
(`t_9cc7971d`). Probado: con el `env-schema.mjs` de `main` fallan con
`TypeError: Cannot read properties of undefined (reading 'some')`. Se versiona junto con ese bloque,
no antes.

### P1-3 · `npm run design:check` falla hoy
`node scripts/check-contrast.mjs` → **exit 1: 24 pares bajo 4.5:1** en `src/app/globals.css`
(WCAG AA). El script funciona; el que falla es el diseño. Para Frontend.

### P1-4 · El árbol compartido tiene modificaciones que importan archivos sin trackear
Medido sobre las versiones **en disco** de archivos trackeados: `src/app/layout.tsx`,
`src/components/admin/SectionCard.tsx`, `src/components/pos/ManagerPinModal.tsx`,
`src/components/pos/PosSettingsModal.tsx`, `src/components/pos/WeightInputModal.tsx` y
`src/components/shop/NewsletterForm.tsx` importan `@/components/ui/*` y `./supervisorPin`, que
**no están versionados**. Si alguien commitea esas modificaciones sin el UI kit, el build se rompe.
Hoy `origin/main` está sano porque sus versiones no los importan (verificado: `tsc` 0 en el clon).
Es trabajo en vuelo de Frontend/Backend, no lo absorbí.

### P2 · Enlaces rotos en docs versionados (no bloquean código)
- Apuntan a rutas viejas (el archivo existe en otra carpeta): `docs/PAYMENTS-ARCHITECTURE.md` →
  `docs/arquitectura/PAYMENTS-ARCHITECTURE.md`; `docs/PLAN_MOTOR_DTE_DICIEMBRE_2026.md` →
  `docs/planes/…` (ambas desde `docs/README.md`).
- Apuntan a archivos que no existen en ninguna ref: `docs/COMO_CONTROLA_EL_SII.md`,
  `docs/DTE_CERT_APRENDIZAJES.md` (desde el plan DTE) y `docs/agentes.md`.
- Apuntan a archivos ignorados a propósito: `CONTEXT_FOR_CLAUDE.md`, `INSTRUCCIONES_PARA_OPENCODE.md`,
  `task.md` y `docs/auditorias/simulation-report.md`.

### P2 · Otros
- `components.json` declara `tailwind.css: src/index.css`, que no existe (ruta vieja de shadcn).
- 40 migraciones (000–040) sin rollback; 041–052 sí lo tienen (12 archivos).
- `main` local 12 commits atrás de `origin/main`: quien trabaje desde ese checkout parte de una base
  vieja. Lo arregla quien tenga el worktree `cache/scratch/fix-privacidad`.
- 1 warning de lint en `supabase/verify/043_048/live_matrix.mjs:31` (`randomUUID` sin usar), heredado
  del lab.

---

## 8. Migraciones: estado final de la cadena

| Rango | Estado en la rama |
|---|---|
| `000_baseline.sql` | versionado (§4.2); **no aplicado** en vivo (tarjeta `t_7b852f68`, bloqueada por autorización + respaldo) |
| `001`–`040` | en `origin/main`, sin cambios de contenido en esta tarjeta |
| `041`–`051` | ya estaban en `origin/main` (`9d6a273`); verificado blob a blob por `t_d2e28993`. Esta tarjeta agrega sus labs y rollbacks faltantes de tracking |
| `052_dinero_clp_consolidada` | integrada (§4.3); **no aplicada** en vivo (`t_3880555f`) |
| `053`/`054`/`055` (track B) | **fuera**: track descartado por decisión de `t_d0f20700`; viven en `origin/infra/t_3d7b93c0` |
| `056_get_next_folio_membership_guard` | **fuera**: vive en `sii/t_3bad983e` con worktree activo de otro perfil; el número 056 está libre |

Numeración: **52 archivos, 0 duplicados, 0 fuera de orden**, hueco 016 histórico (no se renumera).
Rollbacks: 12 (041–052). `db:migrate --apply` sigue **sin autorización**: esta tarjeta no aplica nada.

---

## 9. Cómo reproducir esta verificación

```bash
git clone --single-branch --branch infra/t_961c8b9c <repo> cleanclone   # ruta SIN punto
cd cleanclone
npm ci --no-audit --no-fund
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js .
node node_modules/jest/bin/jest.js --ci
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co \
NEXT_PUBLIC_SUPABASE_ANON_KEY=build-probe \
NEXT_PUBLIC_ROOT_ORIGIN=http://localhost:3000 \
  node node_modules/next/dist/bin/next build --webpack
# dev (necesita además SUPABASE_SERVICE_ROLE_KEY): PORT=3311 npm run dev
# labs: npm install --no-save pg embedded-postgres && node supabase/verify/000/run_local.mjs
```

Ojo: si el clon queda en un directorio que empieza con punto (`/.clean-clone`), **Jest encuentra 0
tests** aunque el repo esté bien. Fue el primer intento de esta tarjeta; se movió a `cleanclone`.

---

## 10. No verificado

- `npm ci` en una máquina sin caché de npm ni prebuilds (acá hubo caché; 51 s).
- Playwright E2E (`npm run test:e2e`): requiere navegadores instalados; no se corrió.
- Paridad real DB↔repo post-052: la DB viva no se consultó en esta tarjeta.
- `db:migrate --apply` / `db:migrate:status`: sin `psql`, sin CLI de Supabase y sin
  `SUPABASE_DB_URL`/`ACCESS_TOKEN` (limitación conocida del entorno); el repo tampoco define
  `db:migrate:status` en `package.json` (sólo `db:plan` y `db:migrate`).
- Comportamiento del login OAuth y del panel developer en runtime (fuera de alcance).
