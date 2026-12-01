# Backlog Consolidado y Priorización de Sprint — YAHPOS!

**Autor:** perfil `arquitecto` — tarjeta kanban `t_33735507` ("Arquitecto: consolidar backlog y priorizar sprint")
**Fecha:** 2026-11-23 19:20 −0300 (mediciones: 19:18–19:26)
**Repo:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next`
**Checkout:** rama `backend/t_4cf2070e` @ `c32d1c2`; `main` @ `87aa8f9` (7 commits adelante de `origin/main`, **sin push**)
**Documento anterior:** [`SPRINT_PLAN_2026-11-23.md`](SPRINT_PLAN_2026-11-23.md) (02:35) — este documento lo **reemplaza como fuente de prioridad**, no como historial.

> Reglas respetadas: `AGENTS.md` §0 (correctitud y seguridad antes que velocidad), §4 (zonas rojas), instructivo del dueño
> **sin commit ni push**. Este documento es sólo arquitectura: no modifica código de producción, `BITACORA.md` ni `REGISTRO_BUGS.md`.

---

## 1. Resumen ejecutivo

Siete hallazgos que cambian el plan de la mañana:

1. **El tablero miente por crash, no por bloqueo.** De 21 tarjetas `blocked`, **14 lo están por caída del worker**
   (`managed worker lost` / `Kanban owner refused` / `No reply`), no por un bloqueo real. La columna "Bloqueado" del
   tablero hoy es 67 % falsos positivos.
2. **Hay una fuente de prioridad nueva y mejor que el tablero:** `docs/operacion/multitenancy-analysis.md` v1.1
   (versionado en `main`, `87aa8f9`) con **7 P0, 20 P1 y 15 P2**. De los 7 P0 vigentes, sólo **2** tienen tarjeta de
   remediación (`P0-1` → `t_d802b140`, `P0-3` → `t_f91f8a8b`) y una tercera sólo tiene auditoría (`P0-6`).
3. **El código está sano, los gates no.** `npx tsc --noEmit` = **0 errores**; `jest` = **503/510 tests verdes**,
   4 suites rojas; el árbol de trabajo **no es commiteable en bloque** (35 modificados + 2 staged + 54 sin rastrear).
4. **El checkout está 2 commits atrás de `main`.** Todo lo que se mida o se commitee desde acá pierde
   `f0af69e` y `87aa8f9`. Es la causa raíz de varios "archivos que aparecen y desaparecen".
5. **El trabajo de RLS/auth intra-tenant se perdió.** `t_4823c059` anunció `043`/`044`; ninguna existe en
   `supabase/migrations/` (máximo = `042`). Lo único aplicado es `withAuth({ roles })` en **2 de 31** rutas con `withAuth`.
6. **`D-006` cambió de naturaleza:** el `.pfx` sí está cargado y el CAF 39 es real. El E2E contra maullín se
   **ejecutó** (5 boletas `STATUS 0`); lo que falta es **habilitación del RUT en el SII (error 106)** y CAF de 33/41/52/56/61.
   Eso es gestión del dueño, no una tarea de agente.
   *Provenance:* la reclasificación `BLOQUEADO_EXTERNO` está **sólo en el árbol de trabajo** de
   `docs/operacion/REGISTRO_BUGS.md` (9+/6−, sin commit); `main` (`87aa8f9`) todavía muestra la versión antigua
   ("PFX no cargado y CAF 39 agotada"). Quien lea `main` va a leer el dato equivocado.
7. **El riesgo #1 real no es un bug: es el modo de trabajo.** 6 tarjetas nuevas de auditoría arrancaron a las 19:14
   sobre el mismo árbol, con 3 ramas y trabajo sin commitear. Sin una pausa de consolidación, cada nueva tarjeta
   aumenta el drift en lugar de reducirlo.

**Recomendación:** Sprint S1 = *consolidar antes de construir* (commit por área, rama al día) + cerrar los P0 de
aislamiento que **no** requieren al dueño + dejar el gate de release único. Nada nuevo de implementación se despacha
hasta que el árbol esté commiteado (ver §7 y ADR-002 en `docs/arquitectura/DECISIONES.md`).

---

## 2. Estado medido (no declarativo)

| Punto | Dato real | Cómo se midió |
|---|---|---|
| `tsc --noEmit` | **0 errores** | `npx tsc --noEmit` → exit 0, 19:18:55 |
| `jest --ci` | **55 suites: 4 rojas / 51 verdes · 510 tests: 7 rojos / 503 verdes** | `npx jest --ci --silent`, 19:19–19:21 |
| Suites rojas | `src/app/api/__tests__/typed-routes.test.ts`, `src/app/api/subscriptions/__tests__/route.test.ts`, `src/lib/sii/__tests__/certificacion_firma_timbre.test.ts`, `src/lib/sii/__tests__/certificacion_xml.test.ts` | salida de jest |
| `next build` | **exit 0** (12.2 s de compilación, 101 páginas) — ver §2.1 | `npm run build`, 19:19–19:21 |
| Migraciones | 42 archivos (`001`…`042`); **041 y 042 no aplicadas en vivo**; `043`/`044` **no existen** | `ls supabase/migrations`, §2.10 del análisis |
| CI | 3 workflows (`.github/workflows/{ci,deploy,sii-env-check}.yml`); lint **no bloqueante** (`continue-on-error: true`, `ci.yml:114`); **Node inconsistente**: `ci` = `.nvmrc` (24), `deploy` = 22, `sii-env-check` = 24 | grep de workflows |
| Árbol git | 35 ` M`, 2 `M `, 54 `??`; **no commiteable en bloque** | `git status --short` 19:16 |
| Checkout vs `main` | `git rev-list --left-right --count main...HEAD` → `2 1` (faltan `f0af69e`, `87aa8f9`; sobra `c32d1c2`) | git |
| Tarjetas | 68 totales: **26 done, 21 blocked (14 por crash), 14 todo, 7 running** | `kanban.db` (lectura) |
| P0 multi-tenant | 7 vigentes (P0-7 descartado en vivo) | `docs/operacion/multitenancy-analysis.md` §4.4 |

### 2.1 `next build`

**`npm run build` → exit 0** (19:19–19:21, Next.js 16.4.6 webpack). `✓ Compiled successfully in 12.2s`,
`Finished TypeScript in 14.0s`, 101 páginas estáticas generadas, sin warnings de compilación.
Único aviso: `[env] UPSTASH_REDIS_REST_TOKEN: tiene un valor de ejemplo/placeholder` en `.env.local` — no es un
defecto de código, es un placeholder local que **fallaría en stage/prod** (lo valida `src/lib/env.ts`).

Nota metodológica: el build corrió sobre el árbol **sucio** y mientras las 6 auditorías de las 19:14 trabajaban;
el resultado es válido para este instante (19:21) y debe re-medirse en `t_5c1aa730` sobre el árbol commiteado.

---

## 3. Triage del tablero (68 tarjetas)

Regla aplicada: una tarjeta `blocked` **por crash** no es una tarjeta bloqueada; es una tarjeta **sin cerrar** cuyo
trabajo puede estar (a) hecho en el árbol, (b) parcial, o (c) perdido. Lo verifiqué archivo por archivo, no por lo que
dice el comentario del worker.

### 3.1 `blocked` por crash — 14 tarjetas, estado real del trabajo

| Tarjeta | Perfil | Trabajo en el árbol | Veredicto real |
|---|---|---|---|
| `t_f91f8a8b` gates de rol intra-tenant | backend | `withAuth({ roles })` existe en `src/lib/api-utils.ts:41`; usado en **2** de 31 rutas con `withAuth` (`orders`, `settings`) | **Parcial 2/19 rutas** — re-despachar |
| `t_ba06cc15` DDL `domain_verified` | backend | `supabase/migrations/042_stores_domain_verified.sql` (completa, fail-closed, idempotente) | **Hecho, sin commit ni aplicar** |
| `t_aadbf4ee` buckets Storage | backend | Sólo `store-logos` en `038:241`; `site-assets`, `sii_files`, `sii-xml-archive`, `invoice-files` **no** | **No hecho** (= P2-9) |
| `t_4823c059` aplicar correcciones RLS/auth | backend | `043`/`044` **no existen** | **Perdido** — rehacer bajo `043` única (§6.2) |
| `t_14675b3c` design system | frontend | `src/components/ui/{field,modal,select,skeleton,table,toast,index}` + `README.md`/`AUDIT.md` | **Hecho, sin commit** |
| `t_0ff92b19` motor DTE | default | Motor operativo contra maullín; 6 defectos de protocolo corregidos; informe en `docs/certificacion/` | **Hecho**; bloqueo externo (106) |
| `t_1176d776` persistencia/API DTE | default | `src/app/api/sii/documentos{,/[id],/[id]/reintentar}`, `dte-repository.ts`, `041` (no aplicada) | **Hecho, sin commit** |
| `t_4618c448` suite certificación | default | 6 suites en `src/lib/sii/__tests__/`; **2 rojas** | **Parcial** |
| `t_20fc86d7` set en maullín | default | Corrida real ejecutada: 5 boletas `STATUS 0`; bloqueo `106` del SII | **Hecho hasta el borde externo** |
| `t_606f79a8` gate estático | qa | Superado por la medición de §2 (19:18) | **Obsoleto** — reemplazar por `t_5c1aa730` |
| `t_88948b4b` `/api/ping|health` 307 | backend | `src/proxy.ts:158,211-212` los trata como rutas agnósticas de tenant | **Parcial**: código en el árbol, sin verificación de runtime |
| `t_221a0da2` typecheck/PFX rojo | sii | `tsc` = 0 ✔; quedan 2 suites SII rojas (`razonSocial`, XML 41/52) | **Parcial** (mitad resuelta) |
| `t_4ba6220c` defectos de CI | infra | lint no bloqueante ✔, `tsconfig` excluye `scratch` ✔, `.nvmrc`=24 ✔, pero `deploy.yml:64` usa Node 22 | **Parcial**: queda unificar Node |
| `t_e3f6c0c5` docs DEPLOY/env | docs | `docs/operacion/{DEPLOY,CI}.md` y `docs/env.md` existen | **Hecho** |

**Consecuencia operativa:** 5 tarjetas se pueden cerrar con verificación (ba06cc15, 14675b3c, e3f6c0c5, 20fc86d7, 606f79a8),
4 requieren re-despacho con alcance corregido (f91f8a8b, 4618c448, 221a0da2, 4ba6220c) y 3 requieren trabajo nuevo
(aadbf4ee, 4823c059, 88948b4b). Ninguna se puede cerrar "porque el worker dijo que sí".

### 3.2 `blocked` real (5) + otros (2)

| Tarjeta | Tipo | Bloqueo | Quién lo desbloquea |
|---|---|---|---|
| `t_d802b140` rotar credenciales (S1) | needs_input | sin sesión en Supabase/Vercel, sin CLI, vault vacío | **dueño** |
| `t_f467548f` verificación en vivo grants/RLS | capability | sin PAT, sin `psql`, sin password de Postgres | **dueño** (acceso) |
| `t_4cf2070e` rate limit `x-forwarded-for` | needs_input | helper + 16 tests listos; falta **autorizar edición de `src/proxy.ts`** (zona roja) | **dueño** (autorización) |
| `t_7b1c28ba` deploy/entornos | capability | sin `VERCEL_TOKEN`/`SUPABASE_ACCESS_TOKEN`; sin CLI ni proyecto linkeado | **dueño** |
| `t_65baf4e4` verificar CI/deploy E2E | capability | sin credenciales git → `git push` pide password; Actions nunca corrió | **dueño** |
| `t_f868a4c0` [HUMANO] credenciales git/Vercel | humano | idem | **dueño** |
| `t_1f79d703` sincronizar `AGENTS.md` §12 | consentimiento | una línea; requiere permiso explícito | **dueño** |

### 3.3 `todo` (14) y `running` (7)

- **`todo` raíz (6):** `t_a26d063e`, `t_a8ae66e3`, `t_d797182a`, `t_d6a35575`, `t_585fffa5`, `t_5f1420dc` — son
  agregadoras: se cierran cuando sus hijos cierren. No son trabajo ejecutable.
- **`todo` de trabajo (8):** `t_5c1aa730` (gate release, p10), `t_2b9e449c` (aplicar 040, p8), `t_d8e3433e`
  (verificar seguridad), `t_f182984e`, `t_927335f3`, `t_b6fa8e5d`, `t_7edddab1` (rediseño), `t_6669ff20`, `t_e2dde85b`.
- **`running` (7):** esta tarjeta + 6 auditorías lanzadas a las 19:14 (`t_d4dd6030` frontend, `t_74b27324` backend,
  `t_4f186e12` qa, `t_cecfb3d2` docs, `t_dbe0d591` infra, `t_0345fe16` sii). **No las dupliqué**: sus hallazgos
  entran como insumo, no como backlog nuevo.

---

## 4. Inventario consolidado y deduplicación

Tres fuentes, una sola numeración de trabajo:

- **F1 — Tablero:** 68 tarjetas (§3).
- **F2 — Deudas diferidas:** `D-001`…`D-010` (`docs/operacion/REGISTRO_BUGS.md`).
- **F3 — Análisis multi-tenant v1.1:** 7 P0 + 20 P1 + 15 P2 (`docs/operacion/multitenancy-analysis.md` §4).

### 4.1 Matriz de deduplicación (lo que ya tiene tarjeta, no se re-abre)

| Ítem F3 / F2 | Tarjeta existente | Estado |
|---|---|---|
| P0-3 RLS sin gate de rol (+P0-4 API keys, +P1-2, P1-7, P1-8, P1-11) | `t_f91f8a8b`, `t_4823c059` | parcial / perdido → **un solo dueño: `043`** |
| P0-1 rotación `service_role` (fase 0) | `t_d802b140` | bloqueado por dueño |
| P0-1 reducir superficie `service_role` (fase 3) | — | **sin tarjeta** |
| P0-2 alta con `store_id` arbitrario | — | **sin tarjeta** |
| P0-5 Host vs `profiles.store_id` | — | **sin tarjeta** |
| P0-6 esquema/RLS no reproducibles | `t_91efd342` (auditoría, done) | **sin tarjeta de remediación** |
| P0-7 `get_next_folio` (deuda defensiva) | `t_92c29417` (done, rama `sii/t_92c29417`) | cerrado en código, **sin merge** |
| P0-8 clave de cifrado única | — | **sin tarjeta** |
| P1-5/P1-10 aplicar `041`/`040` | `t_2b9e449c`, `t_f467548f` | bloqueado por acceso |
| P1-9 19 rutas sin gate de rol | `t_f91f8a8b` | parcial (2/31) |
| P2-9 buckets Storage | `t_aadbf4ee` | no hecho |
| D-001 env prod | `t_7b1c28ba`, `t_dbe0d591` | bloqueado por dueño |
| D-002 `domain_verified` | `t_ba06cc15` | hecho en `042` |
| D-003 stock por tienda | — | **sin tarjeta** |
| D-004 `040` sin aplicar | `t_2b9e449c` | bloqueado por acceso |
| D-005 credenciales S1 | `t_d802b140` | bloqueado por dueño |
| D-006 certificación SII | `t_d797182a` + hijos | **BLOQUEADO_EXTERNO** |
| D-007 auth cross-subdominio | — | **sin tarjeta** |
| D-008 `x-forwarded-for` | `t_4cf2070e` | listo, espera autorización |
| D-010 leaked password | — | **sin tarjeta** (dueño, 1 flag) |
| P1-3 certificación emite DTE reales | — | **sin tarjeta** (riesgo fiscal alto) |
| P1-4 folio preasignado | — | **sin tarjeta** |
| P1-13/P1-14 dominio y root domain | `t_ba06cc15` (sólo DDL) | **parcial** |
| P1-16 tenant id en logs | — | **sin tarjeta** |
| P1-17 `x-store-*` spoofing | — | **sin tarjeta** (zona roja: `proxy.ts`) |

**Resultado:** de los **27 ítems P0/P1** de F3, el tablero tiene tarjeta para **10** y cobertura efectiva —trabajo
hecho o en curso— para **5**: `P0-1` (bloqueado por el dueño), `P0-3` (parcial, 2/31 rutas), `P0-7` (hecho en rama
`sii/t_92c29417`, sin merge), `P1-5` (bloqueado por acceso) y `P1-9` (parcial). Los otros **17 P0/P1 no existen como
trabajo asignado**. Ése es el backlog que este documento consolida.

---

## 5. Priorización

Criterio (sin cambios respecto del plan 02:35, ahora aplicado a F3): **P0** = rompe aislamiento entre tenants,
seguridad, dinero o facturación legal; **P1** = necesario para el sprint, no bloquea operar; **P2** = higiene/performance;
**P3** = cosmético.

### 5.1 P0 — 11 unidades de trabajo

| # | Unidad | Origen | Perfil | Estado hoy | Por qué P0 (1 línea) |
|---|---|---|---|---|---|
| P0-1 | Revocar/rotar PAT, `service_role`, PFX | D-005 / P0-1 f0 | **dueño** (`t_d802b140`) | bloqueado | La clave vigente está en el historial público y responde contra la API. |
| P0-2 | Reducir superficie `service_role` (30 usos / 21 archivos) | P0-1 f3 | backend | sin tarjeta | Sin red de RLS, un `.eq('store_id')` olvidado es fuga total. |
| P0-3 | Alta de usuario con `store_id` arbitrario (`handle_new_user`) | P0-2 | backend | sin tarjeta | Cualquiera con email se auto-asigna a otra tienda (y con P0-4 es admin). |
| P0-4 | RLS con gate de rol — migración **`043` única** | P0-3 + P0-4 + P1-2/7/8/11 | backend | parcial/perdido | Un `customer` es hoy administrador efectivo de su tienda (probado). |
| P0-5 | Identidad de tenant Host vs perfil en rutas de cliente | P0-5 | backend | sin tarjeta | Un cliente de A comprando en B crea la orden (y el DTE) en el tenant equivocado. |
| P0-6 | Esquema/RLS reproducibles (`pg_dump` + DDL faltante) | P0-6 / P1-5 | infra | auditoría hecha, remediación no | Sin esto no hay staging ni DR: `db reset` produce otra base. |
| P0-7 | Clave de cifrado por tenant (HKDF/DEK) | P0-8 | sii | sin tarjeta | Un compromiso de `SII_ENCRYPTION_KEY` = todos los PFX y credenciales de pago. |
| P0-8 | Aplicar `040`, `041`, `042` en vivo | D-004 / P1-5 / P1-10 / D-002 | infra | bloqueado por acceso | El código ya usa `041` (`dte-repository.ts`); desplegar sin migrar rompe SII. |
| P0-9 | Parche `proxy.ts` + `TRUSTED_PROXY_HOPS` | D-008 | backend + **dueño** | listo, espera autorización | Permite saltarse el rate limit de login (zona roja: 1 línea). |
| P0-10 | Env de producción (`ROOT_ORIGIN`/`ROOT_DOMAIN`/`SUPPORT_EMAIL`) | D-001 | **dueño** | bloqueado | Sin `ROOT_ORIGIN` el proxy responde 500: app caída. |
| P0-11 | Certificación SII: habilitación RUT + CAF 33/41/52/56/61 | D-006 | **dueño** | **BLOQUEADO_EXTERNO** | Sin CAF por tipo no hay factura legal; no lo resuelve un agente. |

### 5.2 P1 — orden de ejecución (13 unidades)

| # | Unidad | Origen | Perfil |
|---|---|---|---|
| P1-1 | Gates de rol en las 19 rutas mutantes (`withAuth({roles})`) | P1-9 | backend |
| P1-2 | Certificación DTE no debe emitir documentos reales con folios fijos | P1-3 | sii |
| P1-3 | Folio preasignado vs `folio_actual` (fail-closed + idempotencia) | P1-4 | sii |
| P1-4 | `sii_documents`: `REVOKE DELETE/UPDATE` para `authenticated` | P1-2 | backend |
| P1-5 | `domain_verified` exigido en la RPC de resolución + TXT challenge | P1-13/14 | backend + infra |
| P1-6 | `x-store-*`: borrar entrantes e inyectar en el request | P1-17 | backend (**zona roja**) |
| P1-7 | Re-cifrar CAF legacy + `CHECK (caf_xml LIKE '02:%')` | P1-1 | sii |
| P1-8 | `store_id` obligatorio en logs/errores (forense cross-tenant) | P1-16 | backend |
| P1-9 | 4 suites Jest rojas + unificar Node (22/24) en workflows | §2 | qa + infra |
| P1-10 | Buckets Storage versionados (`044`) | P2-9 / `t_aadbf4ee` | backend |
| P1-11 | Prueba real de stock por tienda/sucursal | D-003 | qa |
| P1-12 | Auth cross-subdominio en vivo | D-007 | qa |
| P1-13 | Activar `auth_leaked_password_protection` | D-010 | **dueño** (1 flag) |

### 5.3 P2 / P3

P2-2…P2-15 del análisis (policies inertes, tablas muertas, índices, allowlist `SII_BASE_URL`, pepper de API keys,
`DEVELOPER_EMAILS` hardcodeado, `db:migrate` default staging, MOCK de catálogo). `D-009` (trailing whitespace) = P3.

---

## 6. Sprint S1 propuesto

### 6.1 Alcance

**Entra:** consolidación del árbol (§7.1, Ola 0) + P0-3, P0-4, P0-5, P0-8 (código y migraciones) + P1-1, P1-2, P1-3,
P1-4, P1-9 + un **único gate de release** (`t_5c1aa730`) que re-mida todo sobre el árbol commiteado.
**No entra:** P0-2 y P0-7 (requieren diseño y ventana de re-cifrado), P1-5…P1-13 (siguiente ola), rediseño de las 3
superficies (el design system ya está, pero aplicarlo compite por los mismos archivos del gate).

### 6.2 Olas

```
Ola 0 (bloqueante, humano + 1 worker de consolidación)
  congelar dispatch → commit por área desde el árbol actual → checkout al día con main
  → push autorizado (hoy: main 7 commits adelante de origin, sin push)

