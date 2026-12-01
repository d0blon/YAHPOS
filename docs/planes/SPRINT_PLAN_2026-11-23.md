# Plan de Sprint — YAHPOS! (2026-11-23)

> **SUPERADO COMO FUENTE DE PRIORIDAD el 2026-11-23 19:26** por
> [`BACKLOG_CONSOLIDADO_2026-11-23.md`](BACKLOG_CONSOLIDADO_2026-11-23.md) (tarjeta `t_33735507`).
> Este documento se conserva como **historial** del plan de las 02:35: su inventario no incluye los
> 7 P0 del análisis multi-tenant v1.1 ni el triage de las tarjetas caídas por crash. No citar sus
> prioridades sin contrastarlas con el documento nuevo.

**Autor:** perfil `arquitecto` (orquestador) — tarjeta kanban `t_09d3e0b7`
**Repo auditado:** `C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next` (rama `main`, último commit `8cfcb35`)
**Estado del árbol al iniciar la planificación (02:21):** sin modificaciones pendientes; solo archivos no rastreados (PDF/DOCX, `test_order.mjs`)
**Gates medidos al iniciar:** `npx tsc --noEmit` → **0 errores** (2026-11-23 02:21)
**Estado del árbol al publicar (02:35):** 13 archivos modificados y 3 directorios nuevos por los workers que el plan despachó — ver §2.1.

> Reglas que este plan respeta: `AGENTS.md` §0 (correctitud y seguridad antes que velocidad), §4 (zonas rojas),
> y la instrucción permanente del dueño: **sin commit ni push** sin autorización explícita.
> Este documento **no** modifica `YAHPOS Kanban.md` ni `BITACORA.md` (esa la está escribiendo `t_5af303aa`).

---

## 1. Inventario y priorización

### 1.1 Criterios explícitos

| Prioridad | Criterio |
|---|---|
| **P0** | Bloquea release, seguridad, dinero o facturación legal. Sin esto no se puede operar ni cobrar. |
| **P1** | Necesario para cerrar el sprint (calidad, deploy, verificación). Sin esto el release queda ciego. |
| **P2** | Necesario pero postergable sin riesgo operativo. |
| **P3** | Cosmético / higiene. |

### 1.2 Ítems del tablero (6 ítems + 1 de coordinación)

| # | Tarjeta raíz | Título | Prioridad | Justificación (1 línea) |
|---|---|---|---|---|
| 1 | `t_a26d063e` | Backend: auditoría seguridad RLS/auth y migraciones | **P0** | Multi-tenant: una fuga de `store_id` expone datos y dinero de otro cliente; hay 5 residuales ⚠️ abiertos y `D-005` (S1) pendiente. |
| 2 | `t_d797182a` | SII: certificación y motor DTE operativo | **P0** | Sin DTE válido no hay boleta legal: es dinero y obligación tributaria. |
| 3 | `t_585fffa5` | Infra: env vars, deploy y CI | **P0** | Falta `NEXT_PUBLIC_ROOT_ORIGIN` en algún entorno → `proxy.ts` responde **500 fail-closed**; y no existe CI (0 workflows) → release sin red de seguridad. |
| 4 | `t_a8ae66e3` | Frontend: rediseño global (admin/POS/shop) | **P1** | Necesario para el sprint comercial (3 superficies divergentes), no bloquea cobrar ni la seguridad. |
| 5 | `t_d6a35575` | QA: pase completo `REVISION_DISENO` y pruebas reales | **P1** | Es el ojo que valida el release; sin esto se libera a ciegas. |
| 6 | `t_5f1420dc` | Docs: BITACORA y protocolo colaborador | **P2** | Importante para continuidad, no bloquea operación ni venta. |
| 7 | `t_09d3e0b7` | Planificar sprint y descomponer backlog (esta tarjeta) | — | Coordinación; no es trabajo de producto. |

### 1.3 Ítems del registro de bugs diferidos (`docs/operacion/REGISTRO_BUGS.md`)

