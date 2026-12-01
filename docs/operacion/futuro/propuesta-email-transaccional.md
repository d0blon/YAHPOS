# Email transaccional: proveedor, configuración y plan de implementación

> **Estado:** propuesta para decisión. Nada de esto está implementado todavía.
> **Tarjeta:** `t_917d69ab` (backend) — insumo para la consolidación `t_1e8d8202`.
> **Fecha:** 2026-12-01.
> **Alcance:** correo transaccional de autenticación (Supabase Auth) y de negocio (backend Next.js).
> **Fuera de alcance:** email marketing masivo, SMS/WhatsApp, inbound (recepción) de correo.
>
> **Convención de evidencia:** lo que dice `[R-n]` viene de una fuente citada en §16; lo que dice
> `verificado en repo` se midió en este árbol de trabajo el 2026-12-01. Todo lo demás es
> recomendación, no hecho.

---

## 0. Resumen ejecutivo

**Recomendación: Resend, plan Free ($0/mes) ahora y Pro ($20/mes) cuando se envíen notificaciones
de pedido.**

| Decisión | Valor recomendado | Por qué |
|---|---|---|
| Proveedor | **Resend** | Free tier real (3.000 correos/mes, 100/día, 3 dominios) `[R-1]`; SMTP relay documentado como compatible con Supabase Auth `[R-2][R-3]`; API HTTP para el backend; webhooks firmados para rebotes `[R-5]`; logs de 30 días incluso en Free `[R-1]`. |
| Integración con Supabase Auth | **SMTP custom** apuntando a `smtp.resend.com` | Es la vía soportada y la única que sube el límite de 2 correos/hora del proveedor interno `[R-3][R-4]`. |
| Integración con el backend | **API HTTP de Resend** (`https://api.resend.com`), no SMTP | En serverless (Vercel) el SMTP saliente es frágil; la API es HTTPS, tiene timeout explícito, idempotencia y devuelve un `id` para correlacionar. |
| Dominio de envío | **subdominio dedicado** `notificaciones.<dominio>` | Aísla la reputación del dominio raíz y permite rampa de DMARC sin tocar el correo humano `[R-6]`. |
| Costo fase 1 (solo auth) | **USD 0/mes** | El volumen de auth (≈60 correos/mes) está dos órdenes de magnitud debajo del free tier. |
| Costo fase 2 (auth + pedidos) | **USD 0 → 20/mes** | El límite que muerde no es el mensual (3.000) sino el **diario (100)**: con 3 correos por pedido, se agota a ~33 pedidos/día. |
| Ahorro alternativo | Amazon SES: USD 0,16/1.000 (Essentials) `[R-7]` | Es ~10x más barato en dólares, pero exige cuenta AWS, salida de sandbox (200/día, 1/s, respuesta en ≤96 h `[R-8]`) y SNS para rebotes. No conviene con este volumen. |

### Bloqueante detectado antes de implementar (P0)

El flujo de recuperación de contraseña **no puede completarse hoy** aunque el correo salga bien:

- `src/app/(auth)/recuperar-contrasena/page.tsx:22-24` llama a
  `supabase.auth.resetPasswordForEmail(email, { redirectTo: \`${origin}/auth/v3/reset-password\` })`.
- Ese path **no existe**: `find src/app -type d -name "auth*"` devuelve solo `src/app/api/auth` y
  `src/app/api/sii/auth`; `ls src/app/(auth)` lista `completar-perfil`, `layout.tsx`, `login`,
  `recuperar-contrasena`, `registro`. No hay `src/app/auth/**` ni página de "nueva contraseña".
- `src/proxy.ts` no reescribe ni exceptúa `/auth/v3/*` (`grep -n "auth/v3\|reset" src/proxy.ts`
  → sin coincidencias), así que el enlace cae en 404 o en el guard de `/login`.

Consecuencia: **cualquier inversión en SMTP/DNS queda sin efecto visible para el usuario** hasta que
exista esa página. Es requisito de la fase 1, no una mejora posterior (ver §8.1).

### Segunda deuda verificada: las plantillas de Auth no están versionadas

No existe `supabase/config.toml` (`ls supabase` → `migrations`, `rollbacks`, `smoke_test_*.sql`,
`verify`) y no hay `supabase/functions/`. Las plantillas de correo de Supabase Auth viven **solo en
el dashboard** del proyecto hosteado: no hay fuente de verdad en el repo, ni revisión por PR, ni
posibilidad de recrear staging desde cero. La propuesta las versiona en `docs/email/templates/` y las
aplica por Management API (§7.4).

---

## 1. Estado actual verificado (línea base)

| # | Hecho | Evidencia medida |
|---|---|---|
| 1.1 | El repo no tiene ningún cliente de correo: ni SDK, ni SMTP, ni plantillas. | búsqueda de `resend`, `nodemailer`, `smtp` y `sendEmail` sobre `src/` → **0 archivos**. |
| 1.2 | El registro crea el usuario en Supabase Auth (dispara confirmación por correo si está activa). | `src/app/api/auth/register/route.ts:41` (`supabase.auth.signUp`). |
| 1.3 | La recuperación de contraseña usa el flujo nativo de Supabase Auth. | `src/app/(auth)/recuperar-contrasena/page.tsx:22`. |
| 1.4 | El `redirectTo` de recuperación apunta a una ruta inexistente. | §0, "Bloqueante detectado". |
| 1.5 | Existe un callback server-side para PKCE/SSO, pero es de OAuth, no de recuperación. | `src/app/api/auth/callback/route.ts`; tests en `src/app/api/auth/__tests__/sso-flow.test.ts`. |
| 1.6 | El proyecto ya tiene un patrón de cron fail-closed con `CRON_SECRET` y comparación en tiempo constante. | `src/app/api/consent/purge/route.ts:23-46`. |
| 1.7 | El proyecto ya tiene rate limiting con Upstash (`rateLimit.critical`, `rateLimit.*`). | `src/lib/ratelimit.ts:109`. |
| 1.8 | El contrato de variables de entorno es de **tres capas** y hay gate de deploy. | `src/lib/env.ts` (`ENV_SPEC`), `scripts/lib/env-schema.mjs`, `.env.example`, `docs/env.md`. |
| 1.9 | `NEXT_PUBLIC_SUPPORT_EMAIL` ya existe (nivel `recommended` en producción). | `src/lib/env.ts:181`; `.env.example:83`. |
| 1.10 | No hay configuración local de Supabase (sin `config.toml`), por lo que el correo local no está resuelto. | `ls supabase` (§0). |
| 1.11 | El repo usa `createAdminClient()` para escrituras sin RLS y `createClient()` para lo que debe respetar RLS. | `src/lib/supabase.ts:25` (admin) y `:37` (SSR/RLS). |
| 1.12 | `accepts_marketing` existe en el perfil del cliente (base para separar transaccional de marketing). | `src/app/api/auth/register/route.ts:79` (upsert de `profiles`). |

**Lo que no se pudo verificar en esta sesión** (queda como supuesto, §15):
plan real de Supabase (Free/Pro), estado de "Confirm email" en el proyecto hosteado, existencia de
registros DNS actuales del dominio, y si el dominio raíz ya envía correo por otro proveedor.

---

## 2. Requisitos y volumen

### 2.1 Catálogo de correos

| ID | Correo | Disparador | Ruta de envío | Criticidad | Fase |
|---|---|---|---|---|---|
| A1 | Confirmación de cuenta | `POST /api/auth/register` → `signUp` | Supabase Auth (SMTP) | Alta (sin confirmar no hay cuenta usable) | 1 |
| A2 | Recuperación de contraseña | `/recuperar-contrasena` → `resetPasswordForEmail` | Supabase Auth (SMTP) | Alta | 1 |
| A3 | Cambio de correo (verificación) | `auth.updateUser({ email })` | Supabase Auth (SMTP) | Media | 2 |
| A4 | Notificación de contraseña cambiada | evento de Auth | Supabase Auth (SMTP) | Media (seguridad) | 2 |
| B1 | Pedido confirmado / comprobante | `POST /api/payments/webpay/commit` o `POST /api/orders` | Backend (API) | Alta | 2 |
| B2 | Pedido listo / en camino | cambio de estado de pedido | Backend (API) | Media | 2 |
| B3 | Bienvenida + cómo usar la cuenta | post-confirmación | Backend (API) | Baja | 3 |
| B4 | Suscripción/plan activado | `POST /api/subscriptions` (con pago confirmado) | Backend (API) | Media | 3 |
| C1 | Alerta interna: fallo de envío / rebote duro | webhook + cron | Backend (API) → `soporte@` | Alta (operación) | 1 |
| M1 | Newsletter / cupones | campaña | **Otro proveedor y otro subdominio** | — | fuera de alcance |

