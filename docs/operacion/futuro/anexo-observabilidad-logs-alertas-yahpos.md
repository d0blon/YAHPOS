# Observabilidad, logs y alertas de bajo costo — YAHPOS!

- **Estado:** propuesta de diseño. **No implementado** (nada de lo descrito acá está en el código todavía).
- **Fecha:** 2026-12-01. **Autor:** perfil `infra` (tarjeta `t_17aa3e8a`).
- **Alcance:** errores frontend/backend, logs, disponibilidad, umbrales de alerta, canales, privacidad/PII, costos y runbook.
- **Tarjetas relacionadas:** `t_853c50bc` (backups Supabase/Storage), `t_917d69ab` (email transaccional), `t_1e8d8202` (consolidación en `docs/infra-propuesta.md`).
- **Regla de lectura:** todo dato de proveedor está citado con `[n]`; todo dato del repo está respaldado con ruta de archivo o medición. Lo que no pude verificar está marcado **no verificado**.

---

## 0. Resumen ejecutivo

**Hoy no hay observabilidad externa.** El proyecto no tiene Sentry ni librería de logs estructurados (`package.json` sin `@sentry/*`, `pino`, `winston`), y el hosting es **Vercel Hobby** (verificado con `vercel teams ls`), donde los *runtime logs* se retienen **1 hora**.[3][14] Supabase retiene logs **1 día** en Free y 7 días en Pro.[6] Es decir: si un cliente reporta un error de ayer, hoy no hay nada que consultar.

**Recomendación (Fase 1, costo US$0/mes):**

| Pieza | Herramienta | Free tier que alcanza para esta etapa |
|---|---|---|
| Errores client/server/edge | **Sentry Developer** | 5.000 errores/mes, 30 días de retención, 1 usuario, alertas por email.[1] |
| Disponibilidad + alertas a Slack | **Better Stack** (free) | 10 monitores/heartbeats, chequeo cada 3 min, alertas Slack + email, 1 status page.[4][15] |
| Logs de aplicación (debug inmediato) | **Vercel runtime logs** (nativo) | 1 hora en Hobby.[14] |
| Logs de base de datos/Auth | **Supabase Logs** (nativo) | 1 día en Free, 7 días en Pro.[6] |
| Cron/heartbeat (solo si se programa la purga) | **Healthchecks.io** (free) | 20 jobs, 100 entradas por job.[9] |

**Costo Fase 1: US$0/mes.** No requiere cambiar de plan en Vercel ni en Supabase.

**Cuándo pagar (Fase 2):** cuando se contrate **Supabase Pro (US$25/mes)** —que la propuesta de backups va a necesitar igual— se suman 7 días de logs y backups diarios.[2] Sentry Team (US$26/mes) solo se justifica si se necesita Slack dentro de Sentry o más de un usuario.[1] Total mínimo Fase 2: **US$25/mes** (Supabase Pro + Sentry free + Better Stack free).

**Riesgo principal del free tier:** Sentry **descarta** los eventos que superan la cuota (no cobra, pero se pierde visibilidad justo durante el incidente).[20] Mitigación en §5 y plan B en §3.4.

---

## 1. Estado actual medido (no supuesto)

| Hecho | Evidencia |
|---|---|
| Next.js `^16.4.6`, React `19.2.4`; 70 rutas API bajo `src/app/api` | `package.json`; `find src/app/api -name route.ts \| wc -l` → 70 |
| No hay Sentry ni logger estructurado | `grep` de `@sentry/*`, `pino`, `winston`, `logtail`, `posthog` en `package.json` → sin resultados |
| 224 llamadas a `console.error`/`console.warn` en `src` | `grep -rn "console\.\(error\|warn\)" src \| wc -l` → 224 |
| Existe hook de arranque de Next | `src/instrumentation.ts` exporta solo `register()` con `assertEnv({ phase: 'runtime' })` |
| Existe un health check **real** (consulta la DB) | `src/app/api/health/route.ts`: consulta `subscription_tiers`, responde **503** si Supabase falla |
| Existe liveness barato | `src/app/api/ping/route.ts`: `{ "message": "pong" }` sin DB |
| Producción responde OK (2026-12-01 09:28 UTC) | `GET https://yahpos.cl/api/health` → 200 en 0,82 s; `{"ok":true,"db":"supabase","checks":{"db":"ok"},"env":"production","release":"unknown","region":"iad1","uptimeSeconds":360}` |
| `release` del health sale `unknown` | El código lee `VERCEL_GIT_COMMIT_SHA`, que no está expuesto al runtime; hay que habilitar *System Environment Variables* o inyectar `SENTRY_RELEASE` |
| Vercel: team **hobby**, proyecto `austral-market-next`, prod `https://yahpos.cl`, Node 26.x | `vercel teams ls`, `vercel project ls` |
| 15 variables de entorno en Production; **ninguna** de Sentry | `vercel env ls production` |
| `vercel.json` no declara `crons` | `git show main:vercel.json` |
| La purga de consentimiento exige `CRON_SECRET` y falla cerrado (503) | `src/app/api/consent/purge/route.ts` |
| CSP con nonce por request, `connect-src` cerrado | `src/proxy.ts:33` (lista literal, sin host de Sentry) |
| El gate de variables es estricto y bloqueante | `scripts/check-env.mjs`, `scripts/lib/env-schema.mjs` (`required`/`recommended`/`optional`), `src/lib/env.ts:130` (`ENV_SPEC`) |
| Hay 3 workflows de CI y ninguno programado | `.github/workflows/{ci,deploy,sii-env-check}.yml`, sin `schedule` |

**Lo que esto implica:** el insumo para alertar ya existe (`/api/health` distingue caída de la app de caída de la DB), pero **nadie lo está mirando** y no hay retención de errores. La brecha no es instrumentar más, es (a) capturar errores con contexto y (b) mirar disponibilidad con alertas.

---

## 2. Matriz comparativa

Precios en USD, sin impuestos, relevados el 2026-12-01. "Retención" = ventana de consulta del free tier.

### 2.1 Errores de aplicación

