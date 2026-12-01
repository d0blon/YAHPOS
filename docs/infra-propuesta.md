# Infraestructura de bajo costo — propuesta consolidada y plan de implementación

> **Estado:** propuesta para decisión. **Nada de esto está implementado todavía.**
> **Fecha:** 2026-12-01. **Autor:** perfil `docs` (tarjeta `t_1e8d8202`).
> **Consolida:** `t_853c50bc` (backups), `t_17aa3e8a` (observabilidad), `t_917d69ab` (email transaccional).
> **Alcance:** backups de Supabase/Storage, errores/logs/alertas y correo transaccional de autenticación.
> **Fuera de alcance:** email marketing, SMS/WhatsApp, PITR como decisión de fase 1, reescritura de código de negocio.
>
> **Convención de evidencia:** `medido` = verificado en este árbol o contra producción el 2026-12-01 (hora y comando
> a la vista); `[n]` = fuente del informe de origen; `supuesto` = no verificado, se declara en §7.
> Este documento **decide**; los tres informes de origen **justifican** y quedan como anexos (§11).

---

## 0. Resumen ejecutivo

Hay tres brechas abiertas y ninguna es teórica: **no existe ningún backup automatizado** (el repo exige
`--i-have-a-backup` pero ningún script lo crea), **no hay observabilidad externa** (los logs de Vercel Hobby
se retienen 1 hora y no hay Sentry ni logger estructurado) y **no hay proveedor de correo** (el flujo de
recuperación de contraseña ni siquiera puede completarse hoy: ver P0 en §0.3).

La propuesta es un stack mínimo: **un plan pago (Supabase Pro) y seis piezas gratuitas**, con un solo cargo mensual.

### 0.1 Stack de fase 1 y costo

| Capa | Herramienta | Plan | Límite que se usa | Costo/mes |
|---|---|---|---|---|
| Base de datos y Storage | **Supabase Pro** | Pro | Backups diarios nativos 7 días, logs 7 días, proyecto sin pausa | **US$25** |
| Copia externa de DB | **pg_dump + age → Cloudflare R2** | R2 free (10 GB) | 30 diarios + 12 mensuales, cifrado en cliente | US$0 |
| Copia externa de Storage | **rclone `--backup-dir` → R2** | R2 free | 6 buckets, versiones 90 días | US$0 |
| Orquestación de backups | **GitHub Actions** | Free | ~300 min/mes de runner | US$0 |
| Errores client/server/edge | **Sentry Developer** | Free | 5.000 errores/mes, 30 días, 1 usuario, alertas por email | US$0 |
| Disponibilidad y alertas | **Better Stack Uptime** | Free | 10 monitores, chequeo cada 3 min, Slack + email | US$0 |
| Frescura de backups / jobs | **Healthchecks.io** | Free | 20 jobs con heartbeat | US$0 |
| Correo de autenticación | **Resend** | Free | 3.000/mes, 100/día, 3 dominios | US$0 |
| **Total fase 1** | | | | **US$25/mes** |

**El total es US$25/mes si el proyecto está en Supabase Free; es US$0/mes incremental si ya está en Pro.**
Ese único cargo no es "de observabilidad" ni "de backups": es la base que habilita ambos a la vez
(§1.2, contradicción C-1). Ninguna otra pieza de la fase 1 cuesta dinero.

### 0.2 Qué compra (y qué no compra) este stack

| Compra | Valor | No compra | Consecuencia aceptada |
|---|---|---|---|
| RPO de datos operativos | ≤ 24 h | RPO de minutos | Se pierde hasta 1 día de pedidos en un desastre; PITR es fase 2 |
| RTO operativo | ≤ 4 h (probado mensual) | Restore instantáneo | Hay downtime durante un restore in-place |
| Retención de errores | 30 días con stack trace | 90 días / Slack dentro de Sentry | Alertas de error por email; Slack solo para disponibilidad |
| Detección de caída | ~6 min (2 chequeos de 3 min) | On-call 24/7 | Fuera de horario, S1 se atiende cuando se ve |
| Correo de auth | Entregable con SPF/DKIM/DMARC | Notificaciones de pedido | Quedan en fase 2 ($0 → $20/mes según volumen) |
| Logs consultables | 1 h (Vercel) + 7 días (Supabase Pro) | 30 días centralizados | Sin drains: exigirían Vercel Pro o US$60/drain |

### 0.3 El bloqueante que hay que resolver primero (P0)

El correo de recuperación de contraseña **no sirve aunque se configure perfecto**:
`src/app/(auth)/recuperar-contrasena/page.tsx:23` hace `redirectTo` a
`${origin}/auth/v3/reset-password`, una ruta que **no existe** en el repo
(`ls src/app/(auth)` → `completar-perfil`, `layout.tsx`, `login`, `recuperar-contrasena`, `registro`;
medido 2026-12-01 06:52). El enlace cae en 404 o en el guard de `/login`.

Por eso la fase 1 incluye **EM-01 (página de nueva contraseña)** como requisito, no como mejora.
Sin esa página, todo lo invertido en dominio, DNS y SMTP queda invisible para el usuario.

### 0.4 Decisiones que se piden al dueño

Seis, todas en §9: (1) pasar a Supabase Pro, (2) región de Sentry —irreversible—, (3) subdominio de envío,
(4) si las notificaciones de pedido entran en fase 1, (5) titularidad de las cuentas y (6) si se agenda la
purga de consentimiento. Ninguna requiere tarjeta de crédito salvo la (1).

---

## 1. Alcance, método y contradicciones resueltas

### 1.1 Qué integra este documento

| Área | Informe de origen | Qué aporta acá |
|---|---|---|
| Backups | `backups-supabase-lowcost.md` (313 líneas, 23 fuentes) | Opción recomendada, costos R2, workflow, runbook de restore, RPO/RTO |
| Observabilidad | `observabilidad-logs-alertas-yahpos.md` (653 líneas, 21 fuentes) | Stack Sentry/Better Stack, catálogo de señales, anti-PII, runbook |
| Email | `docs/operacion/futuro/propuesta-email-transaccional.md` (1.076 líneas) | Proveedor Resend, DNS, SMTP de Supabase, outbox, 32 pruebas, P0 |

Los tres informes siguen vigentes como detalle de implementación. **Este documento manda cuando hay
discrepancia**; las discrepancias y su resolución están abajo, explícitas, para que nadie implemente dos
versiones distintas.