| ID | Descripción | Sev. doc | Prioridad sprint | Justificación |
|---|---|---|---|---|
| `D-005` | PAT `sbp_…ff0c`, service keys y PFX sin revocar/rotar | S1 | **P0** | Secreto en historial de git = compromiso real, no teórico. |
| `D-006` | E2E SII bloqueado: PFX no cargado y CAF 39 agotada (`folio_actual=11` > `folio_hasta=10`) | S2 | **P0** | Bloquea la certificación → bloquea facturar legalmente. |
| `D-001` | Faltan `NEXT_PUBLIC_ROOT_ORIGIN` / `ROOT_DOMAIN` / `SUPPORT_EMAIL` | S2 | **P0** | Sin `ROOT_ORIGIN` el proxy devuelve 500: app caída, no "degradada". |
| `D-004` | Migración `040` preparada pero no ejecutada + prueba negativa de signup pendiente | S2 | **P0** | Endurecimiento de privilegios y lints de seguridad sin aplicar. |
| `D-002` | `domain_verified` sin migración que cree la columna | S2 | **P1** | Rompe la verificación de dominio del panel developer. |
| `D-003` | Sin prueba real del update de stock por tienda/sucursal | S2 | **P1** | Riesgo cross-tenant en inventario; solo hay mocks. |
| `D-007` | Auth cross-subdominio sin confirmación en vivo | S2 | **P1** | Nunca verificado fuera de mocks; afecta login de todas las tiendas. |
| `D-008` | `x-forwarded-for` spoofable en rate limit | S2 | **P1** | Permite saltarse el límite de intentos de login. |
| `D-010` | `auth_leaked_password_protection` OFF | S2 | **P1** | Un flag de Dashboard; barato de cerrar, alto valor. |
| `D-009` | `git diff --check` exit 2 por trailing whitespace | S4 | **P3** | Cosmético. |

**Total priorizado: 16 ítems** (6 de tablero + 10 del registro). P0 = 7, P1 = 7, P2 = 1, P3 = 1.

---

## 2. Verificación de realidad (el problema sigue vigente)

Nada se priorizó por lo que dice un documento: cada P0/P1 se contrastó contra código, migraciones o árbol de trabajo **hoy**.

| Ítem | Evidencia verificada | Veredicto |
|---|---|---|
| Seguridad RLS/auth | `docs/seguridad/CHECKLIST_SEGURIDAD.md` v1.6: 15 ✅ + 5 ⚠️, **0 ❌**; residuales en controles 3, 9, 16, 17, 19 + `x-forwarded-for` (11) + `D-010`. 39 migraciones en `supabase/migrations/` (001–040). | **Vigente** (endurecimiento, no fuga abierta conocida) |
| `D-005` credenciales | `git log --all -S "sbp_"` → commits `04dd848` y `4e68410`. El PAT sigue en el historial aunque `592fc9d` lo sacó del árbol. | **Vigente y es S1** |
| `D-002` `domain_verified` | `grep -rn domain_verified --include="*.sql"` → **0 resultados**; usado en `src/app/developer/actions/stores.ts:194,235` y `src/types/index.ts:275`. | **Vigente** |
| `D-004` migración 040 | `supabase/migrations/040_lints_hardening.sql` existe con encabezado "NO APLICAR sin verificación previa" + prerrequisito de credenciales rotadas; `AGENTS.md` §5 (2026-11-20): "040 no ejecutada". | **Vigente** |
| `D-001` env | `.env.local` tiene `NEXT_PUBLIC_ROOT_ORIGIN` pero **no** `NEXT_PUBLIC_ROOT_DOMAIN` ni `NEXT_PUBLIC_SUPPORT_EMAIL`. | **Vigente (parcial)** |
| Infra CI | `ls .github` → no existe. No hay `.gitlab-ci.yml`. Solo `vercel.json`. | **Vigente: CI = 0 archivos** |
| SII motor | `src/lib/sii/`: `engine.ts` 24 KB, `signer.ts`, `ted.ts`, `envio.ts`, `caf.ts`, `auth.ts`, `pdf-generator.ts`, `rcof.ts`, `templates/`. Catálogo `src/lib/sii/test-cases.ts` (9 casos); la ruta de certificación se eliminó el 2026-11-23 y los casos los ejecuta `admin/facturacion/pruebas`. Endpoints `maullin` (cert) y `palena` (prod) en `envio.ts:123-124` y `soap.ts:14-17`. | **Motor construido; falta certificar** |
| SII pruebas | `src/lib/sii/__tests__/` solo tiene `engine_lint_regression.test.ts`. Sin golden test versionado (se hizo manual: `AGENTS.md` §5). | **Vigente: cobertura insuficiente** |
| SII folios | `D-006`: `folio_actual=11` con `folio_hasta=10` → CAF 39 agotada. | **Vigente y es defecto concreto** |
| Frontend | `src/app/admin` 33 `.tsx`, `src/app/(pos)` 4, `src/app/(shop)` 13; `src/components/ui` 12 primitivas; tokens en `src/app/globals.css` (`@theme`, Tailwind v4, `--color-brand-*`). | **Vigente: divergencia plausible, base de tokens ya existe** |
| QA `REVISION_DISENO` | `docs/auditorias/REVISION_DISENO.md`: 60 líneas, 9 secciones, **todas las casillas sin marcar**. | **Vigente** |
| `D-003` / `D-007` | `docs/operacion/REGISTRO_BUGS.md` ambos DIFERIDO; `TASK_HANDOFF.md`: "los tests son mocks". | **Vigente** |