| Herramienta | Free tier | Retención | Alertas en free | Primer escalón pago | Encaje Next.js |
|---|---|---|---|---|---|
| **Sentry Developer** | 5.000 errores/mes, 5 GB logs, 5 M spans, 50 replays, 1 monitor uptime, 1 cron, 20 metric monitors, 1 usuario.[1] | 30 días.[1] | **Solo email**; integraciones (Slack/API) son Team.[1] | Team US$26/mes (anual): 50 k errores, usuarios ilimitados, 90 días.[1] | SDK oficial `@sentry/nextjs`, requiere Next ≥14 y Node ≥20.19; wizard `npx sentry@latest init` o setup manual.[7] |
| **Better Stack (Errors)** | 100.000 excepciones/mes, 5.000 replays, 90 días de retención.[4] | 90 días.[4] | Slack + email.[4] | Nano US$30/mes (US$25 anual) por 40 GB logs/traces/métricas con 30 días.[4] | Compatible con **SDK de Sentry**: se cambia el DSN al endpoint de Better Stack.[21] |
| **GlitchTip (hosted)** | 1.000 eventos/mes, 30 días.[10] | 30 días.[10] | Email (integración Slack disponible según plan) — **no verificado en free**. | Small US$15/mes: 100 k eventos, 90 días.[10] | SDK Sentry-compatible. |
| **GlitchTip (self-hosted)** | Software libre, sin cuota; corre en un VPS propio. | La que configures. | Las que configures. | ~US$5/mes de VPS + operación. | SDK Sentry-compatible; control total de PII. |

### 2.2 Uptime / disponibilidad

| Herramienta | Free tier | Frecuencia | Retención | Alertas en free | Primer escalón |
|---|---|---|---|---|---|
| **Better Stack Uptime** | 10 monitores + heartbeats, 1 status page.[4] | **3 min** en free; 30 s en pagos.[15] | Historial en el panel (no publicado en la página de precios) — **no verificado**. | **Slack + email**.[4] | Responder US$34/mes (US$29 anual); monitores extra US$25/50.[4] |
| **UptimeRobot** | 50 monitores, 1 status page, solo 5 integraciones, sin créditos SMS.[5] | 5 min.[5] | 3 meses.[5] | Email; SMS/voz son créditos aparte.[5] | Solo US$13/mes mensual / US$12 anual: chequeo 60 s, SSL/DNS/API.[5] |
| **Sentry Uptime** | 1 monitor incluido en Developer.[1] | Configurable (**no verificado** el mínimo en free). | Igual que Sentry (30 días).[1] | Email.[1] | Monitor extra US$1/mes.[20] |
| **Healthchecks.io** | 20 jobs, 100 entradas por job.[9] | Heartbeat (lo llama tu job). | 100 entradas por job.[9] | Email/Slack/webhook. | Supporter US$5; Business US$20 (100 jobs, SMS/voz).[9] |

### 2.3 Logs

| Herramienta | Free tier | Retención | Cómo se ingesta | Costo de escala |
|---|---|---|---|---|
| **Vercel runtime logs** | Incluido en Hobby. | **1 hora** (Hobby); 1 día en Pro; 30 días con Observability Plus (solo Pro/Enterprise).[14] | Nativo. | Pro US$20/mes; Observability Plus es add-on de Pro/Enterprise.[3][14] |
| **Vercel Drains** | **No disponible en Hobby** (requiere Pro/Enterprise).[18] | Depende del destino. | Drain nativo (logs/traces/analytics). | US$0,50/GB drenado.[18] |
| **Supabase Logs** | Incluido. | **1 día** Free, 7 días Pro, 28 Team, 90 Enterprise.[6] | Nativo (Studio/CLI). | Pro US$25/mes.[2] |
| **Supabase Log Drains** | **Solo Pro/Team/Enterprise**.[19] | Depende del destino. | Custom endpoint, OTLP, Loki, S3, Datadog, Sentry Logs, Axiom, Syslog.[19] | Desde US$60 por drain/proyecto + eventos/egress.[2][19] |
| **Axiom Personal** | 500 GB/mes de carga, 10 GB-horas de query, 25 GB de storage.[11] | 30 días.[11] | API/OTLP o drain de Supabase. | Cloud US$25/mes de plataforma + uso.[11] |
| **Grafana Cloud Free** | Todos los servicios con límites de uso.[12] | 14 días (métricas, logs, trazas, perfiles).[12] | Loki/OTLP o drain de Supabase. | Pro desde US$19/mes + uso; 30 días de logs.[12] |

**Conclusión de la matriz de logs:** con Vercel Hobby **no hay forma nativa de retener más de 1 hora** ni de drenar logs.[18] Cualquier retención mayor exige (a) Vercel Pro, (b) Supabase Pro + drain de US$60, o (c) enviar logs desde el código a un proveedor externo. Para la etapa actual, **no conviene ninguna**: Sentry ya incluye 5 GB de logs con 30 días[1] y alcanza para lo que se loguee a propósito.

---

## 3. Stack recomendado

### 3.1 Arquitectura (Fase 1)

```
Navegador ──(errores JS)──────────────► Sentry (US o EU)  ──email──► dueño
   │                                        ▲
   │  CSP connect-src debe permitir         │ errores 5xx / onRequestError
   ▼                                        │
Vercel Hobby ── Next.js 16 (70 rutas API) ──┘
   │  runtime logs (1 h)  ◄── debug inmediato con `vercel logs`
   │
   ├── Supabase (Postgres/Auth/Storage) ── logs nativos (1 día Free / 7 días Pro)
   │
   └── /api/health  y  /api/ping  ◄── Better Stack (cada 3 min) ──Slack/email──► dueño
```

### 3.2 Decisiones concretas

