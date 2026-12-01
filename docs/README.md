# Documentación — YAHPOS!

**Índice maestro.** Todo lo que no sea protocolo vivo está acá.

> **Última verificación: 2026-12-01**, contra `main` (`4ed770a`).
> Este índice cubre **las 84 `.md` del árbol `docs/`** (más el informe de reconciliación
> de esa fecha, que lo lleva a 85). La verificación es automática: un script resuelve
> cada link relativo contra el filesystem y otro comprueba que no quede ningún `.md`
> fuera del índice. Resultado de la última corrida: **0 links rotos** y **0 documentos
> sin indexar**.

---

## Qué queda en la raíz del proyecto (y por qué)

Estos archivos **no se mueven**. Cuatro están versionados; dos son locales del dueño
y están ignorados por git (`.gitignore` líneas 86–87), así que no se enlazan.

| Archivo | Versionado | Quién lo lee |
|---|:-:|---|
| `README.md` | sí | Portada del repo. Apunta acá. |
| `BITACORA.md` | sí | Changelog histórico. Se actualiza al cerrar cada tarea. |
| `TASK_HANDOFF.md` | sí | Tarea activa del protocolo Arquitecto/Constructor. |
| `YAHPOS Kanban.md` | sí | Backlog. Plugin kanban de Obsidian: si se mueve, se pierde la vista de tablero. |
| `AGENTS.md` | **no** (gitignore) | Protocolo del constructor. Existe en el checkout del dueño. |
| `CLAUDE.md` | **no** (gitignore) | Contexto para Claude Code. Existe en el checkout del dueño. |

> Consecuencia práctica: un clon limpio **no** trae `AGENTS.md` ni `CLAUDE.md`. Los
> documentos de este índice que los mencionan lo hacen como referencia al checkout
> del dueño, no como archivo del repo.

---

## Orden de lectura (si es tu primera vez)

```
1º  guias/EMPIEZA_AQUI.md              → el mapa mental, sin tecnicismos
2º  guias/MANUAL_PROYECTO.md           → qué es cada cosa, en detalle
3º  guias/GUIA_CONEXIONES.md           → cómo está cableado todo
4º  guias/DECISIONES_ARQUITECTURA.md   → por qué se eligió esto y no otra cosa
5º  guias/CURRICULUM_COLABORADOR.md    → plan de estudio para arrancar de cero
6º  guias/ACCESO_Y_MAPA_COLABORADOR.md → acceso, mapa pantalla→archivo y prompt para la IA
```

Después, según lo que necesites:

```
entender el motor DTE      → guias/MOTOR_DTE_FLUJO.md  y  arquitectura/sii/DOCS_TECNICOS_FINAL.md
entender los pagos         → arquitectura/PAYMENTS-ARCHITECTURE.md
saber qué falta            → ../YAHPOS Kanban.md
saber qué se rompió antes  → auditorias/AUDIT_REPORT_2026-07-28.md
saber cómo se despliega    → operacion/DEPLOY.md
configurar variables       → env.md
```

---

## Cómo leer el estado de cada documento

| Estado | Significado |
|---|---|
| **Vigente** | Describe el sistema tal como está hoy. Si contradice al código, gana el código y hay que corregir el documento. |
| **Informe (fecha)** | Foto de una corrida o auditoría en una fecha. No se reescribe: se corrige con una nota fechada. |
| **Histórico** | Superado. Se conserva por trazabilidad; no lo uses para decidir. |
| **Propuesta** | Pide autorización o compara alternativas. **No autoriza nada por sí sola.** |
| **Roadmap** | Diseño de algo que todavía no existe. |

---

## `docs/` — raíz

| Documento | Qué es | Estado |
|---|---|---|
| [`env.md`](./env.md) | Inventario y contrato de variables de entorno: qué es cada una, en qué entorno es obligatoria y de dónde se obtiene | **Vigente** |
| [`infra-propuesta.md`](./infra-propuesta.md) | Propuesta consolidada de infraestructura de bajo costo (backups, media, observabilidad) | Propuesta |

## `guias/` — documentación para humanos