Regla dura: **M1 nunca sale por el subdominio transaccional ni con la API key del backend**. Mezclar
marketing con transaccional es la forma más rápida de que los correos de recuperación empiecen a caer
en spam.

### 2.2 Volumen estimado (modelo, no medición)

No hay datos de producción que consultar, así que el modelo es explícito y parametrizado:

| Escenario | Supuesto | Correos/mes | Pico/día | Proveedor suficiente |
|---|---|---|---|---|
| E0 · solo auth | 30 registros + 15 recuperaciones + 15 internos | ≈60 | < 10 | Resend Free |
| E1 · + pedidos | 300 pedidos × 2 correos (confirmación + estado) + 60 auth | ≈660 | ≈25 | Resend Free |
| E2 · crecimiento | 900 pedidos × 3 correos + 150 auth | ≈2.850 | ≈100 | Resend Free al límite → **Pro** |
| E3 · madurez | 3.000 pedidos × 3 correos + 500 auth | ≈9.500 | ≈330 | Resend Pro (50k) |

**El límite que muerde es el diario, no el mensual.** Con 3 correos por pedido, el free tier
(100/día `[R-1]`) se agota a ~33 pedidos/día. Un sábado de promo revienta el cupo y el correo
número 101 **no se envía: el plan Free no tiene excedentes facturables `[R-1]`; al agotar la cuota el
envío se rechaza**.
Sin instrumentación propia, eso se descubre cuando un cliente reclama que no le llegó la
recuperación de contraseña. De ahí el guard de cuota del §8.6.

---

## 3. Comparativa de proveedores

Precios verificados en la página oficial de cada proveedor el **2026-12-01** (fuentes en §16).
USD, sin impuestos.

| Proveedor | Free tier | Primer plan pago | Costo marginal | SMTP relay | API | Webhooks de rebote | Retención de logs (free) | Notas |
|---|---|---|---|---|---|---|---|---|
| **Resend** | **3.000/mes, 100/día, 3 dominios** `[R-1]` | **$20 → 50.000** `[R-1]` | $0,90/1.000 (pagado) | Sí `[R-2]` | Sí | Sí, firmados (Svix) `[R-5]` | 30 días `[R-1]` | Sin excedentes en Free (corta el envío) `[R-9]`; keys restringibles por dominio `[R-10]` |
| Amazon SES | Sin free tier propio para cuentas nuevas desde 21-07-2026; solo créditos AWS generales `[R-7]` | À la carte $0,10/1.000; Essentials $0,16/1.000 `[R-7]` | $0,10–0,16/1.000 | Sí | Sí | Vía SNS/EventBridge (a construir) | CloudWatch (a construir) | Sandbox 200/día, 1/s, solo destinatarios verificados `[R-8]` |
| Brevo | 300/día (≈9.000/mes) `[R-11]` | $9 → 5.000 `[R-11]` | Por créditos | Sí | Sí | Sí | Según plan | Suite marketing; branding Brevo en Free `[R-11]` |
| Mailjet | 6.000/mes, 200/día `[R-12]` | $9 → 8.000 `[R-12]` | Por créditos | Sí | Sí | Sí (Event API) | Según plan | Mismo grupo que Mailgun |
| Mailgun | 100/día `[R-13]` | $15 → 10.000 `[R-13]` | $1,80/1.000 | Sí | Sí | Sí | 1 día `[R-13]` | Retención de logs muy corta en el plan de entrada |
| SMTP2GO | 1.000/mes `[R-14]` | $10 → 10.000 `[R-14]` | $1,00/1.000 | Sí | Sí | Sí | 30 días | Free con tope mensual bajo |
| Postmark | 100/mes (Developer, no expira) `[R-15]` | $15 → 10.000 `[R-15]` | $1,80/1.000 | Sí | Sí | Sí | 45 días | Excelente entregabilidad transaccional; caro al escalar |
| MailerSend | 500/mes (requiere tarjeta) `[R-16]` | $7 → 5.000 `[R-16]` | $1,50/1.000 | Sí | Sí | Sí | 1 día | Free muy chico para producción |
| SendGrid | Sin free permanente; trial 60 días `[R-17]` | $19,95 → 50.000 `[R-17]` | — | Sí | Sí | Sí | Según plan | Complejo; sin free real |
| ZeptoMail (Zoho) | 10.000 de prueba (crédito inicial) `[R-18]` | Créditos ~$2,50/10.000 `[R-18]` | ~$0,25/1.000 | Sí | Sí | Limitado | — | Muy barato, pero sin free recurrente |
| **SMTP propio / VPS** | — | costo de VPS | — | Sí | No | No | Propia | **Descartado** (§3.1) |
| **SMTP del hosting/cPanel** | — | incluido | — | Sí | No | No | — | **Descartado** (§3.1) |

### 3.1 Descartes razonados

- **SMTP genérico / VPS propio / cPanel.** Requiere administrar IP, PTR, listas de supresión, colas y
  reputación; una IP nueva sin calentar va a spam de forma sistemática; no hay webhooks de rebote (hay
  que parsear DSN). Es trabajo de infraestructura permanente para ahorrar $0–20/mes. Además, el puerto
  25 saliente está bloqueado en la mayoría de los PaaS, así que el backend en Vercel ni siquiera podría
  usarlo: obligaría a SMTP desde Supabase Auth y nada más.
- **Amazon SES.** El más barato por correo y el más caro en fricción: cuenta AWS, IAM, verificación de
  dominio, solicitud de salida de sandbox (revisión manual, respuesta en ≤96 h `[R-8]`), y un pipeline
  SNS→Lambda/route para rebotes y quejas. Se justifica a partir de decenas de miles de correos/mes, no
  con 60–3.000.
- **SendGrid.** Sin free tier permanente `[R-17]`; su ventaja (ecosistema, IPs dedicadas) no aplica acá.
- **MailerSend.** Free de 500/mes con tarjeta obligatoria `[R-16]`: se queda corto en el escenario E1.
- **Postmark.** El mejor en entregabilidad transaccional, pero el salto es $15 para 10.000 y el free es
  simbólico (100/mes) `[R-15]`. Buen plan B si Resend diera problemas de entregabilidad.
- **ZeptoMail.** Precio imbatible por correo, pero sin free recurrente y con ecosistema/webhooks más
  pobres `[R-18]`. Plan C.
- **Brevo / Mailjet.** Buen free, pero son suites de marketing: el plan free incluye branding y el
  modelo de créditos hace el costo menos predecible. Riesgo de que alguien termine mandando campañas
  por el mismo canal transaccional.

---

## 4. Recomendación y arquitectura

### 4.1 Por qué Resend

1. **Free tier utilizable de verdad** (3.000/mes, 100/día, 3 dominios `[R-1]`) — los 3 dominios
   permiten separar `dev`, `staging` y `producción` sin pagar.
2. **SMTP relay documentado** con host/puertos/usuario explícitos `[R-2]`, y Supabase lo lista como
   proveedor compatible `[R-3]`.
3. **API HTTP** para el backend, con idempotencia (`Resend-Idempotency-Key` en SMTP `[R-2]`; header
   equivalente en la API) y `id` de mensaje para correlacionar con los webhooks.
4. **Webhooks firmados** con verificación por Svix sobre el body crudo `[R-5]`, con eventos de rebote,
   queja, diferido, fallo y supresión `[R-19]`. Eso es exactamente lo que hace falta para el §11.
5. **API keys restringidas**: permiso "Sending access" + restricción a un dominio `[R-10]`. Una key
   filtrada del backend no puede leer contactos ni borrar dominios.
6. **Sin dependencia de AWS** ni de una Edge Function: se configura en una tarde.

### 4.2 Arquitectura

```
   Registro / recuperación            ┌───────────────────────────────┐
   (navegador → Supabase)  ──────────►│  Supabase Auth (GoTrue)       │
                                      │  SMTP custom                   │──┐ TLS 465
                                      └───────────────────────────────┘  │
                                                                         │
   Evento de negocio                  ┌───────────────────────────────┐  │
   (pedido, pago, suscripción) ──────►│  Next.js (API routes)         │  │
                                      │  src/lib/email → HTTPS API    │──┤
                                      └──────────────┬────────────────┘  │
                                                     │ outbox/eventos    │
                                                     ▼                   ▼
                                      ┌───────────────────────┐   ┌──────────────┐
                                      │ Postgres (Supabase)   │   │   Resend     │
                                      │ email_outbox          │◄──│  (entrega)   │
                                      │ email_events          │   └──────┬───────┘
                                      │ email_suppressions    │          │ webhooks
                                      └───────────────────────┘◄─────────┘ (Svix)
```

Dos caminos, un solo proveedor:

- **Auth → SMTP.** Supabase Auth renderiza y envía. Ventaja: es el flujo soportado, no hay que
  reimplementar tokens ni expiraciones. Desventaja: las plantillas viven fuera del repo (§7.4 lo
  mitiga) y no tenemos el `id` de Resend para correlacionar (el webhook trae `to` y asunto; alcanza
  para observabilidad básica).