1. **Sentry Developer (free)** para errores. Es el único de la lista con SDK oficial de Next.js App Router, source maps y agrupación madura.[7] Se configura con PII apagada (§5) y sin replays.
2. **Better Stack free** para uptime y alertas a Slack. El free de Sentry **no manda Slack**;[1] el de Better Stack sí, y además da status page.[4] Se usan 4 monitores (§6.4) de los 10 disponibles.
3. **Logs: nativos, sin drain.** Vercel 1 h + Supabase 1 día.[6][14] Se compensa con `Sentry.logger` para los eventos que importan (pagos, SII, auth) en vez de loguear todo.
4. **No se activa** Session Replay, Tracing ni Profiling en Fase 1: consumen cuota y son la principal vía de fuga de PII.
5. **No se toca** Vercel Pro ni Supabase Pro por observabilidad. Si se contrata Supabase Pro (por backups), la retención de logs sube a 7 días sin costo extra de observabilidad.[2]

### 3.3 Por qué no las otras

- **UptimeRobot free**: 5 min de intervalo y 50 monitores, pero sin Slack claro en free y con retención de 3 meses.[5] Es el plan B si Better Stack molesta; no vale pagar Solo (US$13) solo por 60 s.
- **Axiom / Grafana Cloud**: excelentes para logs, pero en Hobby no hay drain nativo[18] y habría que construir un shipper propio. Quedan para Fase 3.
- **GlitchTip self-hosted**: única opción con control total de PII, pero agrega un VPS que operar. Se documenta como salida si el cliente exige que ningún dato salga del país.

### 3.4 Plan B si se agota la cuota de Sentry

Sentry descarta eventos al superar cuota y **se pierde visibilidad hasta el próximo ciclo**.[20] Si eso pasa:

1. Inmediato: silenciar el issue ruidoso (`Ignore`/`Mute`), bajar `tracesSampleRate` a 0 y revisar `ignoreErrors`.
2. Estructural: migrar a **Better Stack Errors** —100 k excepciones/mes, 90 días, Slack— cambiando solo el DSN, porque usa el mismo SDK de Sentry.[21] El costo del cambio es una variable de entorno, no una reescritura.

---

## 4. Qué monitorear: catálogo de señales y umbrales

### 4.1 Disponibilidad

| ID | Señal | Dónde se mide | Umbral de alerta | Severidad | Canal |
|---|---|---|---|---|---|
| A1 | `/api/health` deja de devolver 200 o `ok != true` | Better Stack (keyword `"ok":true`) | **2 chequeos consecutivos** (≈6 min con 3 min de intervalo) | S1 | Slack + email |
| A2 | `/api/ping` deja de devolver 200 | Better Stack | 3 consecutivos (≈9 min) | S1 | Slack + email |
| A3 | Home de la tienda no devuelve 200 o pierde el keyword | Better Stack | 2 consecutivos | S2 | Slack |
| A4 | Certificado SSL o dominio por vencer | Better Stack (SSL/domain check) | 30/14/7 días | S3 | Email |
| A5 | Latencia de `/api/health` > 3 s sostenida | Better Stack (response time) | 3 chequeos | S3 | Email |

**Por qué A1 y A2 separados:** `/api/health` consulta Supabase; `/api/ping` no. Si cae A1 y A2 sigue verde, el problema es la base (o sus credenciales), no Vercel. Eso ahorra los primeros 5 minutos del incidente.

**Por qué 2 fallos y no 1:** con chequeo cada 3 min, 1 fallo aislado puede ser un cold start o un blip de red. Dos fallos consecutivos dan ~6 min de detección y evitan despertar por ruido.

### 4.2 Errores de aplicación (Sentry)

| ID | Señal | Configuración | Umbral | Severidad |
|---|---|---|---|---|
| E1 | Issue **nuevo** en `environment=production` | Issue alert | 1 evento | S2 (S1 si la ruta está en §4.5) |
| E2 | Issue existente disparado en volumen | Issue alert | ≥20 eventos en 10 min | S2 |
| E3 | Tasa de 5xx | Metric alert sobre eventos con `http.status_code:500` | ≥50 en 15 min (o >1 % de requests si se habilita tracing/logs) | S1 |
| E4 | Errores en pagos | Filtro `transaction:/api/payments/*` | ≥3 en 15 min | S1 |
| E5 | Errores SII/DTE | Filtro `transaction:/api/sii/*` | ≥1 en 30 min | S1 |
| E6 | Fallos de autenticación | Filtro `transaction:/api/auth/*` | ≥5 en 10 min | S2 |
| E7 | Saturación de rate limit | `http.status_code:429` | >50 en 10 min | S3 |
| E8 | Error de arranque por env faltante | `assertEnv` lanza en `register()` | 1 evento | S1 |

E8 es específico de este repo: si un deploy sale sin una variable obligatoria, `src/instrumentation.ts` hace fallar el arranque. Sin Sentry eso se ve como "la app no anda" sin mensaje; con Sentry llega el error exacto.

### 4.3 Base de datos e infraestructura

| ID | Señal | Dónde | Umbral | Severidad |
|---|---|---|---|---|
| D1 | Errores de conexión/pooler agotado | Supabase Logs (`Postgres`, `pooler`) o Sentry (errores de `@supabase/*`) | ≥5 en 5 min | S1 |
| D2 | Consultas lentas sostenidas | Supabase Logs / `pg_stat_statements` | p95 > 1 s por 15 min | S3 (revisión diaria) |
| D3 | Disco o CPU al límite | Alertas nativas de Supabase | disco >80 %, CPU >90 % 15 min | S2 |
| D4 | Proyecto Supabase pausado (Free) | A1 fallando con `ok:false` | — | S1 |

D4 es un riesgo real del plan Free: los proyectos se pausan tras una semana de inactividad.[2] A1 lo detecta, pero la alerta llega cuando ya está caído; la mitigación estructural es pasar a Pro.

### 4.4 Jobs y procesos

| ID | Señal | Dónde | Umbral | Severidad |
|---|---|---|---|---|
| J1 | Purga de consentimiento sin ejecutarse | Healthchecks.io (ping al final del job) | sin ping en 25 h | S3 |
| J2 | Purga falla cerrada por secreto ausente | Sentry (503 de `/api/consent/purge`) | 1 evento | S3 |

**Ojo:** hoy `vercel.json` **no declara `crons`** y en Hobby los cron jobs solo pueden correr **una vez al día** con precisión de ±59 min.[13] J1 solo aplica si se programa la purga (por ejemplo con Vercel Cron diario o un scheduler externo).

