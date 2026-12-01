# YAHPOS! — Ecosistema de Comercio Inteligente

<p align="center">
  <img src="/logos/yahpos_logo_master.svg" alt="YAHPOS!" width="320">
</p>

**YAHPOS!** es una plataforma SaaS todo-en-uno que combina Punto de Venta (POS) ultrarrápido, E-commerce integrado, motor de facturación electrónica SII propio y medios de pago voucher (Edenred, Pluxe, Junaeb) — diseñada para modernizar el comercio en Chile.

> **Verificación de este documento:** 2026-12-01, contra `main` (`4ed770a`).
> Cada afirmación técnica de acá se contrastó con el código de esa revisión. Lo que existe
> solo como diseño o roadmap se marca explícitamente como tal.

---

## Funcionalidades clave

### POS inteligente
- Cola local en IndexedDB (`idb-keyval`) para seguir vendiendo sin conexión
- **Idempotencia por `offlineId`**: una orden reintentada no se duplica (`src/app/api/orders/route.ts`)
- Métodos de pago: efectivo, transferencia, Webpay y vouchers Edenred / Pluxe / Junaeb
- Selector de región (RM / Regiones) para la cobertura real de voucher
- Apertura y cierre de caja con sesiones por sucursal

### Facturación electrónica SII (DTE)
- Motor propio en `src/lib/sii/`: firma XMLDSig con el PFX del contribuyente (Node-Forge), TED y PDF417
- Lector de folios CAF y control de consumo por tienda
- Documentos: boleta, factura, nota de crédito, nota de débito y guía de despacho
- Envío, consulta de estado y reclamo contra los hosts de certificación (maullín) y producción (palena)

### E-commerce integrado
- Tienda por subdominio con catálogo, carrito y checkout
- **Modo Editor**: edición visual inline del contenido de la tienda
- SEO con metadatos dinámicos

### Administración multi-tienda
- **Multi-tenancy** por subdominio y por dominio propio, resuelto en `src/proxy.ts`
- Aislamiento con Row-Level Security en PostgreSQL
- RBAC con roles `owner`, `admin`, `manager`, `cashier`, `warehouse`, `customer` y `developer`
- Planes SaaS (`subscription_tiers`) con gating de funcionalidades por plan
- Panel admin: métricas, pedidos, clientes, sucursales, personal, cajas e integraciones

### Stock
- Monitor de stock en tiempo real con Supabase Realtime (`postgres_changes`)
- Panel rápido de stock desde el POS y badge de stock bajo

### Vouchers
- Edenred (regiones), Pluxe (Región Metropolitana) y Junaeb (sucursales habilitadas)
- Toggles independientes por método y selector de región

> **Roadmap, no implementado:** la integración con **n8n** aparece hoy solo como placeholder
> "próximamente" en `/admin/integraciones`. No hay automatizaciones n8n en el código.

---

## Stack tecnológico

| Capa | Tecnología |
|------|-----------|
| Framework | Next.js 16 (App Router, webpack), React 19, TypeScript (strict) |
| Estilos | Tailwind CSS v4 (tema en `src/app/globals.css`) |
| Base de datos | Supabase (PostgreSQL) con Row-Level Security |
| Autenticación | Supabase Auth SSR (`@supabase/ssr`) + RBAC |
| Realtime | Supabase Realtime (`postgres_changes`) |
| DTE / SII | Motor propio: Node-Forge, XML-Crypto, CAF, PFX |
| IA | Gemini 1.5 Flash (OCR de facturas de proveedor) y OpenAI (descripciones) |
| Rate limiting | Upstash Redis (`@upstash/ratelimit`) |
| Testing | Jest (unitario) y Playwright (e2e) |
| Infraestructura | Vercel + Supabase |

---

## Requisitos

| Requisito | Versión | Dónde está fijada |
|---|---|---|
| Node.js | **24** | `.nvmrc` (lo usan `ci.yml` y `sii-env-check.yml`) |
| npm | el que trae Node 24 | `package-lock.json` (`npm ci`) |
| Git | cualquiera reciente | — |

No hace falta Docker ni una base local: el desarrollo apunta a un proyecto Supabase.

> **Deuda conocida:** `.github/workflows/deploy.yml` fija `node-version: 22`, mientras que
> `.nvmrc` y el CI usan 24. Está anotado en el informe de reconciliación; no se tocó CI en
> esta tarea.