- **Backend → API HTTP.** Nosotros renderizamos, persistimos en outbox y reintentamos. Ventaja:
  control total, idempotencia y trazabilidad. Desventaja: hay que construir el módulo (§8).

### 4.3 Alternativa evaluada y descartada para fase 1: Send Email Hook

Supabase permite reemplazar el envío con un **hook HTTP** ("Send Email Hook") que recibe `user` y
`email_data` (tokens, `redirect_to`, `email_action_type`) y debe responder 200 `[R-20]`. Ventajas:
plantillas 100 % en el repo, i18n, fallback a otro proveedor, y un solo camino de envío.

Se descarta **ahora** por tres razones operativas:

1. Exige una función Edge nueva (`supabase/functions/**`, hoy inexistente) o exponer un endpoint
   público del Next.js que Supabase pueda alcanzar: **en local no hay forma de probarlo** sin túnel.
2. Suma un secreto más (`SEND_EMAIL_HOOK_SECRET`) y un punto de fallo que, si responde mal, **rompe
   el registro de usuarios** (Auth no envía nada).
3. Con SMTP el flujo funciona igual en local (con el buzón de pruebas del CLI) y en producción.

Queda como evolución de fase 3, cuando haga falta i18n o plantillas propias en Auth (§7.5).

### 4.4 Reglas de diseño que se derivan

- **Un proveedor, dos canales** (SMTP para Auth, HTTPS para backend). No dos proveedores: duplica
  rebotes, supresiones y reputación.
- **Subdominio dedicado** (`notificaciones.<dominio>`), nunca el dominio raíz `[R-6]`.
- **Remitente estable**: `YAHPOS <no-reply@notificaciones.<dominio>>` + `Reply-To` a
  `NEXT_PUBLIC_SUPPORT_EMAIL`. Cambiar el `From` por caso de uso destruye la reputación acumulada.
- **Marketing separado**: otro subdominio (`news.`) y, si crece, otro proveedor. Nunca la misma key.
- **Fail-closed**: sin `RESEND_API_KEY` o sin `RESEND_WEBHOOK_SECRET`, la ruta responde 503 y **no
  finge éxito** (mismo criterio que `src/app/api/consent/purge/route.ts:51-56`).

---

## 5. Costos

### 5.1 Comparativa por volumen (USD/mes, sin impuestos)

| Correos/mes | Resend | SES Essentials | SES à la carte | Mailgun | Postmark |
|---:|---|---|---|---|---|
| 500 | **0** (Free) | 0,08 | 0,05 | 15 | 15 |
| 3.000 | **0** (Free) | 0,48 | 0,30 | 15 | 15 |
| 10.000 | **20** (Pro) | 1,60 | 1,00 | 15 | 15 |
| 50.000 | **20** (Pro) | 8,00 | 5,00 | 35 | 55 |
| 200.000 | 160 (Scale) | 32,00 | 20,00 | custom | 245 |

Cálculos propios sobre precios oficiales `[R-1][R-7][R-13][R-15]`. Punto de equivalencia
Resend Pro ($20) vs SES Essentials: **125.000 correos/mes**.

### 5.2 Costo del escenario recomendado

| Concepto | Fase 1 (solo auth) | Fase 2 (auth + pedidos, E1–E2) |
|---|---|---|
| Resend | $0 (Free) | $0 hasta 100/día; **$20** si se supera |
| Dominio | $0 (subdominio del dominio existente) | $0 |
| DNS | $0 (el proveedor actual) | $0 |
| Supabase | $0 incremental (SMTP custom no cambia el plan) | $0 |
| **Total** | **USD 0/mes** | **USD 0–20/mes** |

Supuestos: el dominio ya está registrado y su DNS es editable; no se contrata IP dedicada (con este
volumen sería contraproducente y Resend la ubica desde el plan Scale); no se compra verificación de
correos.

### 5.3 Por qué no migrar a SES "para ahorrar"

A 3.000 correos/mes, SES cuesta **$0,48** y Resend **$0**. A 50.000, SES cuesta **$8** y Resend **$20**:
la diferencia son **$12/mes**, o ~10 minutos de ingeniería. La migración real implica cuenta AWS, IAM,
salida de sandbox, SNS/EventBridge, alarmas y otro runbook de rebotes. **No se paga sola** hasta que el
volumen supere ~100.000/mes o aparezca un requisito de residencia de datos. Punto de revisión:
cuando el outbox registre > 30.000 envíos/mes durante dos meses seguidos.

---

## 6. Configuración de dominio y DNS

### 6.1 Elección de dominio

- Enviar desde **`notificaciones.<dominio>`** (subdominio), no desde `<dominio>` `[R-6]`.
- Si el dominio raíz ya envía correo humano (Google Workspace, Zoho, etc.), **no se toca**: el
  subdominio tiene su propia autenticación y su propia reputación.
- Si solo se verifica el subdominio, el `From` **debe** ser de ese subdominio: Resend rechaza
  (`403 domain mismatch`) un `From` en el dominio raíz `[R-6]`.
- `Return-Path` (rebotes) va por defecto en `send.<subdominio>` `[R-6]`. Es el sobre SMTP: invisible
  para el usuario, pero es donde llegan los DSN.

### 6.2 Registros a crear

Los **valores** de DKIM/SPF los genera Resend por cuenta y por dominio: se copian literalmente desde
*Dashboard → Domains → Records* `[R-6]`. **No se transcriben acá a propósito** — inventar un valor de
DKIM es la forma más silenciosa de romper la autenticación. La tabla fija nombres, tipos y para qué
sirve cada uno.

| # | Propósito | Tipo | Nombre (relativo) | Valor | Notas |
|---|---|---|---|---|---|
| D1 | DKIM | `TXT` | `resend._domainkey.notificaciones` | `p=MIGf...` (lo entrega Resend) | Firma criptográfica. Copiar exacto, sin comillas extra ni cortes de línea. |
| D2 | SPF del sobre | `TXT` | `send.notificaciones` | `v=spf1 include:<el que entrega Resend> ~all` | Autoriza las IPs de Resend **para el dominio del Return-Path**. |
| D3 | MX del sobre | `MX` | `send.notificaciones` | `<host que entrega Resend>` (prioridad 10) | Necesario para recibir los rebotes (DSN). Sin esto, los rebotes se pierden. |
| D4 | DMARC | `TXT` | `_dmarc.notificaciones` | `v=DMARC1; p=none; rua=mailto:dmarc@<dominio>; fo=1; adkim=r; aspf=r` | Arranca en `p=none`; se endurece según §10.3 `[R-21]`. |
| D5 | (opcional) DMARC raíz | `TXT` | `_dmarc` | `v=DMARC1; p=none; rua=mailto:dmarc@<dominio>` | Solo si el dominio raíz **no** tiene DMARC. Un registro en el subdominio tiene precedencia sobre el organizacional. |

Advertencias de implementación:

- **Cloudflare:** los `CNAME` que entregue Resend deben quedar en **DNS only** (nube gris). El proxy
  naranja impide la verificación `[R-6]`.
- **No** agregar `include:` de Resend al SPF del dominio raíz si solo se envía desde el subdominio:
  se rompería el límite de 10 lookups sin beneficio.
- **No** crear el MX de Resend en el dominio raíz: desviaría el correo humano.
- Un subdominio por entorno no hace falta: alcanza con **un** dominio verificado en producción y usar
  el dominio de pruebas de Resend (`onboarding@resend.dev`) o un dominio `dev.` si se quiere aislar.

### 6.3 Verificación (comandos reproducibles)

```bash
# 1) DKIM publicado
dig +short TXT resend._domainkey.notificaciones.<dominio>

# 2) SPF del sobre
dig +short TXT send.notificaciones.<dominio>

# 3) MX del sobre (rebotes)
dig +short MX send.notificaciones.<dominio>

# 4) DMARC
dig +short TXT _dmarc.notificaciones.<dominio>

# 5) Estado en Resend (API)
curl -s https://api.resend.com/domains \
  -H "Authorization: Bearer $RESEND_API_KEY" | jq '.data[] | {name, status}'
```

Criterio: `status = "verified"` en Resend y los cuatro `dig` devolviendo el valor esperado. La
verificación suele tardar ~15 min y puede llegar a 72 h de propagación `[R-6]`; si a las 72 h no
verifica, se usa "Restart verification" en el dashboard `[R-6]`.

---

## 7. Configuración de Supabase Auth

### 7.1 SMTP custom

*Dashboard → Authentication → Emails → SMTP Settings* `[R-3]`:

| Campo | Valor |
|---|---|
| Host | `smtp.resend.com` `[R-2]` |
| Port | `465` (SSL/TLS implícito) o `587` (STARTTLS) `[R-2]` |
| Username | `resend` (literal) `[R-2]` |
| Password | **API key de Resend dedicada a Auth** (no la del backend) |
| Sender email | `no-reply@notificaciones.<dominio>` |
| Sender name | `YAHPOS` |

Por qué puerto 465 y no 587: con 465 el TLS es implícito y no hay negociación STARTTLS que falle
detrás de un proxy. Si 465 no conecta, 587 es el fallback documentado `[R-2]`.

Por qué una key dedicada: revocar la key del backend no debe tumbar el registro de usuarios, y
viceversa. Además, los logs de Resend quedan separados por key `[R-10]`.

Configuración equivalente por Management API (idempotente, para script; §7.4):

```bash
curl -X PATCH "https://api.supabase.com/v1/projects/$PROJECT_REF/config/auth" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "external_email_enabled": true,
    "mailer_autoconfirm": false,
    "smtp_admin_email": "no-reply@notificaciones.<dominio>",
    "smtp_host": "smtp.resend.com",
    "smtp_port": "465",
    "smtp_user": "resend",
    "smtp_pass": "<RESEND_API_KEY_AUTH>",
    "smtp_sender_name": "YAHPOS"
  }'
```

(`smtp_pass` **nunca** se escribe en el repo: el script lo lee de una variable de entorno efímera.)

### 7.2 Límites de envío

- Con el proveedor interno de Supabase: **2 correos/hora** y solo a miembros del equipo del proyecto
  `[R-3][R-4]`. Es inservible en producción: hoy, cualquier registro de un cliente real falla con
  `email_address_not_authorized` o `over_email_send_rate_limit` `[R-4]`.
- Al guardar SMTP custom, Supabase impone **30 mensajes/hora** por defecto y hay que subirlo a mano
  en *Authentication → Rate Limits* `[R-3]`.
- Propuesta: **60/hora** y **300/día** mientras se esté en el free de Resend (100/día). El tope duro
  lo pone el guard propio del §8.6; el de Supabase es la primera barrera.
- No tocar los límites por usuario (60 s entre reenvíos) ni los de IP (30 req/5 min): son la defensa
  contra enumeración y abuso `[R-4]`.

### 7.3 URLs de redirección

*Authentication → URL Configuration*:

| Campo | Valor |
|---|---|
| Site URL | `https://<dominio-raíz>` |
| Redirect URLs | `https://<dominio-raíz>/auth/v3/reset-password`, `https://*.<dominio-raíz>/auth/v3/reset-password`, `https://<staging>/auth/v3/reset-password`, `http://localhost:3000/auth/v3/reset-password` |

La allowlist admite patrones glob; el wildcard es imprescindible porque la app es multi-tenant por
subdominio (`NEXT_PUBLIC_ROOT_DOMAIN`). **Verificar el patrón exacto en el dashboard al configurar**
(no se validó contra la doc de URL Configuration en esta sesión).

Sin esta allowlist, Supabase ignora el `redirectTo` y manda al `Site URL`: el usuario termina en la
home en vez de en el formulario de nueva contraseña. Es un fallo silencioso y frecuente.

### 7.4 Plantillas: fuente de verdad en el repo

Propuesta (fase 1, tarea de implementación):

```
docs/email/templates/
  auth-confirmation.subject.txt
  auth-confirmation.html
  auth-recovery.subject.txt
  auth-recovery.html
  auth-email-change.subject.txt
  auth-email-change.html
  auth-password-changed.subject.txt
  auth-password-changed.html
  _base.html            # layout común: header, footer legal, estilos inline
  README.md             # variables disponibles y cómo se aplican
scripts/supabase-auth-email-config.mjs   # lee los archivos y hace PATCH idempotente
```

- El script hace `GET /v1/projects/$PROJECT_REF/config/auth`, compara y solo aplica diferencias;
  imprime un diff legible. Sin `--apply` es dry-run.
- Credenciales: `SUPABASE_ACCESS_TOKEN` (token personal, solo local/CI) y `PROJECT_REF`. **Nunca** en
  Vercel ni en el repo.
- Claves de plantilla verificadas en la doc: `mailer_subjects_confirmation`,
  `mailer_templates_confirmation_content`, `mailer_subjects_magic_link` `[R-22]`. Para recuperación se
  usa el patrón `mailer_subjects_recovery` / `mailer_templates_recovery_content` — **confirmar el
  nombre exacto con el `GET` antes del primer `PATCH`** (no está transcrito en el fragmento consultado).

Variables disponibles en plantillas de Auth `[R-22]`: `{{ .ConfirmationURL }}`, `{{ .Token }}`,
`{{ .TokenHash }}`, `{{ .SiteURL }}`, `{{ .RedirectTo }}`, `{{ .Data }}`, `{{ .Email }}`,
`{{ .NewEmail }}`, `{{ .OldEmail }}`.

### 7.5 Qué NO se hace en fase 1

- No se activa **Send Email Hook** (§4.3).
- No se activan plantillas de magic link/OTP: la app no usa ese flujo (`grep` de `signInWithOtp` en
  `src/` → sin coincidencias).
- No se configura i18n: el producto es es-CL.

---

## 8. Backend: módulo, outbox y rutas

### 8.1 Prerrequisito P0: página de nueva contraseña

Antes de tocar correo, crear `src/app/(auth)/nueva-contrasena/page.tsx` (o la ruta que se decida) y
cambiar el `redirectTo` de `recuperar-contrasena/page.tsx:23` a esa ruta. Contrato mínimo:

1. El enlace de Supabase llega con `code` (PKCE) o con `#access_token` (implicit).
2. La página canjea el code por sesión (server-side, patrón de `src/app/api/auth/callback/route.ts`)
   o deja que `@supabase/ssr` lo haga en cliente.
3. Si no hay sesión de recuperación válida → mensaje "el enlace expiró" + botón para pedir otro.
4. Con sesión → `supabase.auth.updateUser({ password })`, validación Zod (mínimo de longitud alineado
   con el registro), y cierre de sesión global opcional.
5. Caso negativo obligatorio: enlace usado dos veces → error controlado, no 500.

Sin esto, todo lo demás es invisible para el usuario (§0).

### 8.2 Estructura propuesta

```
src/lib/email/
  client.ts          # fetch a la API de Resend, timeout, retry, errores tipados
  send.ts            # sendEmail({ template, to, data, idempotencyKey }) → outbox + envío
  templates/
    index.ts         # registro template → { subject, html, text }
    auth-confirmation.ts
    order-confirmed.ts
    order-status.ts
    internal-alert.ts
  render.ts          # layout HTML base + versión texto
src/lib/validations/email.ts     # Zod por plantilla (unión discriminada, .strict())
src/app/api/webhooks/resend/route.ts
src/app/api/cron/email-retry/route.ts
```

Sin dependencias nuevas: `fetch` nativo + funciones TS que devuelven `{ subject, html, text }`. Se
descarta `resend` SDK y `@react-email/*` en fase 1 (Infra es dueño de `package.json`); React Email es
una mejora posible cuando haya más de 6 plantillas.

### 8.3 Variables de entorno propuestas

Se agregan a las **tres capas** del contrato (§1.8): `src/lib/env.ts` (`ENV_SPEC`),
`scripts/lib/env-schema.mjs`, `.env.example` y `docs/env.md`.

| Variable | scope | secret | Nivel local / staging / prod | Formato | Notas |
|---|---|---|---|---|---|
| `RESEND_API_KEY` | server | **sí** | `optional` / `optional` / `recommended` | `min-length` 20, `blocksWhenInvalid` | Sin ella, los endpoints de notificación responden 503 (fail-closed). Jamás con prefijo `NEXT_PUBLIC_`. |
| `EMAIL_FROM` | server | no | `optional` / `optional` / `recommended` | `email` | `no-reply@notificaciones.<dominio>`. Debe pertenecer al dominio verificado. |
| `EMAIL_FROM_NAME` | server | no | `optional` / `optional` / `optional` | `min-length` 1 | Default `YAHPOS` en código. |
| `EMAIL_REPLY_TO` | server | no | `optional` / `optional` / `optional` | `email` | Default: `NEXT_PUBLIC_SUPPORT_EMAIL` (§1.9). |
| `RESEND_WEBHOOK_SECRET` | server | **sí** | `optional` / `optional` / `recommended` | prefijo `whsec_`, `blocksWhenInvalid` | Sin ella, `/api/webhooks/resend` responde 503 y no procesa eventos. |

Entradas de ejemplo para `scripts/lib/env-schema.mjs`, en el estilo existente:

```js
{
  name: 'RESEND_API_KEY',
  level: req('optional', 'optional', 'recommended'),
  secret: true,
  phase: 'runtime',
  format: 'min-length',
  minLength: 20,
  blocksWhenInvalid: true,
  warnWhenAbsent: ['production'],
  absentWarning:
    'sin RESEND_API_KEY las notificaciones por correo responden 503 (fail-closed). Crear key con permiso "Sending access" restringida al dominio de envío.',
  note: 'API key de Resend para notificaciones del backend. Solo servidor. La key de Supabase Auth es distinta y vive en el proyecto Supabase.',
},
{
  name: 'EMAIL_FROM',
  level: req('optional', 'optional', 'recommended'),
  secret: false,
  phase: 'runtime',
  format: 'email',
  blocksWhenInvalid: true,
  warnWhenAbsent: ['production'],
  absentWarning: 'sin EMAIL_FROM el backend no puede construir un remitente válido para Resend.',
  note: 'Remitente de las notificaciones (no-reply@notificaciones.<dominio>). Debe pertenecer a un dominio verificado en Resend.',
},
```

`src/lib/env.ts` ya tiene el validador `isEmail` y el helper `minLength`, así que las entradas se
replican sin código nuevo.

### 8.4 Modelo de datos (borrador; el número de migración lo asigna Infra)

> **No se asigna número.** La numeración está disputada: esta rama ya contiene
> `050_cookie_consents.sql` y `051_legal_archive.sql`, y otra rama de infraestructura trae una 052. El
> runner numera por prefijo y salta duplicados en silencio (ADR-003: dueño único por migración). El
> número lo asigna Infra con `npm run db:plan` antes de escribir el archivo.

```sql
-- Borrador. RLS forzada sin policies: solo service_role escribe y lee.
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  store_id uuid null references public.stores(id),
  user_id uuid null references auth.users(id),
  template text not null,
  recipient text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued','sending','sent','failed','suppressed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  provider_message_id text null,
  last_error text null,              -- redactado, sin cuerpos ni tokens
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz null
);
create unique index email_outbox_idempotency_key on public.email_outbox (idempotency_key);
create index email_outbox_pending on public.email_outbox (status, next_attempt_at)
  where status in ('queued','failed');

create table public.email_events (
  svix_id text primary key,          -- dedupe de reintentos del webhook
  type text not null,
  provider_message_id text null,
  recipient text null,
  payload jsonb not null,
  received_at timestamptz not null default now()
);

create table public.email_suppressions (
  email text primary key,            -- normalizado a minúsculas
  reason text not null check (reason in ('hard_bounce','complaint','manual')),
  source text not null,
  note text null,
  created_at timestamptz not null default now()
);

alter table public.email_outbox enable row level security;
alter table public.email_outbox force row level security;
alter table public.email_events enable row level security;
alter table public.email_events force row level security;
alter table public.email_suppressions enable row level security;
alter table public.email_suppressions force row level security;
-- Sin policies: service_role only (mismo patrón que cookie_consents, migración 050).
```

Reglas de acceso desde el código: `createAdminClient()` para escribir/leer estas tablas (no hay
policies), `createClient()` para todo lo que deba pasar por RLS. Nunca `select('*')`: columnas
explícitas y `.limit()` en los barridos (`email-retry` procesa ≤50 por corrida).

### 8.5 Contrato del módulo

```ts
// src/lib/email/send.ts (propuesta)
type SendResult =
  | { ok: true; outboxId: string; providerMessageId: string }
  | { ok: false; reason: 'suppressed' | 'quota' | 'not-configured' | 'provider_error' };

async function sendEmail(input: {
  template: EmailTemplate;           // clave del registro
  to: string;                        // validado con Zod antes de llegar acá
  data: TemplateData[EmailTemplate]; // tipado por plantilla
  idempotencyKey: string;            // ej. `order-confirmed/<order_id>`
  storeId?: string;
  userId?: string;
}): Promise<SendResult>;
```

Secuencia: validar → normalizar destinatario → chequear `email_suppressions` → chequear cuota del
día → insertar outbox (`queued`) con `on conflict (idempotency_key) do nothing` → enviar por HTTPS con
timeout 10 s → actualizar a `sent` con `provider_message_id` o `failed` con backoff.

El envío inline usa `after()` de `next/server` para no bloquear la respuesta HTTP; si el proceso muere,
el cron del §8.7 lo recoge.

### 8.6 Guard de cuota (la parte que evita el fallo silencioso)

```ts
// Se ejecuta antes de cada envío. No es un rate limit de usuario: es un presupuesto diario.
const sentToday = await admin
  .from('email_outbox')
  .select('id', { count: 'exact', head: true })
  .eq('status', 'sent')
  .gte('sent_at', startOfDayUtc)
  .limit(1); // head+count: el limit no aplica al count, pero evita traer filas

if ((sentToday.count ?? 0) >= DAILY_BUDGET - 10) {
  await sendInternalAlert('email-quota', { used: sentToday.count, budget: DAILY_BUDGET });
}
if ((sentToday.count ?? 0) >= DAILY_BUDGET) return { ok: false, reason: 'quota' };
```

`DAILY_BUDGET` = 90 con el free (margen de 10 sobre los 100 de Resend `[R-1]`) y se sube a 0 (sin
tope) al pasar a Pro. El endpoint que dispara el envío devuelve 503 con mensaje genérico y el evento
queda en outbox como `failed` para reintento al día siguiente. **Nunca** se descarta en silencio.

### 8.7 Reintentos (cron)

`GET /api/cron/email-retry`, protegido igual que `src/app/api/consent/purge/route.ts:23-41`
(`Authorization: Bearer $CRON_SECRET`, comparación en tiempo constante sobre SHA-256, 503 si el
secreto no está configurado).

- Toma `status in ('queued','failed') and next_attempt_at <= now()` con `.limit(50)`, orden
  `next_attempt_at`.
- Backoff exponencial: 1 min, 5 min, 30 min, 2 h, 6 h. `attempts >= 5` → `failed` definitivo + alerta
  interna.
- `delivery_delayed` no se reintenta desde acá: lo reintenta Resend; solo se registra el evento.

### 8.8 Webhook de Resend

`POST /api/webhooks/resend`:

1. **Verificar firma primero, antes de parsear** `[R-5]`: `svix-id`, `svix-timestamp`,
   `svix-signature` sobre el **body crudo** (`await req.text()`).
   *`parseBody()` de `@/lib/validations/http` no sirve acá: parsea y reserializa, y eso rompe la firma.*
2. Sin `RESEND_WEBHOOK_SECRET` → **503 fail-closed** (no se procesa nada sin verificar).
3. Firma inválida → **400**, sin escrituras.
4. Dedupe por `svix_id` (`insert ... on conflict do nothing`); si ya existe, **200** y salir.
5. Mapear `type` → acción (§11.1), en una transacción por evento.
6. Responder 200 rápido; el trabajo pesado va a `after()`.

Los eventos a suscribir: `email.bounced`, `email.complained`, `email.delivery_delayed`,
`email.failed`, `email.suppressed` `[R-19]`.

---

## 9. Plantillas mínimas

### 9.1 Inventario

| ID | Plantilla | Dónde vive | Asunto propuesto | Variables | Fase |
|---|---|---|---|---|---|
| T1 | Confirmación de cuenta | Supabase Auth | `Confirma tu correo en YAHPOS` | `{{ .ConfirmationURL }}`, `{{ .Data.first_name }}` | 1 |
| T2 | Recuperación de contraseña | Supabase Auth | `Restablece tu contraseña de YAHPOS` | `{{ .ConfirmationURL }}` | 1 |
| T3 | Cambio de correo | Supabase Auth | `Confirma tu nuevo correo` | `{{ .ConfirmationURL }}`, `{{ .NewEmail }}` | 2 |
| T4 | Contraseña cambiada (aviso) | Supabase Auth | `Tu contraseña fue cambiada` | `{{ .Email }}`, `{{ .SiteURL }}` | 2 |
| T5 | Pedido confirmado | Backend | `Pedido #<folio> confirmado` | `folio`, `total`, `items[]`, `storeName` | 2 |
| T6 | Cambio de estado de pedido | Backend | `Tu pedido #<folio> está <estado>` | `folio`, `status`, `trackingUrl?` | 2 |
| T7 | Alerta interna | Backend → soporte | `[YAHPOS] fallo de correo: <template>` | `template`, `attempts`, `lastError` | 1 |

Copy: es-CL, sin emojis en el asunto, sin "gratis", sin mayúsculas gritadas, sin acortadores de URL.
El asunto no debe superar ~60 caracteres para no truncarse en móvil.

### 9.2 Layout base (común)

- Ancho 600 px, una columna, `role="presentation"`, CSS inline (Gmail descarta `<style>` en muchos
  clientes).
- Header con el nombre del negocio; footer con la identidad del remitente y una vía válida para pedir
  la suspensión de envíos (Ley 19.496 art. 28 B, exigible a comunicaciones promocionales `[L-2]`); para
  los transaccionales, al menos un canal de contacto (`NEXT_PUBLIC_SUPPORT_EMAIL`).