### 1.2 Contradicciones detectadas y cómo se resolvieron

| # | Contradicción | Lo que decía cada informe | Resolución | Impacto |
|---|---|---|---|---|
| **C-1** | ¿Supabase Pro es fase 1 o fase 2? | Observabilidad: fase 1 = US$0, Pro es "fase 2 mínima". Backups: Pro es **prerrequisito** y lo trata como ya pagado. | **Pro pasa a fase 1.** Sin Pro no hay backups nativos y el proyecto Free se pausa tras una semana de inactividad: es un riesgo de disponibilidad, no una mejora. | Fase 1 = US$25, no US$0 |
| **C-2** | "Fase 1 cuesta US$0" vs "US$25" | Observabilidad y email afirman US$0; backups afirma US$25. | Ambas son ciertas en distinto scope: **US$0 en herramientas nuevas, US$25 en el plan que los backups necesitan igual**. Se declara el total y el incremental por separado. | Evita doble conteo |
| **C-3** | PITR vs backups diarios | Backups: PITR cuesta US$100 y **desactiva** los daily backups. | PITR queda en fase 2 **con disparador escrito**, y si se activa **se mantiene el dump externo** (PITR vive dentro de Supabase y no protege contra borrar el proyecto). | Fase 2 solo con justificación |
| **C-4** | ¿Sentry o Better Stack para errores? | Observabilidad compara ambos; Better Stack también captura errores vía SDK Sentry. | **Sentry para errores, Better Stack para uptime.** Si se agota la cuota de Sentry, migrar es cambiar el DSN, no reescribir. | Decisión única, plan B barato |
| **C-5** | ¿Quién vigila que el backup corra? | Backups: el workflow falla y notifica. Observabilidad: Healthchecks solo para la purga de consentimiento. | **Un solo mecanismo de heartbeat para todo job silencioso**: Healthchecks.io free cubre backup diario y, si se agenda, la purga. Un backup que dejó de correr en silencio es peor que no tenerlo. | +1 pieza, US$0 |
| **C-6** | ¿A dónde van las alertas internas de email (rebotes, cuota)? | Email define C1 pero no dice por qué canal. Observabilidad define canales S1/S2/S3. | Las alertas internas de negocio usan **el mismo canal**: email al dueño + Slack `#alertas-yahpos`; los fallos de código van además a Sentry. | Un solo lugar donde mirar |
| **C-7** | ¿Cuántos documentos de decisión hay? | Tres informes independientes, cada uno con su resumen ejecutivo y sus costos. | **Este es el documento de entrada**; los tres pasan a anexos técnicos. Cualquier número de costo se lee acá. | Una sola fuente para decidir |

### 1.3 Qué no cubre

- PITR y replicación multi-región (fase 2/3, §5.3).
- Logs centralizados con retención de 30 días (exige Vercel Pro o Supabase Log Drain).
- On-call 24/7 y alerta telefónica.
- Email marketing y campañas (canal y subdominio separados, fuera de alcance).
- `legal-archive` con Object Lock COMPLIANCE ≥ 6 años: plan aparte ya decidido en `t_f3c79142`.

---

## 2. Línea base verificada

Todo lo de esta tabla se midió; lo que no, está en §7.

| # | Hecho | Evidencia | Cuándo |
|---|---|---|---|
| 2.1 | Next.js `^16.4.6`, React `19.2.4`; 70 rutas API | `package.json`; `find src/app/api -name route.ts \| wc -l` → 70 | 2026-12-01 |
| 2.2 | Cero dependencias de observabilidad | `@sentry/*`, `pino`, `winston`, `logtail`, `posthog` ausentes de `package.json` | 2026-12-01 |
| 2.3 | 224 llamadas a `console.error`/`console.warn` en `src` | `grep -rn "console\.\(error\|warn\)" src \| wc -l` → 224 | 2026-12-01 |
| 2.4 | `/api/health` consulta la DB y responde 503 si Supabase falla | `src/app/api/health/route.ts` (1.943 bytes) | 2026-12-01 |
| 2.5 | `/api/ping` es liveness barato, sin DB | `src/app/api/ping/route.ts` (124 bytes) | 2026-12-01 |
| 2.6 | Producción responde: `/api/health` 200 en 0,82 s | `curl` a `https://yahpos.cl/api/health`; body `ok:true`, `release:"unknown"`, `region:iad1` | 2026-12-01 09:28 UTC |
| 2.7 | Hosting **Vercel Hobby**; logs retenidos 1 h; sin drains | `vercel teams ls`; `vercel.json` sin `crons` | 2026-12-01 |
| 2.8 | **Ningún workflow programado** en CI | `.github/workflows/{ci,deploy,sii-env-check}.yml` sin `schedule` | 2026-12-01 06:52 |
| 2.9 | El repo exige declarar backup pero no lo crea | `scripts/db-migrate.mjs:16,78` (`--i-have-a-backup`) | 2026-12-01 06:52 |
| 2.10 | CSP cerrada: `connect-src` sin host de Sentry | `src/proxy.ts:34` (línea medida hoy; el informe padre citaba :33) | 2026-12-01 06:52 |
| 2.11 | No hay cliente de correo ni plantillas versionadas | búsqueda de `resend`/`nodemailer`/`smtp`/`sendEmail` en `src` → 0; `supabase/` sin `config.toml` | 2026-12-01 |
| 2.12 | `redirectTo` de recuperación apunta a ruta inexistente (**P0**) | `src/app/(auth)/recuperar-contrasena/page.tsx:23` | 2026-12-01 06:52 |
| 2.13 | Última migración aplicada: `051_legal_archive.sql` | `ls supabase/migrations \| tail` | 2026-12-01 06:52 |
| 2.14 | El contrato de variables es de tres capas y bloquea el deploy | `src/lib/env.ts` (`ENV_SPEC`), `scripts/lib/env-schema.mjs`, `scripts/check-env.mjs` | 2026-12-01 06:52 |
| 2.15 | Node local v24.14.1; Vercel Node 26.x | `node -v`; medido por el informe de observabilidad | 2026-12-01 |

**Lectura:** el insumo para alertar ya existe (`/api/health` distingue app caída de DB caída) y el insumo para
respaldar también (hay `pg_dump` posible y buckets identificados). Lo que falta no es infraestructura nueva:
es **ejecutar tres pipelines y mirar las alertas**.

---

## 3. Arquitectura mínima consolidada

### 3.1 Diagrama

