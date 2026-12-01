# Informe final consolidado — limpieza y estado del proyecto

**Fecha de cierre:** 2026-12-01 08:30 (HSP, UTC−03)
**Tarjeta:** `t_04957561` · perfil `docs`
**Campaña documentada:** limpieza del 2026-12-01 (7 tarjetas base + 5 derivadas)
**Repositorio:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next`
**Base medida:** checkout compartido, rama `sii/t_280f75c0`, HEAD `1e82edb` · `main` en `442bbbb`
**Estado del entregable:** documento nuevo, **sin commit y sin deploy** (regla del dueño).
**Modo:** solo lectura sobre código, migraciones y configuración. Lo único que modifica esta tarjeta es este informe y dos líneas de `docs/README.md`.

> **Cómo leerlo.** §1 es el resumen para decidir. §2 dice en qué estado quedó el repositorio
> *de verdad* (y ahí está la advertencia más importante de todo el informe). §3–§4 explican qué se
> hizo con cada archivo. §5 lista lo que quedó abierto. §6 son los gates que corrí yo hoy. §7 el
> tablero. §8 cómo revertir. §9 qué haría a continuación.

---

## 1. Resumen ejecutivo

Se auditó y limpió el repositorio en cinco frentes —estructura, código muerto, hardcodes,
documentación y superficies públicas— con 12 tarjetas y evidencia por gate. El resultado técnico es
bueno: **`tsc`, `jest` y `next build` están en verde sobre un árbol con 195 cambios sin commitear**,
se retiraron **29 archivos muertos (≈4.100 líneas)** y la raíz pasó de **46 a 27 archivos sueltos**.

El resultado operativo es frágil: **casi nada está commiteado**. Las correcciones de presentabilidad
pública viven en ramas propias y **no están en el checkout compartido ni en `main`**. Un
`git add -A` distraído en este directorio mezclaría trabajo de ocho frentes distintos en un solo
commit imposible de revisar.

| Eje | Qué se hizo | Resultado |
|---|---|---|
| **Auditoría** | 3 informes: estructura (560 líneas), hardcodes (470), código muerto (301) | 35 hallazgos de hardcodes (2 críticos), 33 archivos inalcanzables / 4.390 LOC (el corte de estructura contó 32 / 4.362), 6 grupos de duplicados |
| **Orden** | 17 archivos movidos a `docs/` y `scripts/`, 2 locks de Word borrados | Raíz 46 → 27 archivos; 0 referencias funcionales rotas |
| **Código muerto** | 2 módulos backend + 26 frontend + 1 SII; 19 exports; 1 duplicado peligroso resuelto | 29 archivos, ≈4.100 líneas; inalcanzables 31 → 5 (los 5 son retenidos o fuera de alcance) |
| **Hardcodes** | C-01 (clave AES) cerrado; A-01…A-04 corregidos **en rama** | 1 de 2 críticos cerrado; 4 de 9 altos corregidos en `frontend/t_03445b90` |
| **Documentación** | README raíz reescrito, `.env.example` completado (35/35 variables), índice real de 93 documentos | 0 documentos sin indexar, 0 enlaces relativos rotos |
| **Superficies públicas** | Placeholders y datos falsos retirados de landing, `/contacto`, `/nosotros`, `/vender`, `/terminos` | 14 archivos, +347/−225 **en rama, no en el checkout** |

### 1.1 Semáforo

| Gate | Estado | Detalle |
|---|---|---|
| `tsc --noEmit` | 🟢 **verde** | exit 0, 0 errores, 18 s (hoy 08:20) |
| `jest` | 🟢 **verde** | 75/75 suites, 910/910 tests, 18 s (hoy 08:23) |
| `next build` | 🟢 **verde** | exit 0, 104 páginas estáticas, 55 s (hoy 08:24) |
| `npm run lint` | 🔴 **rojo engañoso** | 149 errores, **148 vienen de `.worktrees/` ajenos**; en `src/` hay **1 error real** |
| Reproducibilidad desde clone limpio | 🔴 **rojo** | 5 migraciones y varios tests/scripts siguen sin trackear (§5.1) |
| Deploy | ⚪ no ejecutado | fuera de alcance de la campaña |

### 1.2 Las cinco conclusiones

1. **El código está sano.** Los tres gates que importan para un release pasan sobre el árbol actual, con la deuda de muertos ya retirada.
2. **El riesgo no es el código, es el versionado.** `main` no tiene 28 de los commits del checkout (y el checkout no tiene 12 de `main`): las mejoras del día no están en ninguna rama integradora, y el checkout compartido arrastra 73 archivos modificados por ocho frentes.
3. **El gate de lint no sirve hoy.** `eslint.config.mjs` no excluye `.worktrees/` ni `coverage/`, así que `npm run lint` reporta 148 errores de copias de trabajo viejas. Como gate de release da un falso negativo que oculta el único error real (`DevelopmentBanner.tsx`).
4. **Quedan dos críticos de seguridad abiertos.** `C-02` (dos Gmail personales hardcodeados como autorización del panel developer) y `A-09` (PAT expuesto sin revocar, `D-005`). Ninguno se tocó: el primero exige decisión del dueño sobre el modelo de roles.
5. **La limpieza dejó deuda cero en lo que tocó, pero no se puede entregar sin un commit.** Todo lo que se movió/borró está sin stage; si alguien clona `main` hoy, no ve nada de este trabajo.

---

## 2. Estado real del repositorio (medido 08:19–08:26)

| Métrica | Valor | Nota |
|---|---:|---|
| Archivos versionados (`git ls-files`) | 2.445 | |
| Archivos `.ts`/`.tsx` en `src/` | 389 | |
| Documentos `.md` en `docs/` | 93 | índice en `docs/README.md`, 0 sin indexar |
| Migraciones en disco | 51 | 001→052, hueco `016` |
| Migraciones versionadas | 46 | 5 sin trackear: `041`, `045`, `046`, `047`, `052` (+2 modificadas: `043`, `050`) |
| Entradas sucias en el árbol | **195** | `35 D`, `73 M`, `87 ??` |
| `HEAD` | `1e82edb` | rama `sii/t_280f75c0` (el árbol cambió de rama sola durante la campaña) |
| `main` | `442bbbb` | 12 commits que el checkout no tiene; 28 commits del checkout que `main` no tiene |

### 2.1 Advertencia de aterrizaje (leer antes de probar cualquier cosa)

**Las correcciones de superficies públicas no están en este checkout.** El trabajador de `frontend`
las commiteó en `frontend/t_03445b90` (`be32eb5`), y ese commit **no está en `main` ni en `HEAD`**:

```bash
$ git branch --contains be32eb5
+ frontend/t_03445b90          # única rama