**Windows:** el desarrollo por subdominio (`http://<tienda>.localhost:3000`) necesita el shim
de DNS que ya corre `npm run dev`. El detalle está en
[`docs/operacion/DEV_LOCALHOST_WINDOWS.md`](./docs/operacion/DEV_LOCALHOST_WINDOWS.md).

---

## Inicio rápido

```bash
# 1. Dependencias (respeta el lockfile)
npm ci

# 2. Variables de entorno
cp .env.example .env.local
#    completar Supabase (URL, anon key, service role) y SII_ENCRYPTION_KEY

# 3. Verificar el contrato de variables antes de arrancar
npm run env:check

# 4. Servidor de desarrollo (incluye el shim de DNS para *.localhost)
npm run dev
```

La app queda en `http://localhost:3000`. Entrar por `http://<tienda>.localhost:3000` requiere
el shim; sin él, el SSR del subdominio falla en Windows.

---

## Variables de entorno

La plantilla ejecutable es [`.env.example`](./.env.example) y el inventario completo
(propósito, entornos, origen de cada valor y rotación) está en [`docs/env.md`](./docs/env.md).

**Obligatorias en todos los entornos** (la app no arranca sin ellas):

```
NEXT_PUBLIC_SUPABASE_URL        NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY       NEXT_PUBLIC_ROOT_ORIGIN
```

**Obligatorias en staging y producción** (las valida el gate y el arranque):

```
SECURITY_SALT                   SII_ENCRYPTION_KEY (exactamente 32 caracteres)
UPSTASH_REDIS_REST_URL          UPSTASH_REDIS_REST_TOKEN
```

**Obligatorias solo en producción:**

```
DEV_TOKEN_SECRET                BLUMI_SANDBOX_URL
```

El resto son opcionales o recomendadas y se avisan sin abortar. Hay dos capas de validación:

| Capa | Archivo | Cuándo corre |
|---|---|---|
| Runtime / build | `src/lib/env.ts` + `src/instrumentation.ts` + `next.config.ts` | `next build` y arranque del servidor |
| Gate de despliegue | `scripts/check-env.mjs` + `scripts/lib/env-schema.mjs` | `npm run env:check[:staging\|:prod]` |

```bash
npm run env:check            # local (.env.local)
npm run env:check:staging    # staging
npm run env:check:prod       # producción
```

> La plantilla **falla a propósito** si se usa tal cual: los placeholders se detectan como
> inválidos. Copiarla a producción sin reemplazarlos aborta el gate.

Los secretos de pago (Flow, Webpay/Transbank, Blumi) **no** son variables de entorno: viven
cifrados por tienda (AES-256-GCM) en la tabla `settings`.

---

## Scripts