### 4.5 Rutas críticas (prioridad de triage)

Estas rutas concentran dinero y obligaciones tributarias; un error acá es S1 aunque sea un solo evento:

- Pagos: `/api/payments/webpay/{create,commit,status}`, `/api/payments/mercadopago/{create,status}`, `/api/payments/tuu/{create,status}`.
- Órdenes: `/api/orders`, `/api/orders/[id]`.
- SII/DTE: `/api/sii/documentos*`, `/api/sii/enviar`, `/api/sii/estado/[id]`, `/api/sii/auth/token`, `/api/sii/folios/offline`.
- Auth: `/api/auth/{callback,register,sso,session-sync}`, `/login`.
- Admin/POS: `/api/admin/*`, `/api/cash-sessions*`, `/api/pos/draft`.

### 4.6 Canales y horarios

| Severidad | Definición | Canal | Tiempo de respuesta objetivo |
|---|---|---|---|
| **S1** | Tienda caída, DB caída, pagos o SII sin funcionar | Slack `#alertas-yahpos` + email + (Fase 2) llamada | 30 min en horario hábil; mejor esfuerzo fuera |
| **S2** | Degradación parcial, error nuevo relevante, cuota al 80 % | Slack | 4 h hábiles |
| **S3** | Ruido, tendencia, vencimiento lejano | Email / resumen diario | 1 día hábil |

Con una sola persona no hay on-call 24/7. Se declara explícitamente: **fuera de horario, S1 se atiende cuando se vea la alerta**. Si el negocio exige 24/7, la Fase 2 debe incluir alerta telefónica (Better Stack Responder US$34/mes)[4] o UptimeRobot con créditos de voz.[5]

---

## 5. Privacidad, PII y secretos

### 5.1 Regla base

**A las herramientas externas solo va lo necesario para depurar.** Este proyecto maneja RUT, nombre, email, teléfono, dirección, datos de pago y certificados tributarios. Nada de eso debe viajar a Sentry, Better Stack ni a un drain de logs.

| Dato | ¿Puede salir? | Tratamiento |
|---|---|---|
| RUT, nombre, email, teléfono, dirección | **No** | Scrub en `beforeSend`/`beforeBreadcrumb`; nunca `setUser({email})` |
| Tokens, JWT, cookies de sesión, `Authorization` | **No** | Denylist explícita + denylist nativa del SDK (`auth`, `token`, `password`, …)[8] |
| `SUPABASE_SERVICE_ROLE_KEY`, `SECURITY_SALT`, `SII_ENCRYPTION_KEY`, `CRON_SECRET`, `CONSENT_HASH_SECRET` | **No, jamás** | Solo en Vercel/CI como secretos; nunca en `NEXT_PUBLIC_*` |
| Certificado SII y CAF | **No** | Quedan en Supabase/Storage; nunca en un evento de Sentry |
| IDs internos (`store_id`, `order_id`, `errorId`) | Sí | Son la forma correcta de correlacionar sin identificar a la persona |
| Montos, estado de pago, código de rechazo SII | Sí | Útiles para triage; no son PII por sí solos |

### 5.2 Sentry: el default actual **sí recolecta PII**

El SDK de JavaScript, por defecto, envía identidad del usuario (IP, id, email), cookies, headers, cuerpos HTTP y query params; solo filtra valores cuyas claves coinciden con una denylist incorporada.[7][8] En SDK v11 los defaults de `dataCollection` **siempre** aplican.[8] Por lo tanto, hay que apagar categorías explícitamente:

```ts
// sentry.server.config.ts / sentry.edge.config.ts / instrumentation-client.ts
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  release: process.env.SENTRY_RELEASE,          // ver §6.2: hoy el health reporta "unknown"
  tracesSampleRate: 0,                          // Fase 1: sin tracing (ahorra spans y PII)
  replaysSessionSampleRate: 0,                  // sin replay: graba DOM con datos de clientes
  replaysOnErrorSampleRate: 0,
  sendDefaultPii: false,                        // SDK v10; en v11 manda dataCollection
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { deny: ['authorization', 'cookie', 'x-forwarded-for', 'x-real-ip'] }, response: false },
    httpBodies: [],
    urlQueryParams: { deny: ['token', 'code', 'email', 'rut', 'next'] },
    databaseQueryData: false,
    genAI: { inputs: false, outputs: false },
  },
  maxBreadcrumbs: 50,
  beforeBreadcrumb(breadcrumb) {
    if (breadcrumb.category === 'console') return null   // los console.error llevan objetos con PII
    return breadcrumb
  },
  beforeSend(event) {
    const scrub = (s: string) =>
      s
        .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/g, '[rut]')
        .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
        .replace(/\+?56\s?9\d{8}/g, '[phone]')
    if (event.message) event.message = scrub(event.message)
    if (event.exception?.values) {
      for (const v of event.exception.values) if (v.value) v.value = scrub(v.value)
    }
    return event
  },
})
```

Complementos obligatorios:

- **No usar `Sentry.setUser({ email })`**. Para correlacionar, `Sentry.setTag('store_id', storeId)` y `Sentry.setTag('error_id', errorId)`.
- `ignoreErrors`: `ResizeObserver loop`, errores de extensiones, `Hydration failed` (ruido conocido), y `denyUrls` para `chrome-extension://`.
- **`Sentry.logger` solo para eventos de negocio** (pago aprobado/rechazado, DTE enviado, login fallido) con atributos no personales. No loguear request bodies.

### 5.3 Supabase y Vercel

- **Supabase Auth logs contienen emails** y los logs de Postgres pueden contener valores de sentencias. No habilitar `log_statement=all` con valores; si algún día se activa un drain, excluir `Auth` o scrubbing en destino.[19]
- **Los 224 `console.error` del repo imprimen objetos completos.** Un `console.error('error', order)` puede volcar RUT y dirección a los logs de Vercel. Propuesta: helper `safeLog(scope, event, fields)` que serialice solo una allowlist de campos y calcule un hash corto para identificadores. Es un cambio de código, no de infra (§7, paso 8).
- **La CSP actual bloquearía a Sentry.** `src/proxy.ts:33` define `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://maullin.sii.cl https://palena.sii.cl https://*.vercel-storage.com`. El SDK de browser postea al host de ingesta del DSN (`o<org>.ingest.sentry.io`, o `*.ingest.us.sentry.io` / `*.ingest.de.sentry.io` según la región; **confirmar el host exacto al crear el proyecto**): si no se agrega a `connect-src`, **los eventos del navegador se pierden en silencio**. Alternativa sin tocar CSP: usar el túnel del SDK (`tunnelRoute`), que envía los eventos al propio dominio. `src/proxy.ts` es zona roja: requiere autorización del dueño.

