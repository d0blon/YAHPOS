# Fase 3 — Integración de la limpieza a `main`

**Fecha:** 2026-12-01 15:28 (UTC-03)
**Perfil:** `arquitecto`
**Tarjeta:** `t_3e8c663a`
**Rama de integración:** `merge/cleanup-2026-12-01` (worktree limpio en `kanban/boards/yahpos/workspaces/t_3e8c663a/repo`)
**Base:** `4af12ff` = `infra/t_961c8b9c`, fast-forward de `origin/main` (`9d6a273`).

---

## 1. Resumen ejecutivo

`main` local quedó actualizado con **4 commits** sobre la base de Fase 2:

| # | Commit | Área | Origen real |
|---|---|---|---|
| 0 | `4af12ff` | Fase 2 (scripts, docs, fixtures, migraciones 000 + 052) | `infra/t_961c8b9c` (fast-forward de `origin/main`) |
| 1 | `e72edd0` | Placeholders y datos falsos en superficies públicas | `frontend/t_03445b90` @ `be32eb5` (cherry-pick `-x`) |
| 2 | `49d7d83` | Código muerto backend | WIP de `t_52ddecee` reconstruido |
| 3 | `ca1ecfa` | Archivos sueltos movidos a `docs/` y `scripts/` | WIP de `t_88ed5c97` reconstruido |
| 4 | commit de este informe | Documentación de la integración (`docs/auditorias/MERGE_CLEANUP_2026-12-01.md`) | esta tarjeta |

**Hallazgo principal:** de las 4 “ramas/commits a integrar” del enunciado, **sólo una existía como commit**
(`frontend/t_03445b90`). Las ramas `backend/t_52ddecee`, `docs/t_0e4aa70f` y `docs/t_88ed5c97`
**nunca fueron creadas**; sus tareas cerraron con `commit: none (working tree only, per owner rule)`.
La única copia de ese trabajo vive como WIP sin commitear en el checkout compartido (206 entradas
modificadas, mezcladas con otras tarjetas). Se rescató lo que era atribuible y seguro; lo que no,
se documenta abajo y se deriva en tarjetas.

No hubo deploy, ni migraciones en vivo, ni uso de credenciales. `main` **no se pusheó**: un push a
`main` dispara `.github/workflows/deploy.yml` (producción), lo que violaría la regla “No deploy”.

---

## 2. Estado de partida (verificado, no asumido)

```
main (local, worktree fix-privacidad)   442bbbb   ancestro de origin/main
origin/main                             9d6a273
infra/t_961c8b9c                        4af12ff   FF sobre origin/main (7 commits de Fase 2)
frontend/t_03445b90                     be32eb5   1 commit sobre 1e82edb (baseline Fase 0)
backend/t_52ddecee                      —         no existe ref
docs/t_0e4aa70f                         —         no existe ref
docs/t_88ed5c97                         —         no existe ref
```

Evidencia:

- `git for-each-ref` y `git log --all --grep` no devuelven ninguna ref ni commit de `t_52ddecee`,
  `t_0e4aa70f` ni `t_88ed5c97`.
- Los cierres de esas tarjetas declaran explícitamente `"commit": "none (working tree only, per owner rule)"`.
- El checkout compartido (`Desktop/E-commerce Project/austral-market-next`, rama `sii/t_280f75c0`
  @ `1e82edb`) tiene 206 entradas modificadas de varias tarjetas; **no se tocó**.

### 2.1 Por qué no se hizo `git merge frontend/t_03445b90`

La rama de placeholders está construida sobre `1e82edb`, una línea de historia **divergente** de
`origin/main` (merge-base `e986b65`): 29 commits no están en `origin/main`. Un merge real arrastra
esa línea completa (OAuth, consentimiento, legal, versiones alternativas de migraciones 042–051).
Predicción con `git merge-tree` sobre `main`:

```
CONFLICT (content): src/components/layout/Footer.tsx
CONFLICT (content): src/lib/api-utils.ts
CONFLICT (content): src/lib/env.ts
CONFLICT (add/add): supabase/migrations/050_cookie_consents.sql
```

Por eso se integró **sólo el commit** `be32eb5` con `cherry-pick -x` (un área, un commit), que es
lo que el enunciado pedía integrar (`@ be32eb5`). El merge de la rama completa queda como decisión
aparte del dueño (implicaría unificar dos líneas de historia y dos versiones de migraciones).

---

## 3. Conflictos resueltos

### 3.1 `Footer.tsx` (placeholders)

`main` traía los enlaces legales de la línea de consentimiento; la rama eliminaba tres rutas
inexistentes (`/ayuda`, `/envios`, `/devoluciones`, confirmado: no existen en `src/app/(shop)`).
Resolución: se mantienen las rutas reales de ambos lados:

```
/terminos · /privacidad · /politica-de-cookies
```

Se eliminaron los tres enlaces muertos y se conservó la página de cookies de `main`.