```
navegador ──(errores JS)──────────────► Sentry (US o EU) ──email──► dueño
   │                                        ▲
   │ CSP connect-src debe permitir          │ errores 5xx / onRequestError
   ▼                                        │
Vercel Hobby ── Next.js 16 · 70 rutas API ──┘
   │
   ├── /api/health · /api/ping  ◄── Better Stack (3 min) ──Slack + email──► dueño
   │
   ├── Supabase (Postgres · Auth · Storage)
   │     ├── logs nativos: 1 día Free / 7 días Pro
   │     ├── backups diarios nativos 7 días (Pro)
   │     └── SMTP custom ──► Resend ──► usuario
   │
   └── GitHub Actions (cron 03:00 UTC)
         ├── pg_dump -Fc ──► age ──► R2  (db/ 30 días · db-mensual/ 365 días)
         ├── rclone sync 6 buckets ──► R2 (storage/current + versiones 90 días)
         └── heartbeat ──► Healthchecks.io  (alerta si no hay ping en 25 h)
```

### 3.2 Reglas de diseño transversales

Estas cinco reglas aplican a las tres áreas y evitan que la implementación se desvíe:

1. **Un solo canal de alertas.** Slack `#alertas-yahpos` + email del dueño. S1 (caída, pagos, SII) → Slack+email;
   S2 → Slack; S3 → email/resumen. Las alertas internas de email y de backups usan el mismo canal (C-6).
2. **Fail-closed, nunca fail-open.** Sin secreto, el endpoint responde 503 y no hace nada: es el patrón que ya
   existe en `/api/consent/purge` y el que deben seguir el webhook de Resend y el cron de reintentos.
3. **A los terceros solo va lo necesario para depurar.** Sin RUT, email, teléfono, dirección, tokens ni cuerpos
   HTTP (§6, R-3). Sentry con `dataCollection` apagado; los backups van cifrados con `age` antes de salir.
4. **Secretos separados por función.** Key de Resend para Auth ≠ key del backend; token de R2 limitado al bucket
   `yahpos-backups`; clave privada de `age` solo en el gestor de contraseñas del dueño.
5. **El canal transaccional no se mezcla con marketing.** Ni remitente, ni subdominio, ni API key compartidos.

---

## 4. Costos

Precios de lista al 2026-12-01, USD sin impuestos. Pueden cambiar sin aviso: revalidar antes de contratar.

### 4.1 Fase 1 — imprescindible

| Ítem | Costo/mes | Límite que se usa | Nota |
|---|---|---|---|
| Supabase Pro | **US$25** | Backups nativos 7 días, logs 7 días, sin pausa por inactividad, 8 GB disco / 100 GB Storage incluidos | Único cargo. Si ya está en Pro, el incremental es **US$0** |
| Cloudflare R2 | **US$0** | 10 GB-mes gratis; luego US$0,015/GB-mes; egreso gratis | Piloto ≈ 5,1 GB → dentro del free tier |
| GitHub Actions | **US$0** | ~300 min/mes (10 min/día) dentro de la cuota incluida | Ver supuesto S-6 |
| Sentry Developer | **US$0** | 5.000 errores/mes, 30 días, 1 usuario, alertas solo email | Sin tarjeta |
| Better Stack Uptime | **US$0** | 10 monitores, chequeo 3 min, Slack + email, 1 status page | Sin tarjeta |
| Healthchecks.io | **US$0** | 20 jobs, 100 entradas por job | Sin tarjeta |
| Resend | **US$0** | 3.000/mes, 100/día, 3 dominios, logs 30 días | Solo auth en fase 1 |
| Dominio / DNS | **US$0** | Subdominio del dominio existente | El dominio ya está registrado |
| **Total fase 1** | **US$25/mes** | | **US$0/mes incremental si ya es Pro** |

### 4.2 Costos variables de la fase 1 (crecen solos)

| Escenario de copias | GB totales | R2/mes |
|---|---|---|
| Piloto (hoy) | 5,1 | **US$0,00** |
| Crecimiento a 12 meses | 35,5 | **US$0,38** |
| Escala | 147,5 | **US$2,06** |

El egreso de R2 es gratis, así que un restore no genera sorpresa en la factura. Egreso de Supabase al copiar:
~8 GB/mes por el espejo semanal, dentro de los 250 GB incluidos en Pro.

### 4.3 Fase 2 — mejoras, cada una con disparador

| Ítem | Costo/mes | Se contrata cuando | No contratar antes porque |
|---|---|---|---|
| **Resend Pro** | +US$20 | Se envían notificaciones de pedido y se superan 100/día de forma sostenida | El free corta el envío, no cobra excedente; el guard de cuota lo detecta |
| **Sentry Team** | +US$26 | Se necesita Slack dentro de Sentry, >1 usuario o >5 k errores/mes | Better Stack ya manda Slack para disponibilidad |
| **Better Stack Nano** | +US$30 | Se necesitan >10 monitores o chequeo cada 30 s o 30 días de logs | 3 min y 10 monitores alcanzan para una tienda |
| **Vercel Pro** | +US$20 | Se necesitan drains nativos, logs de 1 día o cron por minuto | Hobby cubre la operación actual |
| **Supabase Log Drain** | +US$60/drain | Existe un requisito real de logs centralizados | Es el ítem más caro por valor marginal |
| **PITR 7 días** | +US$100 | (a) `legal-archive` opera con documentos tributarios reales; (b) perder 24 h cuesta más que US$100/mes; (c) un incidente demuestra que el RPO de 24 h no alcanza | **Desactiva los daily backups**: si se activa, el dump externo se mantiene igual |
| **Better Stack Responder** | +US$34 | El negocio exige respuesta fuera de horario | Hoy hay una sola persona operando |

Escenarios consolidados (sin doble conteo, todo incremental sobre los US$25 de la fase 1):

| Escenario | Composición | Total/mes |
|---|---|---|
| Fase 1 | Pro | **US$25** |
| Fase 2 por volumen | Pro + Resend Pro | **US$45** |
| Fase 2 observabilidad completa | Pro + Sentry Team + Better Stack Nano | **US$81** |
| Fase 2 todo, sin PITR | Pro + Sentry Team + BS Nano + Resend Pro + Vercel Pro | **US$121** |
| Fase 2 todo, con PITR | lo anterior + PITR | **US$221** |

### 4.4 Supuestos que mueven el número