Los 24 scripts de `package.json`:

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con el shim de DNS para `*.localhost` |
| `npm run dev:dns:check` | Verifica la resolución de `*.localhost` sin levantar Next |
| `npm run build` | Build de producción (`next build --webpack`) |
| `npm run start` | Sirve el build de producción |
| `npm run lint` | ESLint (en CI es informativo, no bloqueante) |
| `npm run design:check` | Chequeo de contraste de la paleta (`scripts/check-contrast.mjs`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Jest en modo watch local |
| `npm run test:ci` | Jest `--ci --forceExit` (el que corre el CI) |
| `npm run test:watch` | Jest en watch explícito |
| `npm run test:e2e` | Playwright (`tests/e2e`) |
| `npm run sii:env:check` | Valida certificado, CAF, RUT emisor y ambiente SII |
| `npm run sii:env:check:net` | Igual, más conectividad contra los hosts del SII |
| `npm run sii:dev:fixtures` | Genera fixtures locales del motor DTE |
| `npm run env:check` | Gate de variables para local |
| `npm run env:check:staging` | Gate de variables para staging |
| `npm run env:check:prod` | Gate de variables para producción |
| `npm run db:plan` | Plan de migraciones contra staging (sin aplicar) |
| `npm run db:migrate` | Aplica migraciones en staging |
| `npm run smoke` | Smoke test post-deploy (`/api/health`) |
| `npm run deploy:dry` | Deploy a staging en dry-run |
| `npm run deploy:staging` | Deploy a staging |
| `npm run deploy:production` | Deploy a producción |
| `npm run rollback:list` | Lista los deployments disponibles para rollback |

---

## Tests y gates de CI

El workflow [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) corre en cada push a
`main`/`master` y en cada PR:

| Paso | ¿Bloquea? |
|---|---|
| `npm ci` | Sí |
| Preflight de variables (`check-env --target local`) | Sí |
| `npm run typecheck` | Sí |
| `npm run test:ci` | Sí |
| `npm run build` | Sí |
| `npm run lint` | **No** (`continue-on-error`, deuda declarada en `docs/operacion/CI.md`) |

Antes de abrir un PR, el mínimo es `npm run typecheck && npm run test:ci && npm run build`.
El detalle de branch protection y dummies de CI está en
[`docs/operacion/CI.md`](./docs/operacion/CI.md).

---

## Estructura del repositorio

```
src/
  app/            Rutas (App Router): (shop), (pos), (cart), (portal), (auth), admin, api, developer
  components/     UI reutilizable (POS, admin, layout, shop)
  lib/            Dominio: env, sii/, payments/, ai/, supabase, crypto, ratelimit
  sections/       Secciones de landing/editor
  providers/      Context providers (tema, editor)
  stores/         Estado cliente (zustand)
  proxy.ts        Multi-tenancy: resolución de tienda + RBAC + SSO
scripts/          Gates y herramientas (env, migraciones, deploy, smoke, SII)
supabase/         migrations/, rollbacks/ y verify/
tests/e2e/        Playwright
docs/             Documentación (índice en docs/README.md)
public/           Assets estáticos
fixtures/         Datos de prueba
pruebas-local/    Material de pruebas locales (certificados de test, XML)
```

---

## Documentación

**Índice completo: [`docs/README.md`](./docs/README.md).**

En la raíz quedan solo los archivos vivos del protocolo:

| Documento | Descripción |
|---|---|
| [`README.md`](./README.md) | Esta portada: requisitos, arranque, scripts y gates |
| [`BITACORA.md`](./BITACORA.md) | Historial completo de cambios |
| [`TASK_HANDOFF.md`](./TASK_HANDOFF.md) | Tarea activa del protocolo Arquitecto/Constructor |
| [`YAHPOS Kanban.md`](./YAHPOS%20Kanban.md) | Backlog y estado del progreso |

`AGENTS.md` y `CLAUDE.md` existen en el checkout del dueño pero están **ignorados por git**
(`.gitignore` líneas 86–87): no se versionan y por eso no se enlazan acá.

Puntos de entrada por tema:

| Si querés… | Leé |
|---|---|
| Entender el proyecto desde cero | [`docs/guias/EMPIEZA_AQUI.md`](./docs/guias/EMPIEZA_AQUI.md) |
| Saber cómo está cableado | [`docs/arquitectura/ARCHITECTURE.md`](./docs/arquitectura/ARCHITECTURE.md) |
| Operar el deploy | [`docs/operacion/DEPLOY.md`](./docs/operacion/DEPLOY.md) |
| Configurar variables | [`docs/env.md`](./docs/env.md) |
| Entender pagos y vouchers | [`docs/arquitectura/PAYMENTS-ARCHITECTURE.md`](./docs/arquitectura/PAYMENTS-ARCHITECTURE.md) |
| Ver la deuda y las auditorías | [`docs/auditorias/PROJECT_CLEANUP_REPORT.md`](./docs/auditorias/PROJECT_CLEANUP_REPORT.md) |

---

## Deploy

La fuente única del procedimiento es [`docs/operacion/DEPLOY.md`](./docs/operacion/DEPLOY.md).
El orden que resumen los scripts es:

1. `npm run env:check -- --target production` con las variables del entorno
2. `npm run build`
3. `npm run db:plan` y luego `npm run db:migrate` (solo con autorización; el target de los
   scripts es staging por defecto)
4. `npm run deploy:dry` → `npm run deploy:staging` / `npm run deploy:production`
5. `npm run smoke` contra `/api/health`

Ningún paso de este README reemplaza al runbook: las migraciones y el deploy a producción
requieren autorización explícita del dueño.

---

## Convención de commits

```
feat:      Nueva funcionalidad
fix:       Corrección de bug
refactor:  Refactorización de código
docs:      Documentación
style:     Cambios de estilo (CSS, formato)
perf:      Mejora de rendimiento
test:      Tests
chore:     Tareas de mantenimiento
```

---

## Licencia

Uso interno — YAHPOS! SpA

---

*Desarrollado con ❤️ en la Patagonia Chilena.*