### 5.4 Región de datos y marco legal

- Sentry obliga a elegir **US (Iowa)** o **EU (Frankfurt)** al crear la organización y **no se puede cambiar después**.[17] Recomendación: **EU** si se quiere jurisdicción europea; **US** si se prioriza cercanía a `iad1` (donde hoy corre la función, medido en `/api/health`). La decisión se toma una vez.
- Sentry y Better Stack pasan a ser **encargados de tratamiento**. Hay que agregarlos al inventario de proveedores de `docs/legal/POLITICA_DE_PRIVACIDAD.md` y firmar/aceptar su DPA. La política ya distingue responsable/encargado (ver `docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md`), así que el cambio es de contenido, no de estructura.
- **No activar Session Replay sin revisar el inventario de cookies/almacenamiento**: replay puede escribir en el navegador y grabar DOM con datos de clientes. En Fase 1 queda apagado.
- Retención: Sentry free 30 días,[1] Better Stack logs 3 días y errores 90 días.[4] Declarar esos plazos en la política.
- **Better Stack permite `Anonymize PII` en logs** según su página de precios[4]; si se usa el log drain más adelante, activarlo.

### 5.5 Secretos operativos

| Secreto | Dónde vive | Regla |
|---|---|---|
| `NEXT_PUBLIC_SENTRY_DSN` | Vercel (todos los entornos) | Público por diseño; no es un secreto |
| `SENTRY_AUTH_TOKEN` | Solo build/CI (Vercel env *sensitive* o GitHub Actions secret) | Permite subir source maps; nunca `NEXT_PUBLIC_` |
| `SENTRY_ORG` / `SENTRY_PROJECT` | Build/CI | No secretos |
| Webhook de Slack de Better Stack | Panel de Better Stack | Tratarlo como credencial: quien lo tiene puede postear en el canal |
| URLs de monitoreo | Better Stack | Solo endpoints públicos (`/api/health`, `/api/ping`, `/`); **nunca** con tokens en query string |

---

## 6. Configuración mínima

### 6.1 Dependencias

```bash
npm install @sentry/nextjs
```

Requiere Next ≥14 y Node ≥20.19.[7] El proyecto corre Node 26.x en Vercel (medido), así que cumple.

### 6.2 Archivos

| Archivo | Acción | Nota |
|---|---|---|
| `instrumentation-client.ts` | Crear | Init del SDK de browser con `dataCollection` de §5.2 |
| `sentry.server.config.ts` | Crear | Init Node runtime |
| `sentry.edge.config.ts` | Crear | Init edge runtime |
| `src/instrumentation.ts` | **Modificar, no reemplazar** | Ya existe y hace `assertEnv`; agregar `onRequestError` |
| `next.config.ts` | Modificar | `withSentryConfig(withPWA(nextConfig))` |
| `src/proxy.ts` | Modificar (**zona roja, autorización del dueño**) | Agregar host de ingest a `connect-src` o configurar túnel |
| `src/lib/env.ts` (`ENV_SPEC`) y `scripts/lib/env-schema.mjs` | Modificar | Registrar las variables nuevas como `optional`/`recommended` para no romper `env:check` |
| `.env.example` | Modificar | Documentar las variables (placeholders, sin valores) |
| `src/app/global-error.tsx` | Crear (si no existe) | Captura errores de render del App Router |

`src/instrumentation.ts` actual (14 líneas) exporta solo `register()`. El merge correcto es:

```ts
import * as Sentry from '@sentry/nextjs'
import type { Instrumentation } from 'next'

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { assertEnv } = await import('./lib/env')
  assertEnv({ phase: 'runtime' })
}

// Next 15+/16: captura errores de server components, route handlers y server actions
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  Sentry.captureRequestError(err, request, context)
}
```

`onRequestError` es el hook oficial de Next para reportar errores de servidor a un proveedor externo.[16] Con esto, los 70 route handlers quedan cubiertos sin tocarlos uno por uno.

### 6.3 Variables de entorno

```
# Observabilidad — Sentry (free tier)
# [RECOMENDADA en prod] DSN público del proyecto. Sin ella el SDK no envía nada.
NEXT_PUBLIC_SENTRY_DSN=
# [OPCIONAL] Solo build/CI: sube source maps. Nunca con prefijo NEXT_PUBLIC_.
SENTRY_AUTH_TOKEN=
# [OPCIONAL] Identidad del proyecto para el build.
SENTRY_ORG=
SENTRY_PROJECT=
# [OPCIONAL] Release explícito. Si falta, Sentry usa el SHA que detecte en el build.
SENTRY_RELEASE=
```

Reglas de este repo:

- `NEXT_PUBLIC_SENTRY_DSN` debe quedar `optional` en local y `recommended` en producción en `src/lib/env.ts` y `scripts/lib/env-schema.mjs`; si se marca `required`, **todo build local y el CI fallan** por el gate `env:check`.
- El SDK sin DSN no envía nada (no rompe la app).[8]
- `release`: hoy `/api/health` reporta `"release":"unknown"` porque `VERCEL_GIT_COMMIT_SHA` no está expuesto al runtime. Para que Sentry correlacione deploys hay que habilitar *System Environment Variables* en Vercel o setear `SENTRY_RELEASE` en el build. Sin eso, "¿este error empezó con el deploy de ayer?" no se puede responder.

### 6.4 Monitores de Better Stack