- **Siempre** versión `text/plain` además de `html`. Mejora entregabilidad y es requisito de
  accesibilidad.
- Sin píxeles de seguimiento ni links de tracking en correos de Auth: un pixel en un correo de
  seguridad es un olor a phishing y varios clientes lo marcan como spam.
- Todos los links absolutos, `https`, con el dominio de envío o el de la app (nunca ambos mezclados).

### 9.3 T2 — Recuperación de contraseña (texto de referencia)

```html
<!-- docs/email/templates/auth-recovery.html (extracto) -->
<h1 style="font-size:22px;margin:0 0 16px">Restablece tu contraseña</h1>
<p style="margin:0 0 16px">Recibimos una solicitud para cambiar la contraseña de tu cuenta en YAHPOS.</p>
<p style="margin:0 0 24px">
  <a href="{{ .ConfirmationURL }}"
     style="display:inline-block;background:#111;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">
    Crear nueva contraseña
  </a>
</p>
<p style="margin:0 0 8px;color:#555;font-size:13px">Si el botón no funciona, copia este enlace:</p>
<p style="margin:0 0 24px;font-size:13px;word-break:break-all">{{ .ConfirmationURL }}</p>
<p style="margin:0;color:#555;font-size:13px">
  El enlace vence en 1 hora y solo puede usarse una vez.
  Si no pediste este cambio, ignora este correo: tu contraseña no se modificó.
</p>
```

Versión texto: mismo contenido, sin HTML, con la URL en una línea propia.

Nota: el enlace de `{{ .ConfirmationURL }}` pasa por `/auth/v1/verify` y luego redirige al
`redirectTo` que envió el cliente. Por eso el §7.3 (allowlist) y el §8.1 (página destino) son
prerrequisitos, no detalles.

### 9.4 T5 — Pedido confirmado (contrato de datos)

```ts
// src/lib/validations/email.ts (extracto)
export const orderConfirmedSchema = z.object({
  folio: z.string().min(1).max(40),
  storeName: z.string().min(1).max(120),
  total: z.number().int().nonnegative(),       // CLP entero, sin decimales
  items: z.array(z.object({
    name: z.string().min(1).max(200),
    qty: z.number().int().positive(),
    unitPrice: z.number().int().nonnegative(),
  })).min(1).max(50),
  orderUrl: z.string().url(),
}).strict();
```

El total se formatea con `Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' })` en el
render, no en el payload. Nada de HTML del cliente en la plantilla: el nombre del producto se escapa.

---

## 10. Deliverability y reputación

### 10.1 Reglas de envío

1. **Subdominio dedicado** y un solo `From` estable (§4.4).
2. **Rampa de calentamiento**: semana 1 ≤ 50/día, semana 2 ≤ 200/día, semana 3 ≤ 500/día, después
   según demanda real. Con este volumen, la rampa es trivial; el riesgo aparece si de golpe se manda
   un lote de 2.000 (una importación, un aviso masivo).
3. **Nunca listas compradas ni importadas.** Todo destinatario debe haber dado su correo en el flujo
   del producto.
4. **Rebotes duros fuera de la lista de inmediato** (§11). Un 5 % de rebotes hunde la reputación.
5. **Marketing solo con consentimiento** (`accepts_marketing`, §1.12) y siempre con baja en un clic.
6. **Sin adjuntos** en fase 1. El comprobante va como link, no como PDF adjunto (peso, filtros,
   costo).

### 10.2 Métricas y umbrales operativos

| Métrica | Umbral sano | Acción si se cruza |
|---|---|---|
| Rebote duro | < 2 % de los envíos | Pausar notificaciones no críticas; revisar captura de email en POS |
| Quejas (spam) | < 0,1 % | Pausar marketing; revisar contenido y consentimiento |
| `delivery_delayed` | < 5 % | Revisar reputación en Resend y Postmaster Tools |
| Fallos de API | < 1 % | Revisar key/cuota; el outbox ya reintenta |
| Uso de cuota diaria | < 80 % | Alerta; evaluar paso a Pro |

Estos umbrales son política interna, no un SLA del proveedor. La guía de remitentes masivos de
Gmail/Yahoo (que exige tasa de spam < 0,3 %) aplica a > 5.000 envíos/día y hoy **no** nos alcanza;
no se cita como requisito legal.

### 10.3 Rampa de DMARC

| Etapa | Registro | Cuándo se avanza |
|---|---|---|
| 1 | `p=none; rua=...; fo=1` | Al verificar el dominio `[R-21]` |
| 2 | `p=quarantine; pct=25` → `pct=100` | Tras 2–4 semanas de reportes sin fallos legítimos |
| 3 | `p=reject` | Cuando todo el correo del subdominio autentica |

El `rua` debe apuntar a un buzón que alguien lea (o a un servicio de análisis de DMARC). Un `rua` a
`postmaster@` sin monitoreo es teatro.

### 10.4 Lo que no se hace todavía

- **BIMI**: requiere DMARC en `quarantine`/`reject` y un certificado VMC de pago. Fase 4.
- **MTA-STS / TLS-RPT**: requieren publicar una política HTTPS; valor marginal con este volumen.
- **IP dedicada**: contraproducente bajo ~100.000/mes; Resend solo la ofrece desde Scale `[R-1]`.

---

## 11. Rebotes, quejas y supresiones

### 11.1 Mapa evento → acción

| Evento | Significado | Acción |
|---|---|---|
| `email.sent` | La API aceptó el mensaje | `outbox.status = 'sent'`, guardar `provider_message_id` |
| `email.delivered` | El servidor destino lo aceptó | Métrica de entregabilidad; nada más |
| `email.delivery_delayed` | Fallo temporal | Registrar; no reintentar desde nuestro lado |
| `email.bounced` | Rechazo permanente (o temporal, según clasificación) | **Duro**: `email_suppressions` (`hard_bounce`) + `outbox.status='suppressed'` + aviso al perfil. **Blando**: reintento con backoff |
| `email.complained` | Marcado como spam | Supresión permanente (`complaint`); **nunca** más marketing a esa dirección |
| `email.failed` | Error de envío (key, cuota, dominio) | Reintento acotado + alerta interna (§8.7) |
| `email.suppressed` | Resend bloqueó el envío por su propia lista | Registrar y alertar: hay un destinatario que ya no recibe nada |

Los nombres de evento están verificados `[R-19]`. **La clasificación exacta duro/blando y los campos
del payload deben confirmarse en la doc de cada evento antes de mapear** (`bounce.type`/`subType` no
se validaron en esta sesión). El handler debe usar Zod con `passthrough()` y tolerar campos ausentes:
si un día Resend agrega un campo, el webhook no debe romperse.

### 11.2 Caso borde crítico: Supabase Auth no conoce nuestra lista de supresiones

Los correos de Auth salen por SMTP desde Supabase, **no** pasan por `src/lib/email`. Consecuencias:

1. Nuestra tabla `email_suppressions` no impide que Auth intente enviar.
2. Pero **Resend sí tiene su propia lista de supresión**: si la dirección rebotó duro, Resend bloquea
   el envío y dispara `email.suppressed`. Resultado: el usuario pide recuperación, la UI dice "correo
   enviado", y el correo **nunca sale**.

Mitigación obligatoria (fase 1):

- Suscribir `email.suppressed` y `email.bounced` y crear una alerta interna cuando el destinatario
  tenga cuenta en `profiles`.
- En el panel de admin, marcar el perfil con "correo no entregable" y mostrar el canal alternativo
  (WhatsApp/teléfono) que ya existe en el modelo.
- Runbook: verificar propiedad del correo por otro canal antes de quitar la supresión. Nunca
  des-suprimir a ciegas.

### 11.3 Retención

| Tabla | Retención | Fundamento |
|---|---|---|
| `email_events` | 90 días | Diagnóstico; Resend retiene 30 en Free `[R-1]` |
| `email_outbox` | 180 días | Operación y conciliación |
| `email_suppressions` | Indefinida | Evitar reenviar a direcciones muertas |

La supresión indefinida es un dato personal mínimo (solo la dirección) con finalidad legítima de
evitar daño a terceros; **debe quedar declarado en la política de privacidad** (la redacción es del
perfil docs/legal, no de este documento).

---

## 12. Seguridad de credenciales

### 12.1 Inventario