**Descartes / degradaciones aplicadas:**
- **Control 9** (cookies `httpOnly:false`): **no se prioriza** — es decisión de diseño documentada de Supabase SSR, no un bug (`REGISTRO_BUGS.md` §"No es bug").
- **Control 3** (service key fuera de `createAdminClient()` en `sii/engine.ts`, `emisor-config.ts`, `dev-auth.ts`): **degradado a "riesgo aceptado del sprint"**, porque el arreglo exige tocar zona roja con golden test. Queda como deuda explícita, no como tarea del sprint.
- **`D-006` "motor DTE"**: no se planifica reimplementar nada. El motor existe; el trabajo es **cerrar huecos y certificar**.

## 2.1 Drift detectado durante la planificación (02:35)

Este plan se escribió sobre un árbol que **los propios workers estaban modificando en paralelo**. Al publicar, `git status --short` mostraba 13 archivos modificados y `.github/`, `.nvmrc`, `certs/` nuevos. Los cambios relevantes para el release:

| Archivo | Cambio observado | Implicancia para el gate |
|---|---|---|
| `src/lib/sii/signer.ts` | **+13/−3**: la `<Signature>` ahora se inserta con `action: 'append'` cuando el nodo referenciado es el elemento raíz (semilla/`getToken`), en vez de `'after'` (que producía un segundo root y `Hierarchy request error`). | **Crítico**: es el camino criptográfico. Exige golden test de firma byte-idéntico en DTE 39 **y** en el flujo semilla/token antes de aprobar. |
| `src/lib/sii/engine.ts` | **+3**: soporte de DTE **34** (factura exenta) vía `templates/factura_exenta`. | `t_4618c448` (suite) debe cubrir tipo 34; `t_20fc86d7` (certificación) aún no puede usarlo sin CAF del tipo correspondiente. |
| `src/proxy.ts` | **+27/−10**: validación de config raíz movida al inicio (500 con CSP, fail-fast) y protocolo derivado de la config en vez del header del cliente. | Toca **zona roja** y el CSP. Requiere re-verificar: root sigue siendo landing, tiendas resuelven, `/admin` y `/pos` siguen pidiendo login, CSP nonce intacto, e inseguro-requests solo en prod/HTTPS. |
| `.github/` (nuevo) | El worker de CI ya creó workflows. | `t_65baf4e4` debe verificar que el pipeline **falla de verdad** con código roto, no solo que el YAML existe. |
| `BITACORA.md`, `docs/operacion/COLLABORATION_PROTOCOL.md`, `docs/README.md` | Actualizados por el worker de docs. | No tocar desde otra tarjeta (hotspot). |

**Consecuencia:** el baseline `tsc = 0` de las 02:21 **ya no describe el árbol actual**. `t_5c1aa730` debe re-medir los cuatro gates sobre el estado final y ningún veredicto anterior es válido.

---

## 3. Descomposición y ruteo

Cada tarjeta raíz ya fue abierta en hijos atómicos (descomposición automática del tablero, verificada en `kanban.db` y en `logs/gateway.log` 02:12–02:16). El arquitecto **no duplicó** esos hijos: auditó el grafo y agregó **6 tarjetas** para los huecos que ningún hijo cubría.

### 3.1 P0 — Seguridad (`t_a26d063e`)