Ola 1 (paralelo, archivos disjuntos)
  [043 RLS+roles]        backend   supabase/migrations/043_*   (P0-4, P1-4, P1-11)
  [handle_new_user]      backend   supabase/migrations/043_*   ← MISMA migración, mismo dueño
  [Host vs perfil]       backend   src/app/api/{orders,cart,...}/route.ts   (P0-5)
  [aplicar 040/041/042]  infra     requiere credenciales del dueño           (P0-8)
  [suites rojas + Node]  qa+infra  4 suites, deploy.yml:64                    (P1-9)

Ola 2
  [certificación fail-closed]  ✅        resuelto 2026-11-23 (t_221a0da2, aafc918): endpoint eliminado, catálogo único
  [folio preasignado]          sii   src/lib/sii/engine.ts (zona roja)        (P1-3)
  [reducir service_role]       backend  21 archivos (sólo lectura → sesión)   (P0-2, tras Ola 1)

Ola 3 (cierre)
  gate de release GO/NO-GO (t_5c1aa730) sobre árbol commiteado y migraciones aplicadas
```

### 6.3 Camino crítico

```
CP-S1 = Ola 0 (commit + rama al día)
        → 043 (RLS/roles) → aplicar migraciones (dueño) → gate de release
```

Todo lo demás es paralelizable **sólo si toca archivos disjuntos**. `src/proxy.ts` y `src/lib/sii/engine.ts` son
seriales por definición (zonas rojas, un dueño a la vez).

---

## 7. Riesgos

| # | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R1 | **Árbol de trabajo irrecuperable si algo hace `clean`** (35 M + 54 untracked, incluidos 12 docs de la jornada) | Se pierde el trabajo de un día | Ola 0: commit por área **antes** de cualquier otra tarjeta; `.gitignore` no cubre `docs/certificacion/**` |
| R2 | **Checkout 2 commits atrás de `main`** | Mediciones y commits sobre una base vieja; "archivos que reaparecen" | `git merge main` o checkout de una rama nueva desde `main` antes de Ola 1 |
| R3 | **Tormenta de despacho:** 6 auditorías nuevas (19:14) sobre el mismo árbol | Colisiones y gates inestables (§2 lo demuestra: 4 suites rojas que cambian entre corridas) | No despachar implementación hasta cerrar Ola 0; consolidar sus hallazgos en un solo informe |
| R4 | **Dos dueños de `supabase/migrations/043_*`** | Policies permisivas duplicadas (se combinan con `OR` y reabren el agujero) | ADR-003: `043` tiene **un solo dueño** y absorbe P0-4/P1-4/P1-11 |
| R5 | **Métricas de gate no reproducibles** | Falso verde / falso rojo | Un solo gate (`t_5c1aa730`) con fecha, commit y salida cruda; el resto son mediciones informativas |
| R6 | **Zonas rojas** (`proxy.ts`, `engine.ts`, `supabase.ts`, `SaaSProvider.tsx`, `middleware.ts`) | Romper firma C14N/SHA-1, tenant resolution o CSP | Autorización explícita del dueño + golden test byte-idéntico antes/después |
| R7 | **`D-006` leído como "pendiente de código"** | Se re-implementa un motor que ya funciona | Declarar NO-GO externo y cerrar el hilo de agente; sólo gestión del dueño |
| R8 | **Migración `041` sin aplicar y código que la usa** | Deploy del worktree SII falla o pierde idempotencia | P0-8 antes de cualquier deploy; bloquear release si `sii_document_events` sigue en `404` |
| R9 | **Rotación sin purga de historial** | El secreto sigue vivo en GitHub aunque se rote | Rotar + `git filter-repo` + `gitleaks` en CI (P0-1 f3) |
| R10 | **Nadie es dueño del árbol** (workers commitean en `main` y en ramas sueltas) | Integración imposible | Un solo integrador por ola; rama por tarjeta desde `main` al día |

---

## 8. Acciones que sólo puede hacer el dueño

1. **Autorizar commit y push** (hoy `main` está 7 commits adelante de `origin/main` y el árbol tiene 35+54 cambios).
2. Revocar el PAT `sbp_…ff0c`, rotar `SUPABASE_SERVICE_ROLE_KEY` y el `.pfx`, y purgar el historial (`D-005`/P0-1).
3. Dar acceso de base de datos (PAT de Supabase o `psql` + password) para aplicar `040`, `041`, `042` y verificar grants.
4. Definir `NEXT_PUBLIC_ROOT_ORIGIN`, `NEXT_PUBLIC_ROOT_DOMAIN`, `NEXT_PUBLIC_SUPPORT_EMAIL` reales (`D-001`).
5. Autorizar el parche de 1 línea en `src/proxy.ts` (`TRUSTED_PROXY_HOPS`, `D-008`).
6. Habilitar el RUT en el portal del SII y solicitar CAF de 33/41/52/56/61 (`D-006`).
7. Activar `auth_leaked_password_protection` en el Dashboard (`D-010`).
8. Autorizar credenciales git/Vercel para que CI y deploy corran de verdad (`t_f868a4c0`).

---

## 9. Manifest de tarjetas a crear (no creadas en esta corrida)

**No las creé a propósito.** El tablero ya tiene 6 auditorías corriendo a las 19:14 sobre un árbol no commiteado;
despachar 8 tarjetas de implementación más ahora produciría exactamente el drift que este documento diagnostica
(ADR-002). Estas son las tarjetas que el orquestador debe crear **en cuanto cierre la Ola 0**, con el perfil y los
criterios ya definidos:

| Título (≤80 chars) | Perfil | Parents | Criterios de aceptación |
|---|---|---|---|
| `Crear migración 043: gates de rol y RLS por comando` | backend | — | `043_*.sql` única; `has_store_role()`; policies por `select/insert/update/delete` en `profiles`, `settings`, `store_api_keys`, `sii_*`; `REVOKE` DML de cliente en `subscriptions` y tablas fiscales; post-condición fail-closed; prueba negativa `customer` → 403 en 6 tablas |
| `Ignorar store_id del metadata en handle_new_user` | backend | 043 | `038:114-152` deja de copiar `store_id`; alta resuelve tienda desde Host/RPC; prueba con usuario desechable: `store_id` arbitrario → rechazado |
| `Exigir host_store_id == profiles.store_id en rutas de cliente` | backend | — | carrito/checkout/orders/verify: 403 si difieren; test negativo usuario de A en host de B; DTE no se emite con tenant cruzado |
| `Reducir superficie service_role en 21 archivos` | backend | 043 | inventario de 30 usos con decisión por uso; lecturas de tenant por cliente de sesión; `service_role` sólo operaciones de plataforma; `grep -c createAdminClient` con reducción medida |
| `Derivar clave de cifrado por tenant (HKDF/DEK)` | sii | — | `crypto.ts` deriva por `store_id`; falla cerrado si `NODE_ENV!=production` y clave ≠ 32; identificador de clave versionado en el ciphertext; script de re-cifrado con conteo antes/después |
| `Aplicar 040/041/042 en vivo y verificar catálogo` | infra | dueño | `sii_document_events` deja de dar `404/PGRST205`; `domain_verified` existe; `anon` sin `is_platform_role`; evidencia de `information_schema` |
| `Certificación DTE: catálogo único con folio 0` | sii | — | **Resuelto 2026-11-23 (t_221a0da2, `aafc918`):** el endpoint con folios 1/2/3 hardcodeados se eliminó; `src/lib/sii/test-cases.ts` (9 casos, todos con `Folio: 0`) es el único catálogo y `certificacion_catalogo.test.ts` lo cubre |
| `Rechazar folio preasignado menor a folio_actual` | sii | — | `engine.ts:351-374` fail-closed; `idempotency_key` exigida desde POS; test de salto/colisión |

---

## 10. Anexo — evidencia cruda

```
$ date '+%Y-%m-%d %H:%M:%S %z'          → 2026-11-23 19:18:55 -0300
$ npx tsc --noEmit                      → exit 0 (0 errores)
$ npx jest --ci --silent
  FAIL src/app/api/__tests__/typed-routes.test.ts
  FAIL src/app/api/subscriptions/__tests__/route.test.ts
  FAIL src/lib/sii/__tests__/certificacion_firma_timbre.test.ts
  FAIL src/lib/sii/__tests__/certificacion_xml.test.ts
  Test Suites: 4 failed, 51 passed, 55 total
  Tests:       7 failed, 503 passed, 510 total
$ npx jest --listTests | wc -l           → 55
$ npm run build                          → BUILD_EXIT=0  (✓ Compiled successfully in 12.2s, 101 páginas)
                                           único aviso: [env] UPSTASH_REDIS_REST_TOKEN placeholder (.env.local)
$ git rev-list --left-right --count main...HEAD  → 2  1
$ git branch -vv
  * backend/t_4cf2070e c32d1c2
    backend/t_88948b4b e986b65
    backend/t_f91f8a8b e986b65
    docs/t_1152e498    0d45e57
    main               87aa8f9 [origin/main: ahead 7]
    sii/t_92c29417     a5d4abf (worktree)
$ ls supabase/migrations | tail -3      → 040, 041_dte_documents_lifecycle, 042_stores_domain_verified
$ grep -rl "withAuth({" src/app/api | wc -l   → 2   (de 31 rutas con withAuth)
$ grep -rn "insert into storage.buckets" supabase/migrations → sólo 038:241 (store-logos)
$ grep -n "continue-on-error" .github/workflows/ci.yml → 114 (lint no bloqueante)
$ grep -n "node-version" .github/workflows/*.yml → ci: .nvmrc(24) · deploy: 22 · sii-env-check: 24
```

Fuentes documentales: `docs/operacion/multitenancy-analysis.md` (v1.1, `87aa8f9`), `docs/operacion/REGISTRO_BUGS.md`,
`docs/certificacion/INFORME_CERTIFICACION_2026-11-23.md`, `BITACORA.md` (entrada 2026-11-23 19:20),
`docs/planes/SPRINT_PLAN_2026-11-23.md`, tablero `yahpos` (`kanban.db`, lectura).