| Secreto | Dónde vive | Quién lo ve | Alcance | Rotación |
|---|---|---|---|---|
| `RESEND_API_KEY` (backend) | Vercel → Production (cifrado) | Backend | "Sending access" + dominio restringido `[R-10]` | 90 días o al sospechar |
| `RESEND_API_KEY` (staging/dev) | Vercel → Preview/Development | Backend | Dominio de pruebas | 90 días |
| `RESEND_API_KEY` (Auth SMTP) | Proyecto Supabase → SMTP Settings | Infra | "Sending access" + dominio restringido | 180 días |
| `RESEND_WEBHOOK_SECRET` | Vercel → Production | Backend | Solo verificar webhooks | Al recrear el endpoint |
| `SUPABASE_ACCESS_TOKEN` | Local / CI (nunca Vercel) | Infra | Management API | 30 días (token temporal) |
| Contraseña SMTP | = API key de Auth | Infra | — | Igual que la key |

### 12.2 Reglas

1. **Ningún secreto con prefijo `NEXT_PUBLIC_`.** El build los inlinea en el bundle del navegador.
2. `src/lib/email/client.ts` importa `'server-only'`: si alguien lo importa desde un componente de
   cliente, **falla el build** en vez de filtrar la key.
3. **Nunca loggear** la key, el header `Authorization` ni el body completo de la respuesta del
   proveedor. En `last_error` se guarda solo el mensaje y el código HTTP, redactado.
4. **Una key por entorno y por consumidor** (Auth ≠ backend ≠ staging). Una key compartida convierte
   cualquier filtración en un incidente total.
5. **Rotación sin downtime**: crear key nueva → cargar en Vercel/Supabase → deploy → verificar un
   envío → revocar la anterior. Documentar en `docs/operacion/DEPLOY.md` §4.1 (hoy ya lista variables
   por entorno).
6. **Vercel `env pull` escribe texto plano** en `.env.local`: no correrlo en máquinas compartidas ni
   en CI.
7. El webhook **no** se autentica con bearer: se autentica con firma `[R-5]`. No agregar un token
   compartido "por las dudas" (crea una falsa sensación de seguridad y otra cosa que rotar).
8. Limitar el tamaño del body del webhook (rechazar > 1 MB) y rate-limit por IP con
   `rateLimit.critical` (patrón ya usado en `src/app/api/consent/purge/route.ts:43-49`).

### 12.3 Respuesta a incidente (key filtrada)

1. Revocar la key en Resend (efecto inmediato).
2. Revisar *Logs* del dashboard: envíos, destinatarios y volumen anómalo.
3. Rotar la key de Auth si el vector fue el proyecto Supabase.
4. Notificar según el protocolo de brechas (Ley 21.719 cuando rija, §15-R7).
5. Post-mortem en `docs/auditorias/`.

---

## 13. Pruebas de envío (checklist ejecutable)

### 13.1 DNS y dominio

| # | Prueba | Cómo | Esperado |
|---|---|---|---|
| P-01 | DKIM publicado | `dig +short TXT resend._domainkey.notificaciones.<dominio>` | Valor `p=MIGf...` |
| P-02 | SPF del sobre | `dig +short TXT send.notificaciones.<dominio>` | `v=spf1 include:...` |
| P-03 | MX del sobre | `dig +short MX send.notificaciones.<dominio>` | Host de Resend, prioridad 10 |
| P-04 | DMARC | `dig +short TXT _dmarc.notificaciones.<dominio>` | `v=DMARC1; p=none; rua=...` |
| P-05 | Estado en Resend | `GET /domains` (§6.3) | `status = verified` |
| P-06 | Sin proxy | Dashboard DNS | Registros `CNAME` en "DNS only" |

### 13.2 Autenticación de mensajes

| # | Prueba | Cómo | Esperado |
|---|---|---|---|
| P-07 | SPF pasa | Enviar a Gmail → "Mostrar original" | `spf=pass` con `smtp.mailfrom=send.notificaciones.<dominio>` |
| P-08 | DKIM pasa | Ídem | `dkim=pass header.d=notificaciones.<dominio>` |
| P-09 | DMARC pasa | Ídem | `dmarc=pass` |
| P-10 | Alineación | Ídem | `From:` y `d=` comparten el dominio organizacional |
| P-11 | Score externo | mail-tester.com | ≥ 9/10 (herramienta externa; el número exacto depende del contenido) |

### 13.3 Flujos de Auth (con datos reales)

| # | Prueba | Cómo | Esperado |
|---|---|---|---|
| P-12 | Confirmación de cuenta | `POST /api/auth/register` con email real | Correo en < 60 s; link confirma y deja sesión |
| P-13 | Recuperación | `/recuperar-contrasena` | Correo en < 60 s; link abre la página de nueva contraseña |
| P-14 | Cambio efectivo | Completar el formulario | `updateUser` OK; login con la nueva contraseña funciona |
| P-15 | Enlace usado | Reabrir el mismo link | Error controlado ("enlace inválido o expirado"), no 500 |
| P-16 | Enlace vencido | Esperar expiración (1 h por defecto) | Error controlado |
| P-17 | Sin enumeración | Pedir recuperación de email inexistente | Misma respuesta que el caso válido (no revela existencia) |
| P-18 | Límite de Supabase | 61 correos en una hora (entorno de prueba) | 429 `over_email_send_rate_limit`; alerta propia disparada |
| P-19 | Subdominio | Pedir recuperación desde una tienda en subdominio | Redirige al subdominio correcto (allowlist §7.3) |

### 13.4 Backend y casos negativos

| # | Prueba | Cómo | Esperado |
|---|---|---|---|
| P-20 | Envío de plantilla | Llamar `sendEmail({ template: 'order-confirmed', ... })` | 200, `provider_message_id`, fila `sent` |
| P-21 | Idempotencia | Llamar dos veces con la misma `idempotencyKey` | Un solo correo, una sola fila |
| P-22 | Rebote duro | Enviar a una dirección inexistente del subdominio de pruebas (o al simulador de rebotes del proveedor, si lo ofrece) | Webhook `email.bounced` → fila en `email_suppressions` |
| P-23 | Queja | Marcar como spam en un buzón de prueba | Webhook `email.complained` → supresión |
| P-24 | Firma inválida | `POST` al webhook con firma falsa | **400**, cero escrituras |
| P-25 | Sin secreto de webhook | Borrar `RESEND_WEBHOOK_SECRET` | **503**, cero escrituras |
| P-26 | Dedupe | Reenviar el mismo `svix-id` | 200, una sola fila en `email_events` |
| P-27 | Key revocada | Revocar la key y enviar | `failed` en outbox + alerta; la ruta responde 503, no 500 |
| P-28 | Cuota | Simular 90 envíos del día | Siguiente envío → 503 `quota`; alerta interna; nada se pierde |
| P-29 | Cron sin secreto | `GET /api/cron/email-retry` sin bearer | 503 (fail-closed) |
| P-30 | Cron reintento | Dejar una fila `failed` con `next_attempt_at` vencido | Se reprocesa, `attempts` sube, backoff correcto |
| P-31 | RLS | Consultar `email_outbox` con `createClient()` (anon) | 0 filas / error de permisos |
| P-32 | Local | `next dev` + buzón de pruebas del CLI de Supabase | El correo aparece en el buzón local; no sale a internet |

Nota P-22: si no se usa SES, el equivalente es una dirección inexistente del propio dominio de
pruebas; el rebote debe llegar igual por el MX del sobre (D3).

---

## 14. Criterios de aceptación (DoD)

**Fase 1 — auth confiable (bloqueante para producción):**

- [ ] Página de nueva contraseña implementada y `redirectTo` corregido (§8.1); P-13 a P-16 en verde.
- [ ] Dominio verificado en Resend y P-01 a P-06 en verde.
- [ ] SMTP custom configurado en Supabase; rate limit subido a 60/h; P-12, P-17, P-18 en verde.
- [ ] Plantillas T1, T2, T4 versionadas en `docs/email/templates/` y aplicadas por script (§7.4).
- [ ] Allowlist de redirect URLs con el wildcard de subdominios; P-19 en verde.
- [ ] `RESEND_API_KEY` de Auth y del backend creadas por separado, restringidas al dominio.
- [ ] Alerta interna C1 operativa para `email.suppressed` y `email.bounced` (§11.2).
- [ ] `npm run env:check --target production` sin errores nuevos; variables documentadas en `docs/env.md`.

**Fase 2 — notificaciones de pedido:**

- [ ] Migración de `email_outbox`, `email_events`, `email_suppressions` (número asignado por Infra).
- [ ] `src/lib/email/**` con Zod por plantilla y `server-only`.
- [ ] Webhook con firma verificada sobre body crudo; P-24 a P-26 en verde.
- [ ] Cron de reintentos fail-closed; P-29, P-30 en verde.
- [ ] Guard de cuota; P-28 en verde.
- [ ] T5, T6, T7 implementadas y probadas con datos reales de un pedido de staging.
- [ ] Umbrales de §10.2 instrumentados (al menos rebote y cuota).

**Fase 3 — madurez (no bloqueante):**

- [ ] T3 (cambio de correo) y bienvenida.
- [ ] Evaluar Send Email Hook si hace falta i18n o plantillas propias en Auth.
- [ ] Revisión de costo a > 30.000 envíos/mes (§5.3).