| # | Supuesto | Si es falso |
|---|---|---|
| S-1 | El proyecto Supabase está en Free o Pro, no en un plan superior | El total baja a US$0 incremental |
| S-2 | Base ≤ 200 MB y Storage ≤ 2 GB (6 buckets) | R2 sigue en free hasta 10 GB; más allá, US$0,015/GB-mes |
| S-3 | < 5.000 errores/mes y < 100 correos/día | Se agota la cuota y hay que subir de plan (§6, R-1/R-5) |
| S-4 | Precios y free tiers relevados el 2026-12-01 | Revalidar antes de firmar; los proveedores cambian límites sin aviso |
| S-5 | Una persona operando, sin on-call 24/7 | Se necesita Better Stack Responder (+US$34) |
| S-6 | ~300 min/mes de GitHub Actions dentro de la cuota incluida | El informe padre estima US$1,80/mes si se facturara; **no verificado** el detalle de facturación |
| S-7 | El dominio ya está registrado y su DNS es editable | Hay que comprar dominio y esperar propagación |

### 4.5 Reconciliación con los tres informes

| Número del informe | Dónde aparece | Número consolidado | Por qué |
|---|---|---|---|
| "Fase 1 = US$0/mes" | Observabilidad §9.1 | **US$25/mes** | No incluía Supabase Pro porque lo trataba como fase 2 (C-1) |
| "Fase 2 mínimo = US$25" | Observabilidad §9.2 | **Fase 1 = US$25** | Pro se adelanta: es la base de backups y evita la pausa del proyecto |
| "US$25 ya pagado" | Backups §7 | **US$25 como cargo de fase 1** | El informe asumía Pro; el plan real no está verificado (§7) |
| "US$0,38 / US$2,06" | Backups §6 | **US$0,38 / US$2,06** | Sin cambios; es costo variable de R2 |
| "PITR US$100" | Backups §11 | **Fase 2 con disparador** | No entra en fase 1 (C-3) |
| "Fase 2 completa US$81 / US$101" | Observabilidad §9.2 | **US$81 / US$121** | US$81 no incluía Resend Pro; US$101 sumaba Vercel Pro. El consolidado US$121 suma **ambos** (Resend Pro + Vercel Pro) |
| "Email fase 1 US$0; fase 2 US$0–20" | Email §5.2 | **Igual** | Sin cambios; el US$20 entra en el escenario de volumen |

---

## 5. Plan de implementación

Responsables sugeridos por perfil, no asignación: `dueño`, `infra`, `backend`, `frontend`, `docs`.
Cada acción tiene un criterio de aceptación verificable; el DoD por fase está en §8.

### 5.1 Fase 0 — decisiones y cuentas (día 1, ~2 h)

| ID | Acción | Responsable | Depende de | Criterio de aceptación |
|---|---|---|---|---|
| F0-01 | Confirmar plan real de Supabase (Free/Pro) y región | dueño | — | Captura de *Organization → Billing* adjunta a la tarjeta |
| F0-02 | Contratar Supabase Pro si está en Free | dueño | F0-01 | Plan Pro visible; backups diarios listados |
| F0-03 | Decidir región de Sentry (**US o EU, irreversible**) | dueño | — | Decisión escrita en §9; no se puede cambiar después |
| F0-04 | Crear org/proyecto en Sentry y obtener DSN | dueño | F0-03 | DSN en el gestor de contraseñas |
| F0-05 | Crear canal Slack `#alertas-yahpos` e integrarlo en Better Stack | dueño | — | Mensaje de prueba recibido |
| F0-06 | Crear cuenta Resend y verificar `notificaciones.<dominio>` (D1–D4) | dueño + infra | Decisión de subdominio | `status = verified` en Resend; los 4 `dig` devuelven lo esperado |
| F0-07 | Crear bucket R2 `yahpos-backups` + token limitado a ese bucket | dueño + infra | — | Token con Object Read & Write solo sobre ese bucket |
| F0-08 | Generar par de claves `age`; privada al gestor, pública al CI | dueño + infra | — | `age-keygen -y` produce la pública; prueba de descifrado OK |

> **Por qué F0-06 va primero:** la verificación DNS puede tardar de 15 min a 72 h. Es el camino más largo y
> no bloquea nada más, así que se arranca en paralelo con todo lo demás.

### 5.2 Fase 1 — imprescindible (semanas 1–2)

#### Carril A · Backups (RPO ≤ 24 h, RTO ≤ 4 h)

| ID | Acción | Archivos / dónde | Responsable | Depende de | Criterio de aceptación |
|---|---|---|---|---|---|
| BK-01 | Workflow de dump diario `pg_dump -Fc` + `age` + `rclone copy` a R2 | `.github/workflows/backup.yml` (nuevo) | infra | F0-02, F0-07, F0-08 | Primer objeto `db/YYYY/MM/*.age` en R2; `pg_restore` del mismo en scratch exit 0 |
| BK-02 | Espejo semanal de los 6 buckets con `--backup-dir` | mismo workflow, job `storage` | infra | F0-07 + claves S3 de Supabase | `rclone check` sin diferencias; borrar un objeto de prueba aparece en `versiones/<fecha>/` |
| BK-03 | Reglas de ciclo de vida en R2 (`db/` 30 d, `db-mensual/` 365 d, `versiones/` 90 d, `current/` sin expiración) | Consola R2 | infra | BK-01, BK-02 | Reglas activas y visibles; ningún prefijo sin regla |
| BK-04 | Alerta de frescura: el job falla si no hay objeto < 26 h; heartbeat a Healthchecks.io | workflow + Healthchecks | infra | BK-01 | Forzar un fallo → llega alerta por email; job sano → heartbeat verde |
| BK-05 | Runbook de restore DB + Storage con checklist mensual | `docs/operacion/DEPLOY.md` §7 o doc nuevo | infra + docs | BK-01 | Un restore completo ejecutado una vez, con RTO medido y anotado |
| BK-06 | Verificar que `legal-archive` va al plan con Object Lock (≥ 6 años) | plan `t_f3c79142` | dueño | — | Documento del plan enlazado desde acá |

#### Carril B · Observabilidad (errores + disponibilidad)

