# Reconciliación documental contra `main` — 2026-12-01

- **Tarea:** `t_53f0d217` — «Fase 3b: reconciliar README/.env.example/docs con el main post-limpieza».
- **Perfil:** `docs`.
- **Rama:** `docs/t_53f0d217`, creada desde `main` @ `4ed770a9c9fd726461fccfa954789834ecac5a0a`.
- **Base:** worktree propio sobre `4ed770a`. **No se tocó** el checkout compartido
  (`Desktop/E-commerce Project/austral-market-next`, `sii/t_280f75c0` @ `1e82edb`).
- **Alcance:** documentación y plantilla de entorno. **No se tocó** `src/`, migraciones,
  workflows ni contratos de código. **No se hizo deploy, push ni SQL.**

---

## 1. Por qué existe esta tarea

La Fase 3 (`t_3e8c663a`) integró a `main` la limpieza del repo, pero **no pudo integrar
`docs/t_0e4aa70f`**: esa rama/commit nunca existió. El trabajo de presentabilidad
documental quedó como WIP sin commitear en el checkout compartido, mezclado con Fase 1 y
otras tarjetas.

Resultado previo: `main` tenía versiones **viejas** de `README.md`, `.env.example`,
`docs/README.md` y `docs/env.md`, mientras el WIP describía un estado que `main` no tiene.
Esta tarea rehízo los cuatro archivos contra el código real y los commiteó.

---

## 2. Qué se verificó contra el código (y qué se descubrió)

Método: barrido de `process.env.*` por acceso **punto y corchete** sobre `src/`,
`scripts/`, `next.config.ts`, `jest.config.ts` y `playwright.config.ts` (50 nombres),
contraste con `scripts/lib/env-schema.mjs` y lectura de los módulos que consumen cada
variable.

| Afirmación del WIP / docs viejas | Verificación en `main` @ `4ed770a` | Resultado |
|---|---|---|
| `NEXT_PUBLIC_ALLOW_INDEX` existe (`src/app/layout.tsx:33`) | 0 referencias en `src/`, `scripts/` y `next.config.ts`; no hay `src/app/robots.ts` | **Falso.** No se documentó como variable real |
| `AI_ENABLED` existe (`src/lib/ai/openai.ts:33`) | 0 referencias; `openai.ts` solo mira `OPENAI_API_KEY` | **Falso** |
| `SII_HTTP_TIMEOUT_MS` existe (`src/lib/sii/envio.ts:135`) | 0 referencias; `envio.ts` no lee timeouts de entorno | **Falso** |
| Login directo con Google (`GOOGLE_CLIENT_*`, `OAUTH_REDIRECT_URI`, `SESSION_SECRET`) | 0 referencias a las cuatro | **Falso.** El login es Supabase Auth SSR + SSO propio |
| `DEVELOPER_EMAILS` por entorno | Es una **constante** en `src/lib/constants.ts`, no una variable de entorno | **Falso como env var** |
| `CONSENT_HASH_SECRET`, `CRON_SECRET`, `TRUSTED_PROXY_HOPS` | **Sí existen** y se leen en `src/lib/consent.ts`, `src/app/api/consent/purge/route.ts` y `src/lib/request-ip.ts` | **Faltaban** en template e inventario |
| `PAYMENT_PROVIDER` cambia el proveedor por defecto | Declarada en `src/lib/env.ts` y en `env-schema.mjs`, pero **ningún módulo la lee** | Documentada como inerte |
| `SII_*` las lee `src/lib/sii/env-config.ts` | **Ese archivo no existe**; las lee `scripts/sii-env-check.mjs` | Corregido |
| «n8n (self-hosted)» en el stack | Solo un placeholder «próximamente» en `/admin/integraciones` | Movido a roadmap |
| Scripts de `package.json` | **24**, no 25 (el conteo previo incluía la clave `"scripts"`) | Corregido |
| Node | `.nvmrc` = **24**; `ci.yml` y `sii-env-check.yml` lo usan; `deploy.yml` fija **22** | Documentado como deuda |
| `AGENTS.md` y `CLAUDE.md` enlazados desde el README | **No están versionados** (`.gitignore` 86–87); existen solo en el checkout del dueño | Enlaces eliminados |
| Logo dark del README | `public/logos/yahpos_logo_master_dark.svg` **no existe** | Reemplazado por el logo master |
| Tabla «Documentación» del README | Encabezado sin filas + párrafo que rompía la tabla | Rehecha |
| `SII_ENCRYPTION_KEY` del template | Hex secuencial conocido **pasaba** la validación de producción | Reemplazado por placeholder de 32 chars que el gate sí detecta |

### 2.1 El caso `PRESENTABILIDAD_2026-12-01.md`

Ese informe **está commiteado en `main`** pero describe el WIP de `t_0e4aa70f` (incluidas
las tres variables inexistentes). No se reescribió —es un informe fechado—, pero:

