# Informe final consolidado — limpieza, presentabilidad y verificación de cierre

**Fecha de cierre:** 2026-12-01 17:05 (HSP, UTC−03)
**Tarjeta:** `t_2ea590d3` · perfil `qa` · **Fase 7** (verificación final)
**Rama verificada:** `docs/t_9242edd7` @ `39bf438` — clon limpio, `git status` = 0 entradas
**Base:** `origin/main` @ `9d6a273`. La rama integradora está **31 commits adelante**, con
**161 archivos** (`107 A`, `47 M`, `2 D`, `5 R100`) y **+56.272 / −838** líneas.
**Modo:** verificación de solo lectura sobre el código. Sin deploy, sin SQL, sin credenciales,
sin escrituras en la base. Lo único que modifica esta tarjeta es este informe.

> **Cómo leerlo.** §1 da el veredicto. §2 dice exactamente qué se verificó y contra qué commit.
> §3–§5 son los gates, el smoke HTTP y la verificación visual en navegador (con la evidencia).
> §6–§7 cubren higiene (placeholders, secretos, imports, docs) y migraciones. §8 es lo que sigue
> abierto. §9 es la deuda de integración que impide decir "esto ya está en `main`". §10 los riesgos
> y cómo revertir. **§11 es el checklist GO/NO-GO** y §12 lo que quedó sin verificar.

---

## 1. Veredicto

**La rama integradora `docs/t_9242edd7` está técnicamente sana y es apta para mergear a `main`.**

Los cuatro gates pasan en un clone limpio (`npm ci` incluido), las 5 rutas públicas del alcance
responden 200 con el contenido correcto y no hay placeholders ni secretos en las superficies vivas
del alcance. Pero **no es apta para un lanzamiento público todavía**, por dos P0 de negocio
(domicilio legal sin completar en las políticas y `/vender` inalcanzable) y por un **defecto visual
nuevo detectado en esta fase**: en un navegador real, **11 de los 12 nodos animados con GSAP de la
landing quedan en `opacity: 0`**, incluidas las dos CTA del hero, 6 tarjetas de features y 3 de
precios. El fix existe, es un commit de 40 líneas, pero **vive en una rama local que no está
pusheada**.

### 1.1 Semáforo de gates (todos medidos hoy, en el clon limpio)

| Gate | Estado | Resultado real | Evidencia |
|---|---|---|---|
| `npm ci` | 🟢 | exit 0, **1.359 paquetes**, 51 s | `evidence/npm-ci.log` |
| `tsc --noEmit` | 🟢 | **exit 0**, 0 errores, 14 s (log de 0 líneas) | `evidence/tsc.log` |
| `npm run lint` | 🟢 | **exit 0**, 0 errores, **1 warning** (`live_matrix.mjs:31`), 25 s | `evidence/lint.log` |
| `npm test` (`jest --ci --forceExit`) | 🟢 | **exit 0**, **51/51 suites**, **415/415 tests**, 28,6 s | `evidence/jest.log` |
| `npm run build` | 🟢 | **exit 0**, Next 16.4.6, 30,2 s de compilación, **103 páginas estáticas**, 76 s | `evidence/build.log` |
| `npm run dev` | 🟢 | `✓ Ready in 1111ms`, `/` = **200** | §3.2 |
| `env:check --target local` | 🟢 | **exit 0** (35/35 variables del esquema) | `evidence/envcheck-local.log` |
| Smoke HTTP (5 rutas públicas) | 🟢 | **200** con contenido esperado | §4 |
| **Render visual de la landing** | 🔴 | **11/12 nodos GSAP en `opacity: 0`** (§5) | captura + DOM |
| Higiene (placeholders / secretos / imports) | 🟢 | 0 en superficies vivas; hallazgos acotados (§6) | `evidence/scan.json` |
| Reproducibilidad desde clone limpio | 🟢 | ver §3 | — |
| Deploy | ⚪ | **no ejecutado** (fuera de alcance) | — |

### 1.2 Las cuatro conclusiones

1. **El código no tiene regresiones.** 415/415 tests y `tsc`/`build` en verde sobre un clon limpio
   de 2.533 archivos versionados. La rama contiene las fases 1, 2, 3b, 4, 5 y 6 sin conflicto.
2. **`main` no tiene nada de esto todavía.** `origin/main` está 31 commits atrás y **no** contiene
   el banner, el `noindex`, ni las correcciones de presentabilidad. El "estado final presentable"
   es de la rama, no de `main`.