| ID | Acción | Archivos / dónde | Responsable | Depende de | Criterio de aceptación |
|---|---|---|---|---|---|
| OB-01 | Instalar `@sentry/nextjs` y crear los 3 init + `global-error.tsx` | `package.json`, `instrumentation-client.ts`, `sentry.{server,edge}.config.ts`, `src/app/global-error.tsx` | infra | F0-04 | `npx tsc --noEmit` limpio en esos archivos |
| OB-02 | `onRequestError` en el instrumentation existente (**no reemplazar** `assertEnv`) | `src/instrumentation.ts` | infra | OB-01 | `npm run build` OK; error de prueba en una route handler llega a Sentry |
| OB-03 | `withSentryConfig` respetando `withPWA` y `assertEnv` | `next.config.ts` | infra | OB-01 | `npm run build` OK; source maps subidos |
| OB-04 | **CSP: agregar host de ingest a `connect-src` o configurar túnel** (zona roja) | `src/proxy.ts:34` | infra + dueño | Autorización del dueño | Evento del **browser** llega a Sentry (si no llega, la CSP lo está bloqueando) |
| OB-05 | PII apagada: `dataCollection` explícito, `sendDefaultPii:false`, sin replay ni tracing, `beforeSend` con scrub de RUT/email/teléfono | los 3 init | infra | OB-01 | Prueba de §8.2: evento con RUT/email en staging → el JSON de Sentry no los contiene |
| OB-06 | Registrar variables en el contrato de env (todas `optional`/`recommended`) | `src/lib/env.ts`, `scripts/lib/env-schema.mjs`, `.env.example`, `docs/env.md` | infra + docs | OB-01 | `npm run env:check` sin errores nuevos; `npm run test:scripts` verde |
| OB-07 | 4 monitores de Better Stack: health (keyword `"ok":true`), ping, home, SSL | Consola Better Stack | infra | F0-05 | Caída simulada de `/api/health` → alerta Slack en ≤ 6 min |
| OB-08 | Alertas de Sentry E1–E8 (issue nuevo, 5xx, pagos, SII, auth, 429, env) | Consola Sentry | infra | OB-01 | Error de prueba dispara email; umbral documentado |
| OB-09 | Runbook de respuesta (primeros 5 min + playbooks PB-1..PB-8) | `docs/operacion/` | docs | OB-07 | Runbook publicado y enlazado desde este doc |

#### Carril C · Email de autenticación

| ID | Acción | Archivos / dónde | Responsable | Depende de | Criterio de aceptación |
|---|---|---|---|---|---|
| **EM-01** | **P0: página de nueva contraseña + corregir `redirectTo`** | `src/app/(auth)/nueva-contrasena/page.tsx` (nuevo), `recuperar-contrasena/page.tsx:23` | frontend + backend | — | Enlace de recuperación abre la página, permite cambiar la clave y loguearse con ella; enlace usado dos veces → error controlado, no 500 |
| EM-02 | SMTP custom en Supabase Auth (`smtp.resend.com:465`, user `resend`, key dedicada) | Dashboard Supabase | infra | F0-06 | Correo de confirmación real recibido en < 60 s |
| EM-03 | Subir rate limit de Auth a 60/h y configurar redirect allowlist con wildcard de subdominios | Dashboard Supabase | infra | EM-02 | Recuperación desde un subdominio redirige al subdominio correcto |
| EM-04 | Versionar plantillas T1/T2/T4 en `docs/email/templates/` + script idempotente por Management API | `docs/email/templates/*`, `scripts/supabase-auth-email-config.mjs` (nuevos) | backend + docs | EM-02 | Dry-run del script no propone cambios cuando el dashboard ya coincide |
| EM-05 | Keys separadas (Auth / backend prod / staging), restringidas al dominio | Consola Resend | infra | F0-06 | Revocar una key de staging no afecta producción |
| EM-06 | Alerta interna C1 para `email.suppressed` / `email.bounced` | webhook + canal de §3.2 | backend | EM-02 | Rebote simulado genera alerta en Slack/email |
| EM-07 | Registrar variables de email en el contrato de env | `src/lib/env.ts`, `scripts/lib/env-schema.mjs`, `.env.example`, `docs/env.md` | backend + docs | — | `npm run env:check` sin errores nuevos |

#### Carril D · Cierre

| ID | Acción | Responsable | Criterio de aceptación |
|---|---|---|---|
| CI-01 | Actualizar inventario de proveedores en la política de privacidad: Sentry, Better Stack, Resend y Cloudflare R2 como encargados, con sus retenciones (Sentry 30 d de errores; Better Stack 90 d de errores y 3 d de logs; Resend 30 d) | docs + dueño | `docs/legal/POLITICA_DE_PRIVACIDAD.md` lista los 4 proveedores y sus plazos |
| CI-02 | Documentar las variables nuevas en `docs/env.md` (inventario, origen, rotación, entornos, deuda) | docs | §2/§3/§4/§5 de `docs/env.md` actualizadas |
| CI-03 | Añadir este documento al índice `docs/README.md` | docs | Entrada en «En la raíz de `docs/`» |
| CI-04 | Registrar el cierre en `BITACORA.md` | docs | Requiere autorización del dueño (§9 y §10) |

### 5.3 Fase 2 — mejoras con disparador

| ID | Mejora | Disparador | Costo | Responsable |
|---|---|---|---|---|
| F2-01 | Notificaciones de pedido (T5/T6/T7) con outbox, webhook firmado y cron de reintentos | Decisión del dueño de notificar por correo | US$0 → 20 | backend + infra |
| F2-02 | Migración `email_outbox`, `email_events`, `email_suppressions` | F2-01 | — | infra (asigna número; hoy el máximo es 051) |
| F2-03 | Guard de cuota (alerta 90 %, bloqueo 503 al 100 %) | F2-01 | — | backend |
| F2-04 | PITR 7 días | Cualquiera de los 3 disparadores de §4.3 | +US$100 | dueño + infra |
| F2-05 | Sentry Team (Slack dentro de Sentry, >1 usuario) | Cuando el email como único canal moleste | +US$26 | infra |
| F2-06 | Better Stack Nano / chequeo 30 s | Cuando 3 min no alcance | +US$30 | infra |
| F2-07 | Vercel Pro (drains, logs 1 día, cron por minuto) | Cuando haga falta retención o cron frecuente | +US$20 | infra |
| F2-08 | Endurecer DMARC `p=none → quarantine → reject` | Tras 2–4 semanas de reportes `rua` limpios | US$0 | infra |
| F2-09 | Healthchecks para la purga de consentimiento | Si se agenda el cron (Hobby: solo diario) | US$0 | infra |
| F2-10 | Helper `safeLog` y reemplazo gradual de los 224 `console.error` con objetos | Cuando haya Sentry y se quiera evitar PII en logs | — | backend |