- el índice lo marca explícitamente como **«no usar como estado actual»**;
- `.env.example` y `docs/env.md` listan las variables fantasma en una sección
  «documentadas en informes, inexistentes en `main` — NO agregar»;
- este informe deja el registro de la contradicción.

---

## 3. Qué cambió

| Archivo | Antes | Ahora | Delta |
|---|---|---|---|
| `README.md` | 203 líneas. Tabla de documentación rota, 2 links a archivos no versionados, logo dark inexistente, sin requisitos/scripts/gates/estructura, «n8n» como stack real | 302 líneas. Requisitos (Node 24), inicio rápido, contrato de variables por entorno, **tabla de los 24 scripts**, gates de CI, estructura del repo, documentación sin links muertos, deploy por scripts | `+240 / −141` |
| `.env.example` | 168 líneas. Sin `CONSENT_HASH_SECRET`, `CRON_SECRET` ni `TRUSTED_PROXY_HOPS`; URL de Supabase que el gate aceptaba como real; `SII_ENCRYPTION_KEY` hex que pasaba producción; contrato SII apuntando a un archivo inexistente | 230 líneas. Sección de consentimiento/cron/proxies, variables de scripts de deploy/migración, advertencia de `ROOT_ORIGIN`, nota de `PAYMENT_PROVIDER` inerte, sección de variables fantasma, reglas de placeholder | `+75 / −13` |
| `docs/env.md` | 233 líneas. Inventario desalineado, contrato SII inexistente, CI con valores viejos | 310 líneas. Inventario de 27 variables del gate + 3 que el gate no conoce + 11 de scripts + 8 de plataforma; §2.3 de variables fantasma; deuda y rotación re-verificadas | `+155 / −78` |
| `docs/README.md` | 179 líneas. Indexaba ~35 documentos, 5 entradas apuntaban a archivos inexistentes, faltaban 4 carpetas completas | Índice completo de **85 `.md`**, con estado por documento, mapa de rutas corregido y reglas de mantenimiento | reescritura |
| `docs/auditorias/RECONCILIACION_DOCS_2026-12-01.md` | — | Este informe | nuevo |

Los cuatro archivos se commitearon **por área** (ver §6).

---

## 4. Verificación ejecutada (evidencia real)

| Comprobación | Comando | Resultado |
|---|---|---|
| El template **bloquea** placeholders en producción | `node scripts/check-env.mjs --target production --file .env.example` | **FAIL, exit 1**, con **8 bloqueantes**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SECURITY_SALT`, `SII_ENCRYPTION_KEY`, `DEV_TOKEN_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` — todos «valor de ejemplo/placeholder» |
| Ningún link relativo roto en los 4 archivos | script propio que resuelve cada link markdown contra el filesystem | **0 rotos** en `README.md`, `docs/README.md` y `docs/env.md` |
| Ningún `.md` de `docs/` fuera del índice | script propio: cada `.md` bajo `docs/` (excepto el índice) debe aparecer referenciado | **0 sin indexar** (85/85) |
| Los 24 scripts citados existen | contraste de la tabla del README con `package.json` | **24/24**, sin nombres inventados |
| Sintaxis de las tablas | script propio que compara columnas por bloque | **0 errores en los 5 archivos de esta tarea**; quedan **4 tablas preexistentes** con columnas inconsistentes en `archivo/session-ses_2182.md`, `arquitectura/PAYMENTS-ARCHITECTURE.md`, `auditorias/HARDCODES_2026-12-01.md` y `planes/BACKLOG_CONSOLIDADO_2026-11-23.md` (ajenas a este alcance; reportadas) |

### 4.1 Estado del resto de `docs/` (no se tocó)

El chequeo de links, corrido sobre **todo** el árbol, encuentra **24 links rotos
preexistentes** fuera de los archivos de esta tarea (eran 26 antes de esta pasada:
los 2 del README se corrigieron acá):

| Archivo | Links | Causa | Acción |
|---|---:|---|---|
| `certificacion/INFORME_CERTIFICACION_2026-11-23.md` | 16 | Apuntan a `certificacion/evidencias/`, **gitignoreado** por decisión del dueño | Reportado; no se edita un informe fechado |
| `legal/POLITICA_DE_COOKIES.md`, `legal/POLITICA_DE_PRIVACIDAD.md` | 4 | Rutas de sitio (`/privacidad`, `/terminos`), no rutas del repo | Falso positivo del checker |
| `operacion/PROTOCOLO_CAZABUGS.md`, `operacion/TAREAS_COLABORADOR.md` | 2 | Enlazan `../../AGENTS.md`, que está gitignoreado | Reportado; son documentos de protocolo del socio |
| `propuestas/multitenancy-comparativa-vercel-spree.md` | 1 | Typo real: `docs/operacion/DEPLOY.md` desde dentro de `docs/propuestas/` | Reportado (fuera del alcance de los 4 archivos) |
| `archivo/session-ses_2182.md` | 1 | URL `file:///…` absoluta de otra máquina | Falso positivo |
| `README.md` (antes) | 2 | `AGENTS.md` / `CLAUDE.md` | **Corregido en esta tarea** |