| Nombre | URL | Tipo | Configuración |
|---|---|---|---|
| `yahpos · health (DB)` | `https://yahpos.cl/api/health` | HTTP + keyword | keyword `"ok":true`; 200 esperado; 3 min; alerta a los 2 fallos; recovery a 1 éxito |
| `yahpos · ping` | `https://yahpos.cl/api/ping` | HTTP + keyword | keyword `pong`; 3 min; alerta a los 3 fallos |
| `yahpos · tienda` | `https://yahpos.cl/` | HTTP | 200; 3 min; alerta a los 2 fallos |
| `yahpos · SSL` | `yahpos.cl` | SSL/domain | aviso 30/14/7 días |

Canales: integración Slack (`#alertas-yahpos`) + email del dueño. Status page: opcional; si se publica, no exponer detalles internos (solo "operativo/degradado").

### 6.5 Healthchecks (solo si se programa la purga)

Si la purga de consentimiento se agenda (Vercel Cron diario en Hobby o scheduler externo),[13] el job debe hacer `GET https://hc-ping.com/<uuid>` al terminar. Alerta si no hay ping en 25 h. Sin cron configurado, **no aplica**.

---

## 7. Pasos de implementación

Ordenados para poder mergear de a uno. "Owner" es sugerencia de perfil, no asignación.

| # | Paso | Archivos | Owner | Verificación |
|---|---|---|---|---|
| 1 | Decidir región de Sentry (US/EU, irreversible)[17] y crear org + proyecto + DSN | — | dueño | DSN a mano |
| 2 | Crear canal Slack `#alertas-yahpos` e integrarlo en Better Stack | — | dueño | Mensaje de prueba |
| 3 | Instalar `@sentry/nextjs` y crear los 3 archivos de init + `global-error.tsx` | `package.json`, `instrumentation-client.ts`, `sentry.{server,edge}.config.ts`, `app/global-error.tsx` | infra/frontend | `npx tsc --noEmit` |
| 4 | Merge de `onRequestError` en el instrumentation existente | `src/instrumentation.ts` | infra | `npm run build` |
| 5 | Envolver config con `withSentryConfig` **respetando** `withPWA` y `assertEnv` | `next.config.ts` | infra | `npm run build` |
| 6 | CSP: agregar host de ingest a `connect-src` **o** túnel | `src/proxy.ts` (**zona roja**) | infra + dueño | `curl -sI https://…/` y ver el header |
| 7 | Registrar variables en el contrato de env y documentarlas | `src/lib/env.ts`, `scripts/lib/env-schema.mjs`, `.env.example`, `docs/env.md` | infra/docs | `npm run env:check`, `npm run test:scripts` |
| 8 | Helper `safeLog` y reemplazo gradual de `console.error` con objetos | `src/lib/*` (nuevo), rutas críticas | backend | `npm run lint` |
| 9 | Etiquetar `errorId` en Sentry desde `internalError` | `src/lib/api-utils.ts` | backend | error de prueba con `errorId` visible en Sentry |
| 10 | Crear alertas E1–E8 y monitores A1–A5 | Sentry / Better Stack (UI) | infra | Disparar error de prueba y ver la alerta |
| 11 | Deploy a staging y verificar eventos + ausencia de PII | Vercel | infra | Ver §7.1 |
| 12 | Repetir en producción y actualizar runbook/política | `docs/operacion/`, `docs/legal/` | infra/docs | Checklist §7.2 |

### 7.1 Verificación de que no se filtra PII

1. Provocar un error que incluya un email y un RUT en el mensaje (en staging).
2. Abrir el evento en Sentry → pestaña **JSON**: no debe aparecer el email, el RUT ni el header `authorization`.
3. Revisar `cookies`, `request.data`, `user` y `breadcrumbs`: deben estar vacíos o filtrados.
4. Confirmar que el evento del **browser** llegó (si no, la CSP está bloqueando).
5. Confirmar que el evento del **servidor** llegó con stack legible (source maps subidos).

### 7.2 Gates del repo (obligatorios antes de mergear)

```bash
npm run lint
npx tsc --noEmit
npm run build
npm run env:check
npm run test:scripts
npm run smoke          # contra el deployment de staging
```

Nada de esto se ejecutó en esta tarjeta: la propuesta no modifica código. **No verificado** hasta que se implemente.

### 7.3 Rollback

- **Sentry:** quitar `NEXT_PUBLIC_SENTRY_DSN` del entorno → el SDK no envía nada y la app sigue igual.[8] Rollback de código con `vercel rollback` o `npm run rollback:list`.
- **Better Stack:** pausar monitores desde el panel; no afecta a la app.
- **CSP:** si se agrega el host de ingest y algo se rompe, revertir el commit de `src/proxy.ts` (zona roja: coordinado con el dueño).

---

## 8. Runbook de respuesta a alertas

### 8.1 Primeros 5 minutos (cualquier alerta S1)

1. **Confirmar que es real:** `curl -s -o /dev/null -w "%{http_code} %{time_total}\n" https://yahpos.cl/api/health` y lo mismo con `/api/ping`.
2. **Mirar Sentry** (Issues, filtro `environment:production`, última hora): ¿hay un issue nuevo que coincida con el inicio?
3. **Mirar Vercel** (Deployments): ¿hubo deploy en los últimos 30 min? `vercel ls`.
4. **Mirar Supabase** (Logs → Postgres/API): ¿errores de conexión, pooler, disco?
5. **Decidir:** si el deploy es el sospechoso → rollback primero, investigar después.
6. **Avisar** en el canal con la plantilla de §8.4.

### 8.2 Playbooks

**PB-1 · `/api/health` devuelve 503 (`ok:false`)**
- Síntoma: A1 rojo, A2 verde.
- Diagnóstico: leer el campo `error` del body; Supabase → Logs (Postgres, pooler); verificar estado del proyecto (¿pausado por inactividad en Free?); revisar si hay migración o cambio de credenciales reciente.
- Mitigación: si el proyecto está pausado, reactivar en el dashboard; si es saturación, revisar consultas lentas y conexiones; si es un cambio de keys, restaurar la variable en Vercel y redeploy.
- Cierre: health 200 durante 3 chequeos seguidos.