### 5.4 Fase 3 — no bloqueante

- `T3` (cambio de correo) y correo de bienvenida.
- Evaluar *Send Email Hook* de Supabase si hace falta i18n o plantillas propias en Auth.
- GlitchTip self-hosted solo si aparece un requisito de residencia de datos.
- Logs centralizados (Axiom/Grafana) cuando exista drain.

### 5.5 Ruta crítica

```
F0-03/04 Sentry ─────────────► OB-01..OB-09
F0-01/02 Supabase Pro ───────► BK-01..BK-05
F0-06 Resend (DNS 15 min–72 h) ► EM-02..EM-06
EM-01 (página nueva contraseña) ► prueba real de recuperación
F0-07/08 R2 + age ───────────► BK-01
```

Lo que puede correr en paralelo desde el día 1: **DNS de Resend**, **Sentry**, **R2/age**.
Lo que bloquea la salida a producción: **EM-01** (sin página no hay recuperación) y **OB-04** (sin CSP no hay
errores de browser). Lo que no se puede apurar: **propagación DNS** y **decisión de región de Sentry**.

### 5.6 Responsables sugeridos

| Perfil | Qué firma |
|---|---|
| **dueño** | Plan Supabase, región de Sentry, cuentas y titularidad, autorización de zona roja (`src/proxy.ts`), decisión de notificaciones de pedido |
| **infra** | Workflows de backup, R2, Sentry/Better Stack/Healthchecks, SMTP de Supabase, migración de email |
| **backend** | Webhook de Resend, outbox, guard de cuota, `safeLog`, registro de variables |
| **frontend** | Página de nueva contraseña (P0), `redirectTo` |
| **docs** | `docs/env.md`, inventario legal, runbook, este documento, índice |

---

## 6. Riesgos consolidados

Deduplicados de los tres informes. Severidad: **A** = pérdida de datos o caída, **B** = degradación,
**C** = higiene.

| ID | Riesgo | Área | Sev. | Impacto | Mitigación | Fase |
|---|---|---|---|---|---|---|
| R-1 | Cuota de Sentry agotada durante un incidente | Obs. | B | Ceguera justo cuando se necesita | Filtros, sampling, `ignoreErrors`; plan B Better Stack cambiando el DSN | 1 |
| R-2 | CSP bloquea el SDK de browser | Obs. | B | Errores de frontend perdidos en silencio | OB-04 + verificación de evento browser en §8.2 | 1 |
| R-3 | PII en breadcrumbs o en `console.error` con objetos | Obs. | **A** | Fuga de RUT/email/dirección a un tercero | `dataCollection` apagado, `beforeBreadcrumb`, `beforeSend` con scrub, `safeLog` | 1 |
| R-4 | Región de Sentry mal elegida | Obs. | C | Irreversible: hay que recrear la org | Decidir antes de crear (F0-03) | 0 |
| R-5 | Cuota diaria de Resend (100/día) agotada en silencio | Email | B | Clientes sin recuperación de contraseña | Guard de cuota (90 % alerta, 100 % 503) + paso a Pro | 1–2 |
| R-6 | Supabase Auth no consulta nuestra lista de supresiones | Email | B | Correo "enviado" que nunca llega | Webhook `email.suppressed` + marca en el perfil + canal alternativo | 1–2 |
| R-7 | Plantillas de Auth sin versionar (drift dashboard ↔ repo) | Email | C | Cambios sin revisión; staging no reproducible | EM-04: fuente en repo + script idempotente | 1 |
| R-8 | Migración nueva choca con 050/051/052 | Email | B | El runner salta migraciones en silencio (ADR-003) | Número asignado por infra + `npm run db:plan` antes de mergear | 2 |
| R-9 | Proyecto Supabase en Free: sin backups y se pausa | Backups | **A** | Pérdida total / caída total | F0-02: pasar a Pro antes de cualquier otra cosa | 0–1 |
| R-10 | Backups nativos no incluyen Storage | Backups | **A** | Pérdida de logos, XML y PDF | BK-02: espejo externo semanal | 1 |
| R-11 | Clave privada de `age` perdida | Backups | **A** | Copias indescifrables para siempre | Escrow en gestor de contraseñas + prueba mensual de descifrado | 1 |
| R-12 | Workflow de backup desactivado o roto en silencio | Backups | **A** | Backups viejos sin saberlo | BK-04: frescura < 26 h + heartbeat | 1 |
| R-13 | Token de R2 con permisos de más | Backups | B | Borrado de copias | Token limitado al bucket, bucket privado, rotación 90 días | 1 |
| R-14 | Restore in-place destructivo | Backups | **A** | Se pierde el estado actual | Probar siempre en scratch; documentar que el restore reemplaza el estado | 1 |
| R-15 | Retención legal ≥ 6 años de `legal-archive` | Backups | **A** | Multa / incumplimiento | Plan aparte con Object Lock COMPLIANCE (`t_f3c79142`) | 1 |
| R-16 | Alert fatigue con una sola persona | Obs. | B | Se ignoran las alertas | Umbrales conservadores, S3 por email, revisión mensual | 1 |
| R-17 | Dependencia de un solo proveedor de correo | Email | B | Caída de Resend detiene registros | Monitoreo de uptime; fase 3 Send Email Hook con fallback | 3 |
| R-18 | Marketing enviado por el canal transaccional | Email | B | Correos de Auth a spam | Regla dura §3.2.5 + keys y subdominio separados | 1 |

---

## 7. Supuestos y no verificado

### 7.1 Supuestos

1. **Plan real de Supabase desconocido** (Free vs Pro): no hay credenciales ni CLI en este entorno. El costo
   de fase 1 cubre ambos casos.
2. **Volumen bajo:** < 5.000 errores/mes, < 3.000 correos/mes, < 50 pedidos/mes.
3. **Tamaño de datos:** base ≤ 200 MB (dump comprimido ~30 MB) y Storage ≤ 2 GB en 6 buckets.
4. **Tráfico de tienda minorista**, sin picos masivos; 3 min de detección es aceptable.
5. **Una persona operando:** no hay on-call 24/7; fuera de horario, S1 se atiende cuando se ve la alerta.
6. **El dominio ya está registrado y su DNS es editable**, y nadie más usa el subdominio elegido.
7. **Supabase es hosteado**, no self-hosted (el self-hosted no tiene el límite de 2 correos/hora de Auth).
8. **Precios y free tiers al 2026-12-01**; los proveedores los cambian sin aviso.
9. **`NEXT_PUBLIC_SUPPORT_EMAIL` tendrá un valor real** (hoy es un ejemplo en `.env.example`).