| ID | Tarea | Perfil | Depende de | Seguridad |
|---|---|---|---|---|
| `t_ff460682` | Auditar políticas RLS de todas las tablas | backend | — | ✔ revisión |
| `t_f2651df2` | Auditar flujos de auth/authz (JWT, sesión, roles) | backend | — | ✔ revisión |
| `t_91efd342` | Revisar migraciones: idempotencia, orden, RLS, deploy | infra | — | ✔ revisión |
| `t_4823c059` | Consolidar hallazgos y aplicar correcciones RLS/auth | backend | las 3 auditorías | ✔ revisión |
| `t_d8e3433e` | Verificar correcciones: pruebas RLS y auth reales | qa | `t_4823c059` | ✔ verificación |
| **`t_d802b140`** ⭐ | **Revocar y rotar credenciales expuestas (PAT, service key, PFX)** | infra | — (acción de dueño) | ✔ acción humana |
| **`t_2b9e449c`** ⭐ | **Aplicar migración 040 en vivo + prueba negativa de signup** | infra | `t_d802b140`, `t_91efd342` | ✔ operación destructiva |
| **`t_ba06cc15`** ⭐ | **Migración DDL para `stores.domain_verified`** | backend | `t_91efd342` | ✔ revisión |
| **`t_aadbf4ee`** ⭐ | **Versionar buckets y policies de Storage** | backend | `t_ff460682` | ✔ revisión |
| **`t_4cf2070e`** ⭐ | **Endurecer rate limit contra `x-forwarded-for`** | backend | `t_f2651df2` | ✔ revisión, posible zona roja |

⭐ = creada por el arquitecto en este sprint.

### 3.2 P0 — SII (`t_d797182a`)

| ID | Tarea | Perfil | Depende de |
|---|---|---|---|
| `t_0ff92b19` | Implementar y verificar el motor DTE (XML, firma, timbre, envío) | default* | — |
| `t_f16af7af` | Configurar ambiente de certificación (certificado, CAF, secretos) | default* | — (**dueño**) |
| `t_1176d776` | Persistencia y API de documentos DTE | default* | — |
| `t_4618c448` | Suite de pruebas de certificación DTE | default* | — |
| `t_20fc86d7` | Ejecutar set de certificación en `maullin` y corregir observaciones | default* | motor + ambiente + suite (**grafo no lo expresa**) |
| `t_e2dde85b` | Documentar certificación DTE, bitácora y handoff | default* | `t_20fc86d7` |

\* Ruteo heredado de la descomposición automática hacia el perfil `default`; ver §7 Riesgo R1.

### 3.3 P0 — Infra (`t_585fffa5`)

| ID | Tarea | Perfil | Depende de |
|---|---|---|---|
| `t_20d528b3` | Auditar y definir variables de entorno | default* | — |
| `t_33799a00` | Configurar pipeline de CI (lint, build, tests) | default* | `t_20d528b3` (**no linkeado**) |
| `t_7b1c28ba` | Configurar deploy y entornos (staging/producción) | default* | `t_20d528b3` (**no linkeado**) |
| `t_65baf4e4` | Verificar CI y deploy de punta a punta | default* | CI + deploy (**no linkeado**) |

### 3.4 P1 — Frontend (`t_a8ae66e3`)

| ID | Tarea | Perfil | Depende de |
|---|---|---|---|
| `t_14675b3c` | Design system y primitivas UI compartidas | frontend | — |
| `t_f182984e` | Rediseñar superficie Admin | frontend | `t_14675b3c` |
| `t_927335f3` | Rediseñar superficie POS | frontend | `t_14675b3c` |
| `t_b6fa8e5d` | Rediseñar superficie Shop | frontend | `t_14675b3c` |
| `t_7edddab1` | Verificar rediseño: lint, build y pruebas reales | qa | las 3 superficies |

`t_f182984e`, `t_927335f3` y `t_b6fa8e5d` corren **en paralelo** (las tres dependen solo del design system).

### 3.5 P1 — QA (`t_d6a35575`)

| ID | Tarea | Perfil | Depende de |
|---|---|---|---|
| `t_606f79a8` | Gate estático: lint, typecheck, build | qa | — |
| `t_a719eb7b` | Auditar `REVISION_DISENO` contra la implementación real | docs | — |
| `t_ada4abbc` | Pruebas reales E2E de flujos críticos | qa | — |
| `t_e9d5a749` | Verificar RLS, políticas y auth en BD real | backend | — |
| `t_6669ff20` | Consolidar hallazgos y emitir informe priorizado | arquitecto | las 4 anteriores + `t_a26d063e` + `t_a8ae66e3` (links añadidos por el arquitecto) |

### 3.6 P2 — Docs (`t_5f1420dc`)