$ git branch --contains 3c5ab20   # fix de la animación GSAP de la landing
  frontend/t_6db0043f          # única rama
```

Verificado por grep en el árbol actual: los placeholders **siguen presentes** en el checkout
compartido (`wa.me/tu_numero` en `src/app/(shop)/vender/page.tsx:24,94`; `wa.me/569XXXXXXXX` en
`src/sections/PlatformLanding.tsx:384`; `contacto@supermercadosf.cl` en
`src/app/(shop)/contacto/page.tsx:96-97`). No es que la corrección haya fallado: es que **vive en
otra rama**. Cualquiera que abra el proyecto desde este directorio verá el estado sin corregir.

Lo mismo aplica al fix de animación de la landing: **según `t_03445b90`** (verificado en Chromium en
esa tarjeta, **no re-verificado acá**), en `HEAD` las tarjetas `.feature-card` y `.pricing-card`
quedan en `opacity: 0` porque el fade-in de GSAP nunca corre, y la landing se ve vacía entre el hero
y el CTA final. El fix está en `frontend/t_6db0043f` (`3c5ab20`).

### 2.2 Qué sí está aplicado en el checkout compartido

- Las **29 eliminaciones** de código muerto (sin stage, visibles como `D` en `git status`).
- Las **17 mudanzas** de archivos (visualizadas como `D` + `??`, porque no se usó `git mv`).
- El **cierre de C-01**: `.env.example:237` → `change-me-32-char-aes-key-123456`; `.github/workflows/ci.yml:46` → `ci-stub-sii-key-0000000000000000`; denylist en `src/lib/env.ts:624` y `scripts/lib/env-schema.mjs:398`; tests en `src/__tests__/unit/env.test.ts:100`.
- La **documentación** completa (§3.5) y el **contrato de entorno** (`NEXT_PUBLIC_ALLOW_INDEX`, `AI_ENABLED`, `SII_HTTP_TIMEOUT_MS` en `ENV_SPEC`).

---

## 3. Qué se hizo, eje por eje

### 3.1 Auditoría integral — `t_bf575fa1` (perfil `arquitecto`)

Informe: [`../auditorias/PROJECT_AUDIT_2026-12-01.md`](PROJECT_AUDIT_2026-12-01.md) (560 líneas).

Método: `git ls-files` contra disco (2.445 vs 2.812 archivos), grafo de imports propio sobre 524
archivos TS/JS, BFS de alcanzabilidad desde los entry points de Next, SHA-256 para duplicados
exactos. Declarado read-only: no ejecutó gates.

Lo que encontró y sigue vigente:

- **P0-1/P0-2/P0-3 — reproducibilidad rota.** 7 imports de código versionado resuelven a 9 archivos sin versionar; 6 scripts de `package.json` (incluido `dev`) apuntan a archivos que no están en git; el paso *Script tests* de CI depende de tests sin versionar. **Un clone limpio no arranca ni pasa CI.**
- **P1-1** — 129 documentos sin versionar y sin ignorar, incluido el ADR vivo `docs/arquitectura/DECISIONES.md`.
- **P1-3** — `public/data` = 181 MB / 1.743 archivos versionados.
- **P1-4** — huecos de numeración en migraciones; **P1-5** — `playwright.config.ts` ignorado pero `test:e2e` expuesto.

### 3.2 Orden y reorganización — `t_88ed5c97` (perfil `docs`)

Informe: [`../operacion/REORGANIZACION_2026-12-01.md`](../operacion/REORGANIZACION_2026-12-01.md) (286 líneas).

- **17 archivos movidos** con `sha256sum` verificado 17/17 idéntico antes y después.
- **2 archivos eliminados**: locks huérfanos de Word (`~$rtificado_cesion.docx`, `~$scripcion_actividad_yahpos.docx`, 162 B cada uno), untracked y sin contenido.
- Raíz: **46 → 27 archivos**.
- `.vercelignore` actualizado para las 3 rutas nuevas de `scripts/`; `docs/README.md` y `README.md` con las rutas nuevas.
- **No ejecutó `tsc` ni tests** (declarado): no tocó código y el checkout era compartido.

### 3.3 Código muerto y duplicados — `t_52ddecee` + derivadas

Informes: [`DEAD_CODE_2026-12-01.md`](DEAD_CODE_2026-12-01.md) (301 líneas) y las tarjetas
`t_bb7043d1`, `t_280f75c0`.

Scanner propio sobre la **TypeScript Compiler API** (no hay `knip`/`ts-prune` y no se agregaron
dependencias), con BFS de alcanzabilidad transitiva: un archivo que sólo importa a otro muerto
también es muerto. Eso destapó cadenas completas (`Categories → CategoriesClient → TrustStrip +
config/ecommerce`).

| Alcance | Aplicado | Evidencia |
|---|---|---|
| Backend (`src/lib/**`) | 2 módulos borrados (`payments/config.ts`, `totp-actions.ts`), 6 depurados, 19 exports muertos | +11/−159 líneas, neto −148 |
| Duplicado peligroso | `encrypt`/`decrypt` en `lib/crypto.ts` (AES-GCM, `SII_ENCRYPTION_KEY`) vs `lib/security.ts` (AES-CBC, `SECURITY_SALT`, 0 usos) | `encrypt` borrado; `decrypt` privado; `verifyMasterTOTP` intacto |
| Frontend (`t_bb7043d1`) | **26 archivos** (14 `sections/`, 9 `components/`, `SiiCertificationPanel` + `actions/sii`, `config/ecommerce.ts`) | −3.713 líneas, 0 imports colgantes |
| SII (`t_280f75c0`) | `emisor-config.ts` (241 LOC, 0 importadores) + 5 `normalizarRut` unificadas en `rut.ts` | Neto −117 en scope; 25 tests nuevos de casos borde |

Re-escaneo independiente tras la limpieza: **inalcanzables 31 archivos / 4.332 LOC → 5 archivos /
624 LOC**, y los 5 restantes son los 2 retenidos a propósito + 3 fuera de alcance.

### 3.4 Hardcodes, secretos y datos falsos — `t_fbab34c3` (perfil `qa`)

Informe: [`HARDCODES_2026-12-01.md`](HARDCODES_2026-12-01.md) (470 líneas). **35 hallazgos**: 2
críticos, 9 altos, 12 medios, 12 bajos, cada uno con `archivo:línea` verificado a mano y ancla de
texto para sobrevivir al drift del árbol.

Cerrado en esta campaña:

- **C-01 (crítico) — cerrado.** La clave AES de ejemplo pasaba la validación de producción; probado ejecutando `validateEnv`. Hoy hay denylist + dummy de CI + tests. Verificado en §2.2.
- **A-01/A-02/A-03/A-04 (altos) — corregidos en `frontend/t_03445b90`**, no en el checkout (§2.1). Módulo único `src/components/layout/supportContact.ts` que normaliza el WhatsApp, devuelve `null` ante placeholders y resuelve los CTA con `getContactLink()`. Sin número configurado, el CTA cae a `/contacto` (ruta real con correo real), no desaparece.

### 3.5 Presentabilidad documental — `t_0e4aa70f` (perfil `docs`)

Informe: [`../operacion/PRESENTABILIDAD_2026-12-01.md`](../operacion/PRESENTABILIDAD_2026-12-01.md) (92 líneas).

- **`README.md`**: 220 → 399 líneas. Requisitos (Node 24), **25/25 scripts**, gates de CI, estructura de carpetas, deploy de 5 pasos. Tabla de documentación que estaba rota, reparada.
- **`.env.example`**: 219 → 254 líneas. Se documentaron las 4 variables que el código leía y nadie había declarado (`NEXT_PUBLIC_ALLOW_INDEX`, `AI_ENABLED`, `SII_HTTP_TIMEOUT_MS`, `SKIP_ENV_VALIDATION`). Hoy: **35/35 variables del esquema presentes**.
- **`docs/README.md`**: 241 → 338 líneas, índice real de las 12 carpetas. Verificado por script: **0 documentos sin indexar**.
- **`docs/env.md`** y **`DEPLOY.md`**: corregido el ejemplo con el hex denylisteado, el bloque de CI desactualizado y el conteo de migraciones (decía 48/001→049; real 51/001→052).
- Verificación con el gate real (`check-env` production/local sobre `.env.example`), 0 enlaces relativos rotos, tablas markdown consistentes. **No se tocó `src/`.**

### 3.6 Presentabilidad pública — `t_03445b90` (perfil `frontend`)

Commit `be32eb5` en `frontend/t_03445b90`, base `1e82edb`, **14 archivos, +347/−225**, árbol limpio.
Gates del commit: `tsc` 0 errores en los 14 archivos, `eslint` 0 findings, `jest` 10/10, `next build`
exit 0 (`BUILD_ID xTBpPUsn60wMQqfPc1TOa`), verificado en Chromium real sobre 6 rutas.

Retirado: `wa.me/tu_numero`, `wa.me/569XXXXXXXX`, `56912345678`, los teléfonos `+56 2 2345 6789` /
`+56 9 1234 5678`, los correos `@supermercadosf.cl`, dos direcciones ficticias, "más de 500
comercios", "legalmente válida" → "en proceso de certificación con el SII", "Soporte 24/7", el
equipo y las cifras inventadas de `/nosotros`, 6 "Saber más" a `/login`, anclas muertas `#pos`/
`#contact` y enlaces a rutas inexistentes. El formulario de `/contacto` dejó de simular "mensaje
enviado": abre `mailto:` al buzón legal (no se inventó un endpoint que no existe).

### 3.7 Contrato de entorno — `t_2bedfe58` (perfil `backend`, en curso al cierre)

Derivada del eje documental. `NEXT_PUBLIC_ALLOW_INDEX` ausente hacía que **todo el sitio se sirviera
con `noindex,follow`** y el deploy pasara verde: el sitio quedaba invisible para Google. Hoy está en
`ENV_SPEC` y en el gate como *optional* con aviso en producción; `AI_ENABLED` y
`SII_HTTP_TIMEOUT_MS` también, con formato validado y tests de paridad.

**Estado:** tarjeta `running` al momento de este informe; los cambios están en el árbol y `tsc` +
`jest` + `build` los cubren (verde). No verificado: el commit.

---

## 4. Inventario de archivos movidos, eliminados y aislados

### 4.1 Movidos (17) — sin cambios de contenido, hash idéntico

| Grupo | Archivos | Destino | Motivo |
|---|---:|---|---|
| Antecedentes SII | 6 | `docs/certificacion/documentos-sii/` y `ejemplos/` | Documentos societarios que estaban sueltos en la raíz. **Contienen RUT, nombres y domicilio: siguen sin trackear** |
| Diagnósticos históricos | 8 | `docs/archivo/diagnosticos-2026-04-26_2026-05-04/` | Volcados de lint/build/products de abril–mayo. Se agregó un `README.md` con procedencia y fecha |
| Scripts one-off | 3 | `scripts/` | `test-supabase.mjs`, `test_order.mjs`, `supabase_setup.sql`. Ninguno tenía imports relativos ni referencias en `package.json` |

### 4.2 Eliminados (31)

**2 locks de Word** (162 B, untracked, sin contenido): `~$rtificado_cesion.docx`, `~$scripcion_actividad_yahpos.docx`.

**29 archivos de código muerto**, todos con 0 importadores vivos verificados por scanner **y** grep
repo-wide antes de borrar:

| Grupo | Cantidad | LOC | Detalle |
|---|---:|---:|---|
| `src/sections/` | 14 | 1.864 | 6 wrappers y sus 6 client components, todos inalcanzables |
| `src/components/` | 9 | 1.410 | `admin/sii` (2), `layout/TrustStrip`, `pos/PosHeader`, `shop` (5) |
| `src/app/developer/` | 2 | 348 | `SiiCertificationPanel.tsx` + `actions/sii.ts` (el panel era el único importador) |
| `src/config/ecommerce.ts` | 1 | 91 | Sólo lo importaba `CategoriesClient` (muerto) |
| `src/lib/` | 3 | 299 | `payments/config.ts`, `totp-actions.ts`, `sii/emisor-config.ts` |

Total: **≈4.010 líneas** en archivos borrados, más **90 líneas** de exports muertos depurados en 6
módulos backend. Se removieron dos directorios que quedaron vacíos (`src/components/admin/sii`,
`src/config`).

### 4.3 Aislados / retenidos a propósito

| Elemento | Por qué no se tocó |
|---|---|
| `src/components/shop/NewsletterForm.tsx` (99 LOC) | Tiene WIP no commiteado de otro worker y está definido como reemplazo de `ZonaNewsletter` en `src/components/ui/AUDIT.md` §5 |
| `src/components/shop/ProductCardSuper.tsx` (221 LOC) | `src/app/(shop)/page.tsx` mantiene una copia local (L616); consolidar exige decidir cuál es la fuente |
| `src/lib/redis.ts` (30 LOC) | **No está trackeado**: borrarlo destruiría trabajo local de otro worker |
| `convert-icons.js` | Usa `path.join(__dirname,'public','icons')`; moverlo a `scripts/` lo rompe (exige editar código) |
| `docs/certificacion/documentos-sii/` | Datos personales. Aislado del índice de git a propósito hasta que el dueño decida |
| `public/data` (181 MB) | Fuera de alcance; decisión de producto/infra |
| `.worktrees/` | Copias de trabajo de otros agentes. Ignoradas sólo en `.git/info/exclude` (local), **no** en `.gitignore` ni en ESLint (§6.2) |

### 4.4 No tocado en absoluto (por regla o por zona roja)

`src/proxy.ts`, `src/lib/sii/engine.ts`, `supabase/migrations/**`, `supabase/rollbacks/**`,
`.github/workflows/**`, `package.json`, `.env.local`, `AGENTS.md`, `BITACORA.md`,
`TASK_HANDOFF.md`, `REGISTRO_BUGS.md`, `reportes/**`, `YAHPOS Kanban.md`.
`REGISTRO_BUGS.md` aparece como `M` en `git status` por trabajo de otra tarjeta, **no de esta campaña**.

---

## 5. Hallazgos pendientes (no resueltos) con prioridad

### 5.1 P0 — bloquean release o exponen datos

| ID | Hallazgo | Dónde | Impacto | Tarjeta |
|---|---|---|---|---|
| **P0-1** | 7 imports de código versionado resuelven a 9 archivos sin versionar | ver §11 de `PROJECT_AUDIT_2026-12-01.md` | Un clone limpio no compila | `t_7eb8ff02` (running) |
| **P0-2** | 6 scripts de `package.json` (incluido `dev`) apuntan a archivos sin versionar | `package.json` | `npm run dev` falla en clone limpio | `t_7eb8ff02` |
| **P0-3** | El paso *Script tests* de CI depende de tests sin versionar | `.github/workflows/ci.yml` | CI rojo en clone limpio | `t_7eb8ff02` |
| **P0-4** | 5 migraciones sin trackear (`041`, `045`, `046`, `047`, `052`) y 2 modificadas (`043`, `050`) | `supabase/migrations/` | El esquema del repo no reproduce la base viva | `t_7eb8ff02`, `t_d2e28993` |
| **C-02** | `DEVELOPER_EMAILS`: dos Gmail personales versionados y usados como **autorización** del panel developer (`proxy.ts:263`, `post-login.ts:87`, `developer/actions/stores.ts:99`, `authStore.ts:99`) | `src/lib/constants.ts:1-5` | PII en cada bundle + control de acceso inmutable por diseño | sin tarjeta — requiere decisión del dueño |
| **A-09** | PAT expuesto sin revocar (`D-005` sigue vigente) | `docs/operacion/REGISTRO_BUGS.md:142` | Acceso a repositorios | `t_d802b140` (blocked) |
| **ALLOW_INDEX** | Sin `NEXT_PUBLIC_ALLOW_INDEX=true`, el sitio se sirve `noindex,follow` y **ningún buscador lo indexa**. El build lo advierte pero no falla | `src/app/layout.tsx:33` | Lanzamiento invisible para Google | contrato resuelto en `t_2bedfe58`; **falta definir la variable en Vercel el día del deploy** |

### 5.2 P1 — integridad, dinero y visibilidad

| ID | Hallazgo | Estado |
|---|---|---|
| **P1-1** | 129 documentos sin versionar y sin ignorar, incluido el ADR vivo `docs/arquitectura/DECISIONES.md` | Abierto. Hoy `docs/legal/`, `docs/certificacion/`, `docs/operacion/futuro/`, `docs/propuestas/` y las 3 auditorías siguen fuera de git |
| **P1-3** | `public/data` = 181 MB / 1.743 archivos versionados | Abierto; encarece clone y object store |
| **VENDER_BLOQUEADO** | `proxy.ts:94` clasifica `/vender` como ruta POS y la redirige a `/` en el dominio raíz: la landing de ventas está publicada pero **es inalcanzable** | Abierto; zona roja (infra) |
| **GSAP_LANDING** | La animación de entrada deja `.feature-card`/`.pricing-card` en `opacity: 0`: la landing se ve vacía entre hero y CTA final | Fix listo en `frontend/t_6db0043f` (`3c5ab20`), **no mergeado** |
| **C-03 / precios** | Precios de planes hardcodeados en `src/sections/PlatformLanding.tsx:166,173,180`; `lib/subscriptions.ts` lee `price` y no `price_clp` | Abierto por decisión del dueño (`P-1`/`P-9`). Cablearlo hoy rompe la lectura |
| **MOCK_SHOP_HOME** | `src/app/(shop)/page.tsx` conserva `MOCK_PRODUCTS` con `placehold.co`, "1.234 vendidos" y `sales: ${1000 - idx*120} vendidos` | Abierto: hotspot con WIP ajeno y requiere decisión de estado vacío |
| **EDITOR_TOGGLE_PUBLICO** | `EditorToggle` se monta en `AppProviders` sin validar sesión ni rol: un visitante anónimo ve "Modo Editor" en `/contacto` y `/vender` | Abierto; tocar auth/roles requiere al dueño |
| **A-05…A-08** | Precios, clientes falsos con RUT fabricados, marca "AustralMarket" en el recibo impreso y multi-tenant, script con password fija | Abiertos (A-06/A-07 son de producto; A-08 quedó mitigado al moverse `test_order.mjs`) |

### 5.3 P2 — deuda de mantenibilidad

- **M-01**: IVA 19 duplicado en 19 módulos, 3 calculan dinero con el literal (`customer-display:323`, `DocumentTabs:115`, `ManualEmissionTabs:90` — este último archivo ya no existe).
- **M-03**: 23 `console.log` en 14 archivos de producción sin `removeConsole`.
- **M-04**: `npm run dev` usa sintaxis Windows-only (`set VAR=`) — no corre en macOS/Linux/CI.
- **M-12**: CDNs de competidores allowlisteados en `next.config.ts:61-68`.
- **186 exports sin importador** (mayoría tipos) y **71 dentro de `src/lib/sii/**`**: inventariados, no ejecutados; el detalle está en el comentario 192 de la tarjeta `t_280f75c0`.
- **M-02/B-08**: `SUBSCRIPTION_TIERS` ya se borró (módulo muerto), pero la decisión de tiers sigue en la tabla de BD.
- **Duplicados de documentación**: dos registros ADR compitiendo (`docs/arquitectura/DECISIONES.md` y `docs/guias/DECISIONES_ARQUITECTURA.md`), sin resolver.

---

## 6. Gates ejecutados (hoy, sobre el árbol actual)

Todos corridos por esta tarjeta entre las 08:20 y las 08:26 sobre `1e82edb` + 195 cambios sin
commitear. Comandos y salidas reales; no hay resultados inferidos.

| Gate | Comando | Resultado | Duración |
|---|---|---|---:|
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | **exit 0**, 0 errores | 18 s |
| Tests | `npm run test:ci` (`jest --ci --forceExit`) | **exit 0**, 75/75 suites, 910/910 tests | 18 s |
| Build | `npm run build` (`next build --webpack`) | **exit 0**, Next 16.4.6, compilado en 19,2 s, TS en 4,9 s, **104 páginas estáticas**, `BUILD_ID DsSwalJ-FNKI5iN6Vko08` | 55 s |
| Lint global | `npm run lint` (`eslint`) | **exit 1**, 381 problemas (149 errores, 232 warnings) | 54 s |
| Lint real de `src/` | `npx eslint src` | **exit 1**, 1 error, 0 warnings | ~20 s |

### 6.1 Los tres gates que importan están verdes

`tsc`, `jest` y `build` pasan **con** las 29 eliminaciones, las 5 migraciones nuevas y el WIP de
otros ocho frentes encima. Eso es evidencia fuerte de que la limpieza no rompió nada: el build
genera 104 páginas y el árbol de rutas incluye `/vender`, `/nueva-contrasena`, `/contacto`, `/pos` y
las 71 rutas de API.

> Ojo con el build: imprimió `[env] NEXT_PUBLIC_ALLOW_INDEX: sin esta variable el sitio se sirve con
> noindex,follow`. **El build actual está compilado sin indexación.** Es un aviso, no un fallo.

### 6.2 El lint está rojo por una razón que no es el código

Desglose de los 149 errores:

| Origen | Errores | Detalle |
|---|---:|---|
| `.worktrees/**` | **148** | Copias de trabajo viejas (`t_927335f3`, `t_dbe0d591`): `no-explicit-any` (82), `no-require-imports` (66) |
| `src/components/layout/DevelopmentBanner.tsx:15` | **1** | `react-hooks/set-state-in-effect`: `setVisible(false)` sincrónico dentro de un `useEffect` |

Causa raíz: `eslint.config.mjs` define `globalIgnores([...])` con `.next`, `.obsidian`, `out`,
`build`, `scripts/**`, `scratch/**`, `tests/**`, `.gemini/**`, pero **no** `.worktrees/**` ni
`coverage/**`. Además `.worktrees/` sólo está ignorado en `.git/info/exclude` (local, no
versionado), y el `.eslintignore` legacy ya no se usa con flat config. Resultado: `npm run lint`
recorre 5 copias de trabajo ajenas y **oculta** el único error real.

**Arreglo (1 línea, tarjeta de infra):** agregar `".worktrees/**"` y `"coverage/**"` a
`globalIgnores`. Hasta entonces, el gate útil es `npx eslint src`.

### 6.3 Gates por tarjeta (lo que reportó cada una)

| Tarjeta | tsc | eslint | jest | build |
|---|---|---|---|---|
| `t_52ddecee` (muerto backend) | exit 0 | 0 findings | 73/73 · 867 | no ejecutado (árbol compartido) |
| `t_bb7043d1` (muerto frontend) | exit 0 ×3 | 0 findings en su scope | 73/73 · 867 | no ejecutado (`.next/dev/lock` ajeno) |
| `t_280f75c0` (SII) | exit 0 | 0 findings | 74/74 · 892 | exit 0 |
| `t_03445b90` (presentabilidad) | 0 en 14 archivos | 0 findings | 10/10 | exit 0 (`xTBpPUsn60wMQqfPc1TOa`) |
| `t_0e4aa70f` (docs) | no aplica | no aplica | no aplicado | no aplicado (sin cambios de código) |
| **`t_04957561` (este informe)** | **exit 0** | **1 error real en `src/`** | **75/75 · 910** | **exit 0** |

### 6.4 No verificado (declarado)

- **Render en GitHub** del README y de los índices: sin preview.
- **Emisión real de DTE en ambiente RE**: bloqueada en el SII (`106 Usuario sin permiso de envío`), no por estos cambios.
- **Ejecución real de los scripts movidos** (`scripts/test-supabase.mjs`, `scripts/test_order.mjs`): requieren `.env.local`, base viva y/o servidor en `localhost:3000`. Sólo se validó sintaxis con `node --check`.
- **`git fsck` / integridad de la ref corrupta**: reparada en `t_49b6a7d7`; no re-verificado en este informe.
- **Deploy y smoke**: no ejecutados, por alcance.

---

## 7. Estado del Kanban (`yahpos`, al 08:26)

| Estado | Tarjetas |
|---|---:|
| `done` | **145** |
| `blocked` | **31** |
| `todo` | **20** |
| `running` | **5** |
| **Total** | **201** |

**Hoy (2026-12-01):** 75 tarjetas creadas → **60 done**, 7 blocked, 5 todo, 3 running.
Por perfil: infra 13, default 13, backend 11, docs 10, frontend 5, qa 4, sii 3, arquitecto 1.

### 7.1 Las 31 bloqueadas, por motivo real

| Motivo | # | Tarjetas |
|---|---:|---|
| **Requieren base viva / autorización firmada** | 15 | `8dadb2ac`, `3880555f`, `0ec143d4`, `0ecebdd2`, `5b1ee56c`, `2f0116c2`, `d201473b`, `937df620`, `ffc3fd86`, `fce43491`, `f467548f`, `f90a6ff0`, `0dd1711e`, `d802b140`, `f868a4c0` |
| **SII/DTE (bloqueado por el SII o zona roja)** | 5 | `0ff92b19`, `1176d776`, `20fc86d7`, `4618c448`, `53cbb2b5` |
| **Acceso a consolas externas / decisión de terceros** | 3 | `679e13ff` (Google Cloud), `2088374a` (retirar 050-A), `c409b21f` (archivo legal) |
| **Rediseño de producto pendiente** | 3 | `927335f3` (POS), `b6fa8e5d` (Shop), `f182984e` (Admin) |
| **Deploy/CI sin credenciales** | 3 | `65baf4e4`, `7b1c28ba`, `b728a431` |
| **Gate estático** | 1 | `606f79a8` |
| **Docs que exigen consentimiento del dueño** | 1 | `1f79d703` (`AGENTS.md` §12) |

**Lectura:** 18 de las 31 no esperan trabajo técnico, esperan **una autorización o un acceso**. El
cuello de botella del proyecto hoy es operativo, no de código.

**En curso al cierre:** `2bedfe58` (contrato de entorno), `79640bbe` (página de nueva contraseña),
`7eb8ff02` (`000_baseline.sql`), `d2e28993` (consolidar 041–051 en main) y esta tarjeta.

---

## 8. Riesgos de haber tocado el repo y cómo revertir

### 8.1 Riesgos (ordenados por gravedad)

| # | Riesgo | Por qué importa | Mitigación |
|---|---|---|---|
| R1 | **Nadie commiteó nada.** 195 entradas sucias y las mejoras en ramas separadas | Un clone de `main` no tiene ninguna mejora del día; un `git add -A` mezcla 8 frentes en un commit irrevisable | Commit por eje con rutas explícitas (§8.2). Nunca `git add -A` en este directorio |
| R2 | **El checkout compartido cambió de rama solo** durante la campaña (`backend/t_c409b21f` → `sii/t_280f75c0`) | Cualquier `git restore` amplio revierte trabajo de otros agentes, no sólo el propio | Revertir **sólo por ruta explícita**, nunca `git checkout .` ni `git restore .` |
| R3 | **Migraciones sin trackear** (`041`, `045`, `046`, `047`, `052`) viven sólo en disco | Un `git clean -fd` las borra y se pierde el esquema | Commit inmediato (§8.2) o copia fuera del árbol |
| R4 | **Datos personales** en `docs/certificacion/documentos-sii/` (RUT, nombres, domicilio) | Subirlos a git los publica en el remoto | Siguen untracked e ignorados por decisión; no agregar sin autorización |
| R5 | **`public/sw.js` está modificado** (1 línea) desde las 02:22 | Cada `next build` lo regenera; se cuela en cualquier commit amplio | Excluirlo del staging o asumirlo conscientemente |
| R6 | **Raíz y rutas movidas**: 17 archivos cambiaron de lugar sin `git mv` | Se ven como `D` + `??`; un commit parcial deja el repo con archivos huérfanos | Usar `git add -A -- <rutas>` de ambos lados del movimiento |
| R7 | **`.worktrees/` no está en `.gitignore`** | Un `git add -A` versionaría 5 copias de trabajo completas | Nunca `git add -A`; agregar `.worktrees/` a `.gitignore` |
| R8 | **Build en caliente de otros workers** | Dos `next build` sobre el mismo `.next` se pisan | No hay daño permanente: `.next` es ignorado y regenerable |

### 8.2 Cómo revertir

**Base de datos y deploy: no hay nada que revertir.** La campaña no ejecutó SQL, migraciones ni
deploy. El rollback de datos es un no-op.

**Revertir una eliminación de código muerto** (todas están unstaged, así que se restauran desde HEAD):

```bash
# un archivo puntual
git restore -- src/lib/sii/emisor-config.ts
# o todo el bloque de código muerto
git restore -- src/sections src/config src/components/shop src/components/admin/sii \
               src/components/pos/PosHeader.tsx src/components/layout/TrustStrip.tsx \
               src/app/developer/SiiCertificationPanel.tsx src/app/developer/actions/sii.ts \
               src/lib/payments/config.ts src/lib/totp-actions.ts
```

**Revertir las mudanzas de archivos** (dos pasos: restaurar el original y borrar la copia nueva):

```bash
git restore -- eslint_output.json eslint_output.txt factura_prueba.pdf \
               supabase_setup.sql test-supabase.mjs
rm -f docs/archivo/diagnosticos-2026-04-26_2026-05-04/{eslint_output.json,eslint_output.txt}
rm -f docs/certificacion/ejemplos/factura_prueba.pdf
rm -f scripts/{supabase_setup.sql,test-supabase.mjs}
# los .docx/.pdf de documentos-sii eran untracked: si se borraron del destino, no se recuperan con git
```

**Revertir la reorganización documental** (todo untracked: **borrarlo destruye el trabajo**, no hay
copia en git):

```bash
# SÓLO si el dueño decide descartar la reorganización
rm -rf docs/archivo/diagnosticos-2026-04-26_2026-05-04 docs/certificacion
```

**Revertir las correcciones de presentabilidad pública:** están en un commit propio, no en el árbol:

```bash
git log --oneline frontend/t_03445b90 -3   # be32eb5
git revert be32eb5                          # si ya se mergeó a la rama integradora
```

**Revertir el cierre de C-01:** toca 4 archivos versionados del árbol; `git restore` los devuelve,
pero eso **reabre** el crítico (`SII_ENCRYPTION_KEY` de ejemplo vuelve a pasar el gate).

```bash
git restore -- .env.example .github/workflows/ci.yml src/lib/env.ts scripts/lib/env-schema.mjs \
               src/__tests__/unit/env.test.ts scripts/lib/__tests__/env-schema.test.mjs
```

**Revertir todo el árbol compartido:** posible pero **destructivo** (borra el WIP de otros 7
agentes). No lo hagas sin coordinar:

```bash
# lo que hace falta el día que se decida consolidar, en orden:
git add -A -- docs supabase/migrations src/lib src/sections src/components   # por eje, no todo junto
git commit -m "chore(cleanup): ..."
```

### 8.3 Lo que git no puede recuperar

- Los archivos **untracked** que se movieron: `docs/operacion/*` (12 informes), `docs/auditorias/*` (3 auditorías), `docs/certificacion/` completo, `docs/legal/`, `scripts/dev/`, `supabase/verify/**`.
- Los 2 locks de Word borrados: irrelevantes (162 B, sin contenido).
- Las copias de `.worktrees/` de los agentes: se pueden recrear con `git worktree add`.

---

## 9. Recomendaciones siguientes

### 9.1 Esta semana (desbloquean release)

1. **Commitear por eje, con rutas explícitas.** Orden sugerido: (a) `docs/**` completa, (b) las 5 migraciones + rollbacks, (c) el bloque de código muerto, (d) C-01 + contrato de entorno, (e) las correcciones de presentabilidad desde su rama. Sin `git add -A`.
2. **Arreglar el gate de lint** (1 línea): `.worktrees/**` y `coverage/**` en `globalIgnores` de `eslint.config.mjs`. Después, corregir el único error real (`DevelopmentBanner.tsx:15`). Tarjeta creada: **`t_7cba88c4`** (perfil `qa`).
3. **Mergear `frontend/t_03445b90` y `frontend/t_6db0043f`** a la rama integradora. Mientras no se mergeen, los placeholders siguen publicados y la landing sigue viéndose vacía.
4. **Definir `NEXT_PUBLIC_ALLOW_INDEX=true` en Vercel (Production/Build)** y confirmar con `curl -s https://<dominio> | grep robots`. Sin eso, el lanzamiento es invisible para buscadores.
5. **Decidir `C-02`**: tabla `platform_admins` en BD o `DEVELOPER_EMAILS` como variable server-only. Es el último crítico de seguridad abierto.

### 9.2 Próximas dos semanas (integridad)

6. **`t_7eb8ff02`**: `000_baseline.sql` versionado + versionar los 9 archivos que los imports y `package.json` necesitan. Criterio de éxito: `git clone` + `npm ci` + `npm run dev` + `npm test` en un directorio limpio.
7. **Versionar `docs/legal/` y `docs/arquitectura/DECISIONES.md`**: son fuente de verdad y hoy no están en git.
8. **Retirar `public/data` del índice** (181 MB) o moverlo a R2/LFS. Hay propuesta de bajo costo en [`../infra-propuesta.md`](../infra-propuesta.md).
9. **Cerrar el flip de precios** (`C-03`) cuando el dueño decida: requiere que `lib/subscriptions.ts` lea `price_clp` y que `PlatformLanding` deje de hardcodear.

### 9.3 Decisiones que necesitan al dueño (no las puede tomar un agente)

| # | Decisión | Bloquea |
|---|---|---|
| D-1 | Modelo de autorización de developers (`C-02`) | Seguridad de plataforma |
| D-2 | Aplicar 045/047/050/052 en la base viva (con respaldo y ventana) | 15 tarjetas de infra |
| D-3 | Precios de planes: fuente de verdad (`price` vs `price_clp`) | `C-03`, landing pública |
| D-4 | Estado vacío del catálogo: ¿demo explícito o vacío real? | `MOCK_SHOP_HOME` |
| D-5 | Rotar el PAT expuesto (`D-005`) | `A-09` |
| D-6 | Versionar o no los antecedentes SII con datos personales | `docs/certificacion/` |
| D-7 | `AGENTS.md` §12 (protocolo v2.0) | `t_1f79d703` |

---

## 10. Anexos

### A. Informes parciales (fuente de cada dato de este documento)

| Documento | Líneas | Qué aporta |
|---|---:|---|
| [`PROJECT_AUDIT_2026-12-01.md`](PROJECT_AUDIT_2026-12-01.md) | 560 | Estructura, duplicados, código muerto, archivos sueltos, P0/P1 |
| [`HARDCODES_2026-12-01.md`](HARDCODES_2026-12-01.md) | 470 | 35 hallazgos con severidad, evidencia ejecutada y parches propuestos |
| [`DEAD_CODE_2026-12-01.md`](DEAD_CODE_2026-12-01.md) | 301 | Método del scanner, limpieza aplicada, duplicados, handoffs |
| [`../operacion/REORGANIZACION_2026-12-01.md`](../operacion/REORGANIZACION_2026-12-01.md) | 286 | 17 movidos, 2 borrados, referencias y riesgos |
| [`../operacion/PRESENTABILIDAD_2026-12-01.md`](../operacion/PRESENTABILIDAD_2026-12-01.md) | 92 | README, `.env.example`, índice, `env.md`, `DEPLOY.md` |
| [`../operacion/INFORME_PARIDAD_DB_VS_REPO.md`](../operacion/INFORME_PARIDAD_DB_VS_REPO.md) | 728 | Paridad entre la base viva y el repo, migración por migración |
| `frontend/t_03445b90` @ `be32eb5` | — | Commit de presentabilidad pública (14 archivos) |
| `t_bb7043d1` / `t_280f75c0` | — | Manifiestos de borrado con `sha256` por archivo (adjuntos en el tablero) |

### B. Comandos reproducibles

```bash
# estado general
git rev-parse --abbrev-ref HEAD && git log --oneline -1
git status --porcelain | wc -l
git status --porcelain | cut -c1-2 | sort | uniq -c

# gates
npm run typecheck                      # exit 0
npm run test:ci                        # 75/75 suites, 910/910
npm run build                          # exit 0, 104 paginas
npm run lint                           # rojo: 148 errores de .worktrees
npx eslint src                         # 1 error real (DevelopmentBanner.tsx:15)

# por que el lint miente
grep -n "globalIgnores" -A 14 eslint.config.mjs
git check-ignore -v .worktrees/t_927335f3/package.json   # .git/info/exclude:7

# lo que NO esta en el checkout
git branch --contains be32eb5          # solo frontend/t_03445b90
git branch --contains 3c5ab20          # solo frontend/t_6db0043f
grep -rn "wa.me/tu_numero" src         # sigue presente en el checkout

# migraciones: disco vs git
ls supabase/migrations/*.sql | wc -l   # 51
git ls-files 'supabase/migrations/*.sql' | wc -l   # 46
```

### C. Límites de este informe

- Los conteos de árbol sucio son una **foto** de las 08:19–08:26; el checkout es compartido y cambia minuto a minuto.
- No ejecuté los E2E de Playwright (`test:e2e`): `playwright.config.ts` está ignorado y el entorno no es reproducible (P1-5).
- No leí `.env.local` ni verifiqué el estado de Vercel/Supabase en vivo: las afirmaciones sobre producción vienen de los informes parciales y están marcadas como tales.
- No actualicé `BITACORA.md`, `TASK_HANDOFF.md` ni `AGENTS.md`: requieren autorización del dueño (§9.3, D-7).
- No toqué `reportes/**` ni `REGISTRO_BUGS.md`.

### D. Cumplimiento de reglas

- **Sin commit, sin push, sin deploy.** Todo el trabajo de la campaña sigue en el árbol o en ramas propias.
- **Sin SQL ejecutado** sobre la base del proyecto; sin migraciones aplicadas.
- **Zonas rojas intactas**: `proxy.ts`, `lib/sii/engine.ts`, migraciones, `.github/workflows/**`, `package.json`, `.env.local`.
- **Archivos protegidos intactos**: `AGENTS.md`, `BITACORA.md`, `TASK_HANDOFF.md`, `REGISTRO_BUGS.md`, `reportes/**`, `YAHPOS Kanban.md`.
- **Un solo archivo modificado por esta tarjeta además de este informe**: `docs/README.md` (dos líneas: el atajo del orden de lectura y la fila en la tabla de `auditorias/`).