**PB-2 · 5xx generalizado o sitio caído**
- Síntoma: A2 rojo, o A1+A2 rojos, o E3 disparado.
- Diagnóstico: `vercel ls` / `vercel inspect <deployment>`; logs de la función en los últimos 60 min (recordar que Hobby solo guarda 1 h[14]); buscar E8 (`assertEnv`) — un deploy sin variable obligatoria rompe el arranque.
- Mitigación: `vercel rollback` al último deployment sano; si es variable faltante, cargarla y redeploy.
- Cierre: home 200 + `/api/health` 200 + sin issues nuevos por 30 min.

**PB-3 · Pagos fallando**
- Síntoma: E4 disparado; clientes reportando pagos rechazados.
- Diagnóstico: Sentry → filtrar `/api/payments/*`; revisar credenciales del proveedor (Webpay/MercadoPago/Tuu) y estado del proveedor; revisar `order_id` afectados.
- Mitigación: si es credencial o configuración, corregir y redeploy; si es el proveedor externo, comunicar y ofrecer pago alternativo; **conciliar órdenes** creadas sin pago.
- Cierre: 0 errores nuevos en 30 min y órdenes conciliadas.

**PB-4 · SII/DTE**
- Síntoma: E5; rechazo de DTE, token inválido, folios agotados.
- Diagnóstico: Sentry → `/api/sii/*`; revisar vencimiento del certificado, token de sesión SII, folios disponibles y mensaje de rechazo del SII.
- Mitigación: renovar token/certificado; reintentar el documento (`/api/sii/documentos/[id]/reintentar`); si el SII está caído, esperar y reintentar.
- Cierre: documento aceptado o reintento programado con registro.

**PB-5 · Auth / abuso / 429**
- Síntoma: E6 o E7; usuarios no pueden entrar.
- Diagnóstico: ¿pico de 429 por ataque o límite mal calibrado? Revisar Upstash y `TRUSTED_PROXY_HOPS`; revisar intentos por IP.
- Mitigación: bloquear IP en Vercel Firewall (hasta 10 reglas en Hobby[3]); ajustar límites; nunca desactivar el rate limit en producción (falla cerrado a propósito).

**PB-6 · Job de purga no corre**
- Síntoma: J1 (sin ping en 25 h) o J2 (503).
- Diagnóstico: ¿existe el cron? ¿`CRON_SECRET` está en el entorno? ¿El job responde 503 fail-closed?
- Mitigación: cargar el secreto, corregir el schedule (en Hobby solo diario[13]), o ejecutar la purga manualmente con el bearer token.

**PB-7 · SSL / dominio**
- Síntoma: A4.
- Diagnóstico: fecha de vencimiento, DNS del dominio, certificado de Vercel.
- Mitigación: renovar dominio/certificado; verificar CNAME de tenants.

**PB-8 · Cuota de Sentry agotada**
- Síntoma: Sentry deja de recibir eventos; aviso de cuota.
- Diagnóstico: Settings → Usage; identificar el issue que consumió la cuota.
- Mitigación: `Ignore`/`Mute` del issue, `ignoreErrors`, bajar sampling; si es recurrente, evaluar Better Stack Errors (§3.4).[20][21]

### 8.3 Cierre y postmortem

Para S1/S2: dejar un comentario en la tarjeta o en `docs/operacion/` con (a) línea de tiempo, (b) causa raíz, (c) qué alerta lo detectó y cuánto tardó, (d) acción preventiva con tarjeta propia. Si la alerta no lo detectó (lo reportó un cliente), **ese es el hallazgo**: agregar la señal que faltaba.

### 8.4 Plantilla de aviso

```
[SEV] YAHPOS · <título>
Estado: investigando | mitigado | resuelto
Impacto: <quién/qué>
Inicio: <hh:mm UTC-3>
Detectado por: <alerta/cliente>
Acción en curso: <…>
Próxima actualización: <hh:mm>
```

---

## 9. Costos estimados

Sin impuestos. Precios de lista al 2026-12-01; pueden cambiar.

### 9.1 Fase 1 — hoy (recomendada)

| Ítem | Costo/mes | Límite que se usa |
|---|---|---|
| Sentry Developer | **US$0** | 5 k errores, 30 días, 1 usuario, email[1] |
| Better Stack Free | **US$0** | 10 monitores, 3 min, Slack+email, 1 status page[4][15] |
| Vercel Hobby | **US$0** | logs 1 h[14] |
| Supabase (plan actual) | **US$0** (si es Free) | logs 1 día[6] |
| **Total** | **US$0/mes** | |

### 9.2 Fase 2 — cuando se contrate Supabase Pro (compartido con backups)

| Ítem | Costo/mes | Qué agrega |
|---|---|---|
| Supabase Pro | US$25[2] | 7 días de logs,[6] backups diarios, proyecto sin pausa |
| Sentry Developer | US$0 | igual que Fase 1 |
| Better Stack Free | US$0 | igual que Fase 1 |
| **Total mínimo** | **US$25/mes** | |

Opcionales de Fase 2 (solo si aparece la necesidad):

| Ítem | Costo/mes | Cuándo |
|---|---|---|
| Sentry Team | US$26 (anual)[1] | Slack dentro de Sentry, >1 usuario, 50 k errores |
| Vercel Pro | US$20[3] | drains nativos, logs 1 día, cron por minuto[13][18] |
| Better Stack Nano | US$30 (US$25 anual)[4] | 40 GB logs/traces con 30 días |
| Supabase Log Drain | desde US$60/drain[2] | enviar logs de Supabase a Sentry/Axiom/Loki[19] |
| Better Stack Responder | US$34 (US$29 anual)[4] | alerta telefónica / on-call |

**Techo realista de Fase 2 completa (observabilidad con 30 días de logs y Slack en Sentry):** US$25 + 26 + 30 = **US$81/mes** sin Vercel Pro; con Vercel Pro, **US$101/mes**.

### 9.3 Comparación de alternativas de bajo costo