| Documento | Qué responde | Estado |
|---|---|---|
| [`guias/EMPIEZA_AQUI.md`](./guias/EMPIEZA_AQUI.md) | ¿Qué es YAHPOS!, en 30 segundos y sin jerga | Vigente |
| [`guias/MANUAL_PROYECTO.md`](./guias/MANUAL_PROYECTO.md) | ¿Qué es cada módulo, tabla y pantalla? | Vigente |
| [`guias/GUIA_CONEXIONES.md`](./guias/GUIA_CONEXIONES.md) | ¿Qué se conecta con qué, y qué **no** debe conectarse? | Vigente |
| [`guias/DECISIONES_ARQUITECTURA.md`](./guias/DECISIONES_ARQUITECTURA.md) | ¿Por qué se decidió así? ¿Qué costó? ¿Qué regla sale de ahí? | Vigente |
| [`guias/CURRICULUM_COLABORADOR.md`](./guias/CURRICULUM_COLABORADOR.md) | Plan de estudio octubre → diciembre para alguien que parte de cero | Vigente |
| [`guias/ACCESO_Y_MAPA_COLABORADOR.md`](./guias/ACCESO_Y_MAPA_COLABORADOR.md) | Acceso, mapa de pantallas y prompt para la IA del colaborador | Vigente |
| [`guias/MOTOR_DTE_FLUJO.md`](./guias/MOTOR_DTE_FLUJO.md) | Flujo y estado del motor DTE, en corto | Vigente |
| [`guias/ONBOARDING_DTE.md`](./guias/ONBOARDING_DTE.md) | Guía completa de onboarding al motor DTE | Vigente |

## `arquitectura/` — cómo está construido

| Documento | Contenido | Estado |
|---|---|---|
| [`arquitectura/ARCHITECTURE.md`](./arquitectura/ARCHITECTURE.md) | Multi-tenancy: middleware, resolución de tienda, núcleo de seguridad | Vigente |
| [`arquitectura/ARCHITECTURE_DYNAMIC_THEMING.md`](./arquitectura/ARCHITECTURE_DYNAMIC_THEMING.md) | Branding por tenant: qué funciona y qué quedó a medias | Vigente (con deuda) |
| [`arquitectura/CONTRATO-PRODUCTS.md`](./arquitectura/CONTRATO-PRODUCTS.md) | Contrato de la tabla `products`: columnas, dueño de cada dato y reglas | Vigente |
| [`arquitectura/DECISIONES.md`](./arquitectura/DECISIONES.md) | Registro de decisiones de arquitectura (ADR ligero) | Vigente |
| [`arquitectura/PAYMENTS-ARCHITECTURE.md`](./arquitectura/PAYMENTS-ARCHITECTURE.md) | Pasarelas, vouchers, comisiones, IVA y flujos de pago (el más completo) | Vigente |
| [`arquitectura/sii/DOCS_TECNICOS_FINAL.md`](./arquitectura/sii/DOCS_TECNICOS_FINAL.md) | Documentación técnica del motor de facturación SII | Vigente |

## `planes/` — qué se va a hacer

| Documento | Contenido | Estado |
|---|---|---|
| [`planes/PLAN_MOTOR_DTE_DICIEMBRE_2026.md`](./planes/PLAN_MOTOR_DTE_DICIEMBRE_2026.md) | Plan de ejecución del motor DTE, multi-tenancy y riesgos (§1–§14) | **Vigente** |
| [`planes/SPRINT_PLAN_2026-11-23.md`](./planes/SPRINT_PLAN_2026-11-23.md) | Plan de sprint con priorización contrastada contra código | Informe (2026-11-23) |
| [`planes/BACKLOG_CONSOLIDADO_2026-11-23.md`](./planes/BACKLOG_CONSOLIDADO_2026-11-23.md) | Backlog consolidado y priorización de ese sprint | Informe (2026-11-23) |
| [`planes/PLAN_LIMPIEZA_CATALOGO.md`](./planes/PLAN_LIMPIEZA_CATALOGO.md) | Pipeline de limpieza del catálogo global (40k SKU) | Histórico |
| [`planes/MAPA_MAESTRO_MISIONES_PENDIENTES.md`](./planes/MAPA_MAESTRO_MISIONES_PENDIENTES.md) | Mapa de misiones guardadas para después (abril 2026) | Histórico |
| [`planes/IMPLEMENTATION_PLAN.md`](./planes/IMPLEMENTATION_PLAN.md) | Bugs de memoria y limpieza de efectos (mayo 2026) | Histórico |
| [`planes/plan-implementacion-ecommerce-yhapos.md`](./planes/plan-implementacion-ecommerce-yhapos.md) | Rediseño del e-commerce (mayo 2026) | Histórico |