Los 4 archivos entregados quedaron con **0 links rotos**; los 26 restantes son deuda
preexistente y quedan documentados acá para que no se confundan con regresiones.

---

## 5. Lo que quedó **fuera** y por qué

| Elemento | Por qué no se tocó |
|---|---|
| `docs/operacion/DEPLOY.md` | El WIP arrastra **~169 líneas de otro worker (`t_b728a431`)**. Commitearlas sin atribución habría mezclado trabajo ajeno. Además el conteo de migraciones del documento (48/001→049) ya está desactualizado y **no se re-midió en esta tarea**: requiere su propia reconciliación con autoría. |
| `docs/certificacion/documentos-sii/` y `docs/certificacion/evidencias/` | **PII y material del SII**: decisión del dueño de no versionarlos (`.gitignore` líneas 106 y 110). |
| `AGENTS.md`, `CLAUDE.md` | Archivos del dueño, gitignoreados; mi rol exige autorización explícita para tocarlos. Se dejaron de enlazar desde el README y se explicó por qué. |
| `BITACORA.md`, `TASK_HANDOFF.md` | Requieren autorización del dueño para editarse. **No se modificaron**; la entrada de esta tarea queda pendiente de autorización. |
| `REGISTRO_BUGS.md`, `reportes/**`, `YAHPOS Kanban.md` | Territorio del socio / del dueño. Prohibido por el rol. |
| `docs/operacion/PRESENTABILIDAD_2026-12-01.md` | Informe fechado: no se reescribe. Se lo marcó como WIP no integrado desde el índice, `.env.example` y `docs/env.md`. |
| `PAYMENT_PROVIDER`, `FLOW_SANDBOX` | Son contrato/código (`src/lib/env.ts`, `env-schema.mjs`, `ci.yml`). Se documentó su estado real; corregirlos exige tocar código. |
| Los 26 links rotos preexistentes | Ajenos a los 4 archivos; varios son documentos de protocolo o informes fechados. Reportados en §4.1. |

---

## 6. Commits de la rama

| # | Commit | Contenido |
|---|---|---|
| 1 | `docs: reescribir README raíz contra main post-limpieza` | `README.md` |
| 2 | `docs(env): reconciliar .env.example con las variables reales` | `.env.example` |
| 3 | `docs(env): actualizar inventario y contrato de variables` | `docs/env.md` |
| 4 | `docs(arq): informe de reconciliación documental` | este archivo |
| 5 | `docs: índice completo de documentación (85 .md)` | `docs/README.md` |
| 6 | `docs(arq): corregir conteo de líneas del informe` | este archivo (ajuste de exactitud) |

El índice va último a propósito: así nunca queda en `main` un índice que enlace a un
informe que todavía no existe.

Sin push (un push a `main` dispara Deploy) y sin merge a `main`: la rama queda para
revisión del dueño.

---

## 7. Deuda derivada (no resuelta acá)

1. **Gate incompleto:** `CONSENT_HASH_SECRET`, `CRON_SECRET` y `TRUSTED_PROXY_HOPS` se
   leen en código pero no están en `scripts/lib/env-schema.mjs`. Requiere tarjeta de
   `backend`.
2. **`PAYMENT_PROVIDER` sin lector:** declarada en el contrato y en `src/lib/env.ts`,
   ningún módulo la consulta. Implementar o retirar.
3. **`SII_ENCRYPTION_KEY` (C-01):** el hex secuencial pasaba la validación de producción.
   El lado documental quedó cerrado (el template ahora usa un placeholder detectable),
   pero el gate sigue aceptando ese valor si alguien lo escribe a mano: falta denylist en
   `env-schema.mjs`/`env.ts`.
4. **Node inconsistente:** `.nvmrc` = 24 (CI) vs `deploy.yml` = 22.
5. **`FLOW_SANDBOX`** aparece en los dummies de `ci.yml` y el gate la marca `unused`.
6. **`DEPLOY.md`** sigue con el conteo de migraciones viejo y con el WIP de `t_b728a431`.

---

## 8. No verificado

- El render real en GitHub de los 5 documentos (no hay preview).
- `npm run build` / Jest: esta tarea no tocó código y el gate completo ya lo corrió la
  Fase 3 sobre `4ed770a`; no se repitió para no cargar el árbol compartido.
- Los hallazgos históricos de seguridad de `docs/env.md` §6 (PFX trackeado, key
  hardcodeada, password del usuario de pruebas): se conservan textualmente marcados como
  **«no re-verificados en esta pasada»**.