3. **Hay un P1 visual que ninguna fase anterior había visto** porque solo se había medido el HTML
   servido. En navegador real la landing de plataforma aparece **vacía** entre el hero y el CTA
   final: 11 nodos quedan en `opacity: 0` por el choque entre `transition-all` de Tailwind y GSAP.
4. **Quedan 9 ramas de trabajo sin mergear** (una de ellas con el fix visual, solo en local) y **dos
   pilas de migraciones de dinero incompatibles** (`052` consolidada vs `053/054/055`). Cualquier
   merge automático que no respete el orden puede duplicar DDL ya validado.

---

## 2. Qué se verificó y contra qué

| Dato | Valor |
|---|---|
| Repositorio | `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next` |
| Rama verificada | `docs/t_9242edd7` @ `39bf438` (contenido idéntico a `origin/docs/t_9242edd7`) |
| Clon usado | `workspaces/t_2ea590d3/repo` — `git clone --single-branch --branch docs/t_9242edd7` |
| Estado del clon | `git status --porcelain` = **0** al inicio y al cierre |
| Archivos versionados | **2.533** |
| Migraciones en la rama | **52** (`000`→`052`, hueco `016`) |
| Migraciones en `origin/main` | **50** (`001`→`051`, hueco `016`) |
| Node / npm | v24.14.1 / 11.11.0 (`.nvmrc` = 24) |
| Next | 16.4.6 (`next build --webpack`) |

**Nota operativa:** el `main` **local** del checkout compartido está en `4ed770a` y va **17 commits
por detrás** de `origin/main` (`9d6a273`). Quien haga `git checkout main` en ese directorio ve un
árbol viejo. No es un defecto del repo remoto, pero sí un riesgo de operación (§8, R-13).

---

## 3. Gates (evidencia ejecutada)

Todos corridos por esta tarjeta entre las **16:44 y las 17:00** sobre el clon limpio, sin
`.env.local` (solo los dummies públicos de `.github/workflows/ci.yml`, que no son secretos).

### 3.1 Tabla

| Gate | Comando | Exit | Duración | Salida clave |
|---|---|---:|---:|---|
| Instalación | `npm ci --no-audit --no-fund` | 0 | 51 s | `added 1359 packages` |
| Typecheck | `./node_modules/.bin/tsc --noEmit` | 0 | 14 s | 0 líneas (sin errores) |
| Lint | `npm run lint` (eslint plano) | 0 | 25 s | `✖ 1 problem (0 errors, 1 warning)` |
| Tests | `npm run test:ci` | 0 | 36 s | `Test Suites: 51 passed, 51 total` · `Tests: 415 passed, 415 total` · `Time: 28.564 s` |
| Build | `npm run build` | 0 | 76 s | `✓ Compiled successfully in 30.2s` · `✓ Generating static pages (103/103)` |

**Único warning de lint:** `supabase/verify/043_048/live_matrix.mjs:31` — `'randomUUID' is defined
but never used`. Está en un arnés de verificación de migraciones, no en código de producción. No se
tocó (el perfil `qa` no edita código de producción y el warning no rompe el gate).

**Efecto colateral esperado del build:** regenera `public/sw.js` y `public/workbox-*.js` (versionados).
Se restauraron con `git restore`; el árbol quedó en 0 entradas sucias.

### 3.2 Arranque del clone limpio

| Prueba | Resultado |
|---|---|
| `npm run build` + `next start` (producción, puerto 3311) | `/` = **200**, `noindex` presente, banner presente |
| `next dev --webpack` (puerto 3313) | `✓ Ready in 3.0s`; 6 rutas públicas 200 |
| **`npm run dev`** (script real de `package.json`, puerto 3314) | `✓ Ready in 1111ms`, `/` = **200**, puerto liberado al terminar |
| `node scripts/check-env.mjs --target local` | exit 0 |

Los 9 scripts de `package.json` que invocan `node <archivo>` apuntan a archivos **existentes**
(9/9 OK). No hay imports rotos: `tsc` en verde sobre un árbol 100% versionado es la prueba
(antes de la Fase 2 la rama tenía 7 imports resolviendo a 9 archivos sin versionar, P0-1).

