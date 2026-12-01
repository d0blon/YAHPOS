# Diseño de integración de vouchers en el POS (Pluxee / Edenred / JUNAEB)

> **Estado: FUTURO — no implementar.** Documento de diseño; no crea migraciones, policies ni código.
> **Documento de entrada de la iniciativa:** [`pluxee-edenred-junaeb.md`](pluxee-edenred-junaeb.md) — resumen ejecutivo, precondiciones, checklist de habilitación, backlog, riesgos y decisiones abiertas.
> Registrado 2026-12-01. **Consolidado 2026-12-01 (`t_daef188b`):** §1 + §2 + §3 viven en este archivo; §2 se incorporó desde la rama `sii/t_2a4f8af5`.
> Precondición dura para implementar: **certificación SII + salida a producción**.

## Mapa del documento

| Sección | Contenido | Tarea que la produce |
|---|---|---|
| [§1 Modelo de datos](#modelo-datos) | Entidades, campos, PK/FK, estados, tenancy, idempotencia, índices | `t_c1247fc4` (backend) |
| [§2 Reglas SII](#reglas-sii) | Voucher vs boleta/factura, regímenes A/B/C, pago mixto, propinas, retención, matriz de decisión | `t_2a4f8af5` (sii) |
| [§3 Integración de partners](#partners) | Edenred EDPS, Pluxee vía adquirente, JUNAEB, contrato normalizado | `t_ed2d26d2` (backend) |
| Plan de QA | 38 casos, ambientes, terminales y go/no-go por tenant | [`plan-qa-vouchers.md`](plan-qa-vouchers.md) (`t_63d1dab0`) |

Cada sección es autocontenida. **Este documento no autoriza tocar Supabase, `src/` ni el motor DTE.**

---

<a id="modelo-datos"></a>
## 1. Modelo de datos

> **FUTURO / NO IMPLEMENTAR.** Todo lo que sigue son tablas *propuestas*. No existe migración, tabla ni policy creada. El número de migración lo asigna Infra (ver [§1.10](#migracion)).

### 1.0 Alcance y decisiones cerradas

Estas decisiones están **cerradas** y no quedan abiertas a interpretación del implementador:

| # | Decisión | Motivo |
|---|---|---|
| D1 | La unidad de tenant es `public.stores.id`, expuesta como columna **`store_id`** en todas las tablas de negocio. No se introduce `tenant_id`. | Es la convención viva: 27 tablas usan `store_id` y todas las policies dependen de `public.get_store_id()` (`docs/operacion/multitenancy-analysis.md` §2.1–2.3). |
| D2 | El **partner** es un catálogo global (plataforma), no un tenant: un partner atiende a muchos comercios. | Invertirlo obligaría a duplicar el catálogo por tienda y rompería el modelo de RLS por fila. |
| D3 | El **comercio afiliado** a un partner se modela en `voucher_merchants`, **no** en `merchants`. | `public.merchants` ya existe y es nivel plataforma (1 fila por usuario, `stores.merchant_id` FK a ella; `004_create_merchants.sql`, `026_security_fix_rls_holes.sql:37-46`). Reutilizarla mezclaría dos conceptos incompatibles. |
| D4 | Los montos son **CLP entero** en `bigint`, `1..9_999_999_999` (`MONTO_CLP_MAXIMO` de `src/lib/validations/dinero.ts`). | El peso no tiene subunidad y el SII exige enteros; `payments.amount` es `numeric` legado y no se toca. |
| D5 | Las **credenciales globales del partner** (`X-Client-Id`/`X-Client-Secret` de Edenred, llaves de Transbank) viven en env por entorno, **nunca** en la DB ni por tenant. Por tenant solo se guarda el identificador que el partner asigna (MID / RUT / código de programa). | Patrón vigente: 0 secretos por tenant en DB salvo los cifrados de SII (`docs/operacion/multitenancy-analysis.md` §2.6) y la regla explícita de la investigación: no pedir usuario/contraseña del partner al tenant. |
| D6 | **Nunca** se persiste PAN, código completo de tarjeta/voucher ni credencial del cliente. Solo `voucher_ref_hmac` (HMAC-SHA256 con clave de servidor) + `voucher_ref_masked` (últimos 4). | Mismo patrón que `cookie_consents` (`050_cookie_consents.sql`): hash obligatorio por CHECK, sin texto plano. |
| D7 | El partner es la **autoridad** del estado del voucher; YAHPOS guarda un **espejo** de su respuesta. No se modela saldo ni se recalcula consumo localmente. | Evita divergencia con el operador y doble canje por supuestos locales. |
| D8 | **Un solo camino de escritura**: siempre `service_role` desde una API route con `withAuth()`, nunca el cliente POS. Sin policies de INSERT/UPDATE/DELETE para `authenticated`. | Mismo criterio que `payments` en `043:288-309` ("el registro de pago lo hace el servidor"). Un cajero comprometido no puede fabricar un voucher `consumida`. |
| D9 | `payments` **no gana columnas**. El vínculo 1:1 vive en `voucher_transactions.payment_id`. | Cero migración sobre tabla caliente y protegida por 043; el ledger de medios de pago queda intacto. |
| D10 | Borrado de tienda: todas las FK nuevas son `ON DELETE RESTRICT` y el purgado se agrega **explícito** al RPC de borrado. | Preferible que el borrado falle a que un `CASCADE` silencioso borre historial financiero (`031_store_delete_and_demo.sql:82-83` ya purga `payments` a mano). |
| D11 | **Programa ≠ operador**: `voucher_partners` distingue `kind='operador'` de `kind='programa'`; `voucher_transactions.partner_id` apunta siempre a un operador y `program_code` registra la marca. La resolución programa→operador usa `stores.region` (RM → Pluxee, resto → Edenred) y es **fail-closed** si `region` es null. | §3 verificó que JUNAEB no tiene rail propio (Pluxee en la RM, Edenred en regiones). Sin esta separación `partner_id` mentiría sobre quién procesó el cobro y la conciliación no cuadraría con el reporte del operador. |

### 1.1 Glosario mínimo

| Término | Significado en este diseño |
|---|---|
| **partner** | Operador del beneficio: Edenred, Pluxee, JUNAEB (`voucher_partners`). |
| **merchant afiliado** | Comercio (una tienda YAHPOS) afiliado a un partner, con su identificador (`voucher_merchants`). |
| **terminal / POS** | Dispositivo físico o instancia de POS donde se cobra (`public.terminals`, ya existe). |
| **voucher / transacción** | Un intento de cobro con voucher contra un partner (`voucher_transactions`). |
| **conciliación / liquidación** | Cierre periódico contra el reporte del partner (`voucher_settlement_batches` + `_lines`). |
| **ambiente** | `uat` \| `prod`. Los identificadores del partner **no** son intercambiables entre ambientes. |

El catálogo mezcla dos naturalezas y el modelo las separa (D11): **operadores** (`EDENRED`, `PLUXEE`), que son los que procesan un cobro, y **programas** (`JUNAEB`), que son marcas que corren sobre un operador según la región de la tienda (§3, C5: Pluxee en la RM, Edenred en regiones). Nota de implementación: el POS actual usa la constante `VOUCHER_METHODS = ['JUNAEB', 'PLUXE', 'EDENRED']` (`docs/arquitectura/PAYMENTS-ARCHITECTURE.md:1041`); `'PLUXE'` es un typo heredado que el adaptador deberá mapear a `PLUXEE` cuando esto se implemente.

### 1.2 Entidades propuestas (7 tablas)

Convenciones de columna aplicadas a todas: `id uuid PK default gen_random_uuid()`, `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` (trigger), textos `not null` salvo indicación, enums por `CHECK` (no `CREATE TYPE`, para poder evolucionar sin migración de tipo), `metadata jsonb not null default '{}'::jsonb`.

#### 1.2.1 `voucher_partners` — catálogo global de operadores (sin `store_id`)

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `code` | text | `unique`, `check (code in ('EDENRED','PLUXEE','JUNAEB'))` |
| `kind` | text | `not null default 'operador' check in ('operador','programa')` — `EDENRED`/`PLUXEE` = `operador`; `JUNAEB` = `programa` (nunca procesa un cobro, ver D11) |
| `name` | text | nombre comercial |
| `integration_mode` | text | `check in ('api_directa','adquirente','manual')` — Edenred = `api_directa`; Pluxee = `adquirente` (terminal-assisted); JUNAEB = `manual` (hereda el canal del operador de la región, §3 C5) |
| `requires_terminal` | boolean | `default false` |
| `supports_cancel` | boolean | `default true` |
| `supports_refund` | boolean | `default false` |
| `supports_balance_query` | boolean | `default false` |
| `supports_partial_amount` | boolean | `default true` — si `false`, el voucher debe cubrir el 100% |
| `default_auth_ttl_seconds` | integer | `check (between 30 and 86400)`; TTL de la autorización cuando el partner no lo informa |
| `is_active` | boolean | `default true` |
| `sort_order` | integer | `default 0` |

`unique (code)`. Es catálogo de plataforma: **excepción documentada** al aislamiento por fila (igual que `subscription_tiers` en el inventario de RLS).

#### 1.2.2 `voucher_merchants` — afiliación tienda ↔ partner

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `store_id` | uuid | `not null references public.stores(id) on delete restrict` |
| `partner_id` | uuid | `not null references public.voucher_partners(id) on delete restrict` |
| `environment` | text | `not null check in ('uat','prod')`, `default 'prod'` |
| `partner_merchant_ref` | text | `not null` — MID (Edenred) / RUT comercio (Pluxee) / código de programa (JUNAEB) |
| `ref_type` | text | `not null check in ('mid','rut','codigo_programa')` |
| `programs` | text[] | `not null default '{general}'` — programas que este comercio acepta sobre esa afiliación (`general`, `junaeb`, …). El operador de `partner_id` siempre es `kind='operador'` (D11) |
| `is_active` | boolean | `not null default false` — nace **desactivada** (fail-closed) |
| `activated_at` / `deactivated_at` | timestamptz | `check (not is_active or activated_at is not null)` |
| `last_verified_at` | timestamptz | última pre-validación contra el partner |
| `last_verification_status` | text | `check in ('ok','invalid_merchant','error')` |
| `metadata` | jsonb | datos no sensibles del contrato de afiliación |

Restricciones (todas necesarias, ver [§1.6](#idempotencia)):
- `unique (store_id, partner_id, environment)` — una afiliación por tienda+partner+ambiente.
- `unique (partner_id, environment, partner_merchant_ref)` — un MID/RUT pertenece a **un solo** comercio; impide que dos tenants se atribuyan el mismo MID.
- `unique (id, partner_id, environment)` — soporta la FK compuesta desde `voucher_transactions`.
- `partner_id` debe apuntar a una fila con `kind='operador'` (D11). Un CHECK no puede mirar otra tabla: se valida con trigger en la migración y la API lo verifica antes de escribir.

Regla de negocio (fail-closed): si no hay fila `is_active = true` para `(store_id, partner_id, environment)`, el cobro se **bloquea** con `409 VOUCHER_PARTNER_NOT_ENABLED` antes de llamar al partner. Es el equivalente local del `400 INVALID_MERCHANT` de Edenred descrito en la investigación.

#### 1.2.3 `voucher_terminals` — binding terminal físico ↔ partner

Solo aplica a partners con `requires_terminal = true` (Pluxee vía Transbank POS Integrado / Redelcom).

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `store_id` | uuid | `not null references public.stores(id) on delete restrict` |
| `terminal_id` | uuid | `not null references public.terminals(id) on delete restrict` |
| `partner_id` | uuid | `not null references public.voucher_partners(id) on delete restrict` |
| `environment` | text | `not null check in ('uat','prod')` |
| `partner_terminal_ref` | text | `not null` — identificador del terminal en el adquirente |
| `capabilities` | jsonb | `{"autorizacion":true,"anulacion":true,"reembolso":false}`; lo que el terminal puede hacer |
| `is_active` | boolean | `not null default false` |
| `last_seen_at` | timestamptz | |

Restricciones: `unique (terminal_id, partner_id, environment)`, `unique (partner_id, environment, partner_terminal_ref)`, `unique (id, partner_id, environment)` (FK compuesta).

`public.terminals` ya existe y tiene `id, store_id, name, description, is_active, status, current_user_id, last_ip, created_at` (`src/app/api/terminals/route.ts:6`). **No se modifica**; este binding vive aparte para no ensuciar una tabla que usa el POS hoy.

#### 1.2.4 `voucher_transactions` — la transacción (núcleo)

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `store_id` | uuid | `not null references public.stores(id) on delete restrict` |
| `partner_id` | uuid | `not null` |
| `voucher_merchant_id` | uuid | `not null` |
| `partner_environment` | text | `not null check in ('uat','prod')` |
| `terminal_id` | uuid | `references public.terminals(id) on delete restrict` (null si el partner no usa terminal) |
| `order_id` | uuid | `not null references public.orders(id) on delete restrict` |
| `payment_id` | bigint | `references public.payments(id) on delete restrict` (null hasta la captura; `payments.id` es `BIGSERIAL`) |
| `cash_session_id` | uuid | `references public.cash_sessions(id) on delete restrict` (para cierre de caja) |
| `created_by` | uuid | `references auth.users(id) on delete set null` — cajero que inició |
| `kind` | text | `not null default 'cobro' check in ('cobro','reembolso')` |
| `reverses_transaction_id` | uuid | `references public.voucher_transactions(id) on delete restrict` — solo para `kind='reembolso'` |
| `program_code` | text | `not null default 'general' check (program_code in ('general','junaeb'))` — marca cobrada; puede diferir del operador que la procesó (D11). Ampliar el CHECK exige migración |
| `status` | text | `not null default 'solicitada'` — ver [§1.3](#ciclo-de-vida) |
| `status_reason` | text | motivo legible de rechazo/anulación/diferencia |
| `idempotency_key` | text | `not null` — UUID v4 generado por el POS y persistido en su outbox local **antes** del primer intento |
| `request_fingerprint` | text | `not null` — SHA-256 del request canónico (partner, orden, montos, ref) para detectar reutilización de clave con otro contenido |
| `voucher_ref_hmac` | text | HMAC-SHA256 de la referencia del voucher (hex); `null` si el partner no la expone |
| `voucher_ref_masked` | text | últimos 4 caracteres visibles |
| `partner_transaction_id` | text | id de la transacción en el partner; `null` hasta autorizar |
| `partner_authorization_code` | text | código de autorización del adquirente, si existe |
| `partner_error_code` | text | código normalizado del error (contrato del adaptador) |
| `partner_error_message` | text | mensaje saneado (sin datos del cliente) |
| `currency` | char(3) | `not null default 'CLP'` |
| `amount_total_clp` | bigint | `not null check (amount_total_clp between 1 and 9999999999)` |
| `amount_voucher_clp` | bigint | `not null check (amount_voucher_clp between 1 and 9999999999)` |
| `amount_other_clp` | bigint | `not null default 0 check (amount_other_clp between 0 and 9999999999)` |
| `requested_at` | timestamptz | `not null default now()` |
| `authorized_at` / `consumed_at` / `cancelled_at` / `refunded_at` / `reconciled_at` | timestamptz | hitos; se escriben solo junto con la transición correspondiente |
| `expires_at` | timestamptz | TTL de la autorización (`authorized_at + default_auth_ttl_seconds` si el partner no lo informa) |
| `metadata` | jsonb | datos no sensibles del ticket (ej. `{"ticket_print_id":...}`) |

CHECKs obligatorios:
1. `check (amount_voucher_clp + amount_other_clp = amount_total_clp)` — invariante del pago mixto.
2. `check (kind <> 'reembolso' or reverses_transaction_id is not null)` y `check (kind <> 'cobro' or reverses_transaction_id is null)`.
3. `check (kind <> 'reembolso' or amount_other_clp = 0)`.
4. `check (status <> 'consumida' or partner_transaction_id is not null)` — no se declara consumido algo que el partner no confirmó.
5. **No** se agrega un CHECK de obligatoriedad sobre `voucher_ref_hmac`: hay partners/adquirentes que no devuelven la referencia del voucher (el terminal la procesa internamente), así que la columna es opcional. Cuando llega, se guarda **solo** el HMAC y la máscara (D6).

FKs compuestas (consistencia partner/ambiente, impiden filas incoherentes por bug de código):
- `(voucher_merchant_id, partner_id, partner_environment) references voucher_merchants (id, partner_id, environment)`
- `(terminal_id, partner_id, partner_environment) references voucher_terminals (id, partner_id, environment)` — solo cuando `terminal_id` no es null (FK compuesta nullable: Postgres la admite y no valida si alguna columna es null; el CHECK de coherencia lo cubre el adaptador).

#### 1.2.5 `voucher_events` — bitácora append-only

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `store_id` | uuid | `not null references public.stores(id) on delete restrict` |
| `voucher_transaction_id` | uuid | `not null references public.voucher_transactions(id) on delete restrict` |
| `event_type` | text | `not null check in ('CREACION','AUTORIZACION','CAPTURA','ANULACION','REEMBOLSO','RECHAZO','EXPIRACION','CONSULTA','CONCILIACION','DIFERENCIA','COMANDO_RECHAZADO','CONFIGURACION')` |
| `from_status` / `to_status` | text | nullables (`CONFIGURACION` no cambia estado) |
| `idempotency_key` | text | clave del **comando** que produjo el evento (anulación, reembolso, consulta) |
| `actor_type` | text | `not null check in ('pos','api','partner','sistema','conciliacion')` |
| `actor_user_id` | uuid | `references auth.users(id) on delete set null` |
| `terminal_id` | uuid | `references public.terminals(id) on delete set null` |
| `detalle` | jsonb | `not null default '{}'` — payload saneado; **prohibido** PAN, nombre, RUT del beneficiario |
| `created_at` | timestamptz | `not null default now()` |

Sin `updated_at`: es inmutable. Se implementa con `REVOKE UPDATE, DELETE` sobre la tabla + trigger que rechaza `UPDATE`/`DELETE` (mismo criterio que `legal_archive_events` en `051_legal_archive.sql` y `sii_document_events` en `041_dte_documents_lifecycle.sql:197-215`).

#### 1.2.6 `voucher_settlement_batches` — cabecera de conciliación/liquidación

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `store_id` | uuid | `not null references public.stores(id) on delete restrict` |
| `partner_id` | uuid | `not null references public.voucher_partners(id) on delete restrict` |
| `partner_environment` | text | `not null check in ('uat','prod')` |
| `period_start` / `period_end` | date | `not null`, `check (period_start <= period_end)` |
| `partner_report_ref` | text | `not null` — nombre/id del archivo o lote del partner |
| `report_received_at` | timestamptz | `not null default now()` |
| `gross_amount_clp` | bigint | `not null` — copiado del reporte, **no** recalculado |
| `commission_amount_clp` | bigint | `not null default 0` — copiado del reporte |
| `net_amount_clp` | bigint | `not null` — copiado del reporte |
| `line_count` / `matched_count` / `difference_count` | integer | `not null default 0` |
| `status` | text | `not null default 'recibida' check in ('recibida','procesando','cuadrada','con_diferencias','cerrada')` |
| `closed_at` | timestamptz | |

`unique (store_id, partner_id, partner_environment, period_start, period_end, partner_report_ref)` — reimportar el mismo reporte no duplica. No se agrega `check (net = gross - commission)`: el reporte del partner puede incluir retenciones, impuestos o ajustes; **el partner es la autoridad** (D7) y un CHECK inventado rechazaría reportes válidos.

#### 1.2.7 `voucher_settlement_lines` — líneas del reporte del partner

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `store_id` | uuid | `not null` — **denormalizado a propósito** para que RLS no necesite `join` |
| `batch_id` | uuid | `not null references public.voucher_settlement_batches(id) on delete restrict` |
| `voucher_transaction_id` | uuid | `references public.voucher_transactions(id) on delete restrict` — null si el partner reporta algo que YAHPOS no tiene |
| `partner_transaction_id` | text | `not null` |
| `occurred_on` | date | `not null` |
| `amount_clp` | bigint | `not null` |
| `commission_clp` | bigint | `not null default 0` |
| `net_clp` | bigint | `not null` |
| `line_status` | text | `not null check in ('match','solo_en_partner','solo_en_yahpos','monto_distinto','estado_distinto')` |
| `difference_clp` | bigint | `not null default 0` — `amount_partner - amount_yahpos` |
| `detalle` | jsonb | fila cruda saneada del reporte |

`unique (batch_id, partner_transaction_id)` — la misma transacción no aparece dos veces en un lote.

### 1.3 Ciclo de vida del voucher

<a id="ciclo-de-vida"></a>

```
  Camino feliz
  ┌─────────────┐  aprobado   ┌────────────┐  captura   ┌────────────┐   match    ┌────────────┐
  │ solicitada  │────────────►│ autorizada │───────────►│ consumida  │───────────►│ conciliada │
  └─────────────┘             └────────────┘            └────────────┘            └────────────┘

  Ramas y salidas
  solicitada  ── rechazo explícito del partner ───► rechazada          (terminal)
  solicitada  ── sin respuesta (timeout/5xx/red) ─► incierta ──► autorizada | consumida | rechazada | anulada
  autorizada  ── TTL vencido ─────────────────────► expirada            (terminal)
  autorizada  ── anulación confirmada ────────────► anulada             (terminal)
  consumida   ── anulación con acuse del partner ─► anulada             (terminal)
  consumida   ── liquidación que no cuadra ───────► con_diferencia ──► conciliada | anulada
  consumida   ── reembolso ───────────────────────► fila NUEVA kind='reembolso'; la original NO cambia
```

| Estado | Significado | ¿Terminal? | Quién lo escribe |
|---|---|---|---|
| `solicitada` | Fila creada, llamada al partner en curso o no iniciada | No | API (servidor) |
| `autorizada` | Partner reservó/validó fondos; `expires_at` seteado | No | API, con respuesta del partner |
| `consumida` | Captura confirmada por el partner; el monto se cobrará en la liquidación | No | API, con respuesta del partner |
| `anulada` | Anulación confirmada por el partner; no se cobra | **Sí** | API, con acuse del partner |
| `rechazada` | El partner rechazó explícitamente (sin saldo, MID inválido, voucher inválido) | **Sí** | API, con respuesta del partner |
| `expirada` | TTL de autorización vencido sin captura | **Sí** | Job programado |
| `incierta` | Timeout / 5xx / red: **no hay respuesta concluyente** | No | API |
| `conciliada` | Línea de liquidación con match exacto | **Sí** (inmutable) | Proceso de conciliación |
| `con_diferencia` | Línea de liquidación que no cuadra en monto o estado | No | Proceso de conciliación |

Transiciones permitidas (las demás se rechazan con `409 INVALID_VOUCHER_TRANSITION`; un trigger las valida, no solo el código):

| Desde | Hacia | Disparador |
|---|---|---|
| `solicitada` | `autorizada`, `consumida`, `rechazada`, `incierta` | respuesta del partner |
| `autorizada` | `consumida`, `anulada`, `expirada`, `incierta` | captura / anulación / job TTL / timeout en la captura |
| `consumida` | `anulada`, `conciliada`, `con_diferencia` | anulación post-captura / conciliación |
| `incierta` | `autorizada`, `consumida`, `rechazada`, `anulada` | resolución por consulta (`CONSULTA`) o por liquidación |
| `con_diferencia` | `conciliada`, `anulada` | resolución manual auditada |
| `anulada`, `rechazada`, `expirada`, `conciliada` | — | terminales |

Notas que el implementador **no** debe re-decidir:
- **Nunca** se marca `rechazada` por timeout: eso es `incierta`. Marcar rechazo por timeout es la causa clásica de doble cobro (el partner sí cobró y YAHPOS reintenta).
- `anulada` post-captura exige acuse del partner; si el partner no confirma, queda `consumida` y se resuelve por conciliación (nunca se "anula" localmente).
- El reembolso **no** cambia el estado de la transacción original: crea una fila `kind='reembolso'` que la referencia. Así el historial de captura queda intacto y la suma de montos sigue cuadrando.
- Todo cambio de estado escribe exactamente **un** evento con `from_status`/`to_status` en la misma transacción SQL que el `UPDATE` (trigger `AFTER UPDATE` que inserta el evento y aborta si falta el actor).

### 1.4 Invariantes verificables en DB

| # | Invariante | Mecanismo |
|---|---|---|
| I1 | `amount_voucher + amount_other = amount_total` | CHECK |
| I2 | Una sola transacción **abierta** por orden y partner | índice único parcial `(order_id, partner_id) where kind='cobro' and status in ('solicitada','autorizada','incierta')` |
| I3 | Un `partner_transaction_id` no se puede atribuir dos veces | índice único parcial `(partner_id, partner_environment, partner_transaction_id) where ... is not null` |
| I4 | Un reembolso por transacción original | índice único parcial `(reverses_transaction_id) where kind='reembolso' and status in ('autorizada','consumida')` |
| I5 | `consumida` implica `partner_transaction_id` | CHECK |
| I6 | Cada cambio de estado tiene evento | trigger |
| I7 | Los eventos no se editan ni se borran | `REVOKE UPDATE, DELETE` + trigger |
| I8 | Un MID/RUT no pertenece a dos tiendas | `unique (partner_id, environment, partner_merchant_ref)` |
| I9 | No se puede cobrar sin afiliación activa | regla de aplicación fail-closed + FK compuesta a `voucher_merchants` |
| I10 | Borrar una tienda con historial falla | `ON DELETE RESTRICT` en todas las FK |

### 1.5 Multi-tenancy

<a id="tenancy"></a>

**Unidad de tenant:** `stores.id`. Se reutiliza `store_id` en lugar de introducir `tenant_id` porque toda la superficie de RLS del repo está construida sobre `public.get_store_id()` = `select store_id from profiles where id = auth.uid()` (`025_fix_get_store_id_live_lookup.sql:10-18`) y `public.has_store_role(text[])` (`043:78-95`). Introducir un segundo vocabulario multiplicaría las policies y los errores.

| Tabla | ¿Lleva `store_id`? | Justificación |
|---|---|---|
| `voucher_partners` | **No** | Catálogo global de plataforma; un partner atiende N tiendas. Lectura autenticada, escritura solo `service_role`. |
| `voucher_merchants` | Sí, `not null` | La afiliación es del comercio. |
| `voucher_terminals` | Sí, `not null` | El terminal pertenece a la tienda (y `terminals.store_id` ya existe). |
| `voucher_transactions` | Sí, `not null` | Núcleo financiero del tenant. |
| `voucher_events` | Sí, `not null` | La bitácora debe poder leerse sin `join` y sobrevivir a una rotación de filas. |
| `voucher_settlement_batches` | Sí, `not null` | Liquidación por comercio. |
| `voucher_settlement_lines` | Sí, `not null` (denormalizado) | Evita `join` en la policy; el `batch_id` ya garantiza coherencia. |

**Políticas RLS requeridas** (descripción; el SQL de producción se escribe recién al implementar):

1. **Todas** las tablas: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` **y** `FORCE ROW LEVEL SECURITY` (sin `FORCE`, el owner de la tabla escapa; ya es deuda abierta en el repo según `multitenancy-analysis.md` §2.3).
2. **`voucher_partners`**: una policy `SELECT` para `authenticated` sin predicado de tenant (catálogo), sin policies de escritura; `REVOKE ALL` de `anon`. Es la única excepción al aislamiento por fila y debe quedar comentada en la migración.
3. **Tablas de tenant** (`voucher_merchants`, `voucher_terminals`, `voucher_transactions`, `voucher_events`): `SELECT` para `authenticated` con `store_id = (select public.get_store_id())` **y** `public.has_store_role(array[...])`:
   - `voucher_merchants`: `['owner','admin','manager','cashier','developer']` (el POS necesita saber qué partners están habilitados).
   - `voucher_terminals`: idem.
   - `voucher_transactions`: `['owner','admin','manager','cashier','developer']` (el cajero ve sus tickets).
   - `voucher_events`: idem.
4. **Tablas de conciliación** (`voucher_settlement_batches`, `voucher_settlement_lines`): `SELECT` solo `['owner','admin','manager','developer']`. Un cajero no ve liquidaciones ni comisiones.
5. **Cero policies de `INSERT`/`UPDATE`/`DELETE`** para `anon` y `authenticated` en las 7 tablas. Todo write pasa por API con `service_role` (D8). Esto convierte cualquier bug de escritura en un `42501`, no en un dato corrupto.
6. **`anon`**: `REVOKE ALL` explícito sobre las 7 tablas. No confiar en el default de Supabase: el inventario (`multitenancy-analysis.md` §2.10, P0-6) documenta que los grants vivos de `anon` **no** se pueden reconstruir desde las migraciones, así que se revocan a mano.
7. **`service_role`**: no aplica RLS. Regla de código obligatoria: **toda** query de este dominio filtra `store_id` con el valor derivado de `withAuth()` (`src/lib/api-utils.ts`), **nunca** de `body`, query string ni header. `store_id` nulo ⇒ se aborta la operación (fail-closed) en lugar de consultar sin filtro.

**Aislamiento entre comercios del mismo partner:** no existe. Dos tiendas con el mismo partner son tenants distintos y sus transacciones no se cruzan. Un MID no puede estar en dos tiendas (I8). Si un comerciante opera N sucursales, hay N filas en `voucher_merchants` (una por `store_id`) y N afiliaciones; no se modela consolidación multi-tienda en esta fase (Q7).

**Pruebas negativas exigidas al implementar** (mismo handoff, no después):
- `anon` → `42501` o 0 filas en las 7 tablas.
- Usuario de la tienda A consultando datos de la tienda B → 0 filas en las 6 tablas con `store_id`.
- `cashier` intentando `INSERT`/`UPDATE` en `voucher_transactions` → `42501`.
- `cashier` consultando `voucher_settlement_*` → 0 filas.
- POS de una tienda con afiliación `is_active = false` → `409 VOUCHER_PARTNER_NOT_ENABLED` sin llamar al partner.
- `service_role` con `store_id` de otra tienda (simulando bug) → debe devolver 0 filas, porque el filtro es explícito.

### 1.6 Unicidad e idempotencia

<a id="idempotencia"></a>

Objetivo: que un reintento del POS, un timeout del partner o un doble escaneo **no** produzcan doble canje. Cuatro capas, todas obligatorias:

**Capa 1 — Idempotencia de transporte (la pide el POS).**
- `unique (store_id, idempotency_key)` en `voucher_transactions`. La clave la genera el POS (UUID v4) y la persiste en su outbox local **antes** del primer intento, igual que hoy hace `orders.metadata->>'offline_id'` con el índice `orders_store_offline_id_unique` (`037_orders_offline_id_unique.sql`).
- Algoritmo (sin decisiones abiertas):
  1. `auth` con roles de staff; `storeId` de la sesión.
  2. Validar body con zod (incluye `idempotency_key` como uuid y los montos como enteros CLP).
  3. Fail-closed de afiliación (I9) y de terminal si `requires_terminal`.
  4. Calcular `request_fingerprint`.
  5. `INSERT ... ON CONFLICT (store_id, idempotency_key) DO NOTHING RETURNING id`.
  6. Si no insertó: leer la fila existente. `request_fingerprint` **igual** ⇒ responder `200` con la misma transacción y su estado actual (`replayed: true`), sea `autorizada`, `consumida`, `rechazada` o `incierta`; **nunca** `409`. Fingerprint **distinto** ⇒ `409 IDEMPOTENCY_KEY_REUSED` (misma clave, otro contenido: es un bug del POS, no un reintento).
  7. Llamar al adaptador del partner con timeout acotado.
  8. Escribir estado + evento en una sola transacción SQL.
- Consecuencia: el reintento del POS es seguro las veces que haga falta; el caso "misma clave, otra orden" se detecta en vez de colapsar dos cobros en uno.

**Capa 2 — Unicidad del lado del partner (la que impide el doble canje real).**
- `unique (partner_id, partner_environment, partner_transaction_id) where partner_transaction_id is not null`.
- Si el partner entrega el mismo `transaction_id` dos veces (reintento del propio partner, doble webhook, o dos cajas cobrando la misma operación), la segunda inserción/actualización falla y el handler lo trata como **evento de conciliación**, no como un cobro nuevo.
- Corolario explícito: **YAHPOS no dedupe por número de tarjeta/voucher**. Un mismo voucher puede usarse legítimamente N veces (saldo), y el partner es la autoridad (D7). El único identificador de deduplicación fuerte es el `partner_transaction_id`.

**Capa 3 — Una operación abierta por orden (anti doble cobro en el mismo ticket).**
- Índice único parcial `(order_id, partner_id) where kind='cobro' and status in ('solicitada','autorizada','incierta')`.
- Si la caja anterior dejó una transacción `incierta`, la nueva **no puede** crearse: primero hay que resolverla por consulta. Esto es exactamente lo que evita el doble cobro cuando la red falla a mitad de camino.

**Capa 4 — Idempotencia de comandos (anular, reembolsar, consultar, conciliar).**
- Cada comando trae su propia `idempotency_key`, y el evento correspondiente la persiste: `unique (store_id, idempotency_key) where idempotency_key is not null` en `voucher_events`.
- Anulación repetida ⇒ el segundo intento devuelve el evento ya registrado con el mismo resultado.
- Reembolso doble ⇒ I4 (`unique (reverses_transaction_id) where kind='reembolso' and status in ('autorizada','consumida')`).
- Reimportación del mismo reporte de liquidación ⇒ `unique (... partner_report_ref)` en batches + `unique (batch_id, partner_transaction_id)` en lines.

**Carreras y concurrencia:**
- El `UPDATE` de estado se hace con `select ... for update` sobre la fila de `voucher_transactions` (o `UPDATE ... WHERE status = <esperado>` y verificación de filas afectadas). Un `UPDATE` sin condición de estado es un bug.
- El `INSERT` de la fila local es lo primero; la llamada externa ocurre **después**, con la fila ya persistida. Así un crash del proceso deja una fila `solicitada`, no un cobro invisible.
- Estados "abiertos" que un job debe barrer: `solicitada` > 60 s, `incierta` > 5 min, `autorizada` con `expires_at < now()`. El job es idempotente y escribe `CONSULTA`/`EXPIRACION`.

**Doble escaneo (UX), no solo DB:** pre-chequeo de ventana: si en la misma tienda, misma `voucher_ref_hmac`, mismo `amount_voucher_clp` existe una transacción no terminal en los últimos N segundos, el POS debe pedir confirmación de supervisor antes de continuar. Se implementa con el índice `(store_id, voucher_ref_hmac, created_at desc)`; **no** con un unique (sería un falso positivo legítimo).

### 1.7 Trazabilidad y auditoría

- **Una fila de `voucher_events` por transición**, escrita por trigger en la misma transacción que el `UPDATE`. Si el evento no se puede escribir, el cambio de estado se aborta: la bitácora no es opcional.
- **Actor siempre identificado**: `actor_type` + `actor_user_id` + `terminal_id`. Los jobs escriben `actor_type='sistema'`.
- **Payload saneado**: `detalle` guarda códigos del partner, montos y referencias enmascaradas. Prohibido PAN, nombre o RUT del beneficiario (D6). La referencia completa solo vive en el partner.
- **Correcciones sin `UPDATE`**: cualquier arreglo (anulación, diferencia, ajuste de conciliación) es un **evento nuevo**; el historial no se reescribe.
- **`request_fingerprint`** permite auditar "qué se pidió" sin guardar el request crudo.
- **Conciliación como evidencia**: `batch.partner_report_ref` + `lines.detalle` (fila saneada del reporte) permiten reconstruir cada peso liquidado. `difference_clp` y `line_status` son la cola de trabajo de diferencias.
- **Retención**: propuesta = misma vara que el archivo legal (`051_legal_archive.sql`: piso 31-dic del año de emisión + 7 años, "piso, no vencimiento"). **La cifra definitiva la fija §2 Reglas SII** (Q8); este diseño solo deja la tabla sin job de purga.
- **Observabilidad**: el hueco conocido del repo es que los logs no llevan tenant (`multitenancy-analysis.md` §2.8, P1-16). Regla para este dominio: **toda** línea de log de vouchers incluye `store_id` y `voucher_transaction_id`; prohibido loggear `voucher_ref` completo o `partner_error_message` sin sanear.

### 1.8 Diagrama textual de relaciones

```
public.stores (tenant raíz, ya existe)
  1 ──── N  voucher_merchants            (afiliación por partner + ambiente)
  1 ──── N  voucher_terminals            (binding terminal físico ↔ partner)
  1 ──── N  voucher_transactions         (núcleo)
  1 ──── N  voucher_events               (bitácora append-only)
  1 ──── N  voucher_settlement_batches   (liquidación)
  1 ──── N  voucher_settlement_lines     (líneas; store_id denormalizado)

voucher_partners (catálogo global)
  1 ──── N  voucher_merchants
  1 ──── N  voucher_terminals
  1 ──── N  voucher_transactions         (partner_id denormalizado + FK compuesta)
  1 ──── N  voucher_settlement_batches

public.terminals (ya existe)
  1 ──── N  voucher_terminals            (partner_terminal_ref)
  1 ──── N  voucher_transactions         (terminal_id, nullable)

public.orders (ya existe)
  1 ──── N  voucher_transactions         (order_id; a lo sumo 1 abierta por partner, I2)

public.payments (ya existe, NO se modifica)
  1 ──── 0..1 voucher_transactions       (payment_id unique parcial; se escribe al capturar)

public.cash_sessions (ya existe)
  1 ──── N  voucher_transactions         (cash_session_id, para cierre de caja)

voucher_transactions
  1 ──── N  voucher_events
  1 ──── N  voucher_settlement_lines     (voucher_transaction_id, nullable)
  1 ──── 0..1 voucher_transactions       (reverses_transaction_id: reembolso → original)

voucher_settlement_batches
  1 ──── N  voucher_settlement_lines
```

Cardinalidades que importan:
- `transactions → payments` es **1:0..1** en el sentido pago-voucher: un pago de tipo voucher corresponde a una sola transacción (índice único parcial en `payment_id`), pero una transacción puede no tener pago si nunca se consumió.
- `transactions → itself` es **1:0..1** solo para reembolsos, y jamás encadenados (un reembolso no se reembolsa).
- `settlement_lines → transactions` es **0..1:1**: puede haber una línea del partner sin transacción en YAHPOS (`solo_en_partner`), y una transacción sin línea (`solo_en_yahpos`).

### 1.9 Índices necesarios

Regla base: **toda tabla de tenant lleva un índice que empieza por `store_id`**. Es deuda abierta en el repo (`multitenancy-analysis.md` §2.2, P2-1: ninguna tabla caliente tiene índice general de `store_id` y la RLS evalúa por fila); este diseño no la repite. `voucher_partners` queda fuera de la regla porque es catálogo global sin predicado de tenant.

| Tabla | Índice | Tipo | Columnas | Para qué |
|---|---|---|---|---|
| `voucher_partners` | `voucher_partners_code_key` | unique | `(code)` | lookup por código |
| `voucher_merchants` | `voucher_merchants_store_partner_env_key` | unique | `(store_id, partner_id, environment)` | una afiliación |
| | `voucher_merchants_partner_ref_key` | unique | `(partner_id, environment, partner_merchant_ref)` | un MID/RUT = un comercio |
| | `voucher_merchants_id_partner_env_key` | unique | `(id, partner_id, environment)` | soporte FK compuesta |
| | `voucher_merchants_store_active_idx` | btree | `(store_id, partner_id) where is_active` | listar partners habilitados del POS |
| `voucher_terminals` | `voucher_terminals_terminal_partner_env_key` | unique | `(terminal_id, partner_id, environment)` | binding único |
| | `voucher_terminals_partner_ref_key` | unique | `(partner_id, environment, partner_terminal_ref)` | terminal del adquirente único |
| | `voucher_terminals_id_partner_env_key` | unique | `(id, partner_id, environment)` | soporte FK compuesta |
| | `voucher_terminals_store_idx` | btree | `(store_id, partner_id)` | listado por tienda |
| `voucher_transactions` | `voucher_transactions_idem_key` | unique | `(store_id, idempotency_key)` | capa 1 |
| | `voucher_transactions_partner_tx_key` | unique parcial | `(partner_id, partner_environment, partner_transaction_id) where partner_transaction_id is not null` | capa 2 (doble canje) |
| | `voucher_transactions_payment_key` | unique parcial | `(payment_id) where payment_id is not null` | 1:1 con `payments` |
| | `voucher_transactions_open_order_key` | unique parcial | `(order_id, partner_id) where kind='cobro' and status in ('solicitada','autorizada','incierta')` | capa 3 |
| | `voucher_transactions_refund_key` | unique parcial | `(reverses_transaction_id) where kind='reembolso' and status in ('autorizada','consumida')` | capa 4 |
| | `voucher_transactions_store_created_idx` | btree | `(store_id, created_at desc)` | listado del día / cierre de caja |
| | `voucher_transactions_store_status_idx` | btree | `(store_id, status, created_at desc)` | colas de trabajo y reportes |
| | `voucher_transactions_merchant_created_idx` | btree | `(voucher_merchant_id, created_at desc)` | conciliación por afiliación |
| | `voucher_transactions_store_partner_auth_idx` | btree | `(store_id, partner_id, authorized_at desc)` | match de liquidación |
| | `voucher_transactions_ref_hmac_idx` | btree | `(store_id, voucher_ref_hmac, created_at desc) where voucher_ref_hmac is not null` | anti doble escaneo |
| | `voucher_transactions_session_idx` | btree | `(cash_session_id) where cash_session_id is not null` | cierre de caja |
| | `voucher_transactions_terminal_idx` | btree | `(terminal_id, created_at desc) where terminal_id is not null` | por caja/terminal |
| | `voucher_transactions_order_idx` | btree | `(order_id)` | anulación y consulta por venta |
| `voucher_events` | `voucher_events_tx_created_idx` | btree | `(voucher_transaction_id, created_at desc)` | timeline del voucher |
| | `voucher_events_store_type_idx` | btree | `(store_id, event_type, created_at desc)` | auditoría por tipo |
| | `voucher_events_idem_key` | unique parcial | `(store_id, idempotency_key) where idempotency_key is not null` | capa 4 |
| `voucher_settlement_batches` | `voucher_settlement_batches_report_key` | unique | `(store_id, partner_id, partner_environment, period_start, period_end, partner_report_ref)` | no reimportar |
| | `voucher_settlement_batches_store_status_idx` | btree | `(store_id, status, period_end desc)` | bandeja de conciliación |
| `voucher_settlement_lines` | `voucher_settlement_lines_batch_tx_key` | unique | `(batch_id, partner_transaction_id)` | una línea por transacción |
| | `voucher_settlement_lines_batch_status_idx` | btree | `(batch_id, line_status)` | cola de diferencias |
| | `voucher_settlement_lines_tx_idx` | btree | `(voucher_transaction_id) where voucher_transaction_id is not null` | ir de la línea al voucher |

Nota de costos: `voucher_transactions` es la tabla caliente (crece con cada venta con voucher). Cada `INSERT` mantiene **13 entradas de índice**: 5 únicos (idempotencia, `partner_transaction_id`, `payment_id`, orden abierta, reembolso) + 8 secundarios. Ese es el precio de cerrar la idempotencia en la DB y no en el código. Si el volumen lo exige, los candidatos a recorte son `voucher_transactions_store_created_idx` (cubierto en parte por `store_status_idx`), `voucher_transactions_terminal_idx` y `voucher_transactions_ref_hmac_idx` (solo si se posterga el anti doble escaneo). Ningún índice único es recortable: cada uno cierra una capa de idempotencia descrita en §1.6.

### 1.10 Migración propuesta (no ejecutar)

<a id="migracion"></a>

> **NO IMPLEMENTAR.** Esta sección es solo el orden de trabajo para cuando se habilite.

1. **Número de migración**: lo asigna Infra al implementar. El árbol ya tiene `050_cookie_consents` y `051_legal_archive`, y `052` existe en una rama de Infra sin mergear; el siguiente libre es **053** (ADR-003: un dueño por migración). No reservar número desde este documento.
2. **Orden** (las FK compuestas obligan a este orden): `voucher_partners` → `voucher_merchants` → `voucher_terminals` → `voucher_transactions` → `voucher_events` → `voucher_settlement_batches` → `voucher_settlement_lines`.
3. **En la misma migración**: `ENABLE` + `FORCE` RLS, policies descritas en §1.5, `REVOKE` de `anon`, `REVOKE UPDATE/DELETE` en `voucher_events`, triggers de `updated_at`, trigger de transición de estado, trigger que inserta evento, y `COMMENT ON TABLE/COLUMN` explicando el estado "futuro".
4. **Rollback**: un archivo en `supabase/rollbacks/` que borre en orden inverso. No hay datos productivos que migrar; si los hubiera, el rollback debe fallar antes que perder historial.
5. **Seed** de `voucher_partners`: 3 filas (`EDENRED`, `PLUXEE`, `JUNAEB`) con `is_active = false` hasta que exista contrato firmado. Nada de credenciales en el seed.
6. **Laboratorio**: validar contra Postgres real como se hizo en 043/050/051 (scripts `supabase/verify/`), incluyendo los casos negativos de §1.5.
7. **Borrado de tienda**: agregar el purgado explícito al RPC de `031_store_delete_and_demo.sql` (líneas → batches → eventos → transacciones → terminals → merchants) **antes** de habilitar la feature; si no, borrar una tienda con historial dará error de FK (comportamiento buscado, pero debe tener salida operativa).

### 1.11 Supuestos explícitos

| # | Supuesto | Si es falso |
|---|---|---|
| S1 | El tenant es la tienda (`stores.id`) y un usuario pertenece a una sola tienda. | Habría que rediseñar la RLS y `get_store_id()`: fuera de alcance. |
| S2 | Un partner puede atender a N tiendas y una tienda puede tener N partners. | El modelo ya lo soporta; no cambia. |
| S3 | El identificador de comercio del partner (MID/RUT/código) **no** es secreto; solo identifica. | Habría que cifrarlo en reposo (hoy no se propone). |
| S4 | Edenred autoriza y captura en un solo paso (`actions/payment`); Pluxee vía adquirente también devuelve resultado síncrono. | Si algún partner exige dos pasos, el ciclo `autorizada → consumida` ya está modelado. |
| S5 | El TTL de una autorización es de minutos y lo informa el partner o se configura por partner. | Si no hay TTL, `expires_at` queda null y el barrido se hace por antigüedad. |
| S6 | Los reportes de liquidación llegan como archivo/lote (portal, SFTP o correo), no por API push. | Si hubiera API, el importador cambia; las tablas no. |
| S7 | El POS genera `idempotency_key` antes de llamar y la reintenta igual. | Sin eso, la capa 1 no protege; es requisito de implementación del POS, no del modelo. |
| S8 | `payments` sigue siendo el ledger de medios de pago y no gana columnas. | Cambiar `payments` requiere dueño de migración propio y re-verificar 043. |
| S9 | Montos ≤ `MONTO_CLP_MAXIMO` (10 dígitos). | Un monto mayor rompe el contrato con el DTE; se rechaza en zod. |
| S10 | Los montos que además se escriben en caja deben caber en `int32` (`MONTO_CAJA_MAXIMO`, ADR-011). | Un voucher > $2.147.483.647 debe rechazarse al asentar en `cash_sessions`, no al guardar la transacción (`bigint`). |
| S11 | El voucher **no** es documento tributario en este modelo; el tratamiento fiscal vive en §2. | Si el SII exige lo contrario, cambia §2, no las tablas. |
| S12 | `stores.region` está poblado en toda tienda que habilite JUNAEB; si es null, el método no se ofrece (fail-closed, D11). | Sin región no se resuelve el operador: se cae a modo asistido/manual o se oculta el método en el POS. |

### 1.12 Preguntas abiertas

Solo quedan abiertas las que **no** son de tenancy ni de idempotencia: esas están cerradas en D1–D10 y §1.6.

| # | Pregunta | Dueño sugerido | Bloquea |
|---|---|---|---|
| Q1 | **Resuelto por §3 (C5)**: JUNAEB no es un partner con rail propio, es un programa operado por Pluxee en la RM y Edenred en regiones (terminal-assisted en la RM). Queda confirmar con el comercial la tabla región→operador exacta y si un convenio puede cambiarla. | negocio + partner | no: el modelo ya separa operador (`partner_id`) de programa (`program_code`, D11) |
| Q2 | ¿El MID de Edenred es por tienda o por terminal/caja? El modelo soporta ambos (MID en la afiliación, terminal aparte), pero hay que decidir cuál se llena. | negocio | no (el modelo ya cubre los dos casos) |
| Q3 | ¿Pluxee permite anulación y reembolso desde el POS o solo desde su app/portal? Define `supports_cancel`/`supports_refund` del catálogo. | negocio + partner | no |
| Q4 | ¿Qué formato y qué periodicidad tienen los reportes de liquidación (CSV/JSON, diario/semanal)? Define el importador, no las tablas. | negocio + partner | no |
| Q5 | ¿Se agregan valores nuevos a `payments.method` o se usa `'voucher'` para los tres partners? Este diseño asume `'voucher'` y el vínculo por `payment_id`. | dueño + infra (tabla existente) | no, pero debe decidirse antes de escribir el primer `payments` de voucher |
| Q6 | **Contradicción detectada**: `docs/arquitectura/PAYMENTS-ARCHITECTURE.md:1024,1049-1050,1067-1069` dice que con voucher el POS "salta SII" y que son "exentos de IVA"; la investigación (`pluxee-edenred-junaeb.md:38-45`) dice que el operador es emisor de la parte cubierta y que en pago mixto **sí** corresponde boleta por el monto no cubierto. Son incompatibles y afecta el modelo: `orders.document_kind` solo toma `'dte'` / `'voucher'` (`src/lib/hooks/useCustomerDisplaySync.ts:42`, `src/app/(pos)/pos/page.tsx:969`), así que no representa un pago mixto. | sii (`t_2a4f8af5`) | sí, para el flujo mixto (las tablas ya guardan el desglose `amount_voucher_clp` / `amount_other_clp`) |
| Q7 | ¿Un comerciante con N sucursales consolida vouchers/liquidaciones en una vista de merchant? Hoy se modela por tienda. | arquitecto | no |
| Q8 | Plazo de retención definitivo de `voucher_events` y de las líneas de liquidación. | sii + legal | no (se deja sin purga) |
| Q9 | Nombre y provisión de la clave HMAC para `voucher_ref_hmac`: ¿nueva `VOUCHER_REF_HASH_SECRET` o reutilizar `CONSENT_HASH_SECRET`? Preferible separar dominio. | infra | no para el diseño; sí para implementar |
| Q10 | ¿Se guarda `sii_document_id` (FK a `sii_documents`) en la transacción para cerrar la trazabilidad voucher↔DTE del monto no cubierto? Este diseño lo deja **fuera** a propósito porque depende de Q6. | sii | no |

### 1.13 Qué NO hace este diseño

- No crea tablas, policies, triggers ni migraciones.
- No modifica `public.merchants`, `public.terminals`, `public.payments`, `public.orders`, `public.cash_sessions` ni `public.sii_documents`.
- No define el tratamiento tributario (es §2), ni los flujos HTTP de cada partner (es §3), ni los casos de QA (`plan-qa-vouchers.md`).
- No integra SDKs, credenciales ni llamadas reales a Pluxee/Edenred/JUNAEB.

---

<a id="reglas-sii"></a>
## 2. Reglas SII

> **Alcance.** Esta sección define **cuándo corresponde emitir un documento tributario** cuando se
> cobra con voucher de beneficio (Pluxee, Edenred, JUNAEB/BAES) en el POS, **cómo se descompone el
> pago mixto**, el efecto en la ley de boleta electrónica, propinas y comprobantes de canje, y las
> obligaciones de archivo y casos borde.
>
> **No** define el modelo de datos, los flujos de API ni el plan de pruebas (ver secciones hermanas).
>
> **Marcas de confianza usadas en todo el documento:**
> - `[V]` **Verificado** contra fuente primaria del SII (resolución, ley o página oficial) citada en §2.14.
> - `[S]` **Fuente secundaria** (proveedor, prensa, estudio contable). Coherente con la primaria, pero no leída en el original.
> - `[P]` **Requiere confirmación profesional** (contador / asesor tributario). No cerrar el diseño sin resolverlo.
>
> ⚠️ **Ninguna regla de esta sección es asesoría tributaria.** Es documentación de ingeniería para que
> el módulo DTE se construya sobre una base correcta. La validación final es del contador del tenant.

---

### 2.1 Principio rector: el voucher **no** es un documento tributario

El voucher de beneficio (tarjeta, vale o cupón electrónico de Pluxee/Edenred, o la tarjeta BAES de
JUNAEB) es un **medio de pago / instrumento de canje**. No acredita la venta frente al SII y **no
reemplaza la boleta**.

En Chile solo hay **dos** mecanismos por los que un documento distinto de la boleta puede sustituirla:

1. **Comprobante de pago electrónico (voucher de tarjeta)** emitido por un **operador de medios de pago
   electrónicos inscrito en el SII** — art. 54 LIVS + Res. Ex. SII N° 176/2020. `[V]`
2. **Régimen de intermediación de colaciones** (art. 56 LIVS + Res. Ex. SII N° 6582/1997 y las
   resoluciones de autorización por operador) — que **no sustituye con un voucher**, sino que exime al
   restaurante de emitir boleta/guía y lo obliga a emitir **guía de despacho diaria + factura mensual**
   a la intermediaria. `[V]`

El voucher de Pluxee/Edenred **no cae en el mecanismo 1** y, cuando cae en el 2, **no es el documento
tributario**: es respaldo de la transacción. Las propias resoluciones que autorizan a ambos operadores
lo dicen con todas sus letras:

> «los comprobantes emitidos en forma física y/o digital, tanto la copia cliente (trabajador) como la
> copia establecimiento (restaurante) **no serán consideradas como vales en reemplazo de boletas, sino
> que sólo como un respaldo de las transacciones**»
> — Res. Ex. SII N° 149/2026, resolutivo 2° (que reemplaza el párrafo 1° del resolutivo Sexto de la
> Res. Ex. SII N° 143/2009, Edenred Chile S.A.). Texto equivalente en Res. Ex. SII N° 166/2010
> resolutivo Sexto (Pluxee / ex Sodexo). `[V]`

#### 2.1.1 Qué es y qué no es cada documento

| Documento | ¿Es documento tributario? | ¿Reemplaza la boleta? | Quién lo emite |
|---|---|---|---|
| Boleta electrónica 39 / 41 | **Sí** | — (es la boleta) | El comercio (YAHPOS) |
| Factura electrónica 33 | **Sí** | No aplica (es otro documento) | El comercio (YAHPOS) |
| Nota de crédito 61 | **Sí** | No (anula/corrige) | El comercio (YAHPOS) |
| Comprobante de pago electrónico de **operador inscrito** (Transbank, Getnet, MercadoPago, …) | **Sí**, vale como boleta | **Sí**, si el emisor declaró el modelo «no emito boleta con pago electrónico» | El operador de pagos |
| Voucher / comprobante **Pluxee o Edenred** | **No** | **No** | El operador de beneficio |
| Comprobante de canje / liquidación del partner | **No** (es respaldo y cobranza) | **No** | El operador de beneficio |
| Comprobante de transacción de la tarjeta **BAES / JUNAEB** | **No** | **No** | Edenred / Pluxee (según zona) |
| Voucher interno del POS de YAHPOS | **No** | **No** | YAHPOS |

#### 2.1.2 El dato que cierra la discusión: el registro de operadores del SII

El SII publica el listado de **Administradores u Operadores de Medios de Pagos Electrónicos vigentes**
(actualización **noviembre 2026**). En ese listado están Transbank, Getnet, MercadoPago, Flow, Sumup,
Kushki, Haulmer, Fpay, Compraqui, BCI Pagos, BancoEstado, Fintoc, Klap, Fullcarga, Nuvei, PayU,
Ebanx, Ventipay, entre otros — **39 operadores vigentes**. `[V]`

**Ni Pluxee Chile S.A. (RUT 96.556.930-8) ni Edenred Chile S.A. (RUT 96.781.350-8) aparecen en ese
registro.** `[V]`

Además, de los tres operadores **no vigentes** (Red Apoyo/SMU, **Redelcom**, Cora), uno es
especialmente relevante: el documento base propone integrar Pluxee «vía **Redelcom** / Mercado Pago»,
pero **Redelcom figura como no vigente** en el registro del SII (noviembre 2026). MercadoPago sí figura
vigente. `[V]`

Consecuencia directa: **el comprobante de Pluxee/Edenred no puede operar como «comprobante de pago
electrónico válido como boleta» del art. 54 LIVS**, porque ese régimen exige que el emisor sea un
operador inscrito que reporta las transacciones al SII (Res. 176/2020, letra D). `[V]`

> `[P]` **Excepción a confirmar:** cuando la tarjeta Pluxee se procesa físicamente en una terminal
> Transbank (modelo «POS Integrado» descrito en el doc base), la transacción la adquiere Transbank, que
> **sí** es operador inscrito. Si Transbank reporta esa venta al SII, podría sostenererse que el
> comprobante de la terminal vale como boleta. **No está resuelto** y depende del contrato
> Pluxee↔Transbank↔comercio y de si el terminal imprime la leyenda «Válido como Boleta» con los campos
> de la Res. 176/2020 letra E. **Debe confirmarlo el contador antes de diseñar cualquier flujo que
> omita la boleta.**

---

### 2.2 Los tres regímenes posibles y cuál aplica

No hay una sola regla: hay tres rutas legales distintas, y **cuál aplica depende del tipo de comercio
y de su afiliación**, no del gusto del desarrollador.

#### Ruta A — Intermediación de colaciones (art. 56 LIVS)

**Normativa:** Res. Ex. SII N° 6582/1997, modificada por Res. Ex. SII N° 3207/1998; Circular SII
N° 37/1998; y la resolución de autorización de cada operador. `[V]`

**Operadores autorizados vigentes (verificado por resolución):**

| Operador | RUT | Resolución de autorización | Modificaciones |
|---|---|---|---|
| Edenred Chile S.A. (ex Accor Services) | 96.781.350-8 | Res. Ex. N° 143/2009 | Res. 47/2011, Res. 133/2011, **Res. 149/2026** |
| Pluxee Chile S.A. (ex Sodexo Soluciones de Motivación, ex Sodexho Pass) | 96.556.930-8 | Res. Ex. N° 166/2010 | Res. 133/2011, Res. 80/2018 |
| FDD Innovación y Crecimiento S.A. (Amipass) | 76.032.107-9 | Res. Ex. N° 101/2011 | Res. 133/2011 |
| Conectados SpA | 76.832.409-3 | Res. Ex. N° 90/2025 | — |

**Qué permite:** exime a **restaurantes y establecimientos con giro restaurante y similares** afiliados
al sistema de la obligación de otorgar **boletas o guías de despacho** por la entrega de colaciones
consumidas por empleados de las empresas-clientes. `[V]`

**Qué obliga a cambio** (esto es lo que casi nadie implementa):

1. **Guía de despacho diaria** por la totalidad de los cupones recibidos, con cantidad, número y valor
   total (Res. 6582/1997 resolutivo 5°). En los sistemas electrónicos se reemplaza por el **«Reporte de
   transacciones restaurante»** (Res. 143/2009 resolutivo Cuarto 4; Res. 101/2011 resolutivo Cuarto 4). `[V]`
2. **Factura mensual** a la intermediaria o a la empresa cliente por las colaciones efectivamente
   consumidas en el período tributario (Res. 6582/1997 resolutivo 3°). `[V]`
3. **Boleta solo por la diferencia** cuando el consumo supera el máximo del cupón/vale
   (Res. 6582/1997 resolutivo 7°; Res. 143/2009 resolutivo Quinto 1). `[V]`
4. Boleta obligatoria si se canjea por **productos distintos a la colación**
   (Res. 6582/1997 resolutivo 12). `[V]`
5. Conservar los comprobantes del día para exhibirlos en fiscalización
   (Res. 143/2009 resolutivo Octavo 1). `[V]`

**Límite crítico:** la Ruta A es para **colación** = «la alimentación que se consume durante el descanso
otorgado en la jornada diaria de trabajo» (Res. 6582/1997 resolutivo 2°). `[V]`

> `[P]` **No cubre supermercados, minimarkets ni retail.** La BAES se usa en supermercados (ver §2.7.3),
> pero un supermercado no es «giro restaurante y similares». La aplicación de la Ruta A a un
> supermercado **no está respaldada** por las resoluciones citadas. Requiere confirmación profesional.

#### Ruta B — Medio de pago electrónico (art. 54 LIVS + Res. 176/2020)

**Qué permite:** si el pago se hace con tarjeta de crédito, débito **u otro medio de pago electrónico
administrado por un operador inscrito**, el comprobante tiene el valor de boleta (Res. 176/2020
resolutivo 1°). `[V]`

**Requisitos acumulativos:**

1. El emisor declaró ante el SII el modelo de emisión **«No emito Boleta de Ventas y Servicios cuando
   recibo un pago electrónico»** (o no declaró modelo). Si declaró «Siempre emito boleta», el voucher
   **no** llega al Registro de Ventas y está obligado a emitir boleta igual. `[V]`
2. El medio de pago lo administra un **operador inscrito** en el registro del SII (Res. 176/2020
   letra D). `[V]`
3. El comprobante cumple los campos de la Res. 176/2020 letra E (RUT, razón social, domicilio, «Monto
   Compra» vs «Otros Montos», IVA separado, Total, número de terminal/operación/autorización, fecha con
   hora, leyenda **«Válido como Boleta»**). `[V]`

**Por qué la Ruta B no aplica hoy a Pluxee/Edenred:** falla el requisito 2 (§2.1.2). `[V]`

#### Ruta C — Regla general (el *default* correcto)

El comercio emite **boleta electrónica por el monto total de la venta, con independencia del medio de
pago**. El voucher es solo el medio de pago. `[V]`

Fundamento:

- «Siempre debes emitir un documento tributario por cada venta que realices, **independiente del medio
  de pago utilizado**» (SII, Operación IVA). `[V]`
- «si la venta de las mercaderías o la prestación de servicios que el correspondiente establecimiento
  afiliado a dicho sistema efectúe al portador del vale o ticket respectivo verifica un hecho gravado
  con Impuesto al Valor Agregado, deberá emitirse por el contribuyente vendedor del bien respectivo,
  **por el total de dicha operación**, documentos tributarios conforme a las reglas generales»
  (SII, Jurisprudencia Administrativa, Ley de Impuesto a las Ventas, 2018, oficio ja79). `[V]`

#### 2.2.1 Matriz de selección de régimen

| Tipo de comercio | ¿Ruta A disponible? | Régimen por defecto | Documento |
|---|---|---|---|
| Restaurante / café / casino afiliado a Edenred o Pluxee | **Sí**, si está afiliado y opera colación | **A** (con factura mensual) | Boleta solo por la diferencia sobre el máximo del cupón |
| Restaurante / café **no** afiliado al sistema autorizado | No | **C** | Boleta por el total |
| Supermercado / minimarket / almacén (BAES) | `[P]` discutible — no es «giro restaurante» | **C** | Boleta por el total |
| Retail, farmacia, cualquier otro giro | No | **C** | Boleta por el total |
| Comercio que declaró «no emito boleta con pago electrónico» **y** cobra por operador inscrito | Ruta B aplica al medio de pago, no al voucher | **B** para ese medio, **C** para el voucher | Ver §2.4 |
| Venta a empresa que exige factura | No | **C** (factura 33) | Factura 33 por el total |

> **Decisión de diseño propuesta (fail-closed):** YAHPOS implementa **Ruta C como default absoluto**.
> La Ruta A se habilita **solo** por configuración explícita del tenant, con evidencia de la resolución
> de afiliación al operador y con la obligación de factura mensual asumida. La Ruta B **no se
> implementa** hasta que el contador confirme la situación de Pluxee/Edenred frente al registro de
> operadores. `[P]`

---

### 2.3 Cuándo boleta, cuándo boleta exenta, cuándo factura

| Documento | Código | Cuándo | Notas |
|---|---|---|---|
| Boleta electrónica de ventas y servicios | **39** | Venta afecta a IVA a consumidor final | Es el caso normal del POS |
| Boleta electrónica no afecta o exenta | **41** | Venta exenta o no afecta (ej. ciertos alimentos, servicios exentos) | No lleva IVA; `MntExe` = total |
| Factura electrónica | **33** | El comprador es empresa/contribuyente de IVA y exige factura | Requiere RUT, razón social, giro, dirección del receptor |
| Nota de crédito electrónica | **61** | Anular o corregir un DTE ya emitido | Referencia obligatoria: `TpoDocRef`, `FolioRef`, `FchRef`, `CodRef` |

Reglas duras:

1. **El voucher nunca convierte una boleta en factura ni al revés.** El tipo de documento lo decide el
   receptor y la naturaleza de la operación, no el medio de pago. `[V]`
2. **Nunca emitir boleta y factura por la misma venta.** Si se duplica, hay que anular con nota de
   crédito electrónica (Res. 176/2020 letra B). `[V]`
3. **Si el cliente pide factura, se emite factura 33 por el total**, y el voucher queda como medio de
   pago. La factura **no** puede ser sustituida por un voucher en ningún caso: el art. 54 LIVS y la
   Res. 176/2020 solo hablan de boletas. `[V]`
4. En el POS de YAHPOS el tipo se decide hoy en `VentaPos.tipo?: 39 | 41`
   (`src/lib/sii/payload-pos.ts:26`) y el motor soporta 33/39/41/52/56/61
   (`src/lib/sii/types.ts:23`). **No se modifica en esta tarea.**

---

### 2.4 Pago mixto: cómo se descompone en el DTE y en los totales

Este es el punto donde una implementación ingenua rompe la aritmética del SII.

#### 2.4.1 La regla oficial del pago mixto

> «En aquellos casos en que se pague **parte del precio** de la venta o servicio a través de un medio
> electrónico y el saldo en dinero efectivo o utilizando un medio de pago distinto […] **el
> contribuyente deberá emitir la boleta de ventas y servicios correspondiente por la parte del saldo del
> precio que se haya solucionado por los modos indicados**.»
> — Res. Ex. SII N° 176/2020, resolutivo 2°, inciso 2°. `[V]`

Es decir: en Ruta B, con pago mixto **electrónico + efectivo**, la boleta va **solo por la parte no
electrónica**. En Ruta A, la boleta va **solo por la diferencia sobre el máximo del cupón**. En Ruta C,
la boleta va **por el total**.

#### 2.4.2 Las tres reglas, con el mismo ejemplo

Venta de **$40.000** en un restaurante: **$30.000 con voucher Pluxee** + **$10.000 con débito**.

| Régimen | Documento | `MntTotal` del DTE | Neto (÷1,19) | IVA | `MedioPago` |
|---|---|---|---|---|---|
| **C** (default) | Boleta 39 | **$40.000** | $33.613 | $6.387 | `2` (pago electrónico) |
| **B** (si aplicara) | Boleta 39 | **$10.000** (solo la parte no electrónica) | $8.403 | $1.597 | `2` |
| **A** (cupón con máximo $8.000) | Boleta 39 | **$32.000** (consumo $40.000 − cupón $8.000) | $26.891 | $5.109 | `5` (otro) `[P]` |

> `[P]` El código de `MedioPago` para un pago mixto con voucher **no está resuelto por la normativa**.
> `MedioPago` es **un solo dígito** (1 Efectivo, 2 Pago electrónico, 3 Transferencia, 4 Cheque, 5 Otro),
> así que no puede expresar «parte voucher + parte débito». Opciones: `5` (Otro) como cajón de sastre, o
> el código del medio dominante. **Requiere confirmación profesional.**

#### 2.4.3 El error que hay que evitar

`payloadDesdeVentaPos()` (`src/lib/sii/payload-pos.ts:62-126`) construye el DTE así:

1. Toma `items` y calcula `sumaBruta` (líneas 72-73).
2. Aplica `factor = venta.totalBruto / sumaBruta` para prorratear el descuento (línea 84).
3. Reparte el residuo de redondeo en la línea mayor (líneas 86-95).
4. Emite `Detalles` cuya suma es **exactamente `totalBruto`** (líneas 97-106).
5. `engine.calculateTaxes()` recalcula `MntTotal` como suma de `Detalles` (`src/lib/sii/engine.ts:189`).

**Consecuencia:** si mañana se quiere emitir una boleta por **$10.000** (Ruta B) pero se le pasa la venta
con `totalBruto = $10.000` e `items` que suman $40.000, el prorrateo **reescala las líneas a $10.000**,
cambiando el precio unitario real de cada producto. El documento cuadra aritméticamente pero **declara
productos a un precio que no es el cobrado** — es una boleta materialmente falsa.

**Regla de implementación (para cuando se implemente, no ahora):**

- La porción cubierta por voucher debe **excluirse de la base antes de construir las líneas**, no
  aplicarse como factor de prorrateo sobre el total.
- Alternativa defendible: modelar la porción voucher como una **línea exenta** (`IndExe: 1`) con glosa
  «Cubierto por voucher», lo que mantiene la suma de líneas = total y deja el IVA solo sobre lo afecto.
  `[P]` — requiere validación contable, porque en Ruta A el monto cubierto no es una venta del comercio.
- El desglose de medios de pago (voucher / efectivo / débito) **no vive en el DTE**: vive en el registro
  interno de la transacción. El DTE solo lleva la base imponible y, sobre 135 UF, un `MedioPago` único.

#### 2.4.4 Lo que el motor DTE **no** tiene hoy (verificado, solo lectura)

| Archivo | Línea | Qué falta |
|---|---|---|
| `src/lib/sii/types.ts` | 22-54 | `DteHeader` **no tiene `MedioPago`**, ni `CorreoRecep`, ni `TelefonoRecep` |
| `src/lib/sii/types.ts` | 65-68 | `DtePayload` solo tiene `Encabezado` + `Detalles`; no hay bloque de pagos |
| `src/lib/sii/payload-pos.ts` | 25-35 | `VentaPos` no tiene concepto de medio de pago ni de monto cubierto |
| `src/lib/sii/payload-pos.ts` | 117 | `IndServicio: 3` hardcodeado (para restaurante probablemente corresponda `1` = Servicios) `[P]` |
| `src/lib/sii/engine.ts` | 166-208 | Los totales se derivan de `Detalles`; no hay noción de monto no gravado por voucher |

**Nada de esto se modifica en esta tarea.** Se documenta para que la implementación futura no parta de
un supuesto equivocado.

---

### 2.5 Ley de boleta electrónica: obligación de entrega

#### 2.5.1 Corrección importante al documento base

La investigación original (`pluxee-edenred-junaeb.md`, versión 2026-12-01, hoy reemplazada por el
documento de entrada) citaba la **Resolución SII N° 12 (2025)** como vigente. **Estaba derogada.** `[V]`

- La Res. Ex. SII N° 12, de **17-01-2025**, fue **dejada sin efecto** por la **Res. Ex. SII N° 53, de
  **29-04-2025**, a contar del **1 de mayo de 2025** (resolutivo 9°). `[V]`
- La norma vigente es la **Res. Ex. SII N° 53/2025**, que instruye sobre la obligación de entregar la
  representación impresa o virtual de la boleta electrónica y/o del comprobante de pago electrónico. `[V]`

#### 2.5.2 Qué obliga la Res. 53/2025

1. **Entregar** al consumidor final la representación **impresa o virtual** de la boleta electrónica y/o
   del comprobante de pago electrónico en ventas presenciales (resolutivo 1°). `[V]`
2. Según el medio de pago (resolutivo 2°):
   - **Efectivo o transferencia** → entregar la boleta electrónica. `[V]`
   - **Tarjeta de débito, crédito, prepago u otros medios electrónicos** → entregar la boleta **o** el
     comprobante de pago, según el modelo de emisión declarado. `[V]`
3. Se entiende por representación virtual el correo, SMS, mensajería, fotografía, NFC, código QR u otro
   medio equivalente; el contribuyente debe poder **visualizar** el documento en terreno (resolutivo 2°). `[V]`
4. **Vigencia:** 1 de mayo de 2025 para quienes tenían dispositivos de impresión; **1 de marzo de 2026**
   para los demás (resolutivo 7°). Prórroga máxima hasta 31-12-2025. `[V]`
5. **Sanciones:** no entregar → art. 97 N° 10 del Código Tributario; otros incumplimientos → art. 109;
   el consumidor que no exige ni acepta el documento → art. 97 N° 19 (resolutivo 6°). `[V]`

#### 2.5.3 Impacto en el flujo de vouchers

- En **Ruta C** no cambia nada: se emite y se entrega la boleta.
- En **Ruta A** el restaurante **no emite boleta** por la colación, pero **igual debe poder acreditar la
  transacción**: el comprobante del operador (que no es documento tributario) más el reporte de
  transacciones. La Res. 53/2025 no obliga a entregar una boleta que no existe, pero el POS **debe**
  poder mostrar/imprimir el comprobante de la transacción. `[P]` — confirmar con el contador si el
  comprobante del operador satisface el resolutivo 1° en Ruta A.
- `[S]` La Res. Ex. SII N° 207, de 30-12-2025, habría dejado opcional la impresión del timbre
  electrónico desde el 1 de enero de 2026 (el timbre sigue obligatorio en el XML). **No verificado en
  fuente primaria.**

---

### 2.6 Propinas

#### 2.6.1 Régimen

- **Ley N° 20.918 (2016)** introdujo el art. 34 bis del Código del Trabajo: en establecimientos con
  garzones se debe **sugerir** una propina de al menos **10%**, consignada en un documento escrito
  **distinto de la boleta** (Dirección del Trabajo, Ord. 935/12). `[S]`
- La propina **no es venta del restaurante**: es una donación del cliente a los trabajadores. Por lo
  tanto **no paga IVA**, **no entra en la base del PPM** y **no genera crédito fiscal proporcional**
  (SII, Oficios N° 3599/2022, N° 2723/2022 y N° 110/2024). `[S]`

#### 2.6.2 Cómo se representa

| Soporte | Tratamiento de la propina |
|---|---|
| **Comprobante de pago electrónico (voucher de tarjeta)** | Va en el campo **«Otros Montos»**, separada del «Monto Compra»/«Monto» afecto o exento. El «Total» = Monto + Otros Montos (Res. 176/2020 letra E, letras d y f). `[V]` |
| **Boleta electrónica 39/41** | **No forma parte del `MntTotal`** ni de `Detalles`: no es una venta. Se muestra solo en la representación impresa/virtual. `[S]` |
| **Factura 33** | Puede ir como «monto no facturable» si el sistema lo soporta (Oficio N° 110/2024). `[S]` |

#### 2.6.3 Impacto en el POS de YAHPOS

`payloadDesdeVentaPos()` toma `totalBruto` y lo convierte íntegramente en base imponible. **Si la propina
se suma a `totalBruto`, YAHPOS le cobra IVA a la propina**, lo que está mal y además infla el débito
fiscal del tenant.

**Regla de diseño:** la propina debe viajar **fuera** de `totalBruto` y **fuera** de `MntTotal`. Es un
campo separado del ticket, no una línea del DTE. `[V]`

> `[P]` **¿Se puede pagar la propina con voucher de beneficio?** Los vales de alimentación están
> restringidos a alimentos (Res. 6582/1997 resolutivo 12: «no canjeables por otro producto diferente a
> la alimentación»). La propina no es alimentación. Todo indica que **no**, pero depende del contrato
> de cada operador. Confirmar antes de habilitarlo en el POS.

---

### 2.7 Comprobantes de canje y liquidaciones del partner

#### 2.7.1 Naturaleza

El comprobante que emite el operador (Pluxee/Edenred) al comercio **no es documento tributario** y
**no reemplaza la boleta** (§2.1). Su función es:

1. **Respaldo de la transacción** para el trabajador y para el establecimiento
   (Res. 143/2009 resolutivo Sexto; Res. 166/2010 resolutivo Sexto). `[V]`
2. **Base de la factura mensual** que la intermediaria emite al comercio o a la empresa cliente por las
   colaciones consumidas (Res. 6582/1997 resolutivo 3°). `[V]`
3. **Base de la comisión** que cobra el operador, la que **sí está afecta a IVA** y debe separarse
   claramente en la factura (Res. 6582/1997 resolutivo 4°; Res. 143/2009 resolutivo Cuarto 2). `[V]`

#### 2.7.2 Obligaciones del comercio frente al partner

| Obligación | Fuente | Plazo |
|---|---|---|
| Llevar «Reporte de transacciones restaurante» (fecha, código de transacción, número de tarjeta, valor) | Res. 143/2009 resolutivo Cuarto 4; Res. 101/2011 resolutivo Cuarto 4 | Continuo |
| Exhibir los comprobantes del día en fiscalización | Res. 143/2009 resolutivo Octavo 1 | Inmediato, a requerimiento verbal |
| Entregar el reporte de transacciones en formato electrónico | Res. 143/2009 resolutivo Octavo 2; Res. 101/2011 resolutivo Octavo 2 | 3 días hábiles desde el requerimiento |
| Emitir factura mensual por las colaciones consumidas | Res. 6582/1997 resolutivo 3° | Mensual, por período tributario |
| Emitir nota de crédito por cupones no consumidos si facturó anticipadamente | Res. 6582/1997 resolutivo 13 | Al cierre del período |

> **Nota de seguridad:** el «Reporte de transacciones restaurante» incluye **número de tarjeta**. En el
> diseño de YAHPOS **no se debe almacenar el PAN completo**: solo los últimos 4 dígitos o el
> identificador de transacción del operador. Esto es requisito de diseño, no una obligación del SII.

#### 2.7.3 JUNAEB / BAES

- La **BAES** (Beca de Alimentación para la Educación Superior) se entrega como tarjeta electrónica de
  canje y, para el período **2025-2026**, se opera a través de **Edenred en el norte y sur del país** y
  **Pluxee en la Región Metropolitana**. `[V]` (fuente: portal oficial del programa)
- Es decir: **BAES no es un riel distinto**, corre sobre la misma infraestructura de Edenred y Pluxee.
- **Oficio SII N° 2753 de 2019**: los **feriantes** acogidos al régimen simplificado del Párrafo 7°,
  Título II, del DL 825 están **liberados de emitir boletas** por sus ventas al público **cualquiera sea
  el medio de pago**, incluida la tarjeta JUNAEB; y la plataforma **no** debe emitir factura de compra
  por esas ventas. La comisión que cobra la plataforma al feriante se documenta con **factura no afecta**
  cuando corresponde a administración de becas (art. 20 N° 5 LIR) y no a intermediación de colaciones. `[V]`
- Para un comercio **no** feriante (supermercado, cadena de comida), la BAES es un instrumento de canje
  y **no** libera de la boleta.

> `[P]` **Caso abierto:** la BAES se usa en **supermercados**, que no son «giro restaurante y similares».
> La Ruta A no los cubre con claridad, y la Ruta B exige operador inscrito. Por defecto, **Ruta C**
> (boleta por el total). Confirmar con el contador antes de habilitar BAES en supermercados.

---

### 2.8 Obligaciones de registro y archivo (plazos de conservación)

#### 2.8.1 Plazos

| Norma | Plazo | Alcance |
|---|---|---|
| **DL 825, art. 58** | **6 años** | «Los duplicados de las facturas y los originales de las boletas […] deberán ser conservados por los respectivos contribuyentes durante seis años.» `[V]` |
| **Código Tributario, art. 17 inciso 2°** | Mientras esté pendiente el plazo de revisión | Libros de contabilidad y documentación correspondiente `[V]` |
| **Código Tributario, art. 200** | 3 años general / **6 años** para impuestos sujetos a declaración no presentada o maliciosamente falsa | Prescripción de la facultad de liquidar `[V]` |
| **Criterio SII** (Oficio N° 231/1986, reiterado) | **6 años mínimo**, y **más** si la documentación sirve de base para períodos cuya revisión no está prescrita (arrastre de pérdidas, remanentes de crédito fiscal, utilidades no retiradas, amortizaciones) | Regla práctica `[V]` |

**Regla operativa para YAHPOS:** conservar **mínimo 6 años**, y **no purgar** si el tenant tiene
arrastre de pérdidas o remanente de crédito fiscal vigente. `[V]`

#### 2.8.2 Qué debe conservar el sistema

| Artefacto | Plazo | Nota |
|---|---|---|
| XML del DTE firmado (39/41/33/61) | 6 años | Incluye el TED |
| Acuse de recibo / resultado de envío al SII | 6 años | Prueba de la emisión |
| RCOF (Reporte de Consumo de Folios) | 6 años | Ya implementado en `src/lib/sii/rcof.ts` |
| Registro de la transacción de voucher (código de operador, autorización, monto, fecha, tarjeta enmascarada) | 6 años | **No** guardar PAN completo |
| Reporte de transacciones del partner y factura mensual recibida | 6 años | Necesario para conciliar la Ruta A |
| Representación impresa/virtual entregada al cliente | 6 años | Res. 53/2025 |

> `[S]` La Res. Ex. SII N° 45 de 2003 establece las normas y procedimientos de operación de los
> documentos tributarios electrónicos y es citada expresamente por la Res. 53/2025. **No leída en
> primaria en esta investigación**; verificar el articulado exacto sobre conservación del XML antes de
> implementar la política de retención.

---

### 2.9 Casos borde

#### 2.9.1 Venta simple, 100 % voucher

| Régimen | Regla | Documento | Referencia |
|---|---|---|---|
| **C** (default) | Boleta por el **total** de la venta. El voucher es solo medio de pago. | Boleta 39/41, `MntTotal` = total | Jurisprudencia SII 2018 (ja79); SII Operación IVA `[V]` |
| **A** (restaurante afiliado, colación) | **No** se emite boleta por la colación. Se emite guía de despacho diaria / reporte de transacciones + factura mensual a la intermediaria. | Guía de despacho + factura 33 | Res. 6582/1997 resolutivos 3° y 5°; Res. 143/2009 resolutivo Cuarto 1 `[V]` |
| **B** | No aplica a Pluxee/Edenred (no son operadores inscritos). | — | §2.1.2 `[V]` |

#### 2.9.2 Pago mixto (voucher + efectivo/débito)

| Régimen | Monto de la boleta | Referencia |
|---|---|---|
| **C** | **Total** de la venta | Jurisprudencia ja79 `[V]` |
| **B** | **Solo la parte no electrónica** (efectivo/débito) | Res. 176/2020 resolutivo 2° inciso 2° `[V]` |
| **A** | **Solo la diferencia** sobre el máximo del cupón | Res. 6582/1997 resolutivo 7°; Res. 143/2009 resolutivo Quinto 1 `[V]` |

`[P]` El `MedioPago` del DTE no puede expresar un pago mixto (un solo dígito). Ver §2.4.2.

#### 2.9.3 Anulación del voucher **después** de emitida la boleta

| Escenario | Regla | Referencia |
|---|---|---|
| Se emitió boleta por el total (Ruta C) y el operador anula el voucher, pero la venta se mantiene cobrada por otro medio | **No se toca el DTE.** El voucher anulado es un evento de conciliación, no tributario. | Criterio general `[P]` |
| Se emitió boleta por el total y la venta se deja sin efecto | **Nota de crédito electrónica 61**, `CodRef = 1` (anula documento), referenciando `TpoDocRef = 39`, `FolioRef` y `FchRef` | SII FAQ 001.380.5352; Res. 74/2020 `[V]` |
| Se emitió boleta por el total y solo se devuelve parte | **NC 61** con `CodRef = 3` (corrige montos) por la diferencia | Esquema DTE `[V]` |
| Ruta B: el voucher hacía de boleta y se anula | Anular por el terminal; si no es posible, **NC 61** identificando el comprobante | Res. 176/2020 letra B `[V]` |
| Ruta A: se facturó anticipadamente y hay cupones no consumidos | **NC 61** a la factura mensual por los cupones no consumidos | Res. 6582/1997 resolutivo 13 `[V]` |
| El voucher se anula **después** de declarado el F29 del período | El débito ya se declaró: corresponde **rectificar el F29** del período | SII FAQ; práctica contable `[P]` |

**Plazo para rebajar el débito fiscal:** **6 meses** contados desde la entrega del bien (art. 21 N° 2 en
relación con el art. 70 LIVS; Ley N° 21.398 amplió de 3 a 6 meses — Circular SII N° 19/2022). Pasado el
plazo, **no** se rebaja el débito directo; el contribuyente debe solicitar devolución por petición
administrativa. `[V]`

#### 2.9.4 Devolución

| Tipo | Documento | `CodRef` | Plazo |
|---|---|---|---|
| Devolución total / resciliación | NC 61 | `1` | 6 meses desde la entrega para rebajar débito `[V]` |
| Devolución parcial de ítems | NC 61 | `3` | 6 meses `[V]` |
| Devolución de dinero al cliente cuando pagó con voucher | NC 61 por el monto devuelto **+** gestión de reversa con el partner | `1` o `3` | `[P]` — el partner devuelve al comercio, no al cliente; la devolución al cliente se rige por la Ley 19.496 |

> `[P]` **Punto abierto crítico:** si el cliente pagó con voucher y se le devuelve el dinero en efectivo,
> el comercio queda con un descuadre frente al partner (el partner le sigue cobrando/abonando el
> voucher). El diseño debe definir si la devolución se hace **al voucher** (reverso con el partner) o
> **en efectivo** (asunción del costo). Requiere definición de negocio + validación contable.

#### 2.9.5 Voucher parcialmente usado

| Escenario | Regla | Referencia |
|---|---|---|
| Ruta A, cupón con máximo diario y consumo menor | El cupón se consume por el valor consumido; si hay un mínimo, la transacción «se recargará por el valor mínimo» | Res. 143/2009 resolutivo Quinto 1 `[V]` |
| Ruta A, facturación anticipada con cupones no consumidos | NC 61 por los no consumidos | Res. 6582/1997 resolutivo 13 `[V]` |
| Ruta C, el cliente usa parte del saldo | La boleta va por lo **efectivamente vendido**. El saldo no usado no es venta y no genera DTE. | Criterio general `[V]` |
| Ruta B, parte del precio con voucher y parte con efectivo | Boleta **solo por la parte no electrónica** | Res. 176/2020 resolutivo 2° `[V]` |

> `[P]` El recargo por mínimo en Ruta A **puede** generar una diferencia afecta. Confirmar con el
> contador si ese recargo debe reflejarse en la factura mensual.

#### 2.9.6 Venta superior a 135 UF

- **Ley N° 21.713** incorporó el **art. 92 ter** del Código Tributario: las operaciones que superen el
  límite (entre 50 y 135 UF; **135 UF durante 2025 y 2026**) deben estar respaldadas por un documento que
  registre la identidad del pagador, o por una factura; si no, deben pagarse por medios electrónicos que
  permitan individualizar al pagador. `[V]`
- **Res. Ex. SII N° 44, de 07-04-2025**: para ventas sobre 135 UF a personas que no son contribuyentes de
  IVA, hay que emitir **boleta electrónica** registrando **nombre, apellidos, RUT y forma de pago** del
  pagador. Y los contribuyentes que solo operan con comprobante de pago electrónico **deben inscribirse
  en un sistema de emisión de boleta electrónica** para cumplir. `[V]`
- En la boleta 39/41 el campo **`<MedioPago>`** es **obligatorio cuando el monto total supera 135 UF**, y
  es obligatorio imprimirlo cuando el valor es `1` (Efectivo). Se agregan además `<CorreoRecep>` y
  `<TelefonoRecep>`. `[V]` (Formato Boletas Electrónicas v4.2, 2025-09-08)
- `[S]` Equivalente aproximado: **$5.363.275** para 2026 (135 × UF al 31-12-2025). Cifra de proveedor,
  recalcular con la UF del día.

**Impacto:** por sobre 135 UF **no hay atajo**: la boleta electrónica es obligatoria y el voucher no
sirve como sustituto. Para el caso de uso de vouchers de alimentación (tickets de bajo monto) el umbral
casi nunca se alcanza, pero el motor debe implementar `MedioPago` igual, porque un mismo tenant puede
tener ventas grandes.

#### 2.9.7 Voucher rechazado o timeout del partner

- **No se emite DTE** si la venta no se completó. El DTE se emite cuando hay venta.
- Si el cobro se autorizó pero la boleta falló, el estado queda inconsistente: el partner cobró y no hay
  DTE. **Fail-closed:** no reintentar a ciegas; conciliar y emitir con la fecha real de la operación.
- Si se emitió DTE y luego se descubre que el voucher fue rechazado → **NC 61** (`CodRef = 1`).
- `[P]` Definir con el contador el tratamiento de un DTE emitido con fecha distinta a la de la
  transacción del partner.

#### 2.9.8 Doble canje del mismo voucher

- Es un problema de **idempotencia** (ver sección «Modelo de datos», `t_c1247fc4`).
- Desde lo tributario: **nunca puede existir más de un DTE por una misma venta**. Si se emiten dos, se
  anula uno con NC 61 (Res. 176/2020 letra B). `[V]`

---

### 2.10 Matriz de decisión consolidada

| # | Caso | Régimen | Documento a emitir | Monto en el DTE | Referencia / estado |
|---|---|---|---|---|---|
| 1 | Venta simple, pago 100 % voucher, restaurante afiliado | A | Guía de despacho diaria + factura mensual 33; **sin boleta** | — (factura mensual) | Res. 6582/1997; Res. 143/2009 `[V]` |
| 2 | Venta simple, pago 100 % voucher, comercio no afiliado | C | Boleta 39/41 | **Total** | Jurisprudencia ja79 `[V]` |
| 3 | Pago mixto voucher + efectivo, restaurante afiliado | A | Boleta por la diferencia sobre el máximo del cupón | Diferencia | Res. 6582/1997 resolutivo 7° `[V]` |
| 4 | Pago mixto voucher + débito, comercio no afiliado | C | Boleta 39 | **Total** | Jurisprudencia ja79 `[V]` |
| 5 | Pago mixto con medio electrónico de operador inscrito | B | Boleta solo por la parte no electrónica | Parte no electrónica | Res. 176/2020 resolutivo 2° `[V]` |
| 6 | Cliente empresa exige factura | C | Factura 33 | **Total** | Art. 54 LIVS `[V]` |
| 7 | Anulación de voucher con boleta ya emitida y venta vigente | C | Ninguno (evento de conciliación) | — | `[P]` |
| 8 | Anulación de la venta | C | NC 61, `CodRef 1` | Monto anulado | SII FAQ 001.380.5352 `[V]` |
| 9 | Devolución parcial | C | NC 61, `CodRef 3` | Monto devuelto | Esquema DTE `[V]` |
| 10 | Devolución > 6 meses | C | NC 61 (no rebaja débito directo) | Monto devuelto | Art. 21 N°2 / art. 70 LIVS `[V]` |
| 11 | Voucher parcialmente usado, facturación anticipada | A | NC 61 por no consumidos | No consumido | Res. 6582/1997 resolutivo 13 `[V]` |
| 12 | Venta > 135 UF | C | Boleta 39 con `MedioPago` + identidad del pagador | **Total** | Ley 21.713; Res. 44/2025 `[V]` |
| 13 | Propina | C | **Fuera** del DTE; solo en el ticket | No aplica | Res. 176/2020 letra E; Oficios SII `[V]`/`[S]` |
| 14 | Voucher rechazado / timeout | — | **No** se emite DTE | — | Fail-closed `[V]` |
| 15 | BAES en supermercado | `[P]` | Por defecto **C**: boleta por el total | **Total** | `[P]` |

---

### 2.11 Correcciones al documento base

La versión 2026-12-01 de `pluxee-edenred-junaeb.md` (§«Reglas fiscales») quedó **superada** por esta
sección y ya no existe en el documento de entrada. Se conserva el registro de los errores detectados:

| Línea | Texto original | Corrección |
|---|---|---|
| 45 | «Resolución SII N°12 (2025): desde 2026-03-01 es obligatorio…» | La Res. 12/2025 fue **derogada** por la **Res. 53/2025** desde el 1-05-2025. La vigente es la Res. 53/2025 (§2.5). `[V]` |
| 39 | «No emitir boleta SII por el monto cubierto por Pluxee/Edenred: evita doble IVA» | **Solo** es correcto en Ruta A (restaurante afiliado, colación) y **no** porque «evite doble IVA», sino porque el art. 56 LIVS exime de la boleta a cambio de guía de despacho + factura mensual. Para cualquier otro giro la regla es **boleta por el total** (§2.2). `[V]` |
| 42 | «Boleta SII solo por el monto no cubierto» | Correcto **solo** en Ruta A (diferencia sobre el máximo del cupón) y en Ruta B (parte no electrónica). En Ruta C es **por el total** (§2.4). `[V]` |
| 44 | «Guardar voucher interno con código de transacción del operador» | Correcto, pero insuficiente: además hay que conservar guía de despacho/reporte de transacciones y factura mensual por **6 años** (§2.8). `[V]` |

---

### 2.12 Preguntas abiertas (requieren confirmación profesional)

| # | Pregunta | Impacto | Dueño sugerido |
|---|---|---|---|
| P-1 | ¿El comprobante de una tarjeta Pluxee procesada por **Transbank** vale como boleta (operador inscrito), o sigue siendo solo respaldo? | Define si la Ruta B es viable | Contador + Pluxee + Transbank |
| P-2 | ¿La Ruta A (colación) cubre **supermercados** que aceptan BAES, o solo «giro restaurante y similares»? | Define el régimen de todo un vertical | Contador |
| P-3 | ¿Qué código `MedioPago` se usa en un pago mixto voucher + débito? | Bloquea la implementación de `MedioPago` | Contador |
| P-4 | ¿La propina se puede pagar con voucher de alimentación? | Define el flujo de propina en el POS | Contador + operadores |
| P-5 | Si el voucher se anula después de declarado el F29, ¿rectificatoria o NC en el período siguiente? | Define el flujo de anulación | Contador |
| P-6 | ¿El recargo por mínimo del cupón (Res. 143/2009 resolutivo Quinto 1) genera diferencia afecta? | Afecta la factura mensual | Contador |
| P-7 | En una devolución con pago por voucher, ¿se reversa al voucher o se devuelve en efectivo? | Define el flujo de devolución y el descuadre con el partner | Negocio + contador |
| P-8 | ¿El comprobante del operador satisface la Res. 53/2025 en Ruta A, donde no hay boleta? | Define el requisito de impresión del POS | Contador |

**Ninguna de estas preguntas se puede responder por inferencia.** Mientras estén abiertas, el diseño
opera en **Ruta C (fail-closed)**, que es siempre defendible: emitir la boleta por el total nunca deja al
tenant sin documento tributario.

---

### 2.13 Fuentes

Todas consultadas el **2026-12-01**.

**Normativa legal**

| Norma | Uso en este documento |
|---|---|
| DL N° 825 de 1974 (LIVS), arts. 21, 54, 56, 58, 70 | Base del IVA, boleta electrónica, exención de boleta en colaciones, conservación 6 años, plazo de devolución |
| DL N° 830 de 1974 (Código Tributario), arts. 17, 92 ter, 97, 109, 200 | Conservación, umbral 135 UF, sanciones, prescripción |
| Ley N° 20.918 de 2016 | Propinas (art. 34 bis del Código del Trabajo) |
| Ley N° 21.210 de 2020 | Boleta electrónica obligatoria |
| Ley N° 21.398 de 2021 | Amplía de 3 a 6 meses el plazo del art. 21 N° 2 LIVS |
| Ley N° 21.713 de 2024 | Art. 92 ter CT: identificación del pagador sobre 135 UF |

**Resoluciones y circulares SII**

| Norma | Materia | URL |
|---|---|---|
| Res. Ex. N° 6582/1997 | Procedimiento de venta de colaciones por vales o cupones | https://www.sii.cl/documentos/resoluciones/1997/reso6582.htm |
| Res. Ex. N° 3207/1998 | Modifica Res. 6582/1997 (boleta solo por diferencias) | https://www.sii.cl/documentos/resoluciones/1998/reso3207.htm |
| Res. Ex. N° 143/2009 | Autoriza a Accor/Edenred sistema electrónico de colaciones | https://www.sii.cl/documentos/resoluciones/2009/reso143.htm |
| Res. Ex. N° 166/2010 | Autoriza a Sodexho Pass / Pluxee sistema electrónico de colaciones | https://www.sii.cl/documentos/resoluciones/2010/reso166.htm |
| Res. Ex. N° 47/2011 | Amplía autorización Edenred (nacional, venta directa de tickets) | https://www.sii.cl/documentos/resoluciones/2011/reso47.htm |
| Res. Ex. N° 101/2011 | Autoriza a FDD Innovación (Amipass) | https://www.sii.cl/documentos/resoluciones/2011/reso101.htm |
| Res. Ex. N° 133/2011 | Modifica Res. 143/2009, 166/2010 y 101/2011 | https://www.sii.cl/documentos/resoluciones/2011/reso133.htm |
| Res. Ex. N° 80/2018 | Amplía autorización Sodexo/Pluxee (cédula + app) | https://www.sii.cl/normativa_legislacion/resoluciones/2018/reso80.pdf |
| Res. Ex. N° 176/2020 | Comprobante de pago electrónico como sustituto de boleta; **regla del pago mixto**; campos y «Otros Montos» | https://www.sii.cl/normativa_legislacion/resoluciones/2020/reso176.pdf |
| Res. Ex. N° 76/2021 | Modifica Res. 176/2020 | (citada por Res. 53/2025) |
| Res. Ex. N° 74/2020 | Procedimiento de boletas electrónicas | (citada por Res. 53/2025) |
| Res. Ex. N° 12/2025 | **DEROGADA** — representación impresa de boleta | https://www.sii.cl/normativa_legislacion/resoluciones/2025/res_ind2025.htm |
| **Res. Ex. N° 53/2025** | **VIGENTE** — entrega de representación impresa o virtual (deja sin efecto la Res. 12/2025) | https://www.sii.cl/normativa_legislacion/resoluciones/2025/reso53.pdf |
| Res. Ex. N° 44/2025 | Art. 92 ter CT: boleta con identidad del pagador sobre 135 UF | https://www.sii.cl/normativa_legislacion/resoluciones/2025/reso44.pdf |
| Res. Ex. N° 149/2026 | Actualiza autorización Edenred; los comprobantes **no** son vales en reemplazo de boleta | https://www.sii.cl/normativa_legislacion/resoluciones/2026/reso149.pdf |
| Res. Ex. N° 90/2025 | Autoriza a Conectados SpA sistema electrónico de colaciones | (actos publicados SII 2025) |
| Circular N° 37/1998 | Instrucciones sobre vales y cupones de colaciones | (citada por oficios SII) |
| Circular N° 19/2022 | Modificación arts. 21 y 70 LIVS (plazo 6 meses) | https://www.sii.cl/normativa_legislacion/circulares/2022/circu19.pdf |

**Documentos técnicos y páginas SII**

| Documento | Uso | URL |
|---|---|---|
| Formato Boletas Electrónicas de Ventas y Servicios, v4.2 (2025-09-08) | Campo `<MedioPago>`, `<CorreoRecep>`, `<TelefonoRecep>`; obligatoriedad sobre 135 UF | https://www.sii.cl/factura_electronica/factura_mercado/formato_boleta_electronica.pdf |
| Registro de operadores de medios de pago electrónicos (actualización noviembre 2026) | **Pluxee y Edenred no están inscritos** | https://www.sii.cl/servicios_online/3532-administradores_operadores.html |
| SII — Boleta Electrónica y Comprobante de Pago Electrónico (voucher) | Modelo de emisión; cuándo el voucher vale como boleta | https://www.sii.cl/destacados/boleta_electronica_voucher/ |
| SII — Operación IVA | «Siempre debes emitir un documento tributario […] independiente del medio de pago» | https://www.sii.cl/destacados/operacion_iva/ |
| SII — Declarar modelo de emisión de boletas electrónicas | Las dos opciones de modelo | https://www.sii.cl/ayudas/boleta_electronica/declarar_modelo_emision_boletas_electronicas.pdf |
| SII FAQ 001.380.5352 | Cómo se anula una boleta electrónica (NC 61) | https://www.sii.cl/preguntas_frecuentes/bol_electr_vtas_serv/001_380_5352.htm |
| SII FAQ 001.140.4628 | Plazo de conservación de libros contables (6 años) | https://www.sii.cl/preguntas_frecuentes/declaracion_renta/001_140_4628.htm |
| SII Jurisprudencia 2018 (ja79) | Vales/tickets: el comercio emite DTE **por el total** de la operación | https://www.sii.cl/normativa_legislacion/jurisprudencia_administrativa/ley_impuesto_ventas/2018/ja79.htm |
| SII Oficio N° 2753/2019 | Feriantes liberados de boleta aun pagando con tarjeta JUNAEB | https://folium.cl/regulatorio/sii/sii-oficio-d7a17551-980d-49b7-b816-8a0bfaeb2849 |
| SII Oficio N° 1118/2006 | Conservación de libros y documentos (arts. 17, 58, 200) | https://www.sii.cl/pagina/jurisprudencia/adminis/2006/ventas/ja1118.htm |
| JUNAEB — portal oficial del programa BAES | Operación vía Edenred (norte/sur) y Pluxee (RM) | https://publico.becaticketjunaeb.cl/preguntas-frecuentes/ |

**Fuentes secundarias (marcadas `[S]`, no verificadas en primaria)**

- SII Oficios N° 3599/2022, N° 2723/2022 y N° 110/2024 sobre propinas (citados por estudios contables).
- Dirección del Trabajo, Ord. 935/12 y Dictamen 4247/73 de 2016 sobre propinas.
- Res. Ex. SII N° 207/2025 (timbre electrónico opcional en impresión desde 2026).
- Valor en CLP del umbral de 135 UF para 2026.

---

### 2.14 Estado de esta sección

- **Investigación:** completa contra fuentes primarias del SII, salvo los puntos marcados `[S]`.
- **Implementación:** **ninguna**. No se modificó código de DTE, CAF, certificados ni migraciones.
- **Bloqueo para implementar:** las 8 preguntas abiertas de §2.12 y la certificación SII del motor DTE.
- **Próximo paso:** validar §2.12 con el contador del tenant antes de abrir cualquier tarea de
  implementación. Mientras tanto, el POS opera en **Ruta C**.

---

<a id="partners"></a>
## 3. Integración de partners

> **FUTURO / NO IMPLEMENTAR.** Esta sección es diseño: no integra SDKs, no contiene credenciales reales y no toca `src/`.
> Responde tres preguntas: **qué puede hacer el POS con cada partner**, **cómo se habla con cada uno** y **cuál es el contrato único** que el POS consume para no saber de partners.
> Hereda y no re-decide las convenciones de [§1](#modelo-datos): tenant = `store_id`, montos **CLP entero**, estados de [§1.3](#ciclo-de-vida), `idempotency_key` del POS ([§1.6](#idempotencia)) y prohibición de persistir PAN/credenciales (D6).

### 3.0 Resumen ejecutivo

| Partner / producto | Canal real (verificado) | ¿El POS puede cobrar programáticamente? | Conciliación disponible | Bloqueante |
|---|---|---|---|---|
| **Edenred** — Ticket Restaurant | API REST **EDPS** v2, OAuth 2.0 + headers de cliente | **Sí**, pero exige que el tarjetahabiente se autentique en Edenred Connect ([§3.3.2](#auth-cliente)) | Portal/API de transacciones (endpoint a confirmar, [§3.3.5](#conciliacion-edps)) | **Sí**: cómo autentica el cliente en el local |
| **Edenred** — Ticket Junaeb (regiones) | Mismo rail EDPS, tenant distinto (`cl-ben-junaeb`) | **Sí** (mismo adaptador, otro producto) | Ídem | **Sí** (el mismo de arriba) |
| **Pluxee** — beneficio alimentación | App Pluxee **dentro del SmartPOS** (Transbank) o POS Android (Redelcom/Mercado Pago) | **No** hoy: no existe API/SDK público que entregue el resultado a la caja | Reporte del partner + cierre del terminal | **Sí**: acuerdo comercial + confirmación de API |
| **JUNAEB** en Región Metropolitana | **Pluxee** | **No** (hereda el canal Pluxee) | Ídem Pluxee | **Sí** |
| **JUNAEB** en regiones | **Edenred** (Ticket Junaeb) | **Sí** (hereda EDPS) | Ídem Edenred | **Sí** (auth del cliente) |

**Corolario de diseño:** de los tres "métodos" que hoy existen en el POS (`VOUCHER_METHODS`), **solo Edenred es cobrable de punta a punta por software**. Pluxee y JUNAEB-RM requieren un **adaptador asistido por terminal** ([§3.4.4](#terminal-assisted)) donde el cajero opera el terminal/app y YAHPOS registra y concilia. El contrato interno ([§3.6](#contrato)) está diseñado para que ese modo no sea un caso especial en la UI.

#### 3.0.1 Correcciones a la investigación original

Estas cinco correcciones salen de verificar la fuente contra la documentación pública de cada proveedor (detalle y URLs en [§3.13](#fuentes)). **La investigación original (versión 2026-12-01, hoy reemplazada por el documento de entrada) queda superada en estos puntos**; el resto se mantiene.

| # | Lo que decía la investigación original | Lo verificado | Impacto |
|---|---|---|---|
| C1 | `POST /v2/users/{username}/actions/payment` autoriza y captura | El alta de pago es **`POST /v2/transactions`** con `{ mid, order_ref, amount, capture_mode, security_level, currency, tstamp }`. No existe `.../users/{u}/actions/payment` en la página de Chile | Cambia el endpoint del adaptador; el resto del flujo no |
| C2 | Montos en pesos | **Los montos EDPS van en centavos**: `1000 CLP = 100000`. Regla explícita de la doc de Chile | Toda llamada a EDPS multiplica por 100; el modelo (§1) guarda CLP entero (D4) |
| C3 | Endpoints de "confirmación/anulación" separados | Chile soporta **solo captura automática** (single messaging) y **solo reembolso total** (sin parciales). No hay autorización pendiente que anular: la reversa es `refund` | `supports_cancel = false` para Chile; "anular" en el POS = reembolso total |
| C4 | "El POS orquesta el cobro contra el SDK/terminal" (Pluxee) | El adquirente **no expone a la caja** la operación Pluxee: es una **app embebida** en el SmartPOS (Transbank) o una app sobre POS Android (Redelcom/Mercado Pago) | Pluxee = adaptador manual/terminal-assisted, no `api_directa` |
| C5 | JUNAEB es un proveedor más | JUNAEB es un **programa**: lo opera **Pluxee en la RM** y **Edenred en regiones**. No hay un "partner JUNAEB" único | Responde **Q1 de §1.12**; el ruteo depende de la región de la tienda |

---

### 3.1 Reglas que este diseño hereda (no re-decidir)

| Regla | Origen | Cómo la aplica el adaptador |
|---|---|---|
| Tenant = `store_id`, nunca `tenant_id` | §1.0 D1 | `MerchantContext.storeId` se deriva de la sesión (`withAuth()`), jamás del body |
| Montos **CLP entero** en DB y contrato | §1.0 D4 | La conversión a **centavos** ocurre **solo** dentro del adaptador Edenred, en el último metro antes del HTTP |
| Estados canónicos | §1.3 | El adaptador **traduce** su respuesta a `solicitada / autorizada / consumida / rechazada / incierta / anulada / expirada`; no inventa estados |
| `idempotency_key` uuid v4 del POS, persistida antes del primer intento | §1.6 capa 1 | El adaptador la recibe y la manda como `order_ref` derivado (≤40) o la usa para correlacionar en el modo manual |
| Un `partner_transaction_id` no se atribuye dos veces | §1.4 I3 | El adaptador devuelve el id del partner; la unicidad la impone la DB |
| Nunca PAN, ni credenciales del tarjetahabiente, ni del merchant | §1.0 D6 | El `username` de EDPS (identificador del beneficiario, con forma de RUT en el sandbox) **no se persiste**: si hace falta deduplicar, va a `voucher_ref_hmac` |
| Afiliación inactiva ⇒ no se llama al partner | §1.2.2 / I9 | Preflight obligatorio antes de cualquier llamada (`409 VOUCHER_PARTNER_NOT_ENABLED`) |
| Un solo camino de escritura: API route + `service_role` | §1.0 D8 | El adaptador corre **solo** en el servidor; el POS nunca ve secretos ni habla con el partner |
| Partner = autoridad del estado | §1.0 D7 | El adaptador no "corrige" al partner: refleja su respuesta y, si no la hay, marca `incierta` |

### 3.2 Modelo conceptual: partner, producto, rail y terminal

```mermaid
flowchart LR
    POS["POS YAHPOS<br/>(navegador, sin secretos)"]
    API["API /api/vouchers<br/>withAuth + zod + service_role"]
    ADP["VoucherAdapter<br/>(servidor)"]
    EDPS["EDPS Edenred<br/>HTTPS/JSON"]
    TERM["Terminal / app adquirente<br/>(Transbank / Redelcom)"]
    CAJERO["Cajero"]
    DB[("voucher_* (Supabase)<br/>modelo §1")]

    POS -->|"AuthorizeRequest (CLP)"| API
    API -->|"preflight afiliación (fail-closed)"| DB
    API --> ADP
    ADP -->|"api_directa"| EDPS
    EDPS -->|"authorization_id / código"| ADP
    ADP -.->|"adquirente / manual"| TERM
    CAJERO -->|"opera el terminal y digita<br/>el código de autorización"| POS
    ADP --> DB
    API -->|"AuthorizeResult (estado canónico)"| POS
```

| Concepto | Definición en este diseño | Ejemplo |
|---|---|---|
| **partner** | Operador del beneficio (catálogo global, §1.2.1) | `EDENRED`, `PLUXEE`, `JUNAEB` |
| **producto** | Variante del beneficio dentro de un partner; cambia credenciales, límites y MID | `edenred.ticket_restaurant`, `edenred.junaeb`, `pluxee.meal`, `pluxee.junaeb_rm` |
| **rail** | Canal técnico concreto por el que viaja el cobro | `api_directa` (EDPS) · `adquirente` (API del adquirente, si existe) · `manual` (terminal/app que opera el cajero) |
| **terminal** | Dispositivo del adquirente asociado a la tienda | POS Integrado Transbank, SmartPOS con app Pluxee, Redelcom/MP |
| **merchant afiliado** | Fila de `voucher_merchants`: identificador del comercio **en ese partner y ambiente** | MID Edenred, RUT comercio Pluxee |

**Regla de ruteo (una sola función, sin `if` dispersos):** el método de pago del POS más la región de la tienda resuelven **un** adaptador y **un** contexto de comercio:

| `paymentMethod` (POS) | `settings.region` | Adaptador | `partner_code` | Producto | `integration_mode` |
|---|---|---|---|---|---|
| `EDENRED` | cualquiera | `EdenredEdpsAdapter` | `EDENRED` | Ticket Restaurant | `api_directa` |
| `PLUXEE` | cualquiera | `TerminalAssistedAdapter` | `PLUXEE` | Meal | `manual` (recomendado hoy) |
| `JUNAEB` | `REGIONES` | `EdenredEdpsAdapter` | `EDENRED` | Ticket Junaeb | `api_directa` |
| `JUNAEB` | `RM` | `TerminalAssistedAdapter` | `PLUXEE` | Junaeb RM | `manual` |
| `JUNAEB` | sin configurar | **ninguno** → `409 VOUCHER_REGION_UNKNOWN` | — | — | — |

`settings.region` ya existe en el POS (`src/stores/posStore.ts:41`, `'RM' | 'REGIONES'`). Si falta, el cobro JUNAEB se bloquea (fail-closed) en vez de adivinar el canal.

---

### 3.3 Edenred — API EDPS (Direct Payment Services)

<a id="edenred"></a>

#### 3.3.1 Entornos, credenciales y modelo partner/merchant

| Ambiente | Base URL | Uso |
|---|---|---|
| **UAT / STG2** | `https://directpayment.stg.eu.edenred.io/v2` | Sandbox. SSO: `https://sso.sbx.edenred.io` |
| **Producción SA** | `https://directpayment.sa.edenred.io/v2` | Chile productivo (región SA). SSO productivo: **no verificado**, lo entrega Edenred al alta |

**Modelo de dos niveles (no confundir):**

| Nivel | Quién lo obtiene | Qué es | Dónde vive | ¿Secreto? |
|---|---|---|---|---|
| **Partner (YAHPOS)** | Edenred Chile, al firmar como partner | `X-Client-Id` + `X-Client-Secret` **por ambiente**; `client_id` de Edenred Connect **por producto**; redirect URIs whitelisted; scope `revocation` si se usa el endpoint de revocación | Variables de entorno / secret manager. **Nunca** en DB ni por tienda (§1.0 D5) | **Sí** |
| **Merchant (tienda)** | Edenred, al afiliar al comercio | **MID** por producto y por ambiente | `voucher_merchants.partner_merchant_ref` (`ref_type='mid'`) | No (identifica, no autoriza — §1.11 S3) |
| **Tarjetahabiente** | El cliente final | Credenciales Edenred + segundo factor (PAN enmascarado) | **Nunca** en YAHPOS: se ingresan en la pantalla de Edenred | **Sí** |

Reglas duras:

1. **Un MID de UAT no sirve en producción** (la doc lo dice explícitamente: los MID se administran por ambiente). El `partner_environment` de la fila decide qué MID se usa; jamás se "adivina".
2. **No se piden credenciales de Edenred al tenant.** Sólo MID y estado de afiliación (coincide con la investigación y con §1.0 D5).
3. **Un MID por producto**: Ticket Restaurant y Ticket Junaeb son contratos y `client_id` distintos. Una tienda puede aceptar uno, otro o ambos; cada combinación es una fila de `voucher_merchants`.
4. Las credenciales de prueba que publica el portal de Edenred **no se copian a este documento ni al repo**; se solicitan al alta como partner (y se rotan si alguna vez se usaron en un entorno compartido).
5. **IP allowlist**: EDPS puede rechazar por IP no habilitada (`403 FORBIDDEN / INVALID IP`). Las salidas del backend (Vercel) deben declararse a Edenred **antes** de ir a producción; si Vercel usa IPs dinámicas, hace falta un egress fijo (decisión de Infra).

#### 3.3.2 Autenticación del tarjetahabiente (Edenred Connect)

<a id="auth-cliente"></a>

EDPS no cobra "contra una tarjeta": cobra **contra una sesión autenticada de un usuario Edenred**. El flujo documentado es OAuth 2.0 `authorization_code`:

| Paso | Qué pasa | Detalle verificado |
|---|---|---|
| 1 | Redirect al authorize de Edenred | `response_type=code`, `scope=openid edg-xp-mealdelivery-api offline_access`, `acr_values=tenant:cl-ben` (**Ticket Restaurant**) o `tenant:cl-ben-junaeb` (**Junaeb**), `state`, `nonce`, `ui_locales=es` |
| 2 | Login del usuario | Pantalla de Edenred (no de YAHPOS) |
| 3 | Selección de tarjeta | Si el usuario tiene más de una |
| 4 | Segundo factor | Confirmación con **PAN enmascarado** |
| 5 | Términos y condiciones | Aceptación |
| 6 | Callback con `code` | El `authorization_code` **se quema al usarlo**: si el canje falla, hay que reiniciar el flujo |
| 7 | Canje server-side | `POST` al token endpoint → `access_token` + `refresh_token` (`offline_access`) + `id_token` |
| 8 | Uso | `Authorization: Bearer <token>` + `X-Client-Id` + `X-Client-Secret` en cada llamada de pago |
| 9 | Logout / revocación | `GET /connect/endsession?id_token_hint=...` (invalida todos los tokens) |

**Consecuencia para un POS físico (decisión abierta #1, la más importante de todo el documento):** el flujo documentado es de **navegador con redirect**. En una caja hay tres formas de implementarlo y **ninguna está decidida**:

| Opción | Cómo | Pro | Contra | Estado |
|---|---|---|---|---|
| **A. QR / deep link al celular del cliente** | El POS muestra un QR; el cliente autentica en su teléfono; el POS hace polling del estado de la sesión | No se tipean credenciales en el equipo del comercio; UX aceptable | Requiere que Edenred permita el callback/polling y un contrato de sesión por venta | **Recomendada** (a confirmar con Edenred) |
| **B. Login en la pantalla del POS** | El cliente ingresa usuario/contraseña/PAN en el POS | Flujo "tal cual la doc" | Credenciales del cliente en un equipo compartido: riesgo alto; el teclado del POS no es seguro; soporte costoso | **No recomendada** |
| **C. Flujo iniciado por el comercio** | Edenred expone un endpoint donde el partner envía PAN/identificador y el usuario confirma el 2FA | El más parecido a un cobro de terminal | **No está documentado** en la página de Chile; habría que pedirlo | **A confirmar** — sería el ideal |

Mientras no se resuelva, el adaptador **no se implementa** ([§3.12](#preguntas-partners) P1). El contrato interno ya soporta las tres: `authorize()` puede devolver `awaiting_customer` con un `challenge` y el POS sólo sabe mostrar el challenge y esperar ([§3.6](#contrato)).

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente
    participant POS as POS YAHPOS
    participant API as API /api/vouchers
    participant ED as Edenred Connect
    participant PS as EDPS

    POS->>API: authorize(amount, idempotency_key)
    API->>API: crea voucher_transactions (solicitada)
    alt Sesión Edenred vigente (refresh token válido)
        API->>PS: POST /v2/transactions (Bearer)
    else Sin sesión
        API-->>POS: awaiting_customer + challenge (QR/deep link o prompt)
        POS->>C: muestra QR / pide autenticación
        C->>ED: login + selección de tarjeta + 2FA (PAN enmascarado) + T&C
        ED-->>API: authorization_code (callback)
        API->>ED: canje server-side (code → tokens)
        ED-->>API: access_token + refresh_token
        API->>PS: POST /v2/transactions (Bearer)
    end
    PS-->>API: authorization_id / capture_id / status=captured
    API->>API: consumida + evento (trigger)
    API-->>POS: consumed + código de autorización
```

Reglas de manejo de tokens:

- `access_token`: **sólo en memoria del servidor** por request; si se cachea, TTL corto y clave por `(store_id, partner, usuario_hash)`.
- `refresh_token`: cifrado en reposo, ligado a `(store_id, usuario_hash)`; **nunca** al navegador.
- `401 INVALID_TOKEN` / `UNAUTHORIZED` / `EMPTY_AUTHORIZATION_TOKEN` ⇒ refrescar **una** vez y reintentar la operación **sólo si es de lectura** (saldo, estado). Para un cobro, ver [§3.8.2](#reglas-reintento).
- El `code` es de un solo uso: si el canje falla, el flujo se reinicia completo (no se reintenta con el mismo `code`).

#### 3.3.3 Cobro: single messaging con captura automática

| Dato | Regla verificada |
|---|---|
| Modo de captura | **Sólo `auto`** en Chile (`capture_mode: "auto"`). No hay captura manual ni autorización pendiente |
| Moneda | `CLP`. El monto del request va **en centavos** (`1000 CLP → 100000`) |
| `order_ref` | Máximo **40 caracteres**. **Debe cambiar en cada transacción** |
| Idempotencia del partner | Se aplica por **`username` / `amount` / `MID`** (no por `order_ref`). El timestamp no es obligatorio para dispararla |
| `security_level` | Valor observado: `standard`. Catálogo de valores permitidos: **no verificado** |
| `tstamp` | ISO-8601 UTC (`2021-01-29T10:31:09Z`) |

Request (forma verificada):

```http
POST /v2/transactions HTTP/1.1
Host: directpayment.stg.eu.edenred.io
Authorization: Bearer <access_token>
X-Client-Id: <client_id>
X-Client-Secret: <client_secret>
Content-Type: application/json

{
  "mid": "<MID de la tienda>",
  "order_ref": "YH-8f3c1a-01",
  "amount": 300000,
  "capture_mode": "auto",
  "security_level": "standard",
  "currency": "CLP",
  "tstamp": "2026-12-01T12:00:00Z"
}
```

Response (forma verificada):

```json
{
  "meta": { "status": "succeeded", "messages": [] },
  "data": {
    "order_ref": "YH-8f3c1a-01",
    "mid": "1",
    "authorization_id": "b9064d12-93f9-46bf-921b-11f24e58e5b2",
    "authorized_amount": 300000,
    "capture_id": "752947",
    "captured_amount": 300000,
    "status": "captured"
  }
}
```

**Mapeo al modelo §1:**

| Campo EDPS | Columna §1.2.4 | Nota |
|---|---|---|
| `authorization_id` | `partner_transaction_id` | Es también la llave del reembolso |
| `capture_id` | `metadata.capture_id` | No reemplaza al `authorization_id` para refund |
| `order_ref` derivado del `idempotency_key` | `metadata.order_ref` | Guardarlo permite reconciliar contra el portal |
| `status: captured` | `consumida` | Con `consumed_at = now()` y `partner_transaction_id` no nulo (I5) |
| `authorized_amount`/`captured_amount` ÷ 100 | `amount_voucher_clp` | **Validar que coincida** con lo pedido; si no coincide, `con_diferencia` |

**Trampa de idempotencia (crítica).** EDPS deduplica por `(username, amount, MID)`. Eso **no** es una red de seguridad: es un riesgo operativo.

- Dos compras legítimas del **mismo monto, mismo cliente, mismo comercio** seguidas → la segunda puede volver `400 TRANSACTION_DUPLICATED`.
- Un reintento nuestro de un cobro que **sí** se procesó → mismo código, y es correcto que lo rechace.
- Por eso: **nunca reintentar `POST /v2/transactions` a ciegas**; antes hay que resolver el estado ([§3.8.4](#resolver-incierta)). Y `order_ref` siempre nuevo, para no perder trazabilidad.
- La ventana exacta de deduplicación **no está documentada**: pedirla a Edenred ([§3.12](#preguntas-partners) P2), porque define cuánto tiempo hay que esperar antes de repetir un monto idéntico en el mismo comercio.

**Pre-validación (`estimate-charge`).** No cobra: devuelve cuánto se puede usar. Sirve para (a) mostrar saldo y (b) validar la afiliación del MID antes de habilitar el método en una tienda.

```http
POST /v2/users/{username}/actions/estimate-charge
{ "amount": 300000 }
```
```json
{ "meta": { "status": "succeeded", "messages": [] },
  "data": { "available_amount": 224300, "currency": "CLP" } }
```

Si `available_amount < amount`, el POS debe ofrecer **pago mixto** (voucher por lo disponible + otro medio por el resto) o cambiar de medio: es más barato que un rechazo.

**Saldo:** `GET /v2/users/{username}` devuelve `data[].available_amount` + `currency` (mismo formato). `available_amount` también viene en centavos.

#### 3.3.4 Anulación y reembolso (Chile: sólo reembolso total)

| Operación | ¿Existe en Chile? | Endpoint | Reglas |
|---|---|---|---|
| **Cancelar autorización** | **No aplica**: no hay autorización pendiente porque la captura es automática. (El endpoint `.../actions/cancel` existe en la API genérica para *dual messaging*; Chile no lo usa) | — | `supports_cancel = false` |
| **Reembolso total** | **Sí** | `POST /v2/transactions/{authorization_id}/actions/refund` | Importe **exacto** al capturado. **Sin parciales** en Chile. **No requiere** `Authorization: Bearer` (sí los headers de cliente). Es en tiempo real |
| **Reembolso parcial** | **No** | — | `400 PARTIAL_REVERSALS_NOT_ALLOWED` |

```http
POST /v2/transactions/{authorization_id}/actions/refund HTTP/1.1
X-Client-Id: <client_id>
X-Client-Secret: <client_secret>
Content-Type: application/json

{ "amount": 300000, "currency": "CLP", "tstamp": "2026-12-01T12:05:00Z" }
```
```json
{ "meta": { "status": "succeeded", "messages": [] },
  "data": { "mid": "1", "refund_id": "b124de1c-...", "refunded_amount": 300000, "status": "refunded" } }
```

Reglas de negocio:

1. **Anular una venta ya cobrada = reembolsar** (total). El POS no debe ofrecer "anular" con montos parciales.
2. Un reembolso **no** cambia el estado de la transacción original (§1.3: crea fila `kind='reembolso'`). El adaptador expone `refund()` y la API crea la fila nueva.
3. Reintento de refund: si vuelve `REFUND_ERROR / "Transaction already returned"`, **es idempotente**: tratar como éxito si ya tenemos `refund_id`. Si no lo tenemos, resolver por consulta antes de reintentar.
4. El reembolso **después de emitida la boleta** tiene efectos fiscales: **no** se decide acá, se rige por **§2** (Reglas SII).
5. Si la transacción no existe o el `authorization_id` está mal: `404 TRANSACTION_NOT_FOUND` / `ORIGIN_TRANSACTION_ID_NOT_FOUND` ⇒ `TX_NOT_FOUND`, no reintentar.

#### 3.3.5 Conciliación Edenred

<a id="conciliacion-edps"></a>

Lo que **está** documentado y lo que **no**:

| Pieza | Estado | Cómo se resuelve |
|---|---|---|
| Identificador único por transacción | **Sí**: `authorization_id` (UUID) | Es la llave de match contra la liquidación (§1.2.7 `partner_transaction_id`) |
| Consulta de transacciones | **Parcial**: la API genérica expone búsqueda (error `INVALID_SEARCH_PERIOD` = período máximo **3 meses**) pero el **nombre exacto del endpoint de búsqueda no está publicado** en la página de Chile | **A confirmar** con Edenred ([§3.12](#preguntas-partners) P3) |
| Formato y periodicidad de la liquidación | **No verificado**: la doc pública no describe archivo ni corte | Se asume **archivo/lote** (§1.11 S6); el importador de §1.2.6 es el destino |
| Comisión / retenciones | **No verificado** | Se copia del reporte, no se recalcula (D7, §1.2.6) |

Diseño del proceso (cuando exista el insumo):

1. **Ingesta**: archivo del portal o respuesta de la API de búsqueda → `voucher_settlement_batches` + `_lines` (idempotente por `partner_report_ref`, §1.2.6).
2. **Match** por `(partner_id, partner_environment, partner_transaction_id)` → `line_status`:
   - `match`: mismo monto y estado.
   - `monto_distinto`: `difference_clp = amount_partner - amount_yahpos`.
   - `solo_en_partner`: Edenred cobró algo que YAHPOS no tiene (típicamente un `incierta` que nunca se resolvió, o un cobro hecho por fuera del POS).
   - `solo_en_yahpos`: tenemos `consumida` sin línea (posible cobro no liquidado).
3. **Cierre**: un batch pasa a `cuadrada` sólo si no quedan líneas abiertas; si no, `con_diferencias` y cola manual.
4. **Corte diario**: el cierre de caja del POS (`cash_sessions`) **no** espera a la liquidación; registra el voucher como cobrado con su `partner_transaction_id`. La conciliación es un proceso aparte y posterior.

> Mientras no haya API/archivo, la conciliación de Edenred es **manual asistida**: exportar del portal y cargar el archivo en la bandeja. El diseño de tablas ya lo soporta; no hay que cambiar el modelo.

#### 3.3.6 Límites locales de Chile (validar en el adaptador, antes de llamar)

| Producto | Mínimo por operación | Máximo por operación | Otras reglas |
|---|---|---|---|
| Ticket Restaurant | **1.000 CLP** (`amount = 100000`) | el saldo disponible | Una operación de 999 CLP se rechaza en la plataforma local. Monto exacto (no redondea) |
| Ticket Junaeb | **200 CLP** (`amount = 20000`) | **`amount` 320000** (ver nota) | Máximo **99 transacciones por día** |

> **Nota de inconsistencia detectada (no inventar un número):** la página de Chile dice "maximum of 320000 CLP" y a la vez "200 CLP corresponds to amount = 20000", es decir, mezcla pesos y centavos en la misma frase. Si la regla de centavos aplica (como en todo el resto del documento), el máximo sería **3.200 CLP** por operación, que es coherente con una carga mensual de $48.000 no acumulable. **Confirmar con Edenred antes de hardcodear** ([§3.12](#preguntas-partners) P4). Mientras tanto: el adaptador valida el mínimo (seguro) y deja el máximo como configuración, no como constante.

Los límites se validan **localmente** para no gastar una llamada y para dar un mensaje claro; si igual vienen del partner, se mapean a `AMOUNT_BELOW_MIN` / `AMOUNT_ABOVE_MAX` / `DAILY_LIMIT_REACHED` ([§3.7](#errores)).

#### 3.3.7 Secuencias de Edenred

**Cobro feliz (con sesión ya autenticada):**

```mermaid
sequenceDiagram
    autonumber
    participant POS as POS
    participant API as API /api/vouchers
    participant DB as Supabase
    participant PS as EDPS

    POS->>API: authorize(amount_voucher, idempotency_key)
    API->>DB: INSERT voucher_transactions (solicitada) ON CONFLICT DO NOTHING
    alt clave repetida con mismo fingerprint
        DB-->>API: fila existente
        API-->>POS: 200 replay (misma transacción)
    else clave nueva
        API->>PS: POST /v2/users/{u}/actions/estimate-charge
        PS-->>API: available_amount
        API->>PS: POST /v2/transactions (mid, order_ref, amount en centavos, auto)
        PS-->>API: 200 captured + authorization_id + capture_id
        API->>DB: UPDATE consumida + evento CAPTURA (trigger)
        API-->>POS: consumed + código de autorización
    end
```

**Timeout / resultado incierto:**

```mermaid
sequenceDiagram
    autonumber
    participant POS as POS
    participant API as API /api/vouchers
    participant DB as Supabase
    participant PS as EDPS

    POS->>API: authorize(...)
    API->>PS: POST /v2/transactions
    Note over API,PS: sin respuesta dentro del presupuesto (12 s)
    API->>DB: UPDATE incierta + evento (NO rechazada)
    API-->>POS: incierta + hold_for_review
    Note over POS: el POS NO cierra la venta<br/>NO reintenta el cobro<br/>NO ofrece recobrar
    API->>PS: (job) consulta por order_ref / búsqueda
    alt aparece capturada
        PS-->>API: captured + authorization_id
        API->>DB: incierta → consumida
    else no aparece tras la ventana de dedupe
        API->>DB: incierta → autorizada a reintentar (con clave nueva)
    else sigue sin respuesta
        API->>DB: queda incierta + alerta a operaciones
    end
```

**Reembolso total:**

```mermaid
sequenceDiagram
    autonumber
    participant POS as POS
    participant API as API /api/vouchers
    participant DB as Supabase
    participant PS as EDPS

    POS->>API: refund(transaction_id, idempotency_key)
    API->>DB: verifica consumida + sin reembolso previo (I4)
    API->>PS: POST /v2/transactions/{authorization_id}/actions/refund (monto exacto)
    alt 200 refunded
        PS-->>API: refund_id
        API->>DB: INSERT kind='reembolso' (consumida) + evento REEMBOLSO
        API-->>POS: refunded
    else PARTIAL_REVERSALS_NOT_ALLOWED / REFUND_ERROR already returned
        PS-->>API: error
        API->>DB: marca intención y deja la fila para conciliación
        API-->>POS: error mapeado (no reintentar a ciegas)
    end
```

---

### 3.4 Pluxee — vía Transbank / Redelcom

<a id="pluxee"></a>

#### 3.4.1 Quién resuelve qué

| Responsabilidad | Pluxee | Adquirente (Transbank / Redelcom-Mercado Pago) | YAHPOS |
|---|---|---|---|
| Emite y administra el saldo del beneficio | **Sí** | — | — |
| Define qué se puede comprar (rubros y productos permitidos) | **Sí** | — | Espejo local **solo UX** (valida el carrito antes de cobrar) |
| Autoriza el consumo del saldo (host del operador) | **Sí** | Transporta la transacción | — |
| Provee terminal/app y conectividad | — | **Sí** | Binding en `voucher_terminals` (§1.2.3) |
| **Devuelve el resultado a la caja** | **No** (sin API pública) | **No** (la app no expone API a la caja) | Lo captura el cajero ([§3.4.4](#terminal-assisted)) o no existe |
| Comprobante del terminal (papel) | — | **Sí** | — |
| Voucher interno / comprobante YAHPOS | — | — | **Sí** |
| Registro de la venta y del código de autorización | — | — | **Sí** |
| Conciliación y liquidación del beneficio | **Sí** (según contrato) | Transporta | Compara contra el reporte |
| Abono al comercio | Definido en el **contrato de afiliación** — **no verificado** en fuente pública | — | — |

**Conclusión operativa:** el adquirente resuelve **transporte y terminal**; Pluxee resuelve **saldo, reglas y autorización**; YAHPOS resuelve **registro, voucher interno y conciliación**. Nadie le entrega a la caja un resultado estructurado: por eso Pluxee **no** puede ser `api_directa` desde el POS.

#### 3.4.2 Opciones de integración reales (Chile, 2026)

| Opción | Qué es | ¿Da resultado a la caja? | Requisitos | Estado |
|---|---|---|---|---|
| **A. App Pluxee en SmartPOS Transbank** | App embebida en el SmartPOS; el cajero la abre y cobra | **No** (no hay API/SDK público documentado) | Ser comercio Transbank con SmartPOS + activar la alianza + cuenta Pluxee del comercio | Verificado en el portal público de Transbank |
| **B. Redelcom / Mercado Pago (Point Smart)** | POS Android con app Pluxee o app de integrador | **No** para Pluxee (el programa de integradores permite apps Android, no expone la operación a una caja externa) | Contrato Redelcom/MP + afiliación Pluxee (RUT) + terminal Android | Parcialmente verificado (Redelcom opera como Mercado Pago desde 2025) |
| **C. POS Integrado Transbank (SDK .NET/Java/JS/C)** | La caja maneja la venta por puerto serial/USB y el POS autoriza | **Sí para tarjetas**, **no cubre Pluxee**: los comandos documentados son de tarjeta (débito/crédito), no de voucher | Terminal POS Integrado + certificación Transbank de la caja | Verificado en la referencia de POS Integrado |

> **Lo que hay que pedir (no asumir):** si Transbank o Redelcom pueden exponer la operación Pluxee a la caja (por ejemplo, un comando de venta con producto, o un webhook de resultado), el `integration_mode` cambiaría de `manual` a `adquirente` y **el contrato interno no cambia** ([§3.12](#preguntas-partners) P5). Hasta entonces, la opción C **no** habilita Pluxee y la A/B son asistidas por humano.

#### 3.4.3 Requisitos de terminal

| Vía | Equipo | Requisitos de alta | Quién habilita |
|---|---|---|---|
| SmartPOS Transbank + app Pluxee | SmartPOS de la red Transbank | Comercio Transbank activo; solicitud de activación de la alianza; cuenta/credenciales Pluxee del comercio en la app | Ejecutivo Transbank + Pluxee |
| Redelcom / Mercado Pago | POS Android (Point Smart / Redelcom) | Contrato de adquirencia; afiliación Pluxee con el **RUT del comercio**; cuenta de abono con el mismo RUT | Redelcom/MP + Pluxee |
| Tarjeta física Pluxee | Terminal afiliado cualquiera | Afiliación del comercio con RUT | Pluxee |
| POS Integrado Transbank | Terminal POS Integrado | Certificación de la caja por Transbank; modo "Conectar caja" | Transbank (**no aplica a Pluxee**) |

**Datos por tienda que hay que capturar** (mapean a §1.2.3): `partner_terminal_ref` (serie/ID del terminal que entrega el adquirente), `capabilities` (qué operaciones permite esa vía) y `is_active`. El RUT del comercio va en `voucher_merchants.partner_merchant_ref` con `ref_type='rut'`.

#### 3.4.4 Flujo del adaptador asistido por terminal

<a id="terminal-assisted"></a>

El adaptador no "cobra": **acompaña y registra**. Se implementa como un `VoucherAdapter` más ([§3.6](#contrato)), con `integrationMode = 'manual'`.

```mermaid
sequenceDiagram
    autonumber
    participant C as Cajero
    participant POS as POS YAHPOS
    participant API as API /api/vouchers
    participant DB as Supabase
    participant T as Terminal / app Pluxee

    POS->>API: authorize(method=PLUXEE, amount, idempotency_key)
    API->>DB: INSERT voucher_transactions (solicitada)
    API-->>POS: awaiting_customer + challenge{cashier_entry, instrucciones}
    POS->>C: "Cobra $12.500 en el terminal con producto Pluxee"
    C->>T: opera app/terminal (ingresa monto, cliente paga)
    alt aprobado
        T-->>C: código de autorización + comprobante impreso
        C->>POS: digita código (y últimos 4 si el comprobante los trae)
        POS->>API: submitCashierEvidence(código, last4?, idempotency_key)
        API->>API: valida formato, monto, duplicado
        API->>DB: UPDATE consumida + partner_authorization_code + evento CAPTURA
        API-->>POS: consumed
    else rechazado en el terminal
        T-->>C: rechazo (sin código)
        C->>POS: marca "rechazado" con motivo
        POS->>API: rejectManually(motivo)
        API->>DB: UPDATE rechazada + evento RECHAZO
    else el cajero no completa
        API->>DB: (job) solicitada > TTL → expirada
    end
```

**Datos mínimos que se exigen al cajero** (validados con zod en la API):

| Dato | Obligatorio | Regla | Columna destino |
|---|---|---|---|
| Código de autorización del operador | **Sí** | 4–12 alfanumérico; se normaliza a mayúsculas | `partner_authorization_code` + `partner_transaction_id` |
| Últimos 4 del medio | No | exactamente 4 dígitos, si el comprobante los muestra | `voucher_ref_masked` (nunca el número completo) |
| Monto cobrado | **Sí (implícito)** | debe ser **igual** a `amount_voucher_clp`; el campo no es editable | `amount_voucher_clp` |
| Motivo de rechazo | Solo si rechaza | catálogo cerrado (`SIN_SALDO`, `RECHAZO_TERMINAL`, `CLIENTE_CANCELO`, `OTRO`) | `status_reason` |

**Guardrails obligatorios (fail-closed):**

1. **El monto lo fija la orden**, no el cajero. Si el terminal cobró otro monto, la transacción queda `con_diferencia` y va a revisión; no se "ajusta" a mano.
2. **Duplicado por código**: `partner_transaction_id` ya usado en la tienda ⇒ `409 DUPLICATE_TRANSACTION` y se exige supervisor (§1.4 I3).
3. **No se puede editar** una transacción `consumida`: anularla es un evento nuevo y requiere PIN de supervisor (patrón vivo: `verify_store_supervisor_pin`, migración 048).
4. **Nunca se pide el PAN** ni el número completo de la tarjeta. Solo últimos 4 si el comprobante los trae.
5. **Rechazo sin código**: el cajero puede marcar rechazo; el estado es `rechazada` con motivo, no `incierta` (aquí sí sabemos que no se cobró).
6. **Sin evidencia no hay cobro**: si el POS se cierra antes de cargar el código, la fila queda `solicitada` y el job la expira; el cierre de caja la muestra como pendiente. No se contabiliza como cobrada.
7. **Doble digito**: si el mismo código se intenta cargar dos veces en la misma sesión, el segundo intento devuelve la transacción existente (`replayed: true`), no una nueva.

**Qué NO puede hacer este adaptador:** consultar saldo, autorizar antes de que el cliente pague, anular o reembolsar por API. Todo eso es `supports_balance_query=false`, `supports_cancel=false`, `supports_refund=false` y se resuelve en el portal/app del operador, registrando el resultado como evento manual.

#### 3.4.5 Diferencias de mensajería: EDPS vs POS Integrado

<a id="mensajeria"></a>

| Dimensión | Edenred EDPS | Transbank POS Integrado | Consecuencia para el adaptador |
|---|---|---|---|
| Transporte | HTTPS + JSON REST | Serial **RS-232** (o USB/serie vía SDK), 1200–115200 bps, 8N1; SDK .NET/Java/JS/C | Dos clientes distintos; nada de HTTP en el camino del terminal |
| Framing | JSON | `<STX>DATOS<ETX>LRC` (XOR byte a byte de datos + ETX), con `<ACK>`/`<NAK>` | El adaptador del terminal debe implementar/reusar el framing y el LRC |
| Autenticación | OAuth 2.0 Bearer + `X-Client-Id`/`X-Client-Secret` | Ninguna: el puerto es local y físico | El riesgo es físico, no criptográfico |
| Resultado | HTTP status + `meta.status` + `meta.messages[]` + `code` | Código de respuesta de **2 dígitos** en una tabla compartida tarjeta/voucher | Dos vocabularios de error, un solo catálogo canónico ([§3.7](#errores)) |
| Idempotencia | Explícita por `(username, amount, MID)` | **No hay clave**: se correlaciona por **N° de operación** (6 díg.) y ticket | En terminal: nunca reenviar una venta sin reconciliar antes |
| Reintento | Backoff en lecturas; en cobro, sólo tras resolver el estado | `<NAK>` ⇒ reenviar el mensaje **2 veces**; sin `<ACK>` ⇒ incierto | Ver [§3.8](#timeouts) |
| Comprobante | JSON; lo imprime YAHPOS | Lo imprime **el terminal** (o lo devuelve en la respuesta si `Imprimir Voucher=1`) | El voucher del terminal es del adquirente; el interno es de YAHPOS |
| Mensajes intermedios | No aplica | `78` lectura de tarjeta, `79` confirmación de monto, `80` cuotas, `81` PIN, `82` envío al host | Se traducen a "esperando al cliente" en la UI |
| Timeout de respuesta | Presupuesto del cliente HTTP | La caja espera `<ACK>`; el POS reenvía su **respuesta** si no recibe validación en ~10 s (2 veces) | Diseñar la UI para 20–30 s de espera real |
| Conciliación | Portal/API de transacciones | `0500` Cierre · `0700` Totales (`TX Count`/`TX Total`) · `0260` Detalle de ventas | `0700` sirve para detectar ventas que la caja nunca recibió |

**Comandos POS Integrado relevantes** (referencia Transbank):

| Comando | Nombre | Para qué sirve en este diseño |
|---|---|---|
| `0100` | Poll | Health check del terminal (`TERMINAL_NOT_READY` antes de habilitar el método) |
| `0200` | Venta | Venta de tarjeta (no Pluxee). Respuesta `0210` con `ResponseCode`, `AuthorizationCode`, `OperationNumber` |
| `0300` | Cambio a POS normal | Sacar el terminal del modo integrado (soporte) |
| `0500` | Cierre | Cierre de lote contra el autorizador; borra el batch si aprueba |
| `0700` | Totales | `TX Count` + `TX Total` de lo que sigue en memoria del POS: **detecta ventas no informadas a la caja** |
| `0800` | Carga de llaves | Mantenimiento del terminal |
| `1200` | Anulación | Anula por **N° de operación** (máx. 6 dígitos) |
| `0260` | Detalle de ventas | Listado de transacciones del lote (conciliación fina) |

> **Advertencia de calidad de la fuente:** la tabla de respuestas de Transbank es **una sola** para tarjetas y para cualquier producto, y los códigos `78`–`82` aparecen **con dos significados distintos** según se lean como "mensaje intermedio" o como "código de respuesta final". El adaptador debe interpretarlos **por contexto** (¿llegó como mensaje intermedio durante la venta, o como `ResponseCode` de la respuesta `0210`?), nunca por número aislado.

#### 3.4.6 Conciliación Pluxee

| Pieza | Fuente | Uso |
|---|---|---|
| Reporte de liquidación del operador | Portal/archivo de Pluxee | Insumo de `voucher_settlement_batches` / `_lines` (§1.2.6–1.2.7) |
| Cierre del terminal (`0500`) | POS Integrado | Confirma que el lote se cerró; sin cierre, el terminal puede rechazar ventas nuevas (`13 Debe ejecutar cierre`) |
| Totales (`0700`) | POS Integrado | Compara `TX Count`/`TX Total` contra lo registrado por YAHPOS: si el POS tiene **más** ventas que la caja, hubo respuestas perdidas |
| Detalle de ventas (`0260`) | POS Integrado | Línea por línea para el match fino |
| Código de autorización digitado | Comprobante del terminal/app | Llave de match cuando el operador no expone `partner_transaction_id` |

Regla de cierre: el cierre de caja de YAHPOS (`cash_sessions`) **incluye** los vouchers Pluxee registrados con código, y **no** espera al reporte del operador. La conciliación es posterior y puede cerrar con `con_diferencia` ([§3.9.7](#cierre)).

---

### 3.5 JUNAEB — particularidades del programa

<a id="junaeb"></a>

#### 3.5.1 Qué es y quién lo opera (responde Q1 de §1.12)

JUNAEB **no es un adquirente ni un partner técnico**: es el organismo público que administra la **BAES** (Beca de Alimentación para la Educación Superior). El beneficio se entrega en una tarjeta electrónica (física o virtual) que **operan dos empresas privadas según la región**:

| Zona | Operador | Rail técnico | `paymentMethod` en el POS | Adaptador |
|---|---|---|---|---|
| **Región Metropolitana** | **Pluxee** (ex Sodexo) | App en SmartPOS / terminal (sin API a la caja) | `JUNAEB` | `TerminalAssistedAdapter` |
| **Regiones (norte y sur)** | **Edenred** (producto "Ticket Junaeb") | **EDPS** (mismo rail que Ticket Restaurant, `tenant:cl-ben-junaeb`) | `JUNAEB` | `EdenredEdpsAdapter` |
| Magallanes | Edenred (region) | EDPS | `JUNAEB` | `EdenredEdpsAdapter` |

Fuentes: ficha oficial de ChileAtiende (BAES) y prensa especializada 2026. **La investigación original no describía esto**; por eso Q1 de §1.12 queda respondida y S12 ("JUNAEB usa el mismo pipeline") es **parcialmente falso**: usa el mismo *contrato*, pero **dos rails distintos**.

#### 3.5.2 Reglas del programa que el POS debe reflejar

| Regla | Valor 2026 | Dónde se aplica |
|---|---|---|
| Carga mensual | **$48.000** nacional; **$50.000** en Magallanes | Informativo (el saldo lo dice el partner) |
| Vigencia | **No acumulable**: el saldo no usado se devuelve/vence | Informativo; no se modela saldo local (§1.0 D7) |
| Uso | Solo alimentos en comercios en convenio | Validación **UX** del carrito + regla del partner (autoridad) |
| Prohibiciones | Alcohol, cigarrillos, artículos de limpieza | Validación UX (la definitiva es del partner) |
| Formato | Tarjeta física o virtual (app del operador) | No aplica al POS |
| Mínimo por operación | **200 CLP** (Edenred: `amount=20000`) | Validación local antes de llamar (`AMOUNT_BELOW_MIN`) |
| Máximo por operación | Ver nota de §3.3.6 | Configuración por producto |
| Tope diario | **99 transacciones/día** (Edenred) | `DAILY_LIMIT_REACHED` |
| Día de carga | 10 de marzo (renovantes) / 20 de marzo (nuevos), luego primeros días hábiles | Informativo |

**La regla de oro:** YAHPOS **no** decide si un producto es elegible; solo evita un rechazo obvio. El operador es la autoridad (D7) y su rechazo manda. La validación local existe para no hacer esperar al cliente y para que el cajero entienda el motivo.

#### 3.5.3 Cómo encaja en el mismo pipeline

```mermaid
sequenceDiagram
    autonumber
    participant POS as POS (método JUNAEB)
    participant R as Router de adaptadores
    participant DB as Supabase
    participant ED as EDPS (regiones)
    participant T as Terminal Pluxee (RM)

    POS->>R: authorize(method=JUNAEB, store, amount)
    R->>DB: lee settings.region + voucher_merchants activos
    alt region = REGIONES
        R->>ED: flujo Edenred (estimate + payment, producto Junaeb)
        ED-->>R: captured / rechazo con código
    else region = RM
        R-->>POS: awaiting_customer (cajero digita código del terminal)
    else region desconocida
        R-->>POS: 409 VOUCHER_REGION_UNKNOWN (fail-closed)
    end
    R->>DB: estado canónico + evento
```

Lo que **comparte** con los otros partners: contrato de request/response, estados, idempotencia, error normalizado, voucher interno, conciliación, auditoría, RLS y tenant.

Lo que **cambia**: el rail (API vs terminal), los límites (200 CLP mínimo, 99 tx/día), el identificador de comercio (`MID` Edenred vs `RUT` Pluxee) y el `client_id`/tenant de Edenred Connect (`cl-ben-junaeb`).

#### 3.5.4 Qué hay que ajustar en §1 (recomendación, no edición)

| Punto de §1 | Situación | Recomendación |
|---|---|---|
| Q1 (canal de JUNAEB) | **Respondida** (Pluxee RM / Edenred regiones) | Cerrar Q1 y reemplazar "integration_mode queda `manual` hasta saberlo" por el ruteo de §3.2 |
| S12 (JUNAEB mismo pipeline) | Parcialmente falso | "Mismo contrato, dos rails según región" |
| `voucher_partners.integration_mode` (un solo valor por partner) | JUNAEB necesita **dos** | Mantener `JUNAEB` como código de catálogo/reporting y resolver el rail en `voucher_merchants.metadata.rail` (`edenred_edps` \| `pluxee_terminal`) + `settings.region`. Alternativa: dos filas de catálogo (`JUNAEB_EDENRED`, `JUNAEB_PLUXEE`), pero rompe el `paymentMethod` del POS. **Preferida: metadata + región.** |
| `supports_cancel` / `supports_refund` de Pluxee | Se asumían `true` por default | `false` para Pluxee (`manual`): no hay API para anular/reembolsar; se registra el evento manual |
| `ref_type` de `voucher_merchants` | Ya contempla `mid` / `rut` / `codigo_programa` | JUNAEB-Edenred usa `mid` (MID del producto Junaeb); JUNAEB-Pluxee usa `rut` |

---

### 3.6 Contrato interno normalizado

<a id="contrato"></a>

#### 3.6.1 Principios

1. **El POS no conoce partners.** Envía `paymentMethod` (`EDENRED` \| `PLUXEE` \| `JUNAEB`) + montos. El ruteo a un adaptador es del servidor (§3.2).
2. **Un solo request/response** para los tres partners, en **CLP entero**. La conversión a centavos es privada del adaptador Edenred.
3. **Los estados son los de §1.3**, sin traducción local: `solicitada`, `autorizada`, `consumida`, `rechazada`, `incierta`, `anulada`, `expirada`, `conciliada`, `con_diferencia`.
4. **Toda operación es idempotente** por `idempotency_key` (uuid v4 generada por el POS y persistida en su outbox **antes** del primer intento, §1.6 capa 1).
5. **El adaptador declara capacidades y la UI decide con ellas.** Prohibido `if (partner === 'EDENRED')` en el POS o en la API route.
6. **El adaptador no lanza excepciones hacia la API**: devuelve un resultado tipado. Un timeout no es una excepción: es `incierta`.
7. **El adaptador sólo habla con el partner; la API sólo persiste.** Nada de lógica de negocio repartida.

#### 3.6.2 Tipos (propuesta, no implementar)

```ts
// Ruta sugerida: src/lib/vouchers/contract.ts
// Alineado con §1 (store_id, CLP entero, estados) y con voucher_transactions (§1.2.4).

export type PartnerCode = 'EDENRED' | 'PLUXEE' | 'JUNAEB'
export type PartnerEnvironment = 'uat' | 'prod'
export type IntegrationMode = 'api_directa' | 'adquirente' | 'manual'
export type VoucherMethod = 'EDENRED' | 'PLUXEE' | 'JUNAEB'   // = VOUCHER_METHODS del POS

/** Estados canónicos = §1.3. No agregar ninguno acá sin migrar el CHECK. */
export type VoucherStatus =
  | 'solicitada' | 'autorizada' | 'consumida' | 'anulada'
  | 'rechazada' | 'expirada' | 'incierta' | 'conciliada' | 'con_diferencia'

/** Qué debe hacer el POS con el resultado. Evita que la UI interprete códigos. */
export type PosAction =
  | 'close_sale'           // cobrado: cerrar la venta
  | 'ask_customer'         // mostrar challenge y esperar al cliente
  | 'ask_cashier'          // pedir un dato al cajero (código del terminal)
  | 'retry_later'          // reintentar la misma operación (sólo lecturas o comando idempotente)
  | 'choose_other_method'  // ofrecer otro medio de pago
  | 'hold_for_review'      // incierta: NO cerrar, NO recobrar, resolver por consulta
  | 'block_and_alert'      // configuración/afiliación: bloquear y avisar

export interface MerchantContext {
  storeId: string                  // stores.id — derivado de withAuth(), nunca del body
  partner: PartnerCode
  environment: PartnerEnvironment  // uat | prod
  partnerMerchantRef: string       // MID | RUT | código de programa (§1.2.2)
  merchantRowId: string            // voucher_merchants.id (FK compuesta)
  terminalRef?: string             // voucher_terminals.partner_terminal_ref
  capabilities: PartnerCapabilities
}

export interface PartnerCapabilities {
  integrationMode: IntegrationMode
  requiresTerminal: boolean
  supportsBalanceQuery: boolean
  supportsCancel: boolean
  supportsRefund: boolean
  supportsPartialRefund: boolean
  supportsMixedPayment: boolean          // cubrir parte del ticket y cobrar el resto por otro medio
  customerInteraction: 'none' | 'qr' | 'terminal' | 'app' | 'cashier_entry'
  reconciliation: 'api' | 'file' | 'manual'
  defaultAuthTtlSeconds: number
}

export interface AuthorizeRequest {
  merchant: MerchantContext
  orderId: string
  idempotencyKey: string       // uuid v4, ya persistida por el POS
  correlationId: string
  amountTotalClp: number
  amountVoucherClp: number     // 1..9_999_999_999
  amountOtherClp: number
  ticketNumber: string         // ≤6 para POS Integrado; ≤40 para order_ref de EDPS
}

export interface CustomerChallenge {
  kind: 'qr' | 'deep_link' | 'terminal_prompt' | 'cashier_entry'
  // Para 'qr'/'deep_link': URL o payload; NUNCA tokens ni credenciales
  actionUrl?: string
  instructions: string         // texto para el cajero/cliente, sin datos sensibles
  expiresAt: string
}

export type AuthorizeResult =
  | { status: 'consumida'; partnerTransactionId: string; partnerAuthorizationCode?: string;
      capturedAmountClp: number; receipt?: PartnerReceipt }
  | { status: 'autorizada'; partnerTransactionId: string; expiresAt: string }
  | { status: 'awaiting_customer'; challenge: CustomerChallenge }   // en DB la fila sigue 'solicitada'
  | { status: 'rechazada'; error: NormalizedError }
  | { status: 'incierta'; error: NormalizedError; reconcileAfterMs: number }

/** Códigos de §3.7.1. Cualquier código nuevo obliga a actualizar la tabla y los tests. */
export type VoucherErrorCode =
  | 'CUSTOMER_AUTH_REQUIRED' | 'CUSTOMER_AUTH_FAILED' | 'CUSTOMER_AUTH_EXPIRED'
  | 'MERCHANT_NOT_ENROLLED' | 'PRODUCT_NOT_ENABLED'
  | 'CARD_BLOCKED' | 'CARD_NOT_ACTIVE' | 'CARD_READ_ERROR'
  | 'INSUFFICIENT_FUNDS' | 'AMOUNT_BELOW_MIN' | 'AMOUNT_ABOVE_MAX'
  | 'DAILY_LIMIT_REACHED' | 'ORDER_LIMIT_EXCEEDED'
  | 'DUPLICATE_TRANSACTION' | 'DECLINED' | 'NOT_AUTHORIZED'
  | 'PARTIAL_NOT_ALLOWED' | 'TX_NOT_FOUND' | 'INVALID_REQUEST'
  | 'PROVIDER_TIMEOUT' | 'PROVIDER_UNAVAILABLE' | 'PROVIDER_RATE_LIMITED' | 'PROVIDER_INTERNAL'
  | 'TERMINAL_NOT_READY' | 'TERMINAL_COMM_ERROR' | 'PRINTER_ERROR'
  | 'UNSUPPORTED_OPERATION' | 'UNKNOWN_RESULT'
  | 'VOUCHER_REGION_UNKNOWN' | 'VOUCHER_PARTNER_NOT_ENABLED'

/** Comprobante que devuelve el partner (datos no sensibles) para el voucher interno. */
export interface PartnerReceipt {
  partnerRef: string
  issuedAt: string
  lines?: string[]      // texto ya formateado por el partner, sin PAN
  printUrl?: string
}

export interface NormalizedError {
  code: VoucherErrorCode
  retryable: boolean
  posAction: PosAction
  userMessage: string          // es-CL, sin datos del cliente
  partnerCode?: string         // p. ej. 'INVALID_MERCHANT'
  partnerHttpStatus?: number
  providerRequestId?: string   // para soporte con el partner
  balanceAvailableClp?: number // si el partner informó saldo
}

export interface StatusQuery {
  storeId: string
  voucherTransactionId: string
  partnerTransactionId?: string
  orderRef?: string
  idempotencyKey: string
}

export interface RefundCommand {
  storeId: string
  originalTransactionId: string      // voucher_transactions.id (kind='cobro', consumida)
  partnerTransactionId: string
  amountClp: number                  // debe igualar el capturado
  idempotencyKey: string
}

export type CommandResult =
  | { status: 'ok'; partnerRef?: string; amountClp: number; at: string }
  | { status: 'rechazada'; error: NormalizedError }

export interface CashierEvidenceCommand {
  storeId: string
  voucherTransactionId: string
  idempotencyKey: string
  authorizationCode: string          // 4..12 alfanumérico
  last4?: string                     // exactamente 4 dígitos, opcional
}

export interface ManualRejectCommand {
  storeId: string
  voucherTransactionId: string
  idempotencyKey: string
  reason: ManualRejectReason
  note?: string                      // texto libre saneado, sin datos del cliente
}

export interface VoucherAdapter {
  readonly partner: PartnerCode
  readonly integrationMode: IntegrationMode

  capabilities(ctx: MerchantContext): PartnerCapabilities
  /** Verificación barata de configuración (MID/RUT/terminal) antes de habilitar el método. */
  preflight(ctx: MerchantContext): Promise<{ ok: true } | { ok: false; error: NormalizedError }>

  authorize(req: AuthorizeRequest): Promise<AuthorizeResult>
  getStatus(q: StatusQuery): Promise<AuthorizeResult | { status: 'no_existe' }>
  refund(r: RefundCommand): Promise<CommandResult>

  /** Sólo implementado por adaptadores `manual` (Pluxee). Edenred no lo implementa. */
  submitCashierEvidence?(c: CashierEvidenceCommand): Promise<AuthorizeResult>
  /** Sólo `manual`: el cajero confirma que el terminal rechazó (sin código). */
  rejectManually?(c: ManualRejectCommand): Promise<AuthorizeResult>

  importSettlement?(range: { storeId: string; from: string; to: string }):
    Promise<{ batchId: string; matched: number; differences: number }>
  healthCheck(): Promise<{ ok: boolean; detail?: string }>
}

export type ManualRejectReason =
  | 'SIN_SALDO' | 'RECHAZO_TERMINAL' | 'CLIENTE_CANCELO' | 'OTRO'
```

#### 3.6.3 Matriz operación → partner

| Operación del contrato | Edenred (EDPS) | Pluxee (manual) | JUNAEB regiones (Edenred) | JUNAEB RM (Pluxee) |
|---|---|---|---|---|
| `preflight` | `estimate-charge` por monto mínimo (valida MID activo) | verifica `voucher_terminals.is_active` + RUT | ídem Edenred | ídem Pluxee |
| `authorize` | `POST /v2/transactions` (single messaging) | devuelve `awaiting_customer{cashier_entry}` | ídem Edenred, producto Junaeb | ídem Pluxee |
| `submitCashierEvidence` | **no aplica** | registra código y consume | **no aplica** | registra código y consume |
| `getStatus` | búsqueda/consulta por `order_ref` (**endpoint a confirmar**, P3) | no existe: se resuelve por conciliación | ídem Edenred | ídem Pluxee |
| `refund` | `POST .../actions/refund` (total) | **no** (portal del operador) | ídem Edenred | **no** |
| `balance` | `GET /v2/users/{username}` + `estimate-charge` | **no** | ídem Edenred | **no** |
| `importSettlement` | archivo/API (formato a confirmar) | archivo del portal | ídem Edenred | ídem Pluxee |
| `healthCheck` | GET barato + estado de token | estado del binding de terminal | ídem Edenred | ídem Pluxee |

#### 3.6.4 Correspondencia resultado ↔ §1.3

| `AuthorizeResult.status` | Estado en `voucher_transactions` | Escrituras obligatorias |
|---|---|---|
| `autorizada` | `autorizada` | `partner_transaction_id`, `authorized_at`, `expires_at`, evento `AUTORIZACION` |
| `consumida` | `consumida` | `partner_transaction_id`, `consumed_at`, `payment_id` (al asentar), evento `CAPTURA` |
| `awaiting_customer` | `solicitada` (sin cambio) | nada más que el request del challenge en `metadata` (sin datos sensibles) |
| `rechazada` | `rechazada` | `status_reason`, `partner_error_code`, evento `RECHAZO` |
| `incierta` | `incierta` | `partner_error_code`, evento `CONSULTA`/transición, **nunca** `rechazada` |

#### 3.6.5 Capacidades declaradas por partner (valores propuestos)

| Capacidad | `EDENRED` | `PLUXEE` | `JUNAEB` (RM) |
|---|---|---|---|
| `integrationMode` | `api_directa` | `manual` (recomendado; `adquirente` sólo si hay API) | `manual` |
| `requiresTerminal` | `false` | `true` | `true` |
| `supportsBalanceQuery` | `true` | `false` | `false` |
| `supportsCancel` | `false` (Chile auto-captura) | `false` | `false` |
| `supportsRefund` | `true` (total) | `false` | `false` |
| `supportsPartialRefund` | `false` | `false` | `false` |
| `supportsMixedPayment` | `true` | `true` (dos cobros separados) | `true` |
| `customerInteraction` | `qr` \| `deep_link` (P1) | `cashier_entry` | `cashier_entry` |
| `reconciliation` | `file` (API a confirmar) | `file` + cierre de terminal | `file` + cierre de terminal |
| `defaultAuthTtlSeconds` | 300 (el partner no lo informa; configurable) | 900 (ventana para digitar el código) | 900 |

#### 3.6.6 Ejemplo canónico (request/response que ve el POS)

```json
// POST /api/vouchers/authorize
{
  "payment_method": "EDENRED",
  "order_id": "0b0b8d0e-2f7b-4f1e-9b1e-2c9a0f5d1a11",
  "idempotency_key": "6f1c2b9e-6f4a-4c2e-9a1b-3d5e7f9a0b1c",
  "amount_total_clp": 42500,
  "amount_voucher_clp": 30000,
  "amount_other_clp": 12500,
  "ticket_number": "A18432"
}
```

```json
// 200 — cobrado
{
  "voucher_transaction_id": "9a7e5c1d-...",
  "status": "consumida",
  "partner": "EDENRED",
  "partner_transaction_id": "b9064d12-93f9-46bf-921b-11f24e58e5b2",
  "partner_authorization_code": "752947",
  "amount_voucher_clp": 30000,
  "captured_at": "2026-12-01T12:00:03Z",
  "pos_action": "close_sale",
  "replayed": false
}
```

```json
// 200 — hace falta el cliente (Edenred) o el cajero (Pluxee)
{
  "voucher_transaction_id": "9a7e5c1d-...",
  "status": "solicitada",
  "partner": "PLUXEE",
  "pos_action": "ask_cashier",
  "challenge": {
    "kind": "cashier_entry",
    "instructions": "Cobra $30.000 en el terminal con producto Pluxee e ingresa el código de autorización.",
    "expires_at": "2026-12-01T12:15:00Z"
  }
}
```

```json
// 200 — resultado incierto (timeout): el POS NO debe cerrar ni recobrar
{
  "voucher_transaction_id": "9a7e5c1d-...",
  "status": "incierta",
  "partner": "EDENRED",
  "pos_action": "hold_for_review",
  "error": {
    "code": "PROVIDER_TIMEOUT",
    "retryable": false,
    "user_message": "No pudimos confirmar el cobro con Edenred. La venta quedó en revisión; no vuelvas a cobrar con voucher.",
    "reconcile_after_ms": 300000
  }
}
```

#### 3.6.7 Reglas de las referencias

| Dato | Regla | Por qué |
|---|---|---|
| `ticketNumber` | ≤ 6 caracteres para POS Integrado; ≤ 40 para `order_ref` EDPS | Límites de cada protocolo |
| `order_ref` EDPS | `YH-` + primeros 8 del `idempotency_key` + `-` + intento (≤ 40). **Nuevo en cada transacción** | La doc exige que cambie; sirve para buscar en el portal |
| `idempotency_key` | uuid v4 del POS; **nunca** derivada de datos del cliente | Unicidad y no adivinable |
| `partner_transaction_id` (manual) | Código de autorización normalizado (mayúsculas, sin espacios) | Es la única llave de match que da el terminal |

---

### 3.7 Catálogo de errores normalizado

<a id="errores"></a>

#### 3.7.1 Taxonomía canónica

`retryable` se refiere a **reintentar automáticamente la misma operación**. En cobros, casi todo es `false` porque el reintento es una decisión de negocio, no de red.

| # | `code` | Significado | `retryable` | `posAction` |
|---|---|---|---|---|
| 1 | `CUSTOMER_AUTH_REQUIRED` | Falta la autenticación del tarjetahabiente | no | `ask_customer` |
| 2 | `CUSTOMER_AUTH_FAILED` | Credenciales, 2FA o PIN inválidos | no | `ask_customer` |
| 3 | `CUSTOMER_AUTH_EXPIRED` | Token vencido o revocado (renovar 1 vez) | sí (sólo 1) | `ask_customer` |
| 4 | `MERCHANT_NOT_ENROLLED` | MID/RUT inválido, contrato o afiliación cancelada | no | `block_and_alert` |
| 5 | `PRODUCT_NOT_ENABLED` | Producto no habilitado para ese comercio/terminal/tarjeta | no | `choose_other_method` |
| 6 | `CARD_BLOCKED` | Tarjeta bloqueada, robada, cancelada o cuenta bloqueada | no | `choose_other_method` |
| 7 | `CARD_NOT_ACTIVE` | Sin tarjeta activa, no activada, vencida o no encontrada | no | `choose_other_method` |
| 8 | `CARD_READ_ERROR` | Error de lectura de banda/chip | sí (1 vez) | `ask_customer` |
| 9 | `INSUFFICIENT_FUNDS` | Saldo insuficiente | no | `choose_other_method` (ofrecer mixto con el saldo) |
| 10 | `AMOUNT_BELOW_MIN` | Monto bajo el mínimo del producto | no | `choose_other_method` |
| 11 | `AMOUNT_ABOVE_MAX` | Monto sobre el máximo del producto | no | `choose_other_method` (mixto) |
| 12 | `DAILY_LIMIT_REACHED` | Tope diario de operaciones | no | `choose_other_method` |
| 13 | `ORDER_LIMIT_EXCEEDED` | Límite por operación/patrón de consumo | no | `choose_other_method` |
| 14 | `DUPLICATE_TRANSACTION` | El partner detectó la misma transacción | no (pero si es **nuestro** reintento, devolver la original) | `hold_for_review` |
| 15 | `DECLINED` | Rechazo del emisor sin motivo expuesto | no | `choose_other_method` |
| 16 | `NOT_AUTHORIZED` | Estado de transacción incompatible con la operación | no | `hold_for_review` |
| 17 | `PARTIAL_NOT_ALLOWED` | El partner no permite parcialidad | no | `choose_other_method` |
| 18 | `TX_NOT_FOUND` | La transacción no existe en el partner | no | `hold_for_review` |
| 19 | `INVALID_REQUEST` | Contrato roto, bug o configuración (IP/MAC, moneda, período) | no | `block_and_alert` |
| 20 | `PROVIDER_TIMEOUT` | Sin respuesta en el presupuesto | **no en cobro** (⇒ `incierta`); sí en lecturas | `hold_for_review` |
| 21 | `PROVIDER_UNAVAILABLE` | 5xx / `BAD_GATEWAY` / caída | sí con backoff (lecturas); cobro ⇒ `incierta` | `retry_later` |
| 22 | `PROVIDER_RATE_LIMITED` | `429 TOO_MANY_REQUEST` | sí, backoff mayor | `retry_later` |
| 23 | `PROVIDER_INTERNAL` | `500 INTERNAL_ERROR` / `GENERIC_ERROR` | ídem 21 | `retry_later` |
| 24 | `TERMINAL_NOT_READY` | Cierre pendiente, llaves, TID, pinpad, BITMAP | no (acción del cajero) | `block_and_alert` |
| 25 | `TERMINAL_COMM_ERROR` | Sin tono, conexión fallida | sí (1 reintento del mensaje) | `retry_later` |
| 26 | `PRINTER_ERROR` | Sin papel o error de impresión | no | `block_and_alert` |
| 27 | `UNSUPPORTED_OPERATION` | Operación no soportada por ese rail | no | `choose_other_method` |
| 28 | `UNKNOWN_RESULT` | Respuesta ilegible o timeout sin conclusión | no (se resuelve por consulta) | `hold_for_review` |
| 29 | `VOUCHER_REGION_UNKNOWN` | JUNAEB sin región configurada | no | `block_and_alert` |
| 30 | `VOUCHER_PARTNER_NOT_ENABLED` | Sin afiliación activa en YAHPOS | no | `block_and_alert` |

#### 3.7.2 Regla de clasificación (importante)

1. **Clasificar por `code`, nunca por HTTP status.** EDPS devuelve el **mismo** error de negocio con `400` o con `500` según el caso (p. ej. `INVALID_MERCHANT`, `TRANSACTION_DUPLICATED`, `INSUFFICIENT_FUNDS` aparecen en ambos).
2. **Leer `meta.messages[]`**: cuando el `code` es genérico (`BAD_REQUEST`, `INVALID_AMOUNT`, `INVALID_CARD`), el `message` desambigua — y aun así puede ser ambiguo (ver tabla 3.7.3).
3. **Nunca propagar el mensaje del partner al cajero tal cual**: puede contener datos del cliente o jerga. Se mapea a `userMessage` (3.7.5) y el crudo va al log saneado.
4. **Si el código no está en la tabla**: `UNKNOWN_RESULT` + `providerRequestId` + alerta. No se inventa un mapeo.

#### 3.7.3 EDPS → canónico

| Códigos EDPS | HTTP típico | Canónico | Nota |
|---|---|---|---|
| `INVALID_MERCHANT`, `CONTRACT_CANCELED`, `FILIATON_CANCELED` | 400/500 | `MERCHANT_NOT_ENROLLED` | "The merchant is not valid, please check the given mid" |
| `PRODUCT_SUB_RED_NOT_FOUND`, `INVALID_PRODUCT`, `INVALID_VOUCHER` | 400/500 | `PRODUCT_NOT_ENABLED` | Producto no habilitado |
| `CARD_NOT_ACTIVE`, `CARD_NOT_ACTIVATED`, `CARD_NOT_FOUND`, `USER_INACTIVE`, `PRECONDITION_FAILED` ("no active cards") | 400/401/412 | `CARD_NOT_ACTIVE` | `USER_INACTIVE` = cuenta del beneficiario inactiva |
| `EXPIRED_CARD` | 500 | `CARD_NOT_ACTIVE` | |
| `CARD_BLOCKED`, `BLOCKED_CARD`, `CARD_CANCELED`, `LOST_CARD`, `ACCOUNT_BLOCKED`, `ACCOUNT_CANCELED`, `ONLINE_TRANSACTIONS_DISABLED` | 400/500 | `CARD_BLOCKED` | |
| `INVALID_CARD` (blocked/canceled/lost/invalid) | 400/500 | `CARD_BLOCKED` | Si el `message` dice "invalid card"/"serial number" ⇒ `CARD_NOT_ACTIVE` |
| `INVALID_CARD_NUMBER`, `BAD_REQUEST` ("CardNumberID is required") | 500 | `INVALID_REQUEST` | Bug de integración, no del cliente |
| `INSUFFICIENT_FUNDS`, `BALANCE_INQUIRY`, `INVALID_AMOUNT` ("Insufficient funds") | 400/500 | `INSUFFICIENT_FUNDS` | |
| `INVALID_AMOUNT` ("Invalid Amount", "amount too small/big") | 400/500 | `AMOUNT_BELOW_MIN` **o** `AMOUNT_ABOVE_MAX` | **Ambiguo**: usar `message` + límites locales (§3.3.6) |
| `LIMIT_EXCEEDED`, `EXCEEDED_LIMIT`, `ACCOUNT_LIMIT_EXCEEDED`, `FIXED_PERIOD_LIMIT_EXCEEDED` | 400/500 | `ORDER_LIMIT_EXCEEDED` | |
| `DAILY_LIMIT_EXCEEDED`, `TRANSACTION_LIMIT_EXCEEDED` | 400/500 | `DAILY_LIMIT_REACHED` | Regla de 99/día en Junaeb |
| `TRANSACTION_DUPLICATED` | 400/500 | `DUPLICATE_TRANSACTION` | **Riesgo**: ver §3.3.3 |
| `DECLINED`, `REQUEST_DENIED`, `TEMPORARY_HOLD`, `ONLINE_AGENT` | 400/500 | `DECLINED` | `TEMPORARY_HOLD` puede permitir reintento al día siguiente |
| `INCORRECT_PIN`, `MAX_TENTATIVES_PIN`, `BAD_REQUEST` ("PIN ERROR"/"PIN required") | 400/500 | `CUSTOMER_AUTH_FAILED` | |
| `LOCKOUT`, `BAD_REQUEST` ("PIN LOCKED", "MAX PIN TRIES EXCEEDED") | 400/500 | `CARD_BLOCKED` | |
| `TRANSACTION_NOT_AUTHORISED`, `TRANSACTION_STATUS_MUST_BE_AUTHORIZED`, `TRANSACTION_STATUS_MUST_BE_CAPTURED`, `INVALID_CAPTURE_MODE` | 400/500 | `NOT_AUTHORIZED` | |
| `PARTIAL_REVERSALS_NOT_ALLOWED`, `PARTIAL_REFUND_NOT_ALLOWED`, `PARTIAL_AUTH_NOT_SUPPORTED` | 400/500 | `PARTIAL_NOT_ALLOWED` | Chile: sin parciales |
| `TRANSACTION_NOT_FOUND`, `ORIGIN_TRANSACTION_ID_NOT_FOUND`, `ORIGINAL_TRANSACTION_NOT_FOUND`, `ORIGINAL_TRANSATION_ERROR`, `NOT_FOUND` | 400/404/500 | `TX_NOT_FOUND` | |
| `REFUND_ERROR` ("Transaction already returned") | 500 | `DUPLICATE_TRANSACTION` | Reembolso idempotente: tratar como éxito si tenemos `refund_id` |
| `INVALID_TOKEN`, `UNAUTHORIZED`, `INVALID_TOKEN_ISSUER`, `EMPTY_AUTHORIZATION_TOKEN` | 400/401/500 | `CUSTOMER_AUTH_EXPIRED` | Renovar token 1 vez (sólo lecturas). `USER_INACTIVE` **no** se mapea acá (ver `CARD_NOT_ACTIVE`) |
| `BAD_REQUEST`, `INVALID_REQUEST`, `INVALID_CURRENCY_CODE`, `INVALID_SEARCH_PERIOD`, `FORBIDDEN` ("INVALID MAC"/"INVALID IP") | 400/403/500 | `INVALID_REQUEST` | IP allowlist (3.3.1) |
| `TOO_MANY_REQUEST` | 429 | `PROVIDER_RATE_LIMITED` | |
| `INTERNAL_ERROR`, `BAD_GATEWAY`, `GENERIC_ERROR`, `INVALID_CONSULT` | 500/502 | `PROVIDER_INTERNAL` | En cobro ⇒ `incierta` |
| `NOT_IMPLEMENTED` | 501 | `UNSUPPORTED_OPERATION` | |
| `AUTH_PENDING` | 200 | **no es error** | `autorizada` con `expires_at` |
| `PARTIAL_AUTH` | 200 | **no es error** | `autorizada` con monto menor; validar contra lo pedido |

#### 3.7.4 POS Integrado (Transbank) → canónico

| Código | Significado (tabla Transbank) | Canónico | Reintento |
|---|---|---|---|
| `00` | Aprobado | — (`consumida`) | — |
| `01` | Rechazado | `DECLINED` | no |
| `02` | Host no responde | `UNKNOWN_RESULT` (si hubo ACK) / `PROVIDER_TIMEOUT` | **no reenviar la venta** |
| `03` | Conexión falló | `TERMINAL_COMM_ERROR` | sí (mensaje no llegó al host) |
| `04` | Transacción ya fue anulada | `DUPLICATE_TRANSACTION` | idempotente: OK |
| `05` | No existe transacción para anular | `TX_NOT_FOUND` | no |
| `06` | Tarjeta no soportada | `PRODUCT_NOT_ENABLED` | no (otro medio) |
| `07` | Transacción cancelada desde el POS | `DECLINED` | no |
| `08` | No puede anular transacción débito | `UNSUPPORTED_OPERATION` | no |
| `09` | Error lectura tarjeta | `CARD_READ_ERROR` | sí (1) |
| `10` | Monto menor al mínimo permitido | `AMOUNT_BELOW_MIN` | no |
| `11` | No existe venta | `TX_NOT_FOUND` | no |
| `12` | Transacción no soportada | `UNSUPPORTED_OPERATION` | no |
| `13` | Debe ejecutar cierre | `TERMINAL_NOT_READY` | no (acción del cajero) |
| `14` | No hay tono | `TERMINAL_COMM_ERROR` | sí (1) |
| `15` | Archivo BITMAP.DAT no encontrado | `TERMINAL_NOT_READY` | no |
| `16` | Error formato respuesta del host | `UNKNOWN_RESULT` | no (reconciliar) |
| `17` | Error en los 4 últimos dígitos | `INVALID_REQUEST` | no |
| `18` | Menú inválido | `TERMINAL_NOT_READY` | no |
| `19` | `ERROR_TARJ_DIST` | `CARD_READ_ERROR` | sí (1) |
| `20` | Tarjeta inválida | `CARD_NOT_ACTIVE` | no |
| `21` | Anulación no permitida | `UNSUPPORTED_OPERATION` | no |
| `22` | `TIMEOUT` | `UNKNOWN_RESULT` | **no reenviar la venta** |
| `24` | Impresora sin papel | `PRINTER_ERROR` | no |
| `25` | Fecha inválida | `TERMINAL_NOT_READY` | no |
| `26` | Debe cargar llaves | `TERMINAL_NOT_READY` | no |
| `27` | Debe actualizar | `TERMINAL_NOT_READY` | no |
| `60` | Error en número de cuotas | `INVALID_REQUEST` | no |
| `65` | Problema con el pinpad interno | `TERMINAL_NOT_READY` | no |
| `67` | Error genérico al ingresar montos | `INVALID_REQUEST` | no |
| `68` | Campo de boleta excede 6 caracteres | `INVALID_REQUEST` | no (arreglar `ticketNumber`) |
| `70` | Error de largo de campo de impresión | `PRINTER_ERROR` | no |
| `71` | Monto de venta debe ser > 0 | `AMOUNT_BELOW_MIN` | no |
| `72` | Terminal ID no configurado | `TERMINAL_NOT_READY` | no |
| `73`, `75`, `76`, `77` | Debe ejecutar cierre / superó máximo de ventas | `TERMINAL_NOT_READY` | no |
| `74` | Comercio no tiene tarjetas configuradas | `MERCHANT_NOT_ENROLLED` | no |
| `78`–`82` | **Mensajes intermedios** (lectura, monto, cuotas, PIN, envío al host) | — (`awaiting_customer`) | — |
| `88` | Declinada | `DECLINED` | no |
| `93` | Error al procesar respuesta | `UNKNOWN_RESULT` | no (reconciliar) |
| `94` | Error al imprimir TASA | `PRINTER_ERROR` | no |

#### 3.7.5 Mensajes al usuario (es-CL, sin datos del cliente)

| `code` | Mensaje sugerido al cajero |
|---|---|
| `MERCHANT_NOT_ENROLLED` | "Este comercio no está habilitado para este voucher. Avisá al administrador." |
| `PRODUCT_NOT_ENABLED` | "El voucher no está habilitado en este terminal. Probá con otro medio." |
| `INSUFFICIENT_FUNDS` | "Saldo insuficiente. Podés cobrar el saldo disponible y el resto por otro medio." |
| `AMOUNT_BELOW_MIN` | "El monto es menor al mínimo permitido para este voucher." |
| `AMOUNT_ABOVE_MAX` | "El monto supera el máximo por operación. Dividí el cobro." |
| `DAILY_LIMIT_REACHED` | "El cliente alcanzó el límite de operaciones del día." |
| `CARD_BLOCKED` / `CARD_NOT_ACTIVE` | "El voucher no está habilitado. El cliente debe revisar su cuenta con el operador." |
| `DUPLICATE_TRANSACTION` | "Esta operación ya fue registrada. Verificá antes de volver a cobrar." |
| `PROVIDER_TIMEOUT` / `UNKNOWN_RESULT` | "No pudimos confirmar el cobro. La venta queda en revisión: **no vuelvas a cobrar con voucher**." |
| `PROVIDER_UNAVAILABLE` | "El proveedor no responde. Podés cobrar con otro medio." |
| `TERMINAL_NOT_READY` | "El terminal necesita atención (cierre/llaves/impresora). Llamá a soporte." |
| `VOUCHER_REGION_UNKNOWN` | "Falta configurar la región de la tienda para cobrar JUNAEB." |

---

### 3.8 Timeouts, reintentos e idempotencia

<a id="timeouts"></a>

#### 3.8.1 Presupuestos por operación

| Operación | Conectar | Leer | Intentos | Backoff | Presupuesto | Si se agota |
|---|---|---|---|---|---|---|
| `balance` / `estimate-charge` | 2 s | 4 s | 2 | 250 ms, 1 s | 6 s | `retry_later`; no bloquea |
| `authorize` EDPS | 2 s | 8 s | **1** | — | 12 s | `incierta` (`hold_for_review`) |
| `getStatus` | 2 s | 5 s | 3 | 1 s, 3 s | 15 s | sigue `incierta`; reintenta el job |
| `refund` | 2 s | 8 s | 2 | 2 s | 20 s | `refund_pending` + conciliación |
| Venta terminal (`0200`) | — | ACK 2 s + respuesta 30 s | 3 envíos de mensaje (2 reintentos por `<NAK>`) | — | 45 s | `incierta`; **nunca** reenviar la venta |
| `importSettlement` | 10 s | 60 s | 2 | 10 s | 2 min | job reintenta |

Los valores salen de los protocolos (EDPS es HTTP; POS Integrado documenta `<NAK>` con 2 reintentos y reenvío de la **respuesta** a los ~10 s). **Son objetivos a validar en UAT**, no medidos aún.

#### 3.8.2 Reglas de oro

<a id="reglas-reintento"></a>

1. **Nunca reintentar a ciegas un `POST` que mueve dinero.** Sólo `GET`/consultas y comandos idempotentes por diseño (refund con `refund_id` conocido).
2. **Persistir la intención antes de llamar** (write-ahead, §1.6): una fila `solicitada` con `idempotency_key` y `request_fingerprint`. Si el proceso muere, queda la fila, no un cobro invisible.
3. **Timeout de cobro ⇒ `incierta`.** Jamás `rechazada` (§1.3: marcarlo rechazado es la causa clásica de doble cobro).
4. **`incierta` bloquea la misma orden** (§1.6 capa 3 / I2): no se puede crear otro cobro de ese partner para esa orden hasta resolverla.
5. **La deduplicación del partner es un riesgo, no una garantía** (EDPS deduplica por `username/amount/MID`, no por `order_ref`).
6. **Reintento con clave nueva sólo después de resolver** y, para Edenred, sólo después de la ventana de deduplicación (P2).
7. **Circuit breaker:** N fallos consecutivos ⇒ abrir el circuito y **ofrecer otro medio**; el voucher nunca debe bloquear la venta (ver 3.9.2).

#### 3.8.3 Algoritmo de un cobro (lo que implementa la API)

1. `withAuth()` → roles de staff; `storeId` de la sesión (nunca del body).
2. Validar body con zod: `payment_method`, `idempotency_key` (uuid), montos enteros CLP, `ticket_number`, `order_id`.
3. Calcular `request_fingerprint` (SHA-256 canónico).
4. `INSERT ... ON CONFLICT (store_id, idempotency_key) DO NOTHING RETURNING id`.
   - Insistió con **fingerprint igual** ⇒ `200` con la misma transacción (`replayed: true`).
   - Fingerprint **distinto** ⇒ `409 IDEMPOTENCY_KEY_REUSED`.
5. Preflight fail-closed: afiliación activa (`VOUCHER_PARTNER_NOT_ENABLED`), terminal activo si `requires_terminal`, región si es JUNAEB.
6. Resolver adaptador y capacidades (§3.2). Validar límites locales (§3.3.6) y `amount_voucher + amount_other = amount_total`.
7. Llamar `authorize()` con presupuesto de 3.8.1.
8. Persistir estado + evento en **una** transacción SQL (trigger §1.7). Si `consumida`, crear el `payment_id`.
9. Responder `AuthorizeResult` (incluye `pos_action`).

#### 3.8.4 Resolución de `incierta`

<a id="resolver-incierta"></a>

| Ventana desde el timeout | Acción automática | Acción humana |
|---|---|---|
| 0–5 min | Nada: puede seguir en vuelo | Ninguna. El POS muestra "en revisión" |
| 5 min | Job `getStatus`/consulta por `order_ref` | — |
| Aparece `captured` | `incierta → consumida` + evento `CONSULTA` | — |
| No aparece y venció la ventana de dedupe | `incierta → autorizada a reintentar` con **clave nueva** | El cajero/supervisor confirma el reintento |
| 24 h sin resolver | Pasa a `con_diferencia` y entra a la cola de conciliación | Operaciones con el reporte del partner |
| Aparece `refunded`/`cancelled` | `incierta → anulada` | — |

```mermaid
sequenceDiagram
    autonumber
    participant JOB as Job de resolución
    participant DB as Supabase
    participant PS as Partner (EDPS / consulta)

    JOB->>DB: toma inciertas > 5 min (FOR UPDATE SKIP LOCKED)
    JOB->>PS: consulta por order_ref / authorization_id
    alt capturada
        PS-->>JOB: captured
        JOB->>DB: incierta → consumida (idempotente)
    else no existe y venció ventana
        JOB->>DB: incierta → estado que habilita reintento (auditado)
    else error/timeout
        JOB->>DB: reprograma con backoff (máx. 24 h)
    end
```

#### 3.8.5 Circuit breaker y fallback

| Estado | Disparador | Comportamiento |
|---|---|---|
| Cerrado | normal | Se llama al partner |
| Abierto | 5 fallos de infraestructura consecutivos (`PROVIDER_UNAVAILABLE`/`PROVIDER_INTERNAL`/timeouts) en 2 min | No se llama; el método se muestra **deshabilitado** con aviso; el POS ofrece los otros medios |
| Semi-abierto | tras 60 s | Una llamada de sonda (`balance`/`healthCheck`); si responde, cerrar |

El circuit breaker **no** se dispara por errores de negocio (`INSUFFICIENT_FUNDS`, `CARD_BLOCKED`, `DECLINED`): esos son respuestas válidas, no fallas de infraestructura.

---

### 3.9 Requisitos no funcionales

<a id="nfr"></a>

#### 3.9.1 Latencia

| Tramo | Objetivo | Nota |
|---|---|---|
| POS → API (`authorize` interno) | p95 ≤ 300 ms | sin contar al partner |
| `estimate-charge` EDPS | p95 ≤ 1,5 s | |
| `POST /v2/transactions` EDPS | p95 ≤ 3 s | |
| Cobro completo Edenred (sin tiempo del cliente) | p95 ≤ 6 s | estimate + payment + escritura |
| Cobro completo con autenticación del cliente | p50 ≤ 25 s · p95 ≤ 60 s | Incluye tiempo **humano**; no es SLA de sistema |
| Venta en terminal (Pluxee/tarjeta) | p95 ≤ 30 s | Depende del cliente y del terminal |
| Registro manual Pluxee (digitar código) | p95 ≤ 20 s | Operativo, no técnico |

**Regla de UX:** a los 5 s sin respuesta, el POS muestra "procesando con el proveedor" y **deshabilita** el botón de cobro; a los 12 s pasa a "en revisión" (nunca a "rechazado"). Estos objetivos **no están medidos**: se validan en UAT.

#### 3.9.2 Disponibilidad y degradación (fallback)

| Situación | Comportamiento del POS | Datos |
|---|---|---|
| Partner caído / circuito abierto | Método deshabilitado con aviso; resto de medios normal | `voucher_circuit_state` |
| Timeout en un cobro puntual | `incierta`; **no** se ofrece recobrar la misma orden; sí se ofrece cerrar por otro medio **después** de resolver | §3.8.4 |
| Terminal apagado o sin red | Modo manual: si el cajero **ya** cobró, puede registrar el código; si no, no se puede cobrar | `TERMINAL_NOT_READY` |
| POS sin internet | **Vouchers no disponibles** (fail-closed): requieren servidor y partner. El modo offline actual sólo debe permitir efectivo/tarjeta externa | Regla explícita |
| Partner con 5xx sostenido | Alerta + degradar; nunca reintentar en loop | §3.8.5 |
| Afiliación desactivada | Bloqueo local antes de llamar | `VOUCHER_PARTNER_NOT_ENABLED` |

**Principio:** un problema de voucher **nunca** debe impedir cobrar por otro medio. El fallback es de la UI, pero la decisión (`pos_action = choose_other_method`) la da el contrato.

#### 3.9.3 Idempotencia y anti doble cobro

Se implementa en §1.6 (4 capas). Lo que agrega esta sección:

| Capa | Regla del adaptador |
|---|---|
| 1 (transporte) | `idempotency_key` se manda como `order_ref` derivado; al repetir, **misma** clave ⇒ misma respuesta |
| 2 (partner) | `partner_transaction_id` único por `(partner, environment)`; si el partner repite el id, es evento de conciliación |
| 3 (orden) | `incierta` abierta bloquea nuevo cobro de ese partner para la orden |
| 4 (comandos) | `refund` idempotente por `(reverses_transaction_id)`; reimportar liquidación no duplica |

#### 3.9.4 Logging sin datos sensibles

| Prohibido loguear/persistir | Permitido |
|---|---|
| PAN o número de tarjeta | `store_id`, `partner`, `environment` |
| RUT/`username` Edenred en claro | `partner_merchant_ref` (MID/RUT del **comercio**, no del cliente) |
| `access_token`, `refresh_token`, `client_secret` | `idempotency_key`, `correlation_id` |
| `authorization_code` OAuth de Edenred (el `code` de un solo uso) | `authorization_id` / `capture_id` / `refund_id` del partner |
| Nombre del beneficiario, datos del cliente | Montos CLP y del partner, `partner_error_code` |
| Cuerpo crudo del request de pago | Código HTTP, latencia, `providerRequestId` |
| — | `last4` enmascarado y `voucher_ref_hmac` (D6) |

Reglas:

- El log del adaptador es **estructurado** (JSON) y pasa por un **sanitizador** con lista de campos prohibidos; si un campo no está en la allowlist, no se emite.
- **Nunca** se loguea el request/response crudo del partner en producción; en UAT, sólo con `DEBUG_PARTNER_PAYLOADS` y retención corta.
- Retención de logs operativos: **30–90 días** (a definir por Infra). `voucher_events` queda sin purga hasta que se defina legalmente (Q8 de §1.12).
- `metadata` de `voucher_transactions` sólo guarda datos del ticket (`order_ref`, `capture_id`, `ticket_print_id`), nunca del cliente.

#### 3.9.5 Observabilidad

| Métrica | Tipo | Para qué |
|---|---|---|
| `voucher_authorize_total{partner,outcome}` | contador | Tasa de éxito/rechazo/incierta por partner |
| `voucher_authorize_latency_ms{partner}` | histograma | p50/p95/p99 (§3.9.1) |
| `voucher_incierta_open{partner}` | gauge | Backlog de resultados sin resolver |
| `voucher_duplicate_total{partner}` | contador | Detectar la trampa de dedupe (3.3.3) |
| `voucher_settlement_unmatched_total{partner}` | contador | Diferencias de conciliación |
| `voucher_circuit_state{partner}` | gauge | 0 cerrado / 1 semi / 2 abierto |
| `voucher_auth_failures_ratio{partner}` | ratio | Credenciales vencidas o mal configuradas |

| Alerta | Umbral sugerido |
|---|---|
| `incierta` sin resolver | > 5 en 1 h ⇒ aviso; > 20 ⇒ crítico |
| Circuito abierto | > 5 min ⇒ aviso a soporte |
| Diff de conciliación | cualquier batch `con_diferencias` al cierre del día |
| Fallos de autenticación | > 30 % en 15 min ⇒ revisar credenciales/rotación |
| `DUPLICATE_TRANSACTION` | > 3 en 1 h en una tienda ⇒ revisar flujo del POS |

#### 3.9.6 Seguridad

- **Secretos sólo en el servidor** (§1.0 D5) y por ambiente; rotación documentada; nunca en `NEXT_PUBLIC_*`.
- **Tokens del cliente**: `access_token` en memoria; `refresh_token` cifrado en reposo si se persiste (decisión de Infra, P9). Nunca al navegador.
- **Escrituras**: sólo `service_role` desde API route con `withAuth()` (§1.0 D8); `store_id` de la sesión.
- **RLS**: el adaptador no puede leer datos de otra tienda; los `SELECT` de soporte filtran por `store_id` (§1.5).
- **Rate limiting** por tienda (p. ej. 30 cobros/min) para respetar `429` del partner y evitar abuso.
- **IP allowlist** del egress (3.3.1) antes de producción.
- **Auditoría del modo manual**: quién digitó cada código (`created_by` + evento) y quién autorizó anulaciones (PIN de supervisor).
- **Sin secretos en logs** (§3.9.4) y sin PII en `voucher_events` (§1.7).

#### 3.9.7 Cierre de caja y conciliación

<a id="cierre"></a>

| Regla | Detalle |
|---|---|
| Qué suma al cierre | Vouchers `consumida` (con `partner_transaction_id`), igual que efectivo/tarjeta |
| Qué **no** suma | `solicitada`, `incierta`, `autorizada` sin captura, `rechazada` |
| Qué se muestra aparte | Cola "pendientes de resolver" con antigüedad y dueño |
| Conciliación | Posterior al cierre; `match` / `monto_distinto` / `solo_en_partner` / `solo_en_yahpos` (§3.3.5) |
| Cierre del terminal | Se exige `0500` cuando la vía es POS Integrado; sin cierre puede rechazar ventas (`13`) |
| Diferencia con el terminal | `0700` (`TX Count`/`TX Total`) detecta ventas que la caja nunca recibió |

#### 3.9.8 Capacidad

- Pico estimado: 1 cobro cada 2 s por tienda en hora punta; 10 req/s por instancia es holgado.
- Límite real lo pone el partner (`429 TOO_MANY_REQUEST`): limitar concurrencia por `client_id` y encolar reintentos.
- El job de resolución de `inciertas` y el de conciliación deben ser **idempotentes** y usar `FOR UPDATE SKIP LOCKED` para no duplicar trabajo.

---

### 3.10 Punto de integración con el POS actual

| Archivo / componente | Qué hay hoy | Qué cambia al implementar |
|---|---|---|
| `src/lib/hardware/types.ts:78` | `VOUCHER_METHODS = ['JUNAEB','PLUXE','EDENRED']` (typo `PLUXE`) | Agregar alias `PLUXEE` y mapear el typo; no romper `sii-decision` |
| `src/lib/pos/sii-decision.ts:52-72` | Cualquier voucher ⇒ `kind: 'voucher'` (salta DTE completo) | El pago mixto no puede saltar todo el DTE: depende de **§2** |
| `src/components/pos/PaymentModal.tsx:17,31,183-188` | Botones de voucher + validación local de carrito (`invalidJunaebItems`) | Confirmación local → llamada a la API; mostrar `challenge` y esperar |
| `src/app/(pos)/pos/page.tsx:779,825-828` | `handleCheckout` trata voucher como "sin SII" y cierra la venta | Debe esperar `AuthorizeResult`; con `incierta` **no** cierra ni recobra |
| `src/stores/posStore.ts:41-45` | `region`, `maxSeals`, `siiModel`, `siiEmission`, `terminalsDte` | `region` alimenta el ruteo JUNAEB (§3.2) |
| `src/types/index.ts:211` | `isJunaebEnabled?: boolean` | Reemplazar por afiliación real (`voucher_merchants.is_active`) |
| **Nuevas rutas** (no crear ahora) | — | `POST /api/vouchers/authorize`, `POST /api/vouchers/:id/evidence`, `POST /api/vouchers/:id/reject`, `POST /api/vouchers/:id/refund`, `GET /api/vouchers/:id`, `POST /api/vouchers/settlements/import` |
| **Nuevas libs** (no crear ahora) | — | `src/lib/vouchers/{contract,router,edenred,terminal-assisted,errors,idempotency}.ts` |
| Supabase | — | Migración de §1.10 (dueño distinto) + `service_role` |

---

### 3.11 Checklist de implementación (definition of done)

**Común a todos los adaptadores**

- [ ] `contract.ts` con los tipos de §3.6.2 y **tests de tipos** (sin `any`).
- [ ] Router de §3.2 con test de las 5 combinaciones de la tabla (incluye `VOUCHER_REGION_UNKNOWN`).
- [ ] `authorize` idempotente: misma `idempotency_key` ⇒ misma respuesta, `replayed: true`.
- [ ] `idempotency_key` reusada con otro contenido ⇒ `409 IDEMPOTENCY_KEY_REUSED`.
- [ ] Todo error del partner pasa por el catálogo §3.7; **test de tabla** con al menos 10 códigos por partner.
- [ ] Timeout ⇒ `incierta` (test explícito); **nunca** `rechazada`.
- [ ] Log sanitizado: test que verifica que PAN/token/RUT no aparecen en el log.
- [ ] Circuit breaker con test de apertura/cierre y de que **no** se abre por errores de negocio.

**Edenred**

- [ ] Cliente HTTP con base URL por `partner_environment` y headers `X-Client-Id`/`X-Client-Secret`.
- [ ] Conversión **CLP → centavos** en un solo lugar, con test de borde (`1000 → 100000`).
- [ ] `order_ref` ≤ 40 y distinto en cada transacción (test).
- [ ] `estimate-charge` antes del cobro; si alcanza parcial, ofrecer mixto.
- [ ] Flujo de autenticación del cliente resuelto (**bloqueado por P1**).
- [ ] `refund` total, sin parciales; `PARTIAL_REVERSALS_NOT_ALLOWED` mapeado.
- [ ] Manejo de `TRANSACTION_DUPLICATED`: distinguir "mi reintento" de "otra venta igual".
- [ ] Límites locales (§3.3.6) validados antes de llamar.
- [ ] Preflight de MID con `estimate-charge` de monto mínimo.
- [ ] Matriz de errores EDPS (§3.7.3) completa y testeada.

**Pluxee / terminal-assisted**

- [ ] `authorize` devuelve `awaiting_customer{cashier_entry}` y la fila queda `solicitada`.
- [ ] `submitCashierEvidence` valida formato (4–12 alfanumérico) y normaliza.
- [ ] Duplicado por `partner_transaction_id` ⇒ `409` + supervisor.
- [ ] Monto no editable; diferencia ⇒ `con_diferencia`.
- [ ] Rechazo manual con catálogo cerrado de motivos.
- [ ] TTL de captura: `solicitada` vencida → `expirada` (job), nunca `rechazada`.
- [ ] Auditoría de quién digitó y quién anuló (PIN supervisor).
- [ ] Conciliación contra reporte del operador + cierre del terminal (`0700`).

---

### 3.12 Preguntas abiertas de esta sección

<a id="preguntas-partners"></a>

| # | Pregunta | Dueño sugerido | ¿Bloquea? |
|---|---|---|---|
| **P1** | ¿Cómo se autentica el tarjetahabiente en una caja física: QR a su teléfono, login en el POS o un flujo iniciado por el comercio? | Edenred Chile + arquitecto | **Sí**, para implementar Edenred |
| **P2** | ¿Cuál es la ventana exacta de deduplicación por `username/amount/MID`? ¿Y qué se debe hacer ante dos compras legítimas iguales? | Edenred | No para diseñar; **sí** para la UX de reintento |
| **P3** | ¿Existe endpoint de búsqueda/consulta de transacciones y cuál es el formato de la liquidación (archivo/API, corte, comisiones)? | Edenred | **Sí** para conciliación automática |
| **P4** | El máximo por operación de Ticket Junaeb: la doc dice "320000 CLP" y "200 CLP = amount 20000". ¿Es `amount` 320000 (≈ $3.200) o $320.000? | Edenred | **Sí** para validar montos |
| **P5** | ¿Transbank o Redelcom exponen a la caja el resultado de Pluxee (comando/API/webhook)? | Transbank / Redelcom / Pluxee | **Sí** para automatizar Pluxee; no para el modo manual |
| **P6** | ¿Quién paga la comisión y cuándo abona el operador? ¿Hay costo por transacción para el comercio? | Negocio | No (no cambia el código) |
| **P7** | ¿El MID de Edenred es por producto, por tienda o por terminal? | Edenred / negocio | No (§1.2.2 y Q2 de §1.12 lo cubren) |
| **P8** | ¿El backend tiene egress con IP fija para la allowlist de Edenred? | Infra | **Sí** para producción |
| **P9** | ¿Dónde se guarda el `refresh_token` del cliente (tabla cifrada nueva o secreto de sesión)? Es PII-adyacente | Infra + backend | **Sí** para implementar autenticación persistente |
| **P10** | ¿Se permite registrar un voucher Pluxee **sin** terminal (sólo código)? | Negocio | No (recomendación: no, salvo supervisor) |
| **P11** | ¿Qué espera ver el cajero durante los 20–60 s de autenticación del cliente? | UX | No (no bloquea backend) |
| **P12** | Retención de logs con datos de pago y de `voucher_events` (§1.12 Q8) | Legal + Infra | No para el diseño |

---

### 3.13 Fuentes y método de verificación

<a id="fuentes"></a>

Verificado el **2026-12-01** contra documentación pública. Lo marcado **no verificado** requiere confirmación del partner o de un ambiente real.

| Fuente | Qué se verificó |
|---|---|
| Edenred EDPS — *Use Case: Chile* (MuleSoft Anypoint Exchange, v2.0.x) | Endpoints (`GET /v2/users/{u}`, `POST /v2/users/{u}/actions/estimate-charge`, `POST /v2/transactions`, `POST /v2/transactions/{id}/actions/refund`), montos **en centavos**, captura sólo automática, reembolso sólo total, idempotencia `username/amount/MID`, `order_ref` ≤ 40, límites Ticket Restaurant y Junaeb (mín. 200 CLP, 99 tx/día), flujo Edenred Connect + `acr_values` por producto, catálogo de códigos de error |
| Edenred EDPS — *Home* (environments) | `https://directpayment.stg.eu.edenred.io/v2` (STG2) y `https://directpayment.sa.edenred.io/v2` (Producción SA) |
| Edenred EDPS — *FAQ Payment* | Single vs dual messaging, MID por ambiente, reembolso total/parcial por país, largo de `order_ref`, refund en tiempo real |
| Transbank — referencia *POS Integrado* | Framing `<STX>…<ETX>LRC`, `<ACK>/<NAK>`, comandos `0100/0200/0260/0300/0500/0700/0800/1200`, tabla de respuestas, reintentos (2 por `<NAK>`), reenvío de respuesta a los ~10 s |
| Transbank — portal público, alianza Pluxee | La app Pluxee corre **dentro** del SmartPOS; no hay equipo adicional ni API de caja documentada |
| ChileAtiende — ficha BAES | JUNAEB opera con **Pluxee en la RM** y **Edenred en el resto del país**; montos 2026 |
| Prensa 2026 (13.cl, El Mostrador) | Confirmación secundaria del reparto de operadores y montos |
| Mercado Pago / Redelcom (docs) | Redelcom opera como Mercado Pago desde 2025; programa de integradores sobre POS Android |
| `docs/operacion/futuro/pluxee-edenred-junaeb.md` | Insumo original (versión 2026-12-01; hoy es el **documento de entrada** de la iniciativa) — corregido en C1–C5 y en §2.11 |

**No verificado (a confirmar):**

- URL del SSO de **producción** de Edenred.
- Valores permitidos de `security_level`.
- Ventana de deduplicación de EDPS (P2).
- Nombre del endpoint de búsqueda de transacciones y formato/corte de la liquidación (P3).
- Existencia de API de Pluxee para la caja vía Transbank/Redelcom (P5).
- Comisiones, plazos de abono y quién paga la comisión (P6).
- Tratamiento de anulación/reembolso **después** de emitida la boleta (es **§2**, no esta sección).