| ID | Tarea | Perfil | Depende de |
|---|---|---|---|
| `t_5af303aa` | Actualizar BITACORA con las entradas recientes | docs | — |
| `t_ec4c30e1` | Actualizar protocolo colaborador | docs | — |

### 3.7 Capstone

| ID | Tarea | Perfil | Depende de |
|---|---|---|---|
| **`t_5c1aa730`** ⭐ | **Gate de release: typecheck, lint, tests, build y smoke GO/NO-GO** | qa | las 5 raíces P0/P1 |

---

## 4. Orden de ejecución y camino crítico

### 4.1 Olas

**Ola 0 — ya en vuelo (no se detiene):** auditorías RLS/auth/migraciones (`t_ff460682`, `t_f2651df2`, `t_91efd342`), design system (`t_14675b3c`), auditorías QA (`t_606f79a8`, `t_a719eb7b`, `t_ada4abbc`, `t_e9d5a749`), env/CI/deploy (`t_20d528b3`, `t_33799a00`, `t_7b1c28ba`), SII motor/ambiente/persistencia/suite (`t_0ff92b19`, `t_f16af7af`, `t_1176d776`, `t_4618c448`, `t_20fc86d7`), docs (`t_5af303aa`, `t_ec4c30e1`).

**Ola 1 — arranca ya, sin esperar (acción de dueño / independiente):**
`t_d802b140` (rotar credenciales) — es el desbloqueo de `t_2b9e449c`.

**Ola 2 — depende de las auditorías:**
`t_4823c059` (aplicar correcciones), `t_ba06cc15` (DDL `domain_verified`), `t_aadbf4ee` (Storage), `t_4cf2070e` (`x-forwarded-for`).

**Ola 3 — depende de la Ola 2:**
`t_d8e3433e` (verificación QA de seguridad), `t_2b9e449c` (aplicar 040, tras rotación).

**Ola 4 — rediseño (paralelo a todo lo anterior):**
`t_f182984e` ‖ `t_927335f3` ‖ `t_b6fa8e5d` → `t_7edddab1`.

**Ola 5 — cierre:**
`t_6669ff20` (informe QA consolidado) → `t_5c1aa730` (GO/NO-GO).

### 4.2 Caminos críticos

```
CP-A (seguridad, más largo):
  t_ff460682 ‖ t_f2651df2 ‖ t_91efd342
      → t_4823c059 → t_d8e3433e → t_6669ff20 → t_5c1aa730

CP-B (credenciales, acción humana):
  t_d802b140 → t_2b9e449c        (no bloquea CP-A; sí bloquea el cierre de seguridad)

CP-C (frontend):
  t_14675b3c → {t_f182984e ‖ t_927335f3 ‖ t_b6fa8e5d} → t_7edddab1 → t_5c1aa730

CP-D (SII, gated por dueño):
  t_f16af7af (PFX/CAF) → t_20fc86d7 → t_e2dde85b → t_d797182a → t_5c1aa730

CP-E (infra):
  t_20d528b3 → {t_33799a00 ‖ t_7b1c28ba} → t_65baf4e4
```

**Camino crítico del release = CP-A ∪ CP-C**, porque ambos convergen en `t_6669ff20`/`t_5c1aa730`.
**CP-D no se puede cerrar por agentes:** necesita el `.pfx` real y un CAF 39 vigente (hoy agotado). El sprint debe asumir **SII = NO-GO parcial** salvo que el dueño entregue credenciales.

### 4.3 Paralelismo

Máximo paralelismo real: 3 auditorías + 3 superficies de frontend + 5 tarjetas SII + 4 de infra + 2 de docs = hasta **17 tarjetas simultáneas**, pero comparten **un solo árbol de trabajo**. Por eso cada ola cierra con gate (`t_6669ff20`, `t_5c1aa730`) y las zonas rojas se serializan.

---

## 5. Alcance del sprint

### Dentro
- Cerrar los 5 residuales de seguridad accionables + `D-005`, `D-004`, `D-002`, `D-008`, `D-003`, `D-007`, `D-010`.
- Dejar el rediseño de las 3 superficies sobre un design system único.
- Dejar el motor DTE con fail-closed de folios, guard de `isTest` y suite de pruebas; certificación real **si y solo si** llegan PFX/CAF.
- Env contract único + CI + deploy reproducible.
- Informe QA consolidado con veredicto GO/NO-GO.