### 7.2 No verificado (nadie lo probó todavía)

| # | Qué | Por qué importa |
|---|---|---|
| N-1 | Que `@sentry/nextjs` funcione con **Next 16.4.6 + webpack** en este repo | Los docs exigen Next ≥14; no se instaló ni se corrió |
| N-2 | Que la CSP con nonce permita el túnel del SDK sin cambios adicionales | Define si OB-04 es una línea o un cambio delicado |
| N-3 | Intervalo mínimo de Sentry Uptime en free | Solo se confirmó 1 monitor incluido |
| N-4 | Retención exacta de Better Stack Uptime en free | La página de precios no la publica |
| N-5 | Plan, región y tamaños reales de Supabase | Mueve el costo entre US$0 y US$25 |
| N-6 | Que Vercel exponga `VERCEL_GIT_COMMIT_SHA` al runtime tras habilitar *System Environment Variables* | Hoy `/api/health` devuelve `release:"unknown"` |
| N-7 | Compatibilidad exacta `pg_dump` cliente/servidor | Depende de la versión de Postgres del proyecto |
| N-8 | Que el runner de GitHub Actions tenga IPv6 | Se asume IPv4-only y se usa session pooler :5432 |
| N-9 | Costo real de operaciones R2 del espejo semanal | A miles de objetos queda dentro del 1 M gratis |
| N-10 | Detalle de facturación de GitHub Actions (US$12/mes citados por el informe padre) | El número no se revalidó |

---

## 8. Criterios de aceptación y checklist de verificación

### 8.1 DoD de fase 1

**Backups**
- [ ] Plan Supabase Pro confirmado; backups diarios nativos listados con 7 días.
- [ ] 7 noches consecutivas de dump en R2, sin huecos.
- [ ] `pg_restore` del último dump termina con exit 0 en un Postgres/proyecto scratch.
- [ ] Conteos clave coinciden (±0 filas del día): `orders`, `products`, `legal_documents`.
- [ ] Historial `supabase_migrations` presente; `node scripts/db-migrate.mjs --target <scratch> --plan` no propone reaplicar.
- [ ] 3 documentos legales al azar: `sha256` restaurado == `legal_documents.sha256`.
- [ ] RTO medido y anotado (objetivo ≤ 4 h).
- [ ] Alerta de frescura dispara al forzar un fallo del workflow.

**Observabilidad**
- [ ] Error de prueba en route handler y en componente de cliente llegan a Sentry con stack legible.
- [ ] Evento con RUT y email en staging: el JSON de Sentry **no** los contiene (ni `authorization`, ni cookies).
- [ ] 4 monitores verdes; caída simulada de `/api/health` alerta en ≤ 6 min por Slack.
- [ ] `release` ya no es `unknown` (o se acepta y se documenta).
- [ ] `npm run env:check` y `npm run test:scripts` sin errores nuevos.

**Email**
- [ ] Página de nueva contraseña operativa; P-13 a P-16 del informe de email en verde.
- [ ] Dominio verificado en Resend; P-01 a P-06 en verde.
- [ ] SMTP custom en Supabase; rate limit 60/h; allowlist de redirects con wildcard.
- [ ] Plantillas T1/T2/T4 versionadas y aplicadas por script.
- [ ] Keys de Auth y backend separadas y restringidas al dominio.
- [ ] Rebote duro simulado genera alerta interna.

### 8.2 Checklist de verificación ejecutable

```bash
# --- Backups -------------------------------------------------------------
# Frescura: debe devolver al menos un objeto de las últimas 26 h
rclone lsf r2:yahpos-backups/db/ --recursive --max-age 26h

# Integridad del último dump (en un entorno scratch, nunca en producción)
rclone copy r2:yahpos-backups/db/$(date -u +%Y/%m)/ ./restore/
age -d -i ~/keys/yahpos-backup.key -o dump.pgcustom ./restore/yahpos-$(date -u +%F).pgcustom.age
pg_restore --no-owner --no-privileges --single-transaction -d "$SCRATCH_DB_URL" dump.pgcustom
psql "$SCRATCH_DB_URL" -c "select count(*) from public.orders;"

# --- Observabilidad ------------------------------------------------------
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" https://yahpos.cl/api/health
curl -s https://yahpos.cl/api/health | jq '{ok, db, release}'
curl -sI https://yahpos.cl/ | grep -i content-security-policy   # el host de ingest debe estar o haber túnel

# --- Email ---------------------------------------------------------------
dig +short TXT resend._domainkey.notificaciones.<dominio>
dig +short TXT send.notificaciones.<dominio>
dig +short MX  send.notificaciones.<dominio>
dig +short TXT _dmarc.notificaciones.<dominio>
curl -s https://api.resend.com/domains -H "Authorization: Bearer $RESEND_API_KEY" | jq '.data[] | {name, status}'

# --- Gates del repo (antes de mergear cada carril) -----------------------
npm run lint && npx tsc --noEmit && npm run build && npm run env:check && npm run test:scripts
```

### 8.3 DoD de fase 2

- [ ] Outbox, eventos y supresiones en migración asignada por infra; RLS probada con `createClient()` (0 filas).
- [ ] Webhook con firma sobre body crudo: firma inválida → 400 sin escrituras; sin secreto → 503.
- [ ] Cron de reintentos fail-closed; backoff verificado.
- [ ] Guard de cuota: al 90 % alerta, al 100 % 503 sin perder el mensaje.
- [ ] T5/T6/T7 probadas con un pedido real de staging.
- [ ] Si se activa PITR: dump externo **sigue** corriendo.

### 8.4 Rutina mensual (~45 min)

1. Restore del último dump en scratch y conteos (§8.2).
2. Descifrado de la copia más antigua del mes (prueba de escrow de `age`).
3. Revisión de cuotas: Sentry, Resend, R2, Actions.
4. Revisión de ruido: issues ignorados, alertas disparadas sin acción.
5. Revisión de accesos: keys rotadas hace > 90 días, usuarios de Sentry/Better Stack/Resend.

---

## 9. Decisiones pendientes del dueño