### 3.2 `contact-config.test.tsx` (cambio de contrato, **requiere ratificación**)

El test preexistente de `main` esperaba que, sin `NEXT_PUBLIC_SUPPORT_EMAIL`, el CTA de
`EcommerceUpgradePage` **no se renderizara**. El contrato nuevo de `t_03445b90` es explícito:
`getSupportEmail()` nunca queda vacío y cae al buzón publicado en `docs/legal`
(`contacto@yahpos.com`). El test se alineó al contrato nuevo (verifica el `mailto:` al buzón
documentado) en el mismo commit `e72edd0`, con nota en el mensaje.

**Efecto de producto:** el CTA “Activar Plan Archipiélago” ahora siempre está visible y apunta a
`contacto@yahpos.com` si no hay variable configurada. Es un cambio de comportamiento deliberado de
la rama, no un efecto colateral; si el dueño prefiere ocultarlo sin configuración, hay que revertir
ese punto en la rama y en el test.

### 3.3 `api-utils.ts` (código muerto)

El parche del WIP se basaba en la versión de `1e82edb` (que además traía `WithAuthOptions` y
`withAuth(options)`). `main` tiene `withAuth()` sin opciones. Resolución: se conserva la firma de
`main` y sólo se elimina `requireStoreAccess` (0 importadores verificados), que es el cambio de
código muerto que sí aplica.

### 3.4 Artefactos de build

`next build` regenera `public/sw.js` y `public/workbox-*.js` (PWA). Se revirtieron antes de cada
commit; no forman parte de los cambios integrados.

---

## 4. Gates ejecutados (reales, por commit)

Entorno: mismas variables dummy que `.github/workflows/ci.yml` (sin secretos).

| Estado | `tsc --noEmit` | `eslint` | `jest --ci` | `next build` |
|---|---|---|---|---|
| Base `4af12ff` | exit 0 | 0 errores, 1 warning preexistente¹ | 50 suites / 405 tests | exit 0 |
| `e72edd0` placeholders | exit 0 | 0 errores, 1 warning | 51 suites / 415 tests | exit 0 |
| `49d7d83` código muerto | exit 0 | 0 errores, 1 warning | 51 suites / 415 tests | exit 0 |
| `ca1ecfa` movimientos | exit 0 | 0 errores, 1 warning | 51 suites / 415 tests | exit 0 |

¹ `supabase/verify/043_048/live_matrix.mjs:31` — `randomUUID` sin usar (preexistente en Fase 2,
no se tocó).

---

## 5. Qué se integró exactamente

### 5.1 Placeholders (`e72edd0`, cherry-pick de `be32eb5`)

14 archivos: fuente única `supportContact.ts` (+ test de 10 casos), landing de plataforma, header,
footer, `/contacto`, `/nosotros`, `/vender`, `/terminos`, auth, `EcommerceUpgradePage`,
`ProductCard`. Retira `wa.me/tu_numero`, `569XXXXXXXX`, `56912345678`, correos de otro dominio,
dirección/horario inventados, cifras “29+/50+/10k+”, “más de 500 comercios” y “Soporte 24/7”.

### 5.2 Código muerto (`49d7d83`, WIP de `t_52ddecee`)

- Borrados: `src/lib/payments/config.ts`, `src/lib/totp-actions.ts`.
- `security.ts`: fuera `encrypt` (duplicado del de `lib/crypto.ts` con otra clave/algoritmo);
  `decrypt` pasa a privado.
- `color.ts`, `contrast.ts`, `utils.ts`, `api-utils.ts`: fuera exports sin importadores
  (`generateSurfaceShades`, `meetsAA/meetsAAA`, `getTextColorForBg`, `findAccessibleColors`,
  `formatDate`, `truncateText`, `calculateDiscount`, `getInitials`, `requireStoreAccess`).
- **Excluido `src/lib/constants.ts`:** el WIP mezcla este lote con el cambio de Fase 1/C-02
  (`DEVELOPER_EMAILS` desde `process.env`, `t_9cc7971d`). Integrarlo acá cambiaría la autorización
  de developers de main sin el gate ni la decisión de Fase 1.

Verificación previa a cada borrado: 0 importadores en `src/` y `tests/` (grep de símbolo y de ruta
de módulo). `next build` confirma que no hay imports dinámicos.

### 5.3 Movimientos (`ca1ecfa`, WIP de `t_88ed5c97`)

| Origen | Destino |
|---|---|
| `eslint_output.json`, `eslint_output.txt` | `docs/archivo/diagnosticos-2026-04-26_2026-05-04/` |
| `factura_prueba.pdf` | `docs/certificacion/ejemplos/` |
| `supabase_setup.sql` | `scripts/` |
| `test-supabase.mjs` | `scripts/` |
| `.vercelignore` | exclusiones pasan a `scripts/test_order.mjs`, `scripts/test-supabase.mjs`, `scripts/supabase_setup.sql` |