## `auditorias/` — qué se encontró

| Documento | Contenido | Estado |
|---|---|---|
| [`auditorias/PROJECT_CLEANUP_REPORT.md`](./auditorias/PROJECT_CLEANUP_REPORT.md) | Informe final consolidado de la limpieza y del estado del proyecto | **Vigente** |
| [`auditorias/MERGE_CLEANUP_2026-12-01.md`](./auditorias/MERGE_CLEANUP_2026-12-01.md) | Cómo se integró la limpieza a `main` (commits, conflictos resueltos, qué quedó afuera) | Informe (2026-12-01) |
| [`auditorias/RECONCILIACION_DOCS_2026-12-01.md`](./auditorias/RECONCILIACION_DOCS_2026-12-01.md) | Reconciliación de README, `.env.example`, `docs/env.md` y este índice contra `main` | Informe (2026-12-01) |
| [`auditorias/DEAD_CODE_2026-12-01.md`](./auditorias/DEAD_CODE_2026-12-01.md) | Código muerto y duplicados: método, hallazgos y limpieza | Informe (2026-12-01) |
| [`auditorias/HARDCODES_2026-12-01.md`](./auditorias/HARDCODES_2026-12-01.md) | Hardcodes, secretos y parches rápidos (incluye el hallazgo C-01 de `SII_ENCRYPTION_KEY`) | Informe (2026-12-01) |
| [`auditorias/HARDCODES_PHASE5_2026-12-01.md`](./auditorias/HARDCODES_PHASE5_2026-12-01.md) | Cierre de A-01…A-07: marca de tienda en recibos, planes en fuente única, clientes demo y correos `.cl` | Informe (2026-12-01) |
| [`auditorias/PROJECT_AUDIT_2026-12-01.md`](./auditorias/PROJECT_AUDIT_2026-12-01.md) | Auditoría integral: estructura, reproducibilidad y deuda | Informe (2026-12-01) |
| [`auditorias/REPRODUCIBILITY_2026-12-01.md`](./auditorias/REPRODUCIBILITY_2026-12-01.md) | Verificación de un clon limpio: instala, compila, tipa, testea y arranca | Informe (2026-12-01) |
| [`auditorias/PHASE0_BASELINE_2026-12-01.md`](./auditorias/PHASE0_BASELINE_2026-12-01.md) | Baseline medido antes de la limpieza | Informe (2026-12-01) |
| [`auditorias/PRESENTABILITY_2026-12-01.md`](./auditorias/PRESENTABILITY_2026-12-01.md) | Presentabilidad final: banner, noindex, claims de landing y coherencia de políticas | Informe (2026-12-01) |
| [`auditorias/SECURITY_FIXES_2026-12-01.md`](./auditorias/SECURITY_FIXES_2026-12-01.md) | Fase 1 de seguridad: env, developer emails y secretos | Informe (2026-12-01) |
| [`auditorias/AUDIT_REPORT_2026-07-28.md`](./auditorias/AUDIT_REPORT_2026-07-28.md) | Auditoría estructural del código (245 archivos). El mejor material didáctico del repo | Histórico |
| [`auditorias/REVISION_DISENO.md`](./auditorias/REVISION_DISENO.md) | Checklist de revisión visual y funcional | Vigente (checklist) |

## `operacion/` — cómo se opera y se trabaja