| # | Decisión | Recomendación | Costo si sí | Si no | Plazo |
|---|---|---|---|---|---|
| D-1 | ¿Pasar a Supabase Pro? | **Sí.** Sin Pro no hay backups nativos y el proyecto Free se pausa tras una semana de inactividad | +US$25/mes | Riesgo A: pérdida total (R-9) | Antes de BK-01 |
| D-2 | Región de Sentry: **US (Iowa)** o **EU (Frankfurt)** | **EU** por postura de jurisdicción sobre PII; el ingest es asíncrono, la latencia no importa | US$0 | — | Antes de F0-04; **irreversible** |
| D-3 | Subdominio de envío: `notificaciones.<dominio>` o `mail.<dominio>` | **`notificaciones.<dominio>`** | US$0 | — | Antes de F0-06 |
| D-4 | ¿Notificaciones de pedido en fase 1? | **No.** Fase 1 = auth; pedidos en fase 2 | US$0 → 20/mes | Se posterga el outbox | Antes de F2-01 |
| D-5 | Titularidad de cuentas (Resend, Sentry, Better Stack, R2) | **A nombre del dueño del dominio**, con casilla de equipo recuperable | US$0 | Riesgo de perder acceso | F0 |
| D-6 | ¿Se agenda la purga de consentimiento? | **Sí, cron diario** (Hobby solo permite diario) + heartbeat | US$0 | Datos personales retenidos sin plazo | F2-09 |

Además, dos autorizaciones de zona roja que no son decisión de negocio pero bloquean:
`src/proxy.ts` (CSP, OB-04) y el estado actual de `src/app/api/auth/callback/route.ts`, que hoy tiene el
`tsc` en rojo por WIP ajeno sin commitear (verificado: HEAD compila). Ninguna de las dos se toca sin
autorización explícita.

---

## 10. Próximos pasos

| # | Acción | Perfil sugerido | Tarjeta |
|---|---|---|---|
| 1 | Resolver D-1..D-6 y crear cuentas (F0) | dueño | nueva |
| 2 | Carril A: backups (BK-01..BK-05) | infra | nueva |
| 3 | Carril B: observabilidad (OB-01..OB-09) | infra | nueva |
| 4 | **P0**: página de nueva contraseña + `redirectTo` (EM-01) | frontend | nueva, **prioridad alta** |
| 5 | Carril C: SMTP, plantillas, keys, alerta de rebotes (EM-02..EM-07) | backend + infra | nueva |
| 6 | Cierre documental y legal (CI-01..CI-03) | docs | nueva |
| 7 | Registrar en `BITACORA.md` (CI-04) | docs | requiere autorización del dueño |

---

## 11. Documentos de origen (anexos técnicos)

Los tres viven en el árbol, en `docs/operacion/futuro/` (copiados desde los adjuntos del tablero el 2026-12-01
para que el repo quede autocontenido). Los adjuntos originales siguen disponibles en `t_853c50bc` y `t_17aa3e8a`.

| Documento | Ruta | Qué leer ahí |
|---|---|---|
| Backups | `docs/operacion/futuro/anexo-backups-supabase-lowcost.md` | Matriz de 7 opciones, workflow YAML completo, runbook de restore, lifecycle R2 |
| Observabilidad | `docs/operacion/futuro/anexo-observabilidad-logs-alertas-yahpos.md` | Matriz de proveedores, 19 señales con umbrales, config de Sentry sin PII, playbooks |
| Email | `docs/operacion/futuro/propuesta-email-transaccional.md` | Comparativa de 11 proveedores, DNS, SMTP de Supabase, outbox, 32 pruebas |

---

## Anexo A — Variables de entorno nuevas (consolidado)

Ninguna puede quedar como `required`: el gate `env:check` es bloqueante y rompería builds y CI. El patrón
del repo es `optional` en local/staging y `recommended` en producción.

| Área | Variable | Nivel (local/staging/prod) | Secreto | Dónde vive |
|---|---|---|---|---|
| Obs. | `NEXT_PUBLIC_SENTRY_DSN` | optional / optional / recommended | no | Vercel (todos los entornos) |
| Obs. | `SENTRY_AUTH_TOKEN` | — / — / build | **sí** | Vercel sensitive o GitHub Actions |
| Obs. | `SENTRY_ORG` | — / — / build | no | Build/CI |
| Obs. | `SENTRY_PROJECT` | — / — / build | no | Build/CI |
| Obs. | `SENTRY_RELEASE` | optional / optional / optional | no | Build (o *System Environment Variables*) |
| Email | `RESEND_API_KEY` | optional / optional / recommended | **sí** | Vercel (solo server) |
| Email | `EMAIL_FROM` | optional / optional / recommended | no | Vercel |
| Email | `EMAIL_FROM_NAME` | optional / optional / optional | no | Vercel |
| Email | `EMAIL_REPLY_TO` | optional / optional / optional | no | Vercel |
| Email | `RESEND_WEBHOOK_SECRET` | optional / optional / recommended | **sí** | Vercel (fase 2) |

No van al contrato de la app (son secretos de CI, no del runtime): `SUPABASE_DB_URL`, `AGE_RECIPIENT`,
`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`,
`SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`, `HEALTHCHECKS_PING_URL`.
La API key de Resend para **Supabase Auth** es distinta de la del backend y vive solo en el dashboard de Supabase.

## Anexo B — Descartado en fase 1 (y por qué)

| Opción | Por qué no ahora |
|---|---|
| PITR | US$100/mes y desactiva los daily backups; sin disparador real (C-3) |
| Vercel Pro | US$20/mes solo por logs de 1 día y drains; no hay requisito |
| Supabase Log Drain | Desde US$60/drain; el ítem más caro por valor marginal |
| Datadog / Axiom / Grafana Cloud | Excelentes, pero en Hobby no hay drain nativo: exigiría un shipper propio |
| GlitchTip self-hosted | Control total de PII a cambio de un VPS que operar |
| Amazon SES | Más barato por correo, más caro en fricción (sandbox, IAM, SNS); se paga solo a >100 k/mes |
| SMTP propio / cPanel | Administrar IP, PTR, colas y reputación para ahorrar US$0–20 |
| Session Replay / Tracing | Consumen cuota y son la principal vía de fuga de PII |
| Notificaciones de pedido en fase 1 | Duplica alcance y puede costar US$20/mes; primero auth confiable |

---

**Última verificación de este documento:** 2026-12-01 06:52 (línea base §2 re-medida). Los números de
proveedores provienen de los informes de origen, relevados el 2026-12-01.