| Alternativa | Costo/mes | Cuándo tiene sentido |
|---|---|---|
| Solo Better Stack free (errores + uptime + logs) | US$0 | Si se quiere un único proveedor y 100 k excepciones.[4][21] |
| GlitchTip hosted | US$0 → US$15[10] | Si se quiere UI tipo Sentry con 90 días a bajo costo |
| GlitchTip self-hosted | ~US$5 (VPS) + operación | Si no puede salir ningún dato del país |
| Axiom Personal | US$0 (25 GB, 30 días)[11] | Cuando haya drain y se quieran logs consultables |
| Grafana Cloud Free | US$0 (14 días)[12] | Si ya se usa Grafana/Loki |

---

## 10. Supuestos, riesgos y pendientes

### 10.1 Supuestos

1. **Plan Supabase actual desconocido.** No hay CLI ni credenciales en este entorno para consultarlo; los costos cubren Free y Pro.
2. **Volumen bajo:** se asume <5.000 errores/mes y <50 GB/mes de logs. Si un deploy roto entra en loop, 5 k errores se agotan en minutos.
3. **Tráfico de tienda minorista**, sin picos masivos; 3 min de detección es aceptable para la etapa.
4. **Una persona operando:** no hay on-call 24/7.
5. **Precios y free tiers** relevados el 2026-12-01; los proveedores los cambian sin aviso.

### 10.2 Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Cuota Sentry agotada durante un incidente | Ceguera justo cuando más se necesita[20] | Filtros, sampling, plan B Better Stack (§3.4) |
| CSP bloquea el SDK de browser | Se pierden errores de frontend en silencio | Paso 6 de §7 + verificación §7.1.4 |
| PII en breadcrumbs de `console` | Fuga a un tercero | `beforeBreadcrumb` + helper `safeLog` (§5.3) |
| Alert fatigue (una persona) | Se ignoran las alertas | Umbrales conservadores, S3 por email, revisión mensual |
| Alertas solo por email en Sentry free[1] | S1 visto tarde | Better Stack manda Slack para disponibilidad |
| Proyecto Supabase Free pausado | Caída total[2] | A1 lo detecta; pasar a Pro en Fase 2 |
| Región de Sentry mal elegida | Irreversible[17] | Decidir antes de crear la org |
| Dependencia de un proveedor | Migración costosa | SDK Sentry-compatible permite cambiar DSN[21] |

### 10.3 No verificado

- Que `@sentry/nextjs` funcione con **Next 16.4.6 + webpack** en este repo (los docs exigen Next ≥14;[7] no se instaló ni se corrió).
- Que la CSP con nonce permita el túnel del SDK sin cambios adicionales.
- El intervalo mínimo de Sentry Uptime en free (solo se confirmó que incluye 1 monitor[1]).
- La retención exacta de Better Stack Uptime en free (la página de precios no la publica).
- El plan de Supabase y su región.
- Que Vercel exponga `VERCEL_GIT_COMMIT_SHA` al runtime tras habilitar *System Environment Variables* (hoy el health muestra `unknown`).

### 10.4 Próximos pasos sugeridos (tarjetas)

1. **infra:** implementar Sentry + Better Stack (pasos 3–11 de §7) en rama `infra/observabilidad`.
2. **backend:** helper `safeLog` + tag `error_id` en `internalError`.
3. **docs:** actualizar `docs/env.md`, política de privacidad (encargados) y `docs/operacion/` con este runbook.
4. **dueño:** decidir región de Sentry y crear las cuentas (los free tiers no piden tarjeta).

---

## Anexo A · Checklist de aceptación de esta propuesta

- [x] Recomendación concreta con costos estimados y límites de free tier → §3 y §9.
- [x] Lista de eventos/errores a monitorear y umbrales de alerta → §4.
- [x] Consideraciones de PII/secretos → §5.
- [x] Pasos de implementación → §7.
- [x] Runbook de respuesta → §8.
- [x] Matriz comparativa → §2.
- [x] Configuración mínima → §6.
- [x] Supuestos, riesgos y no verificado → §10.

## Anexo B · Comandos útiles

```bash
# Salud y latencia (lo que ve el monitor)
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" https://yahpos.cl/api/health
curl -s https://yahpos.cl/api/health

# Deployments y logs (Vercel CLI)
vercel ls
vercel inspect <deployment-url>
vercel logs <deployment-url>          # retención Hobby: 1 h

# Rollback
npm run rollback:list
vercel rollback

# Gates del repo
npm run lint && npx tsc --noEmit && npm run build && npm run env:check
```

## Anexo C · Fuentes internas citadas

- `src/app/api/health/route.ts`, `src/app/api/ping/route.ts`
- `src/instrumentation.ts`, `next.config.ts`, `src/proxy.ts:33`
- `src/lib/env.ts:130` (`ENV_SPEC`), `scripts/lib/env-schema.mjs`, `scripts/check-env.mjs`
- `src/lib/api-utils.ts` (`internalError`, `errorId`)
- `package.json`, `vercel.json`, `.github/workflows/*`
- `docs/legal/POLITICA_DE_PRIVACIDAD.md`, `docs/legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md`
- `docs/operacion/DEPLOY.md`

## Sources

[1] https://sentry.io/pricing — Sentry — Pricing
[2] https://supabase.com/pricing — Supabase — Pricing
[3] https://vercel.com/pricing — Vercel — Pricing
[4] https://betterstack.com/pricing — Better Stack — Pricing
[5] https://uptimerobot.com/pricing — UptimeRobot — Plans & Pricing
[6] https://supabase.com/docs/guides/observability/logs
[7] https://docs.sentry.io/platforms/javascript/guides/nextjs
[8] https://docs.sentry.io/platforms/javascript/configuration/options
[9] https://healthchecks.io/pricing
[10] https://glitchtip.com/pricing
[11] https://axiom.co/pricing
[12] https://grafana.com/pricing
[13] https://vercel.com/docs/cron-jobs/usage-and-pricing
[14] https://vercel.com/docs/observability/observability-plus
[15] https://betterstack.com/docs/uptime/check-frequency
[16] https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation
[17] https://docs.sentry.io/organization/data-storage-location
[18] https://vercel.com/docs/drains
[19] https://supabase.com/docs/guides/observability/log-drains
[20] https://docs.sentry.io/pricing
[21] https://betterstack.com/docs/errors/collecting-errors/sentry-sdk