| Documento | Contenido | Estado |
|---|---|---|
| [`operacion/DEPLOY.md`](./operacion/DEPLOY.md) | **Fuente única** del deploy y entornos: orden de operaciones, variables, smoke y rollback | **Vigente** |
| [`operacion/CI.md`](./operacion/CI.md) | Integración continua: gates, dummies, branch protection y deuda de lint | **Vigente** |
| [`operacion/DEV_LOCALHOST_WINDOWS.md`](./operacion/DEV_LOCALHOST_WINDOWS.md) | Por qué falla el SSR en `<tienda>.localhost` bajo Windows y cómo se resuelve | **Vigente** |
| [`operacion/COLLABORATION_PROTOCOL.md`](./operacion/COLLABORATION_PROTOCOL.md) | Roles (perfiles Hermes + dueño + colaborador), asignación, handoff y DoD | **Vigente** |
| [`operacion/PROTOCOLO_CAZABUGS.md`](./operacion/PROTOCOLO_CAZABUGS.md) | Flujo de reporte de bugs del colaborador, modo «solo anotar» y plantillas | **Vigente** |
| [`operacion/REGISTRO_BUGS.md`](./operacion/REGISTRO_BUGS.md) | Fuente única de bugs: `HAL-###`, abiertos, diferidos y cerrados | **Vigente** |
| [`operacion/TAREAS_COLABORADOR.md`](./operacion/TAREAS_COLABORADOR.md) | Tablero de tareas asignadas al colaborador | **Vigente** |
| [`operacion/manual_instalacion.md`](./operacion/manual_instalacion.md) | Onboarding de un cliente nuevo, 5 pasos | Vigente |
| [`operacion/WALKTHROUGH.md`](./operacion/WALKTHROUGH.md) | Recorrido por las features implementadas (roles, facturación, SaaS) | Vigente |
| [`operacion/SII_ENTORNO_CERTIFICACION.md`](./operacion/SII_ENTORNO_CERTIFICACION.md) | Cómo dejar reproducible el ambiente de certificación SII | Vigente |
| [`operacion/INFORME_PARIDAD_DB_VS_REPO.md`](./operacion/INFORME_PARIDAD_DB_VS_REPO.md) | Paridad DB viva vs repo en migraciones `041–051`, riesgos R-01…R-16 | Informe (2026-12-01) |
| [`operacion/MIGRACION_052_DECISION.md`](./operacion/MIGRACION_052_DECISION.md) | Decisión de track y estado de integración de la migración 052 | Informe (2026-12-01) |
| [`operacion/MIGRACION_052_RUNBOOK.md`](./operacion/MIGRACION_052_RUNBOOK.md) | Runbook de autorización, ejecución y rollback de la 052 | Vigente (pendiente de autorización) |
| [`operacion/PRESENTABILIDAD_2026-12-01.md`](./operacion/PRESENTABILIDAD_2026-12-01.md) | Informe de la tarea `t_0e4aa70f`. **Describe un WIP que nunca se commiteó**: las variables que menciona (`NEXT_PUBLIC_ALLOW_INDEX`, `AI_ENABLED`, `SII_HTTP_TIMEOUT_MS`) no existen en `main` | Informe (2026-12-01) — **no usar como estado actual** |
| [`operacion/REORGANIZACION_2026-12-01.md`](./operacion/REORGANIZACION_2026-12-01.md) | Cómo se movieron los archivos sueltos y qué quedó en la raíz | Informe (2026-12-01) |
| [`operacion/multitenancy-analysis.md`](./operacion/multitenancy-analysis.md) | Aislamiento multi-tenant, gaps y plan de hardening | Análisis |
| [`operacion/multitenancy-sii-dte.md`](./operacion/multitenancy-sii-dte.md) | Multi-tenancy en SII/DTE: folios, CAF, certificados y emisión | Análisis |
| [`operacion/oss-comparative-analysis.md`](./operacion/oss-comparative-analysis.md) | Comparativa OSS vs YAHPOS | Análisis |
| [`operacion/sii-spike-reporte.md`](./operacion/sii-spike-reporte.md) | Reporte final del spike: motor propio vs engines open source | Informe (spike) |
| [`operacion/sii-spike-engines-externos.md`](./operacion/sii-spike-engines-externos.md) | Análisis de emisso-sii, ruraldte-engine y LibreDTE | Informe (spike) |
| [`operacion/sii-spike-inventario-propio.md`](./operacion/sii-spike-inventario-propio.md) | Inventario del motor SII propio (`src/lib/sii/*`) | Informe (spike) |
| [`operacion/sii-spike-riesgos-integracion.md`](./operacion/sii-spike-riesgos-integracion.md) | Riesgos de integración y tenancy del motor propio | Informe (spike) |