---

## 15. Riesgos y supuestos

### 15.1 Supuestos

1. El dominio está registrado y su DNS es editable (Cloudflare o similar).
2. Supabase es **hosteado**, no self-hosted (el self-hosted no tiene límite de 2/hora pero exige
   operar GoTrue y su SMTP).
3. El volumen real está por debajo de 3.000/mes en los próximos 6 meses.
4. Nadie más usa el subdominio elegido para otro fin.
5. `NEXT_PUBLIC_SUPPORT_EMAIL` tendrá un valor real (hoy está como ejemplo en `.env.example:83`).

### 15.2 Riesgos

| ID | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R1 | Cuota diaria de 100 agotada en silencio | Clientes sin recuperación de contraseña | Guard §8.6 + alerta + paso a Pro |
| R2 | Supabase Auth no consulta nuestra lista de supresiones | Correo "enviado" que nunca llega | §11.2: webhook `suppressed` + marca en el perfil + canal alternativo |
| R3 | Plantillas de Auth sin versionar (drift dashboard ↔ repo) | Cambios no revisados; staging no reproducible | §7.4: fuente en repo + script idempotente |
| R4 | Migración nueva choca con 050/051 de esta rama o con la 052 de infra | Runner salta migraciones en silencio (ADR-003) | Número asignado por Infra; `npm run db:plan` antes de mergear |
| R5 | Key compartida entre entornos | Filtración de dev permite enviar como producción | Keys separadas + restricción de dominio `[R-10]` |
| R6 | Direcciones inválidas capturadas en el POS | Rebotes duros y reputación | Validación de email en el POS (tarea aparte) + supresión |
| R7 | Ley 21.719 (protección de datos) | Multas; obligaciones de información y contrato con encargados | Vigencia **15-10-2027** por Ley 21.855 `[L-1]`; usar el plazo para RAT, política y DPA con Resend |
| R8 | Marketing enviado por el canal transaccional | Correos de Auth a spam | Regla dura §2.1 + keys separadas |
| R9 | Dependencia de un solo proveedor | Caída de Resend detiene registros | Fase 3: Send Email Hook con fallback `[R-20]`; mientras tanto, monitoreo de uptime |

### 15.3 Decisiones que requieren al dueño

1. **Proveedor**: ¿Resend (recomendado) o se prefiere SES por costo unitario?
2. **Subdominio**: ¿`notificaciones.<dominio>` o `mail.<dominio>`?
3. **Alcance de fase 1**: ¿solo auth, o se incluyen T5/T6 (pedidos) desde el inicio? Cambia el costo
   de $0 a $20/mes si el volumen diario supera 100.
4. **Titularidad de la cuenta Resend**: ¿queda a nombre del dueño del dominio o de una casilla de
   equipo? Afecta la recuperación ante pérdida de acceso.

---

## 16. Fuentes

Consultadas el **2026-12-01**. Los precios y límites cambian: revalidar antes de firmar.

| Código | Fuente | URL |
|---|---|---|
| R-1 | Resend — Pricing | https://resend.com/pricing |
| R-2 | Resend — Send with SMTP (host, puertos, usuario, idempotencia) | https://resend.com/docs/send-with-smtp |
| R-3 | Supabase — Send emails with custom SMTP | https://supabase.com/docs/guides/auth/auth-smtp |
| R-4 | Supabase — Rate limits (2/h interno; personalizable con SMTP custom) | https://supabase.com/docs/guides/auth/rate-limits |
| R-5 | Resend — Verify webhook requests (Svix, body crudo) | https://resend.com/docs/webhooks/verify-webhooks-requests |
| R-6 | Resend — Add and verify a domain (subdominio, Return-Path, DNS, 72 h) | https://resend.com/docs/add-a-domain |
| R-7 | AWS — Amazon SES pricing (à la carte, Essentials, fin del free tier) | https://aws.amazon.com/ses/pricing/ |
| R-8 | AWS — Request production access (sandbox 200/día, 1/s) | https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html |
| R-9 | Resend — Account quotas and limits (100/día, 3.000/mes) | https://resend.com/docs/knowledge-base/account-quotas-and-limits |
| R-10 | Resend — Create an API key (permiso "Sending access", restricción de dominio) | https://resend.com/docs/create-an-api-key |
| R-11 | Brevo — Pricing / ayuda de planes (300/día free) | https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans |
| R-12 | Mailjet — Pricing (6.000/mes, 200/día free) | https://www.mailjet.com/pricing/ |
| R-13 | Mailgun — Pricing (100/día free; Basic $15/10k) | https://www.mailgun.com/pricing/ |
| R-14 | SMTP2GO — Pricing (1.000/mes free; Starter $10/10k) | https://www.smtp2go.com/pricing/ |
| R-15 | Postmark — Pricing (100/mes free; Basic $15/10k) | https://postmarkapp.com/pricing |
| R-16 | MailerSend — Pricing (500/mes free; Hobby $7/5k) | https://www.mailersend.com/pricing |
| R-17 | SendGrid — Pricing (trial 60 días; Essentials $19,95/50k) | https://www.twilio.com/en-us/sendgrid/pricing |
| R-18 | Zoho ZeptoMail — Pricing (créditos) | https://www.zoho.com/zeptomail/pricing.html |
| R-19 | Resend — Webhook event types (bounced, complained, delayed, failed, suppressed) | https://resend.com/docs/dashboard/webhooks/event-types |
| R-20 | Supabase — Send Email Hook | https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook |
| R-21 | Resend — Implementing DMARC (p=none → quarantine → reject) | https://resend.com/docs/dashboard/domains/dmarc |
| R-22 | Supabase — Email templates (variables y claves de plantilla) | https://supabase.com/docs/guides/auth/auth-email-templates |
| L-1 | Ley 21.719 postergada al 15-10-2027 por Ley 21.855 (BCN) | https://www.bcn.cl/leychile/Navegar/imprimir?idNorma=1209272 |
| L-2 | SERNAC — comunicación promocional por correo: asunto, identidad del remitente y vía de suspensión (Ley 19.496 art. 28 B) | https://www.sernac.cl/604/w3-article-6818.html |

---

## Anexo A — Diff de configuración propuesto (resumen para el implementador)

| Archivo | Cambio |
|---|---|
| `src/app/(auth)/nueva-contrasena/page.tsx` | **Nuevo.** Página de nueva contraseña (P0, §8.1). |
| `src/app/(auth)/recuperar-contrasena/page.tsx` | Cambiar `redirectTo` a la ruta real. |
| `src/lib/env.ts` | 5 entradas nuevas en `ENV_SPEC` (§8.3). |
| `scripts/lib/env-schema.mjs` | Replicar las 5 (§8.3). |
| `.env.example` | Bloque `# --- Email transaccional ---` con las 5, comentadas. |
| `docs/env.md` | §2 inventario, §3 origen, §4 entornos, §5 deuda. |
| `docs/email/templates/*` | **Nuevo.** Plantillas versionadas (§7.4). |
| `scripts/supabase-auth-email-config.mjs` | **Nuevo.** Aplica plantillas por Management API (dry-run por defecto). |
| `src/lib/email/**` | **Nuevo.** Cliente, envío, plantillas, render (§8.2). |
| `src/lib/validations/email.ts` | **Nuevo.** Zod por plantilla. |
| `src/app/api/webhooks/resend/route.ts` | **Nuevo.** Webhook con firma (§8.8). |
| `src/app/api/cron/email-retry/route.ts` | **Nuevo.** Reintentos fail-closed (§8.7). |
| `supabase/migrations/<n>_email_outbox.sql` + rollback | **Nuevo.** Número asignado por Infra (§8.4). |
| `vercel.json` (o dashboard de Vercel) | Cron cada 5–10 min para `email-retry` (Infra). |

## Anexo B — Orden de ejecución sugerido

1. **Día 1 — dominio.** Crear cuenta Resend, agregar `notificaciones.<dominio>`, publicar D1–D4,
   verificar (§6). Sin esto nada más se puede probar.
2. **Día 1 — keys.** Crear 3 keys restringidas (Auth, backend prod, staging) `[R-10]`.
3. **Día 2 — Auth.** SMTP custom + rate limits + allowlist + plantillas T1/T2/T4 (§7).
4. **Día 2 — P0.** Página de nueva contraseña y `redirectTo` (§8.1). Probar P-12 a P-17.
5. **Día 3 — webhook y alertas.** `/api/webhooks/resend` + C1 (§8.8, §11.2). Probar P-24 a P-26.
6. **Semana 2 — outbox y pedidos.** Migración, `src/lib/email`, cron, guard de cuota (§8.4–8.7).
7. **Semana 2 — DMARC.** Revisar los primeros reportes `rua` y planificar el paso a `quarantine`.