Contenido byte a byte idéntico antes/después. Los blobs de `origin/main` coinciden 5/5 con los
sha256 del informe de `t_88ed5c97` (la diferencia medida en el worktree para 3 archivos era
conversión CRLF de git en Windows).

**No versionable / no integrado en git:** los 8 diagnósticos ignorados (`lint_results*`,
`build_output.txt`, `file_list.txt`, `products_debug.json`), `test_order.mjs` (untracked) y los 5
antecedentes SII con PII (`docs/certificacion/documentos-sii/`) siguen fuera de git por decisión
del dueño. El movimiento físico de esos archivos sólo existe en el checkout compartido; no se puede
reproducir en un worktree limpio y no se forzó.

---

## 6. Qué NO se integró y por qué

### 6.1 Documentos: README, `.env.example`, `docs/README.md`, `docs/env.md` (`docs/t_0e4aa70f`)

- **No existe rama ni commit.** El trabajo está sólo como WIP en el checkout compartido.
- **Está entrelazado con otras tarjetas:** el mismo WIP incluye cambios de Fase 1
  (`t_2bedfe58`: contrato de `NEXT_PUBLIC_ALLOW_INDEX`, `AI_ENABLED`, `SII_HTTP_TIMEOUT_MS`;
  `t_9cc7971d`: `DEVELOPER_EMAILS`) que **no están en main**. Integrar los documentos haría que
  `main` documente variables y comportamientos que su código no tiene (login Google/OAuth directo,
  allowlist por entorno, aviso de `ALLOW_INDEX`).
- `docs/operacion/DEPLOY.md` arrastra ~169 líneas de WIP de otro worker (verificado por el propio
  cierre de la tarjeta); commitearlo importaría trabajo ajeno sin atribución.
- Decisión: **no forzar**. Se crea tarjeta de seguimiento para que `docs` rehaga README/env contra
  el `main` resultante y lo commitee con su propio gate.

Los **informes** de esas tarjetas (`PRESENTABILIDAD_2026-12-01.md`,
`REORGANIZACION_2026-12-01.md`, `DEAD_CODE_2026-12-01.md`, `PROJECT_CLEANUP_REPORT.md`,
`HARDCODES_2026-12-01.md`) **sí están en main** porque Fase 2 los versionó en `4fff713`.

### 6.2 `src/lib/constants.ts` (C-02)

Ver §5.2. Queda para la integración de Fase 1, que debe llevarse completa (constants + `env.ts` +
`scripts/lib/env-schema.mjs` + tests) en un solo commit verificado.

### 6.3 Migración 052 y laboratorios

Ya integrados por Fase 2 (`000_baseline` + `052`). No se aplicó nada en la DB viva: la tarjeta
prohíbe migraciones en vivo y no se ejecutó SQL.

---

## 7. Estado de `main` y push

- `main` local se actualiza por **fast-forward** desde `442bbbb` hasta la punta de la rama de
  integración (incluye este informe), en su worktree limpio (`cache/scratch/fix-privacidad`), sin
  tocar el checkout compartido de `Desktop`.
- **No se pushea:** `origin/main` no se movió. Un push a `main` dispara el workflow `Deploy`
  (producción, con aprobación) y la tarjeta prohíbe deploy. Comando listo para cuando el dueño lo
  autorice:

```bash
git push origin main        # sólo con autorización explícita: dispara Deploy a producción
```

---

## 8. Cómo verificar / revertir

```bash
# ver la integración
git log --oneline 4af12ff..main
git diff --stat 4af12ff..main

# gates (mismas variables dummy de ci.yml)
npm ci && npx tsc --noEmit && npx eslint && npx jest --ci && npm run build

# revertir todo (main local, sin push)
git reset --hard 4af12ff
```

Riesgos residuales:

1. El cherry-pick de placeholders cambia el comportamiento del CTA de upgrade (ver §3.2): ratificar
   o revertir.
2. El WIP de docs y de Fase 1 sigue **sin commit** en el checkout compartido; si ese árbol se
   limpia, se pierde. Las tarjetas de seguimiento son la única protección.
3. Los movimientos no versionados (artefactos ignorados/PII) no son reproducibles desde git.

---

## 9. Anexo — Evidencia de comandos

```text
$ git for-each-ref | grep -E '52ddecee|0e4aa70f|88ed5c97'   # sin resultados
$ git log --all --oneline --grep='52ddecee|0e4aa70f|88ed5c97'  # sin resultados
$ git merge-tree --write-tree --name-only main frontend/t_03445b90
  CONFLICT Footer.tsx / api-utils.ts / env.ts / 050_cookie_consents.sql (add/add)
$ git rev-list --count origin/main..frontend/t_03445b90   # 29
$ git rev-list --count frontend/t_03445b90..origin/main   # 17
$ git status --short (checkout compartido)                # 206 entradas
```

Worktree de integración: `kanban/boards/yahpos/workspaces/t_3e8c663a/repo`
(`node v24.14.1`, `npm 11.11.0`, `npm ci` → 1359 paquetes).