### `operacion/futuro/` — diseño de lo que todavía no existe

| Documento | Contenido | Estado |
|---|---|---|
| [`operacion/futuro/decision-media-r2.md`](./operacion/futuro/decision-media-r2.md) | Decisión consolidada: media pública en Cloudflare R2 | Roadmap |
| [`operacion/futuro/diseno-presigned-uploads-r2.md`](./operacion/futuro/diseno-presigned-uploads-r2.md) | Presigned uploads y contrato de API para R2 | Roadmap |
| [`operacion/futuro/diseno-integracion-vouchers.md`](./operacion/futuro/diseno-integracion-vouchers.md) | Integración de vouchers Pluxee / Edenred / JUNAEB en el POS | Roadmap |
| [`operacion/futuro/plan-qa-vouchers.md`](./operacion/futuro/plan-qa-vouchers.md) | Plan de QA de pagos con voucher | Roadmap |
| [`operacion/futuro/pluxee-edenred-junaeb.md`](./operacion/futuro/pluxee-edenred-junaeb.md) | Nota corta de la integración futura de vouchers | Roadmap |
| [`operacion/futuro/anexo-backups-supabase-lowcost.md`](./operacion/futuro/anexo-backups-supabase-lowcost.md) | Backups y recuperación de bajo costo (Supabase + R2) | Roadmap |
| [`operacion/futuro/anexo-observabilidad-logs-alertas-yahpos.md`](./operacion/futuro/anexo-observabilidad-logs-alertas-yahpos.md) | Observabilidad, logs y alertas de bajo costo | Roadmap |
| [`operacion/futuro/propuesta-email-transaccional.md`](./operacion/futuro/propuesta-email-transaccional.md) | Proveedor, configuración y plan de email transaccional | Roadmap |

### `operacion/r2/` — media en Cloudflare R2

| Documento | Contenido | Estado |
|---|---|---|
| [`operacion/r2/diseno-capa-r2.md`](./operacion/r2/diseno-capa-r2.md) | Diseño de la capa R2 para media pública | Roadmap |
| [`operacion/r2/costos-y-plan-migracion.md`](./operacion/r2/costos-y-plan-migracion.md) | Costos medidos y plan de migración de los 174 MB | Roadmap |

## `certificacion/` — evidencia y procedimiento SII

| Documento | Contenido | Estado |
|---|---|---|
| [`certificacion/INFORME_CERTIFICACION_2026-11-23.md`](./certificacion/INFORME_CERTIFICACION_2026-11-23.md) | Corrida real contra maullín: emisión, timbraje, firma y recepción | Informe (2026-11-23) |
| [`certificacion/PROCEDIMIENTO_CERTIFICACION.md`](./certificacion/PROCEDIMIENTO_CERTIFICACION.md) | Qué hacer el día que el SII habilite el envío | Vigente |
| [`certificacion/COBERTURA_TESTS_Y_CASOS_SII.md`](./certificacion/COBERTURA_TESTS_Y_CASOS_SII.md) | Cobertura de pruebas y casos de certificación | Análisis |

> Las evidencias en `certificacion/evidencias/` y los documentos en
> `certificacion/documentos-sii/` **no se versionan**: están en `.gitignore` por
> decisión del dueño (contienen PII y material del SII). Por eso los enlaces a
> `evidencias/…` del informe no resuelven en un clon limpio.

## `integraciones/` — APIs externas

| Documento | Contenido | Estado |
|---|---|---|
| [`integraciones/dte-api.md`](./integraciones/dte-api.md) | API y persistencia del ciclo de vida de un DTE | Vigente |
| [`integraciones/sharkpos-api.md`](./integraciones/sharkpos-api.md) | Integración con SharkPos (API REST chilena de facturación) | Análisis |