**Hallazgo de operación (no de código):** en producción el arranque es **fail-closed** si falta una
variable obligatoria. Con el clon sin `.env.local`, `next start` responde **500** en toda ruta
dinámica hasta definir `UPSTASH_REDIS_REST_URL/TOKEN`, `BLUMI_SANDBOX_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
etc. Es el comportamiento diseñado (`instrumentation.ts` → `assertEnv`), no un bug; se documenta
porque un smoke mal armado puede confundirlo con una caída.

---

## 4. Smoke HTTP (build de producción, puerto 3311)

Host raíz = `ci-stub.yahpos.internal` (el `NEXT_PUBLIC_ROOT_ORIGIN` del build de CI).

| Ruta | Status | Resultado | Lectura |
|---|---:|---|---|
| `/` | **200** | `<meta name="robots" content="noindex, nofollow">` ✓ · banner "está en beta" ✓ | correcto |
| `/privacidad` | **200** | renderiza; contiene `[COMPLETAR]` | correcto, pero ver R-08 |
| `/politica-de-cookies` | **200** | botón de preferencias de cookies presente ✓ | correcto |
| `/terminos` | **200** | renderiza el stub | ver R-07 |
| `/contacto` | **200** | formulario/mailto presente ✓ | correcto |
| `/login` | **307** → `/` | bloqueado en dominio raíz por `src/proxy.ts:92-98` | **por diseño** |
| `/login?redirect=/developer` | **503** | limitador fail-closed con Redis configurado e inalcanzable | **por diseño** (ver abajo) |
| `/admin` | **307** → `/` | bloqueado en dominio raíz | **por diseño** |
| `/pos` | **307** → `/` | bloqueado en dominio raíz | **por diseño** |
| `/vender` | **307** → `/` | `isPosRoute` la captura | **R-01: P0 abierto** |
| `/api/health` | **503** | rate limit fail-closed (Redis dummy) | **por diseño** |
| `master.yahpos.cl` (`/pos`, `/login`) | **307** → raíz | resolución de tienda por RPC contra Supabase dummy → dominio no reconocido | **no verificado** sin base real |

**Por qué `/admin`, `/pos` y `/login` dan 307:** `proxy.ts` clasifica esas rutas como "de tienda" y
las redirige al landing cuando el host es el dominio raíz. No es una regresión: es la regla de
multi-tenancy. Para verlas en 200 hace falta un subdominio de tienda **con base real** (no disponible
en esta fase).

**Por qué 503 con Redis dummy:** en producción el limitador es fail-closed. Con
`UPSTASH_REDIS_REST_URL` apuntando a un host inexistente, `/login?redirect=/developer`, `/api/health`
y las rutas operativas devuelven 503 **antes** del auth. En modo desarrollo (limitador en memoria)
`/login?redirect=/developer` devuelve **200** con el formulario — verificado.

**Evidencia:** `evidence/smoke.json`, `evidence/smoke-dev.json`, `evidence/smoke-no-redis.json`.

---

## 5. Verificación visual en navegador (lo que el HTML no muestra)

Esta fase era la responsable de reemplazar el "render visual no verificado" que declaró la Fase 6.
Se abrió la landing en un navegador real (Chromium, viewport 764×429) contra `next dev` y `next start`.

### 5.1 Resultado: la landing se ve vacía en su tramo central

| Medición (DOM real, tras `scrollIntoView` + `scrollTo(bottom)`) | Valor |
|---|---|
| `.hero-cta-btn` ("Empezar Ahora", "Ver Planes") | **0 / 2 visibles** (`opacity: 0`) |
| `.feature-card` (6 tarjetas de features) | **0 / 6 visibles** (`opacity: 0`) |
| `.pricing-card` (3 planes) | **0 / 3 visibles** (`opacity: 0`) |
| Nodos GSAP totales | **11 / 12 en `opacity: 0`** |
| Texto visible en el DOM | 1.815 caracteres (la página mide 7.005 px de alto) |
| Errores o warnings en consola | **0** (falla en silencio) |

La captura de la sección de features muestra **solo fondo blanco**: ni tarjetas, ni iconos, ni
títulos. El hero y el bloque final sí se ven; el tramo central (features + precios) está en blanco.

### 5.2 Causa raíz (verificada en el código)

`src/sections/PlatformLanding.tsx:59` y `:72` animan con `gsap.from(..., { scrollTrigger: ... })`
nodos que llevan `transition-all duration-700` en su clase de Tailwind. GSAP escribe `opacity` y
`transform` inline en el estado inicial del `.from()`; la transición CSS del nodo compite con esa
escritura y el reveal **queda clavado en el estado inicial**. En el DOM se observa el estilo inline
`opacity: 0; transform: translate(0px, 50px)` (y `matrix(0.9…)` en los planes) que nunca avanza.

### 5.3 El fix existe, pero no está en ninguna rama publicada

| Dato | Valor |
|---|---|
| Commit | `3c5ab20` — `fix(sections): quitar transition-all de nodos GSAP en la landing de plataforma (t_6db0043f)` |
| Diff | `src/sections/PlatformLanding.tsx`, 40 líneas (23+/17−): `from` → `fromTo` solo con `opacity`, y `transition-all` → `transition-colors` en los CTA |
| Alcance del fix | cubre **exactamente** los 11 nodos afectados (CTA + features + pricing) |
| Dónde vive | rama **local** `frontend/t_6db0043f` — `refs/heads` únicamente, **no pusheada** a `origin` |
| En `main` / rama integradora | **no** |

**Riesgo:** si se pierde ese clon local, el fix se pierde. Es un commit de 40 líneas con causa raíz
demostrada y debería pushearse y mergearse antes de cualquier release.

---

## 6. Higiene: placeholders, secretos, imports y documentación

Método: script propio sobre los **2.533 archivos versionados** del clon (701 archivos de texto),
19 patrones de placeholder y 11 de secreto. Salida completa en `evidence/scan.json`.

### 6.1 Placeholders del alcance

| Patrón | En `src/` (código vivo) | Veredicto |
|---|---:|---|
| `569XXXXXXXX` | **0 en superficies** (8 hits, todos en comentarios, tests y mensajes de validación de `env.ts`) | ✅ |
| `tu_numero` | **0 en superficies** (3 hits, solo comentarios/tests de `supportContact`) | ✅ |
| `supermercadosf.cl` | **0** | ✅ |
| `[COMPLETAR]` | **4** en 2 páginas legales (`/privacidad`, `/politica-de-cookies`) | 🔴 **R-08** |
| `placehold.co` | 16 (9 en `(shop)/page.tsx`, 5 en `TrendRanking`, 1 en `HeroAddToCart`, 1 en CSP de `proxy.ts`) | 🟡 datos mock de la home de tienda, **R-04** |
| `56912345678` | 8 (3 en tests, 4 en comentarios/descripción de `env.ts`/`supportContact`, **1 en `EditorProvider.tsx:229`**) | 🟡 teléfono demo del editor |
| `@example.com` | 2 (tests) | ✅ |

Los placeholders que motivaron la campaña (`wa.me/tu_numero`, `wa.me/569XXXXXXXX`,
`contacto@supermercadosf.cl`) **ya no aparecen en ninguna superficie pública**. La verificación es
por contenido en el árbol, no por linaje de commits: el commit original (`be32eb5`) no es ancestro
de esta rama, el contenido se re-implementó en la Fase 5.

### 6.2 Secretos

**0 secretos reales.** Los 20 hits de patrón son:

| Tipo | Hits | Qué son |
|---|---:|---|
| `password: 'postgres'` | 17 | arneses `supabase/verify/**` con PostgreSQL efímero local (usuario/clave por defecto del motor embebido) |
| `-----BEGIN … PRIVATE KEY-----` | 3 | fixture de test (`sii-caf-ingest.test.ts`), marcador `[REDACTED PRIVATE KEY]` en `scripts/generar-dd-correcto.ts` y una cita en un informe |
| JWT / Stripe / AWS / GitHub / Slack / Bearer | **0** | — |
| `.env` / `.env.local` versionados | **0** | solo `.env.example` (plantilla, sin valores reales) |

### 6.3 Documentación

| Comprobación | Resultado |
|---|---|
| `.md` bajo `docs/` | **87** |
| Sin indexar en `docs/README.md` | **0** ✅ |
| Enlaces relativos rotos | **22 en 5 archivos** (P3): 16 en `docs/certificacion/INFORME_CERTIFICACION_2026-11-23.md` apuntan a `evidencias/` no versionadas a propósito; 1 `file:///` en un archivo histórico; 4 son rutas de sitio (`/privacidad`, `/terminos`) escritas como enlace markdown en `docs/legal/`; 1 en `docs/propuestas/` |
| `DEPLOY.md` vs realidad | dice **52 archivos, 000→052, falta 016** → coincide con el árbol ✅ |
| `env:check --target local` sobre `.env.example` | exit 0 (35/35) ✅ |

---

## 7. Migraciones

| Comprobación | Resultado |
|---|---|
| `origin/main` tiene 041→051 | ✅ **11 archivos** (`041`…`051`), incluidas `043`, `048`, `049`, `050`, `051` |
| Rama integradora | ✅ **52 archivos**, `000_baseline.sql` primero, `052_dinero_clp_consolidada.sql` último |
| Hueco de numeración | `016` no existe (015 → 017). Documentado como intencional en `DEPLOY.md:329` |
| Rollbacks | **12** (`041`→`052`), uno por migración de la pila nueva |
| `041`–`051` idénticas a `main` | **salvo `043`**: +9 líneas que retiran dos policies deny-all de `036` antes de las post-condiciones (sin eso, 043 no aplicaba por drift). Ver **R-16** |
| `000_baseline.sql` | presente (Fase 2, `t_7eb8ff02`) y es la primera de la secuencia |
| Baselines que referencian los arneses | **7/7 existen** (`041`, `047`, `050`, `051`, `052`, `idempotencia`, `APPLY_044`) — el `ENOENT` de `050/run_local.mjs:38` que reportó la Fase 0 **está resuelto** |

**No ejecutado en esta fase:** ninguna migración contra base real. La validez de `052` y del rollback
fue verificada en PostgreSQL 18.7 efímero por `t_0a5dfada` (288/288 checks) y la reproducibilidad
desde cero por `t_ed2d0813`; este informe las toma como antecedente, no las repite.

---

## 8. Hallazgos abiertos (con estado real al cierre)

### 8.1 Nuevos de esta fase

| ID | Sev | Hallazgo | Evidencia | Estado |
|---|---|---|---|---|
| **R-12** | **P1** | Landing de plataforma con **11/12 nodos GSAP en `opacity: 0`** (2 CTA del hero, 6 features, 3 planes): el tramo central se ve vacío | §5; DOM + captura; causa en `PlatformLanding.tsx:59,72` | **fix `3c5ab20` en rama local `frontend/t_6db0043f`, sin pushear** |
| **R-13** | **P1** | `main` **local** 17 commits por detrás de `origin/main` | `git rev-list --left-right --count main...origin/main` → `17 0` | abierto (operación) |
| **R-14** | **P1** | El fix del gate de lint (`t_7cba88c4`: `.worktrees/**` + `coverage/**` en `globalIgnores`) **no está commiteado en ninguna rama** | `git log --all -S'.worktrees/**' -- eslint.config.mjs` → 0 commits; el fix solo existe como WIP en el árbol compartido (`eslint.config.mjs:12,24`) | WIP sin versionar |
| **R-15** | **P1** | **Dos pilas de migraciones de dinero incompatibles**: `052_dinero_clp_consolidada` (rama integradora) y `053/054/055` (`infra/t_3d7b93c0`, la misma pila renumerada). Mergear ambas duplica el DDL | cabeceras de los archivos; §9 | decisión pendiente |
| **R-16** | **P2** | `043_rls_role_scoped_policies.sql` fue **modificada** (+9 líneas) respecto de `main`: es una migración ya publicada | `git diff origin/main origin/docs/t_9242edd7 -- …/043*` | aceptada con plan de re-aplicación (§10) |
| **R-17** | **P3** | 1 warning de lint en `supabase/verify/043_048/live_matrix.mjs:31` y 22 enlaces relativos rotos en `docs/` | §3.1, §6.3 | abierto, sin impacto de release |

### 8.2 Heredados (verificados o re-clasificados hoy)

| ID | Sev | Hallazgo | Estado al 17:05 |
|---|---|---|---|
| **R-01** | **P0** | `/vender` inalcanzable en el dominio raíz (307 → `/` por `src/proxy.ts:92`) | **reproducido hoy**: 307 con `Host` raíz. Sin cambios |
| **R-08** | **P0** | Domicilio legal `[COMPLETAR ANTES DE PUBLICAR]` en `/privacidad` y `/politica-de-cookies` | **reproducido en el HTML servido** (4 ocurrencias). Bloquea publicación |
| **R-02** | P1 | Envío gratis desde $30.000 en carrito vs $3.500/$5.500 siempre en checkout | no re-verificado en código en esta fase |
| **R-03** | P1 | Claims logísticos sin respaldo en la home de tienda | no re-verificado |
| **R-04** | P1 | "Top ventas" y descuentos generados en el render | confirmado indirecto: `placehold.co` + `sales: '1.234 vendidos'` en `(shop)/page.tsx` |
| **R-05** | P1 | `/upgrade` lee `price` legado (Austral $0) | no re-verificado |
| **R-06** | P1 | Rutas legales bloqueadas para tenant tier `austral` | no re-verificado (requiere base real) |
| **R-07** | P1 | `/terminos` es un stub sin razón social, RUT ni condiciones | **200 confirmado**, sigue siendo stub de 90 líneas |
| **R-11** | P2 | Divergencia de migraciones `main` vs rama | **precisada**: `main` 50 (`001→051`), rama 52 (`000→052`); se cierra al mergear |

**Cerrados desde la Fase 0** (re-verificados en el árbol): 7 imports a archivos sin versionar (P0-1),
6 scripts de `package.json` apuntando a archivos inexistentes (P0-2), tests de CI sin versionar
(P0-3), `500 comercios` / `legalmente válida` fuera del código, y el `ENOENT` del arnés de `050`.

---

## 9. Deuda de integración (por qué "está listo" ≠ "está en `main`")

### 9.1 Ramas de trabajo remotas que **no** están en la rama integradora

Se probó un merge real de cada una dentro de un clon descartable (`mergeprobe`), con
`git merge --no-commit --no-ff` y `git merge --abort` después. Resultado:

| Rama | Merge textual | Diff contra la rama integradora |
|---|---|---|
| `frontend/t_3220a53e` (roleLabel en sidebar/dropdown) | ✅ limpio | 5 archivos, +310/−27 |
| `frontend/t_406ac70d` (24 pares AA en `design:check`) | ✅ limpio | 1 archivo, +69/−1 |
| `frontend/t_b73681a7` (supervisorPin + UI kit) | ✅ limpio | 30 archivos, +2.113/−502 (**toca migraciones históricas**, ver abajo) |
| `infra/t_3d7b93c0` (pila de dinero 053/054/055) | ✅ limpio | 23 archivos, +4.082/−2 (**duplica la pila de `052`**, R-15) |
| `infra/t_3e781c35` | ✅ limpio | 7 archivos, +1.120/−11 |
| `sii/t_3bad983e` (`get_next_folio` guard 056) | ✅ limpio | 7 archivos, +926 |
| `infra/t_49b6a7d7` | ❌ **9 conflictos** | 153 archivos, +21.847/−1.339 |
| `infra/t_b728a431` | ❌ **5 conflictos** | 113 archivos, +12.931/−1.175 |
| `sii/t_8754d3f9` | ❌ **9 conflictos** | 148 archivos, +21.740/−1.335 |

Ninguna de las 9 está mergeada. Las tres conflictivas chocan en `docs/README.md`, `docs/env.md`,
`docs/operacion/DEPLOY.md` y `BITACORA.md` — documentación que la rama integradora reescribió.

### 9.2 Semántica, no solo texto

- **`t_3d7b93c0` + `052`**: git no marca conflicto porque son archivos distintos, pero **es la misma
  migración**. La cabecera de `053` lo dice textualmente: *"era `050_dinero_clp_escala.sql`… `052` lo
  reclama `052_dinero_clp_consolidada.sql` (la variante consolidada de esta misma pila). Mapeo:
  050→053, 051→054, 052→055"*. Mergear ambas aplica el mismo contrato dos veces.
- **`t_b73681a7`**: modifica `006/012/014/015/020/026/033/034/038/043` (migraciones ya publicadas)
  además de `000_baseline.sql` y `052`. Un merge a ciegas **cambia migraciones que la base viva ya
  ejecutó**; si alguna se reaplica, el resultado no es el mismo esquema.
- **`frontend/t_6db0043f`** (fix visual R-12): ni siquiera está en el remoto.

**Lectura:** el trabajo del día está repartido en ≥9 ramas y el orden de merge no es arbitrario.
Primero la integradora, después las de presentación (`t_3220a53e`, `t_406ac70d`, `t_6db0043f`), y
**una sola** de las dos pilas de dinero, con decisión explícita del dueño.

---

## 10. Riesgos y reversión

| # | Riesgo | Mitigación |
|---|---|---|
| R1 | Merge de `052` **y** `053/054/055` duplica el DDL de dinero | Elegir una pila antes de mergear `t_3d7b93c0`; la consolidada (`052`) ya está validada en laboratorio |
| R2 | Merge de `t_b73681a7` reescribe migraciones publicadas | Revisar las 10 migraciones modificadas antes de mergear; si ya se aplicaron en vivo, exigir migración nueva en vez de editar la vieja |
| R3 | El fix del lint (R-14) solo vive como WIP en el árbol compartido | Commitear `eslint.config.mjs` (2 líneas) en una rama propia antes de limpiar ese directorio |
| R4 | El fix visual (R-12) solo vive en una rama local | `git push origin frontend/t_6db0043f` + merge a la integradora |
| R5 | `main` local desactualizado (R-13) | `git fetch && git checkout main && git reset --hard origin/main` (solo si no hay WIP propio en ese árbol) |
| R6 | El árbol compartido tiene **206 entradas sucias** (35 D, 78 M, 93 ??): un `git add -A` mezcla 8 frentes | Commit por rutas explícitas; nunca `git add -A` en ese directorio |
| R7 | `npm run build` regenera `public/sw.js` y `public/workbox-*.js` | `git restore public/sw.js public/workbox-*.js` tras cada build (hecho en este clon) |

**Reversión de esta fase:** esta tarjeta **no modificó código ni datos**. El único artefacto es este
informe (y la rama `qa/t_2ea590d3` que lo contiene). Revertir = `git revert <commit del informe>`.
No hubo SQL, no hubo deploy, no hubo credenciales.

---

## 11. Checklist GO / NO-GO

### 11.1 GO — condiciones cumplidas (verificadas hoy)

- [x] **G1.** Clone limpio instala: `npm ci` exit 0 (1.359 paquetes).
- [x] **G2.** `tsc --noEmit` exit 0, 0 errores.
- [x] **G3.** `npm run lint` exit 0, 0 errores (1 warning en arnés de verificación).
- [x] **G4.** `jest` 51/51 suites, 415/415 tests, exit 0.
- [x] **G5.** `next build` exit 0, 103 páginas.
- [x] **G6.** `npm run dev` arranca en el clone limpio (`Ready in 1111ms`) y `/` responde 200.
- [x] **G7.** `/`, `/privacidad`, `/politica-de-cookies`, `/terminos`, `/contacto` = 200 con el
      contenido esperado.
- [x] **G8.** `noindex, nofollow` presente en el HTML servido; banner "en beta" presente.
- [x] **G9.** 0 placeholders de WhatsApp/correo en superficies públicas; 0 secretos reales.
- [x] **G10.** 0 imports rotos (tsc sobre árbol 100% versionado) y 9/9 scripts de `package.json`
      apuntan a archivos existentes.
- [x] **G11.** `origin/main` tiene las migraciones **041–051**; la rama tiene **000–052** con 12
      rollbacks y los 7 baselines de los arneses.
- [x] **G12.** Índice documental completo: 87 `.md`, 0 sin indexar.

**→ GO para mergear `docs/t_9242edd7` a `main`** (con el orden de §9 y las decisiones de §9.2).

### 11.2 NO-GO — bloquean un lanzamiento público

- [ ] **N1 (P0, R-08).** Domicilio legal `[COMPLETAR ANTES DE PUBLICAR]` en `/privacidad` y
      `/politica-de-cookies`. **Requiere dato del dueño.**
- [ ] **N2 (P0, R-01).** `/vender` devuelve 307 en el dominio raíz: la página de ventas no es
      alcanzable. Requiere decisión (publicarla o retirarla) + cambio en `src/proxy.ts` (zona roja).
- [ ] **N3 (P1, R-12).** La landing de plataforma se ve vacía en el tramo features/precios y sin CTA
      visibles. Fix listo (`3c5ab20`), **sin pushear ni mergear**.
- [ ] **N4 (P1, R-07).** `/terminos` sigue siendo un stub sin razón social, RUT ni condiciones de
      venta, y el checkout no exige aceptación.
- [ ] **N5 (P1, R-02/R-03/R-04).** Claims comerciales y logísticos sin respaldo en la home de tienda
      (envío gratis contradictorio, "24 hrs", "top ventas" sintético).
- [ ] **N6 (P1, R-05).** `/upgrade` muestra $0 para el plan Austral (lee `price` legado).
- [ ] **N7 (proceso).** Decidir **una** pila de migraciones de dinero (R-15) y versionar el fix del
      lint (R-14).

**→ NO-GO para deploy público o campaña de lanzamiento.** N1–N6 son de negocio/decisión; N3 y N7 son
mecánicos y se cierran en una sesión de merge.

### 11.3 Orden de merge sugerido

1. `docs/t_9242edd7` → `main` (la integradora; ya verificada).
2. `frontend/t_6db0043f` (fix visual) + push de la rama.
3. `frontend/t_3220a53e`, `frontend/t_406ac70d` (merges limpios).
4. `eslint.config.mjs` del WIP compartido (R-14).
5. Una sola pila de dinero (decisión del dueño) y luego `sii/t_3bad983e`.
6. Al final, las tres ramas conflictivas (`t_49b6a7d7`, `t_b728a431`, `t_8754d3f9`) con merge manual
   de documentación.

---

## 12. Límites de esta verificación (no verificado)

- **Nada contra Supabase real.** Todas las corridas usan los dummies públicos de `ci.yml`. No se
  probó `master.yahpos.cl` con base viva: el proxy redirige al raíz porque la RPC
  `get_store_by_domain` no resuelve contra un proyecto inexistente. **`master.yahpos.cl`: no verificado.**
- **`/admin`, `/pos`, `/login` en 200**: no verificado en subdominio de tienda (requiere base real).
  En dominio raíz su 307 es por diseño.
- **E2E de Playwright**: no ejecutados (`test:e2e`); el entorno no es reproducible sin servidor y
  datos. El smoke se hizo con `next start` + cliente HTTP y con un navegador real para la landing.
- **Render visual**: verificado en Chromium vía automatización, viewport 764×429, en `next dev`
  (el build de producción no se pudo servir en `localhost` porque `NEXT_PUBLIC_ROOT_ORIGIN` se
  inlinea en el build; el HTML de producción sí se verificó por HTTP en §4). No es una matriz de
  dispositivos.
- **Deploy, Vercel, DNS, correo**: fuera de alcance por regla de la tarjeta.
- **`BITACORA.md` / `TASK_HANDOFF.md`**: **no actualizados** — el perfil `qa` los tiene prohibidos y
  la tarjeta no autoriza excepción. Quedan para el perfil que corresponda.
- **Migraciones en vivo**: no ejecutadas. La evidencia de laboratorio de `052` es de `t_0a5dfada`.

---

## 13. Cómo reproducir esta verificación

```bash
# 1. clon limpio de la rama verificada
git clone --single-branch --branch docs/t_9242edd7 \
  "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next" repo
cd repo && git log --oneline -1        # 39bf438
npm ci                                  # exit 0, 1359 paquetes

# 2. gates
./node_modules/.bin/tsc --noEmit        # exit 0
npm run lint                            # exit 0 (1 warning)
npm run test:ci                         # 51/51 suites, 415/415 tests
npm run build                           # exit 0, 103 páginas (con los dummies de ci.yml)
git restore public/sw.js public/workbox-*.js

# 3. arranque
npm run dev                             # ✓ Ready in ~1 s, / = 200

# 4. migraciones
git ls-tree --name-only origin/main supabase/migrations/ | grep -cE '/(04[1-9]|05[01])_'   # 11
ls supabase/migrations/*.sql | wc -l    # 52

# 5. higiene (scripts de esta tarjeta)
node scan.mjs repo evidence/scan.json   # 0 secretos reales, placeholders acotados
node docs-check.mjs repo                # 87 .md, 0 sin indexar
```

Los scripts (`scan.mjs`, `docs-check.mjs`, `smoke.mjs`, `smoke3.mjs`, `devboot.mjs`) y los logs
crudos quedaron en el workspace de la tarjeta `t_2ea590d3`.

---

## 14. Anexo: qué cambió respecto del informe del 08:30

El informe anterior describía un árbol **sin commitear** (206 entradas sucias) y decía que las
mejoras "no están en ninguna rama integradora". Ese diagnóstico ya no aplica:

| Entonces (08:30) | Ahora (17:05) |
|---|---|
| `main` en `442bbbb`, 28 commits del checkout ausentes | `origin/main` en `9d6a273` con 041–051 consolidadas; rama integradora **31 commits adelante** |
| Correcciones de presentabilidad solo en `frontend/t_03445b90` | Contenido presente en la rama integradora (verificado por grep: 0 placeholders públicos) |
| `jest` 75/75 · 910 tests | **51/51 · 415** (el árbol quedó más chico tras el borrado de código muerto y la poda de tests) |
| `lint` rojo (149 errores, 148 de `.worktrees/`) | **Verde en clon limpio**; el fix del árbol compartido sigue sin commitear (R-14) |
| `next build` 104 páginas | **103 páginas** (una ruta menos tras la poda) |
| Placeholders `wa.me/tu_numero` **presentes** en el checkout | **0 en superficies vivas** |
| "Reproducibilidad desde clone limpio: 🔴" | **🟢** (`npm ci` + gates + `npm run dev`) |

Los informes parciales siguen siendo la fuente de detalle de cada eje: `PROJECT_AUDIT_2026-12-01.md`,
`HARDCODES_2026-12-01.md`, `DEAD_CODE_2026-12-01.md`, `MERGE_CLEANUP_2026-12-01.md`,
`RECONCILIACION_DOCS_2026-12-01.md`, `REPRODUCIBILITY_2026-12-01.md`, `PRESENTABILITY_2026-12-01.md`
y `SECURITY_FIXES_2026-12-01.md`.