### Diferido (explícito, con motivo)
| Ítem | Motivo |
|---|---|
| Control 3 — service key fuera de `createAdminClient()` en `sii/engine.ts`, `emisor-config.ts`, `dev-auth.ts` | Zona roja; exige golden test de firma byte-idéntico. No se toca en sprint. |
| Control 5 — DEK/KMS para CAF | Cambio de arquitectura criptográfica; requiere diseño aparte. |
| Control 17 — paginación por cursor | No bloquea release; solo performance. |
| Control 9 — `httpOnly:false` | Decisión de diseño documentada de Supabase SSR. |
| Control 19 — redirect HTTP→HTTPS en edge | Depende del proveedor de deploy; se cubre en `t_7b1c28ba`, no en código. |
| `D-009` — trailing whitespace | Cosmético (P3). |
| `t_5f1420dc` (docs/protocolo) | P2: no bloquea operación. |
| Ideas futuras: góndolas/planimetría, PWA, Inngest, Realtime Stock, ampliación de medios de pago, e-commerce Fase 4 | `docs/planes/MAPA_MAESTRO_MISIONES_PENDIENTES.md` — roadmap posterior. |

---

## 6. Riesgos y mitigación

| # | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R1 | **Ruteo a `default`:** 10 hijos (SII + infra) quedaron asignados al perfil `default`, no a los especialistas `sii` / `infra` del roster, que quedan ociosos. | Calidad y skills mal aprovechadas; nadie con perfil `sii` revisa el motor DTE. | Aceptado para el sprint (ya están en ejecución). El arquitecto inyectó contexto técnico en `t_0ff92b19` y `t_20d528b3`. Recomendación al operador: reasignar a `sii`/`infra` en el próximo sprint. |
| R2 | **Grafo incompleto:** no se pudo agregar dependencia a tarjetas ya `running` (rechazo del kernel). 4 aristas declaradas en el body pero no en el grafo (CI↔env, deploy↔env, verificar↔CI+deploy, certificación↔motor). | Dos tarjetas pueden producir contratos incompatibles (ej. CI antes del contrato de env). | Comentarios in-card con el contrato esperado; `t_5c1aa730` re-verifica al final; `t_65baf4e4` es la verificación de verdad de CI/deploy. |
| R3 | **Gates obsoletos:** `t_606f79a8` corre antes del rediseño y de las correcciones de seguridad. | Falso verde ("todo pasa") sobre código que ya cambió. | Solo `t_5c1aa730` emite veredicto, y depende de las 5 raíces. Comentario in-card en `t_606f79a8`. |
| R4 | **Solapamiento** entre `t_4823c059` ("crea las migraciones correctivas") y las nuevas tarjetas `t_ba06cc15` / `t_aadbf4ee` / `t_2b9e449c`. | Trabajo duplicado o migraciones con numeración en conflicto. | Las nuevas tienen `parents` y body que exige coordinar numeración; `t_4823c059` consolida y descarta duplicados por severidad. |
| R5 | **Firma mock silenciosa:** `metadata.test` hace que `ted.ts` devuelva `MOCK_TED_SIGNATURE` y `engine.ts` reemplace la firma del `<Documento>` por `MOCK_SIGNATURE`, sin error visible. | Boleta legalmente nula emitida "con éxito". | Requisito explícito en el comentario de `t_0ff92b19` (guard + grep de callers). Verificación en `t_e9d5a749`. |
| R6 | **CAF agotada** (`folio_actual=11` > `folio_hasta=10`). | Emisión de folio inválido o caída del flujo de venta. | Fail-closed obligatorio: error explícito, sin persistir documento. Además bloquea `t_20fc86d7`. |
| R7 | **Zonas rojas** (`src/lib/sii/engine.ts`, `src/proxy.ts`, `src/lib/supabase.ts`, `middleware.ts`, `SaaSProvider.tsx`). | Romper firma C14N/SHA-1 o la resolución de tenants y CSP. | Golden test byte-idéntico antes/después; `t_4cf2070e` debe pedir autorización si necesita `proxy.ts`. |
| R8 | **Concurrencia sobre un solo árbol de trabajo** (~17 tarjetas activas, un solo repo, sin ramas por tarea). | Colisiones de edición y gates inestables por cambios de otros. | Serializar por área (seguridad → infra → frontend); gates solo en `t_6669ff20` y `t_5c1aa730`; hotspots declarados (§8). |
| R9 | **040 es fail-closed y destructiva.** | Si el catálogo en vivo no coincide, revienta o deja la BD a medias. | Prerrequisito de rotación (`t_d802b140`) como `parent`; instrucción de bloquear ante divergencia. |
| R10 | **Sin CI ni staging hoy.** | El release se valida a mano y el deploy no está probado. | `t_33799a00` + `t_7b1c28ba` + verificación independiente `t_65baf4e4`. |
| R11 | **`npm run lint` con ~500 problemas preexistentes.** | El gate se vuelve inútil o se ignora por completo. | Gate por **delta**: 0 errores nuevos; total se reporta pero no bloquea. |