## `legal/` — políticas publicadas

| Documento | Contenido | Estado |
|---|---|---|
| [`legal/POLITICA_DE_PRIVACIDAD.md`](./legal/POLITICA_DE_PRIVACIDAD.md) | Política de privacidad (responsable: Austral Market SpA) | Vigente |
| [`legal/POLITICA_DE_COOKIES.md`](./legal/POLITICA_DE_COOKIES.md) | Política de cookies y tecnologías similares | Vigente |
| [`legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md`](./legal/INVENTARIO_COOKIES_Y_ALMACENAMIENTO.md) | Inventario técnico de cookies y almacenamiento del navegador | Vigente |

## `propuestas/` — piden autorización, no autorizan

| Documento | Contenido | Estado |
|---|---|---|
| [`propuestas/consolidacion-backlog-sprint-s1.md`](./propuestas/consolidacion-backlog-sprint-s1.md) | Consolidación y Sprint S1: 7 autorizaciones pedidas | Propuesta |
| [`propuestas/dinero-columnas-contrato.md`](./propuestas/dinero-columnas-contrato.md) | Contrato de las columnas de dinero fuera del validador | Propuesta |
| [`propuestas/dinero-auditoria-columnas-2026-12-01.md`](./propuestas/dinero-auditoria-columnas-2026-12-01.md) | Auditoría de columnas monetarias y normalización CLP | Propuesta |
| [`propuestas/multitenancy-comparativa-vercel-spree.md`](./propuestas/multitenancy-comparativa-vercel-spree.md) | Comparativa de multi-tenancy: Vercel Platforms vs Spree vs YAHPOS | Propuesta |

## `seguridad/`

| Documento | Contenido | Estado |
|---|---|---|
| [`seguridad/CHECKLIST_SEGURIDAD.md`](./seguridad/CHECKLIST_SEGURIDAD.md) | Checklist de seguridad con evidencia por ítem (v1.4) | Vigente (checklist) |

## `archivo/` — no leer salvo que busques historia

| Documento | Por qué está acá | Estado |
|---|---|---|
| [`archivo/AGENTS_secciones_obsoletas_2026-07-28.md`](./archivo/AGENTS_secciones_obsoletas_2026-07-28.md) | Texto viejo de `AGENTS.md`, conservado por trazabilidad | Histórico |
| [`archivo/CHECKLIST_DETALLADO.md`](./archivo/CHECKLIST_DETALLADO.md) | Checklist de abril 2026, superado | Histórico |
| [`archivo/PLAN_DE_TRABAJO_OPENCODE.md`](./archivo/PLAN_DE_TRABAJO_OPENCODE.md) | Plan de mayo 2026, superado | Histórico |
| [`archivo/diagnosticos-2026-04-26_2026-05-04/README.md`](./archivo/diagnosticos-2026-04-26_2026-05-04/README.md) | Volcados de herramientas de abril/mayo 2026 | Histórico |
| [`archivo/session-ses_2182.md`](./archivo/session-ses_2182.md) | Volcado de una sesión de IA (304 KB). Sin procesar | Histórico |

---

## Mapa de rutas viejas → nuevas

Si encontrás una referencia a una ruta vieja (en un commit, en un mensaje, en un doc
de archivo), esta tabla la resuelve. También sirve para entender por qué `BITACORA.md`
menciona rutas que ya no existen.

| Antes | Ahora |
|---|---|
| `./EMPIEZA_AQUI.md` | `docs/guias/EMPIEZA_AQUI.md` |
| `./MANUAL_PROYECTO.md` | `docs/guias/MANUAL_PROYECTO.md` |
| `./GUIA_CONEXIONES.md` | `docs/guias/GUIA_CONEXIONES.md` |
| `./DECISIONES_ARQUITECTURA.md` | `docs/guias/DECISIONES_ARQUITECTURA.md` |
| `./CURRICULUM_COLABORADOR.md` | `docs/guias/CURRICULUM_COLABORADOR.md` |
| `./ARCHITECTURE.md` | `docs/arquitectura/ARCHITECTURE.md` |
| `./ARCHITECTURE_DYNAMIC_THEMING.md` | `docs/arquitectura/ARCHITECTURE_DYNAMIC_THEMING.md` |
| `docs/PAYMENTS-ARCHITECTURE.md` | `docs/arquitectura/PAYMENTS-ARCHITECTURE.md` |
| `src/lib/sii/DOCS_TECNICOS_FINAL.md` | `docs/arquitectura/sii/DOCS_TECNICOS_FINAL.md` |
| `docs/PLAN_MOTOR_DTE_DICIEMBRE_2026.md` | `docs/planes/PLAN_MOTOR_DTE_DICIEMBRE_2026.md` |
| `./MAPA_MAESTRO_MISIONES_PENDIENTES.md` | `docs/planes/MAPA_MAESTRO_MISIONES_PENDIENTES.md` |
| `./IMPLEMENTATION_PLAN.md` | `docs/planes/IMPLEMENTATION_PLAN.md` |
| `./plan-implementacion-ecommerce-yhapos.md` | `docs/planes/plan-implementacion-ecommerce-yhapos.md` |
| `../PLAN_LIMPIEZA_CATALOGO.md` | `docs/planes/PLAN_LIMPIEZA_CATALOGO.md` |
| `./AUDIT_REPORT_2026-07-28.md` | `docs/auditorias/AUDIT_REPORT_2026-07-28.md` |
| `./REVISION_DISENO.md` | `docs/auditorias/REVISION_DISENO.md` |
| `./manual_instalacion.md` | `docs/operacion/manual_instalacion.md` |
| `./WALKTHROUGH.md` | `docs/operacion/WALKTHROUGH.md` |
| `./COLLABORATION_PROTOCOL.md` | `docs/operacion/COLLABORATION_PROTOCOL.md` |
| `docs/archivo/*` | `docs/archivo/*` (sin cambio) |

Documentos que **no están en el repo** (no busques un link acá): `task.md`,
`CONTEXT_FOR_CLAUDE.md`, `INSTRUCCIONES_PARA_OPENCODE.md` y `simulation-report.md`.
Los tres primeros fueron WIP nunca commiteados (o están gitignoreados); el último lo
regenera `scripts/generate-simulation-report.ts` y está en `.gitignore`.

---

## Reglas para no volver al desorden

1. **Un documento nuevo no va a la raíz del proyecto.** Va a la carpeta que corresponda
   de `docs/`. La única excepción son los archivos vivos de arriba.
2. **Todo documento nuevo entra en este índice**, en la sección de su carpeta y con
   estado. Un `.md` que no está acá es un documento invisible.
3. **Fecha en el nombre** cuando el documento es de un momento puntual:
   `AUDIT_REPORT_2026-07-28.md`. Si no tiene fecha, se asume documentación vigente.
4. **Un documento superado no se borra: se mueve a `archivo/`** y se anota acá qué lo
   reemplazó.
5. **Propuesta ≠ decisión.** Una propuesta pide autorización; no cambia el sistema por
   sí sola.
6. **Si movés un documento**, actualizás esta tabla de rutas. Es lo único que mantiene
   sano el resto de las referencias.

---

## Verificación de este índice (2026-12-01)

| Comprobación | Resultado |
|---|---|
| `.md` bajo `docs/` presentes en el índice | 85 / 85 (incluye este archivo y el informe de reconciliación) |
| Links relativos rotos en `README.md`, `.env.example`, `docs/env.md` y este índice | 0 |
| Links rotos en el resto de `docs/` | 24 preexistentes, ajenos a esta tarea (16 apuntan a `certificacion/evidencias/`, gitignoreado; 4 son rutas de sitio `/privacidad`, `/terminos`; 2 referencian `AGENTS.md`, gitignoreado; 1 typo de ruta; 1 falso positivo de esquema `file:`) |
| Tablas markdown | 0 errores en los 5 documentos de esta tarea. Quedan 4 tablas preexistentes con columnas inconsistentes en otros documentos (detalle en el informe) |

El detalle de qué quedó fuera y por qué está en
[`auditorias/RECONCILIACION_DOCS_2026-12-01.md`](./auditorias/RECONCILIACION_DOCS_2026-12-01.md).