---

## 7. Supuestos tomados

1. **No se duplicó la descomposición automática.** El `auto-decomposer` ya abrió hijos para las 6 raíces (verificado en `kanban.db` y `logs/gateway.log` 02:12–02:16); crear otros habría duplicado trabajo. El aporte del arquitecto son **6 tarjetas de huecos** y **2 aristas** de dependencia.
2. **`default` es un assignee válido** (`config.yaml` → `kanban.default_assignee: default`), así que las tarjetas se despachan; simplemente no usan el especialista del roster.
3. **Sin commit ni push.** `AGENTS.md` §5 repite "sin commit" en cada handoff; el dueño nunca autorizó. Este plan queda como archivo en el árbol de trabajo.
4. **"Release" = operar una tienda con boletas y sin agujeros de seguridad abiertos**, no "publicar la landing".
5. **No hay staging.** Los E2E dependen de que infra levante un entorno; si no existe, `t_ada4abbc` debe bloquear en vez de simular.
6. **El gate de lint se mide por delta**, no por total absoluto.
7. **`BITACORA.md` pertenece a `t_5af303aa`.** El arquitecto no lo edita (evita colisión); el enlace al plan queda en la tarjeta `t_09d3e0b7` y en este archivo.

---

## 8. Hotspots declarados (no agregar trabajo encima sin coordinación)

| Archivo / zona | Dueño actual | Por qué |
|---|---|---|
| `BITACORA.md` | `t_5af303aa` (docs) | Se está reescribiendo; cualquier otra edición se pierde. |
| `src/proxy.ts` | zona roja + `t_4cf2070e` | CSP, resolución de tenant, rate limit y HTTPS convergen acá. |
| `src/lib/sii/engine.ts` | zona roja + `t_0ff92b19` | Firma, folios y TED; dos callers (`engine` y `PosTerminal`). |
| `src/components/ui/*` + `src/app/globals.css` | `t_14675b3c` | Tokens y primitivas; las 3 superficies dependen de esto. |
| `supabase/migrations/` (numeración) | `t_4823c059`, `t_ba06cc15`, `t_aadbf4ee`, `t_2b9e449c` | Riesgo de dos `041_` distintos. |

---

## 9. Acciones que solo puede hacer el dueño

1. Revocar el PAT `sbp_…ff0c` y rotar `SUPABASE_SERVICE_ROLE_KEY` y el `.pfx` (`t_d802b140`).
2. Cargar el certificado digital real y solicitar un CAF 39 vigente (hoy `folio_actual=11`, `folio_hasta=10`).
3. Definir `NEXT_PUBLIC_ROOT_DOMAIN` y `NEXT_PUBLIC_SUPPORT_EMAIL` con valores reales (no inventados).
4. Activar `auth_leaked_password_protection` en Dashboard → Authentication (`D-010`).
5. Autorizar explícitamente cualquier cambio en zona roja y cualquier `commit`/`push`.

---

## 10. Gates del sprint

| Gate | Comando / criterio | Responsable |
|---|---|---|
| Tipo | `npx tsc --noEmit` = 0 (baseline medido 2026-11-23 02:21) | `t_5c1aa730` |
| Tests | `npm test` (Jest, 45 suites hoy) sin fallos nuevos | `t_5c1aa730` |
| Build | `npm run build` exit 0 | `t_5c1aa730` |
| Lint | 0 errores **nuevos** (delta sobre baseline) | `t_5c1aa730` |
| Seguridad | casos negativos RLS/auth en verde: anon sin acceso, empresa A ≠ empresa B, rol insuficiente → 401/403 | `t_d8e3433e` |
| DTE | firma golden byte-idéntica + fail-closed de folios + 0 callers con `test: true` | `t_0ff92b19` / `t_e9d5a749` |
| Release | veredicto GO/NO-GO escrito con evidencia y fecha | `t_5c1aa730` |
