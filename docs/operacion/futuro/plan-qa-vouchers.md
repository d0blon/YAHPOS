# Plan de QA — pagos con voucher (Pluxee / Edenred / JUNAEB) en el POS

> **Estado: FUTURO — NO EJECUTAR AÚN.** Este documento es un **plan**, no una suite de tests.
> No crea fixtures, migraciones, código ni llamadas a partners en este repositorio.
> Se ejecuta recién cuando se cumplan las precondiciones duras de [§2](#precondiciones):
> **certificación SII + salida a producción** y contratos/credenciales de partner vigentes.
>
> | Campo | Valor |
> |---|---|
> | Tarea | `t_63d1dab0` (QA) |
> | Fecha | 2026-12-01 |
> | Insumos | `docs/operacion/futuro/pluxee-edenred-junaeb.md` (documento de entrada); `docs/operacion/futuro/diseno-integracion-vouchers.md` §1 (modelo), §2 (SII, consolidada el 2026-12-01) y §3 (partners) |
> | Consumidor | `t_daef188b` (consolidación) y quien implemente la feature |
> | Autoridad de diseño | `diseno-integracion-vouchers.md`. Si este plan y el diseño difieren, **manda el diseño** y este plan se corrige. |
> | Autoridad del estado del voucher | El partner (EDPS/terminal). YAHPOS guarda un espejo (D7 del diseño). |

## Mapa del documento

| Sección | Qué responde |
|---|---|
| [§0 Resumen ejecutable](#resumen) | Qué se prueba, qué bloquea, cuántos casos y cómo se cierra el gate |
| [§1 Alcance, roles y reglas](#alcance) | Qué entra, qué no, quién responde y reglas de oro |
| [§2 Precondiciones duras](#precondiciones) | Qué tiene que existir antes de ejecutar una sola prueba |
| [§3 Línea base del POS y brechas](#linea-base) | Qué hace hoy el código y qué debe cambiar para que los casos puedan pasar |
| [§4 Estrategia y niveles](#estrategia) | Unitario, integración, contrato, E2E, terminal real y conciliación |
| [§5 Matriz maestra de casos](#matriz) | Los 38 casos con prioridad, nivel y dueño |
| [§6 Fichas de caso](#fichas) | Pasos y criterio PASS/FAIL verificable por caso (POS / DTE / conciliación) |
| [§7 Ambientes y datos de prueba](#ambientes) | Sandbox por partner, datos necesarios y qué debe existir en producción |
| [§8 Checklist de terminales reales](#terminales) | Transbank / Redelcom / Edenred, evidencia exigida |
| [§9 Go/no-go por tenant](#gono-go) | Criterio de habilitación, pilotaje y apagado |
| [§10 Trazabilidad y automatización futura](#trazabilidad) | Caso → sección de diseño → test futuro; qué se automatiza y qué no |
| [§11 Riesgos del propio plan](#riesgos-plan) | Supuestos, dependencias externas y preguntas abiertas |

---

<a id="resumen"></a>
## 0. Resumen ejecutable

1. **Qué se prueba:** el cobro presencial con voucher (Edenred por API EDPS; Pluxee/JUNAEB-RM por terminal asistido; JUNAEB-regiones por EDPS), el registro local, el documento tributario (o su ausencia), la anulación/devolución, el cierre de caja y la conciliación contra el reporte del partner.
2. **Qué NO se prueba:** la certificación SII (es precondición, no entregable de QA), la integración de e-commerce, la facturación 33/41 fuera del flujo POS, ni la operación normal sin vouchers (solo regresión acotada).
3. **Volumen:** **38 casos** (31 P0, 5 P1, 2 P2). Un caso P0 fallido bloquea el go-live; un P1 puede diferirse con aceptación escrita del dueño; un P2 no bloquea.
4. **Gate de salida global:** 38/38 PASS o diferimiento firmado; cero duplicados de cobro; conciliación 100% de líneas `match` durante **5 días hábiles consecutivos** en el tenant piloto; cierre de caja cuadrado en esos 5 días; y checklist de [§8](#terminales) completo por cada combinación terminal/partner que se habilite.
5. **Regla de oro:** ante duda, **no se cobra**. Un timeout **no** es rechazo; un fallo de red **no** autoriza reintentar a ciegas; un voucher **no** reemplaza la boleta.

**Tabla de bolsillo:**

| Grupo | Casos | P0 | P1 | P2 | Dueño principal |
|---|---|---|---|---|---|
| Cobro total y mixto | V01–V07 | 7 | 0 | 0 | backend + frontend |
| Rechazos y validaciones | V08–V15 | 6 | 2 | 0 | backend + frontend |
| Timeout, idempotencia y concurrencia | V16–V21 | 6 | 0 | 0 | backend |
| Anulación y devolución | V22–V26 | 4 | 1 | 0 | backend + sii |
| Cierre y conciliación | V27–V31 | 5 | 0 | 0 | backend + ops |
| Seguridad, recibo y modos especiales | V32–V34 | 1 | 1 | 1 | qa + frontend |
| Regímenes SII y bordes | V35–V38 | 2 | 1 | 1 | sii + backend |
| **Total** | **38** | **31** | **5** | **2** | — |

---

<a id="alcance"></a>
## 1. Alcance, definiciones y reglas

### 1.1 Qué entra

- Cobro **100% voucher** y **pago mixto** (voucher + efectivo/tarjeta) en el POS presencial.
- Los tres métodos que ya existen en la UI: `EDENRED`, `PLUXE` (canónico futuro `PLUXEE`) y `JUNAEB`, con el ruteo por región del diseño §3.2.
- Registro de la venta, `voucher_transactions`, eventos, `payments`, vínculo con `orders` y `cash_sessions`.
- Emisión/no emisión de DTE **según el régimen del tenant** (Ruta C/A/B) y su relación con el monto cubierto por el voucher.
- Anulación antes y después de la boleta, devolución total y tratamiento de la parcial.
- Cierre de caja (Z) y conciliación contra liquidación del partner.
- Seguridad multi-tenant, manejo de secretos, logs y recibo interno.

### 1.2 Qué NO entra

- Certificación SII, obtención de CAF, firma y envío al SII: son precondición ([§2](#precondiciones)).
- Afiliación comercial de comercios a Pluxee/Edenred, contratos, precios y comisiones: los gestiona negocio/ops, no QA.
- La app Pluxee o el firmware del terminal: QA verifica la versión y el comportamiento, no los modifica.
- Vouchers en e-commerce, app de clientes, gift cards, sala cuna, o cualquier producto distinto de alimentación/JUNAEB.
- Pruebas de carga masiva y penetración formal: se referencian como riesgos ([§11](#riesgos-plan)), no como casos de este plan.

### 1.3 Definiciones que el tester no puede confundir

| Término | Definición operativa |
|---|---|
| **Voucher** | Medio de pago del beneficio. **No** es documento tributario y **no** reemplaza la boleta. |
| **Voucher interno** | Comprobante no fiscal que emite YAHPOS con el detalle de la venta y el código del partner. |
| **Ruta A** | Régimen de **intermediación de colaciones** (art. 56 LIVS): restaurante afiliado al operador; no emite boleta por la colación, emite guía/reporte diario + factura mensual 33. Solo con configuración y evidencia. |
| **Ruta B** | **Comprobante de pago electrónico** de un operador inscrito en el SII (art. 54 LIVS + Res. 176/2020). **No aplica** a Pluxee/Edenred hoy; la excepción Pluxee-vía-Transbank está pendiente (P-1). |
| **Ruta C** | **Regla general y default de YAHPOS**: boleta 39/41 por el **total** de la venta, con independencia del medio de pago. El voucher es solo medio de pago. |
| **Régimen del tenant** | Ruta A/B/C configurada por tenant. Sin configuración explícita, **C (fail-closed)**. |
| **Operador** | Edenred o Pluxee: quien procesa el cobro y es autoridad del estado. |
| **Programa** | JUNAEB: marca del beneficio. Corre sobre Pluxee en la RM y sobre Edenred en regiones (diseño D11/C5). |
| **Rail** | Canal técnico: `api_directa` (EDPS), `adquirente` (si el adquirente expusiera la operación) o `manual` (terminal/app que opera el cajero). |
| **Terminal asistido** | Modo en que el cajero cobra en el terminal/app del adquirente y luego **digita la evidencia** en YAHPOS. No hay API a la caja. |
| **Incierta** | No hubo respuesta concluyente del partner (timeout/5xx/red). **No** es rechazo ni autoriza reintento ciego (diseño §1.3). |
| **Conciliación** | Match entre `voucher_transactions` y el reporte/liquidación del partner (`voucher_settlement_batches/lines`). Es posterior al cierre de caja. |
| **Cierre de caja (Z)** | Corte operativo del turno. Incluye los vouchers **capturados** con su código; **no espera** la liquidación del partner. |
| **UAT/sandbox** | Ambiente de pruebas del partner. Un MID/credencial de UAT **no** sirve en producción. |

### 1.4 Reglas de oro del plan

1. **Nunca producción para pruebas.** Ni con montos bajos. La única excepción es el **piloto controlado** de [§9](#gono-go), con tenant propio, feature flag y ventana acordada.
2. **Nunca persistir ni loggear** PAN, número completo de tarjeta/voucher, credenciales del cliente o tokens. Solo `voucher_ref_hmac` + últimos 4 (D6).
3. **Nunca reintentar un cobro a ciegas.** Primero se resuelve el estado (`CONSULTA`) y se confirma que no hubo captura (diseño §3.3.3/§3.8).
4. **Nunca marcar `rechazada` por timeout.** Timeout ⇒ `incierta`; marcarla rechazada es la causa clásica del doble cobro (§1.3 del diseño).
5. **El monto lo fija la orden**, no el cajero. Si el terminal cobró otro monto, la transacción queda `con_diferencia` y va a revisión.
6. **Fail-closed:** sin afiliación activa, sin región, sin terminal vinculado o sin credenciales, el método se bloquea; no se "prueba suerte" contra el partner.
7. **Sin evidencia no hay PASS.** Cada caso exige al menos: captura del POS, fila/estado en DB, respuesta del partner o comprobante, y asiento en cierre/conciliación según corresponda.
8. **Los secretos no se pegan en el plan ni en el repo.** Viven en el secret manager del ambiente; el plan solo nombra la variable.
9. **Ruta C es el default tributario.** Sin configuración explícita del tenant y evidencia de afiliación, toda venta con voucher emite boleta 39/41 **por el total**. La Ruta A solo se habilita con resolución/afiliación y factura mensual asumida; la Ruta B solo si el contador confirma P-1. Un test que asuma “voucher = sin boleta” sin declarar la ruta es un test inválido.

### 1.5 Roles y responsables

| Rol | Quién | Responsabilidad en este plan |
|---|---|---|
| **QA** | perfil `qa` | Diseña/ejecuta la matriz, custodia la evidencia, declara PASS/FAIL y firma el go/no-go técnico. No corrige código de producción. |
| **Backend / Integraciones** | perfil `backend` | Adaptadores, API `/api/vouchers`, idempotencia, estados, conciliación, jobs. Dueño de la mayoría de los casos P0. |
| **Frontend POS** | perfil `frontend` | UI de cobro, pago mixto, challenge de autenticación, digito de evidencia, recibos, mensajes y bloqueos. |
| **SII / DTE** | perfil `sii` | Regla voucher vs boleta por régimen (C total; A sin boleta/diferencia), boleta 39/41, nota de crédito 61, propina y validación del XML. |
| **Infra / DevOps** | perfil `infra` | Ambientes, secret manager, egress/IP allowlist, migraciones, feature flags, monitoreo y rollback. |
| **Operaciones / Tenant Success** | humano | Afiliaciones, altas de MID/RUT, capacitación del cajero, piloto y comunicación con el partner. |
| **Comercio piloto** | humano (tenant) | Opera el POS y el terminal reales; aporta comprobantes y acepta el resultado. |
| **Partner** | Edenred / Pluxee / Transbank / Redelcom-MP | Sandbox, credenciales, usuarios/cuentas de prueba, reportes y confirmación de comportamiento. |
| **Contador / asesor tributario** | externo | Valida el tratamiento fiscal de §2 del diseño antes de habilitar producción. |

**Convención de "responsable" en las fichas:** se nombra **un dueño de ejecución** y un **verificador**. El dueño no puede declarar PASS sin el visto bueno del verificador; QA custodia ambos.

### 1.6 Convenciones de severidad de un fallo

| Nivel | Definición | Efecto |
|---|---|---|
| **S1** | Doble cobro, cobro sin registro, DTE incorrecto/duplicado, fuga de datos, cross-tenant. | Bloquea todo; se detiene la suite y se escala. |
| **S2** | Venta no registrada, estado inconsistente, cierre descuadrado, conciliación imposible. | Bloquea el caso y el go-live. |
| **S3** | Mensaje/UX incorrecto, reintento manual innecesario, diferencia cosmética del recibo. | No bloquea el caso, pero debe corregirse antes del piloto. |
| **S4** | Mejora cosmética o de texto. | Se registra y se difiere. |

---

<a id="precondiciones"></a>
## 2. Precondiciones duras (si falta una, no se ejecuta)

| # | Precondición | Evidencia exigida | Dueño |
|---|---|---|---|
| P1 | **Certificación SII completada** y motor DTE en producción estable (boleta 39 y nota de crédito 61 operativas). | Acta/certificado + `sii_documents` de prueba en staging con track ID. | sii |
| P2 | **Salida a producción** de YAHPOS estable (sin incidentes S1/S2 abiertos en POS/DTE). | Estado del board + REGISTRO_BUGS sin S1/S2 de POS/DTE. | dueño |
| P3 | **Contrato firmado** con Edenred Chile como partner + MID de comercio por tenant y por producto. | Contrato/alta + MID entregado por Edenred. | negocio/ops |
| P4 | **Afiliación Pluxee** del comercio (RUT) + terminal/app habilitada (SmartPOS Transbank o Redelcom/MP). | Alta de Pluxee + terminal visible en el adquirente. | ops/tenant |
| P5 | **Credenciales UAT y producción** de Edenred en secret manager (nunca en DB ni repo), con IP allowlist de salida declarada. | Variables presentes en el ambiente + prueba de `estimate-charge` UAT. | infra |
| P6 | **Modelo de datos implementado** (migración de las 7 tablas de §1 del diseño) con RLS y casos negativos verificados. | Migración aplicada en staging + suite de RLS en verde. | backend/infra |
| P7 | **Contrato interno de adaptadores** y API `/api/vouchers` implementados según §3.6 del diseño. | OpenAPI/esquema + tests de contrato. | backend |
| P8 | **Reglas SII de §2 del diseño** cerradas y firmadas por contador/asesor. En particular: Ruta C default, Ruta A solo con evidencia, Ruta B/P-1, pago mixto, `MedioPago`, anulación post-boleta, devolución, propina y >135 UF. | Documento §2 aprobado + decisión escrita sobre P-1 a P-8. | sii/contador |
| P9 | **Reporte/liquidación** del partner disponible en algún formato (archivo, portal o API) y su periodicidad acordada. | Muestra del reporte + acuerdo de corte. | ops/partner |
| P10 | **Feature flag por tenant** (`voucher_payments_enabled` + sub-flags por partner) y procedimiento de apagado. | Flag documentada y probada en staging. | infra |

> **Nota de vigencia (actualizada 2026-12-01 por `t_daef188b`):** §2 (Reglas SII) ya está **integrada**
> en `diseno-integracion-vouchers.md`; las referencias a «§2» de este plan apuntan a esa sección
> consolidada. Los criterios DTE siguen sujetos a la firma del contador sobre `P-1` a `P-8` (riesgo R1),
> no a la disponibilidad del documento. §3.6–§3.9 se completaron durante la redacción y se verificaron
> contra el documento (R14).

---

<a id="linea-base"></a>
## 3. Línea base del POS y brechas que este plan obliga a cerrar

Verificado por lectura de código en `main` @ `442bbbb` (2026-12-01). Esto **no** es un bug report: es el estado que explica por qué varios casos hoy fallarían y qué debe cambiar la implementación.

| # | Estado actual verificado | Archivo | Brecha para el plan |
|---|---|---|---|
| B1 | El POS cobra **un solo método por venta**: `onConfirm(method, receivedAmount, terminalType)` no acepta splits. | `src/components/pos/PaymentModal.tsx:17`, `src/app/(pos)/pos/page.tsx:779` | Sin pago mixto no se pueden ejecutar V05–V07 ni V23. Requiere modelo de pagos múltiples y desglose `amount_voucher_clp`/`amount_other_clp`. |
| B2 | `decideSiiEmission()` devuelve **una** decisión por venta (`dte`/`voucher`/`blocked`) y `VOUCHER_METHODS` marca toda la venta como voucher. | `src/lib/pos/sii-decision.ts:47-73` | Bajo **Ruta C** el voucher **no** debe saltar SII: la venta requiere boleta por el total. El salto actual solo sería correcto en Ruta A (y aun así requiere reporte/factura mensual). El ajuste `siiEmission='voucher_only'` **no** puede usarse para saltar la boleta en Ruta C. Requiere decisión por régimen, no solo por método. |
| B3 | `orders.document_kind` solo admite `'dte' \| 'voucher'`; el POS envía `voucher` y `sii_status='no_aplica'` para todo voucher. | `src/lib/validations/orders.ts:5`, `src/app/api/orders/route.ts:186` | No representa Ruta C (boleta total con voucher), Ruta A (sin boleta/diferencia) ni el mixto. Requiere campo/estructura adicional (Q10 del diseño). |
| B4 | El cierre de caja agrupa **todo lo que no es efectivo ni tarjeta** como `transfer` y calcula IVA sobre el total bruto. | `src/components/pos/DailyClosureModal.tsx:31-41` | Bajo Ruta C el IVA **sí** incluye el monto del voucher (es venta); bajo Ruta A no. El Z debe conocer el régimen, separar buckets por partner y no confundir voucher con transferencia. V27–V31 fallarían hoy. |
| B5 | La UI de voucher es **manual**: "Procesa el pago en tu terminal físico y luego registra la venta aquí". No hay llamada a partner ni captura de código. | `src/components/pos/PaymentModal.tsx:687-693` | Es la base del adaptador asistido, pero falta evidencia obligatoria (código, últimos 4, motivo de rechazo) y estados. |
| B6 | La validación de productos por sellos (`maxSeals`, default 2) existe y bloquea el botón, pero solo en el cliente y solo por sellos. | `src/components/pos/PaymentModal.tsx:178-187` | Debe cubrir también alcohol/cigarrillos/limpieza de JUNAEB y ser espejo de UX, no autoridad (diseño §3.5.2). |
| B7 | No existe flujo de anulación/devolución en el POS (grep sin resultados en `src/app/(pos)`, `src/components/pos`, `src/stores/posStore.ts`). | — | V22–V26 requieren UI, permiso de supervisor y comandos idempotentes nuevos. |
| B8 | El recibo de voucher imprime "NO ES BOLETA ELECTRÓNICA SII" y no genera PDF SII. | `src/components/pos/PosReceiptModal.tsx:47-66` | Bajo **Ruta C** esto es incorrecto: la venta debe llevar boleta 39/41 y el voucher interno es un comprobante adicional. Bajo Ruta A el comprobante no fiscal es correcto, pero debe acompañarse del reporte/factura mensual. |
| B9 | El sync offline descarta DTEs de ventas voucher y sube `documentKind='voucher'`. | `src/components/pos/OfflineSyncManager.tsx:42-70` | Bajo **Ruta C** esto es incorrecto: una venta con voucher debe llevar boleta; el offline debe **bloquear** el cobro con voucher y no crear una venta sin DTE. Bajo Ruta A, el descarte es correcto pero falta el reporte/factura mensual. |
| B10 | `PLUXE` es un typo heredado en `VOUCHER_METHODS`; el diseño usa `PLUXEE`. | `src/lib/hardware/types.ts:78` | Los tests deben exigir el mapeo y evitar dos vocabularios. Se resuelve al implementar; no se toca ahora. |

> **Regla:** ninguna brecha se corrige en esta tarea. Este plan las convierte en precondiciones/casos para que la implementación no las descubra en producción.

---

<a id="estrategia"></a>
## 4. Estrategia y niveles de prueba

### 4.1 Niveles

| Nivel | Qué prueba | Dónde corre | Partner | Datos | ¿Automatizable? |
|---|---|---|---|---|---|
| **L1 Unitario** | Router de adaptadores, validadores de monto, mapeo de errores, fingerprint, transiciones de estado, cálculo de buckets de cierre. | CI (Jest) | Simulado (mocks/fakes) | Fixtures efímeras en el test | Sí, 100% |
| **L2 Integración API+DB** | `/api/vouchers`, idempotencia, RLS, triggers, eventos, vínculo con `orders`/`payments`/`cash_sessions`. | Supabase local/staging | Simulado (HTTP fake) | Semillas de staging | Sí, casi 100% |
| **L3 Contrato** | Forma real de request/response, códigos de error, timeouts, centavos, límites locales. | Staging con **sandbox** del partner | Real (UAT) | Cuentas/MID de UAT | Sí, con credenciales de UAT |
| **L4 E2E POS** | Flujo completo de cajero: carrito → pago → challenge/terminal → recibo → cierre. | Staging | Sandbox o terminal simulado | Tenant de prueba | Parcial (Playwright para UI; partner real solo en L3/L5) |
| **L5 Terminal real** | App Pluxee en SmartPOS, Redelcom/MP, POS Integrado; impresión, rechazo, anulación, cierre de lote. | Laboratorio o local del piloto | Real | Terminal + cuenta de comercio | Manual |
| **L6 Conciliación** | Match contra reporte/liquidación, diferencias, reimportación, cierre. | Staging con archivos reales anonimizados | Real (reporte) | Reporte del partner | Sí, con archivos de muestra |

### 4.2 Oráculos de verificación (qué se mira para declarar PASS)

1. **POS:** estado visible, mensaje, recibo y ausencia/presencia de botones peligrosos (reintentar, recobrar, anular).
2. **DB:** `voucher_transactions.status`, `partner_transaction_id`, `amount_*`, `voucher_events` (una por transición), `payments`, `orders`, `cash_sessions`.
3. **DTE:** XML firmado / PDF timbrado, tipo 39/41 o 61, totales y detalle **según el régimen**; o **ausencia** de DTE cuando corresponde (Ruta A, feriante, venta no completada).
4. **Partner:** respuesta de EDPS/terminal, `authorization_id`/código, comprobante y reporte de liquidación.
5. **Caja:** `total_cash_sales`, `total_card_sales`, `total_voucher_sales` (nuevo), `closing_amount`, diferencia y notas del Z.
6. **Conciliación:** `batch.status`, `line_status`, `difference_clp`, conteos `matched/difference`.

### 4.3 Regla de evidencia

Cada ejecución debe archivar en la carpeta de la corrida (fuera del repo):

- `store_id`, `voucher_transaction_id`, `order_id`, `sale_id` y `idempotency_key` (no secretos).
- Captura del POS antes/después y del recibo.
- Respuesta del partner **saneada** (sin PAN, sin tokens, sin datos del cliente).
- Consulta SQL de solo lectura que muestre el estado y los eventos.
- Para cierre: PDF/CSV del Z y del reporte de liquidación.
- Para terminal: foto/PDF del comprobante y versión de app/firmware.

**Prohibido en la evidencia:** PAN completo, RUT/nombre del beneficiario, `access_token`, `X-Client-Secret`, cookies de sesión.

### 4.4 Qué se automatiza y qué no (decisión de diseño de la suite)

- **Automatizar sí o sí:** L1/L2 completos; idempotencia, transiciones, errores, RLS, cálculo de cierre y parser de conciliación. Son los casos donde el error humano no detecta duplicados.
- **Automatizar con sandbox:** L3 de Edenred (contrato y errores), con credenciales UAT y usuarios de prueba.
- **Manual obligatorio:** L5 (terminal real), impresión, UX de challenge, manejo del cliente y conciliación con reporte real. La automatización de terminal queda fuera de alcance hasta que exista API estable.
- **No automatizar en este plan:** certificación SII y validación tributaria; las firma el asesor.

---

<a id="matriz"></a>
## 5. Matriz maestra de casos

> **Prioridad:** P0 = bloquea go-live; P1 = puede diferirse con firma; P2 = no bloquea.
> **Nivel:** L1–L6 de §4.1. **Dueño:** rol de §1.5. La ficha completa de cada caso está en [§6](#fichas).

| ID | Caso | Grupo | Prio | Nivel | Dueño | Criterio de aceptación en una línea |
|---|---|---|---|---|---|---|
| V01 | Voucher total Edenred (Ticket Restaurant) | Cobro | P0 | L2/L3/L4 | backend | Venta consumida; Ruta C: boleta 39/41 por el total; Ruta A: sin boleta + reporte/factura; voucher interno, cierre y conciliación match. |
| V02 | Edenred con autenticación del cliente (challenge/QR) | Cobro | P0 | L3/L4 | backend+frontend | El challenge se completa sin credenciales en YAHPOS y el cobro queda consumido una sola vez. |
| V03 | Voucher total JUNAEB en regiones (EDPS) | Cobro | P0 | L2/L3/L4 | backend | Ruteo a Edenred, límites JUNAEB aplicados, DTE según régimen (C total / A sin boleta) y match de liquidación. |
| V04 | Voucher total Pluxee/JUNAEB-RM (terminal asistido) | Cobro | P0 | L4/L5 | frontend+ops | El cajero cobra en terminal, digita evidencia válida y la venta queda consumida con el DTE del régimen. |
| V05 | Pago mixto Edenred + efectivo | Mixto | P0 | L2/L4 | backend+frontend | Ruta C: boleta por el total; Ruta A: boleta por la diferencia; voucher por su parte, cierre separado y total cuadrado. |
| V06 | Pago mixto Edenred + tarjeta/terminal | Mixto | P0 | L2/L4/L5 | backend+frontend | Dos rails cobrados una vez; DTE según régimen (C total / A diferencia); conciliación de ambos. |
| V07 | Pago mixto Pluxee + efectivo | Mixto | P0 | L4/L5 | frontend | Evidencia del terminal + efectivo; DTE según régimen (C total / A diferencia); sin doble documento. |
| V08 | Rechazo por saldo insuficiente | Rechazo | P0 | L2/L3 | backend | Sin cobro, sin DTE, estado `rechazada` con código y oferta de mixto; nada que conciliar. |
| V09 | Rechazo por tarjeta inactiva / MID inválido | Rechazo | P0 | L2/L3 | backend | Fail-closed antes o en el partner; mensaje accionable; sin DTE ni venta cobrada. |
| V10 | Rechazo por productos no permitidos (sellos/rubro) | Rechazo | P0 | L1/L4 | frontend | El POS bloquea antes de llamar al partner; no hay fila `consumida` ni DTE. |
| V11 | Monto bajo mínimo (TR $1.000 / JUNAEB $200) | Rechazo | P1 | L1/L2 | backend | `AMOUNT_BELOW_MIN` local, sin llamada al partner, mensaje claro. |
| V12 | Límite diario JUNAEB (99 tx) | Rechazo | P1 | L3/L4 | backend | `DAILY_LIMIT_REACHED`, sin cobro, con conteo del día visible para soporte. |
| V13 | Región no configurada para JUNAEB | Rechazo | P0 | L1/L2 | backend | `409 VOUCHER_REGION_UNKNOWN`, método bloqueado, sin llamada al partner. |
| V14 | Terminal no vinculado / no listo | Rechazo | P0 | L1/L2/L5 | infra+frontend | `TERMINAL_NOT_READY`/preflight, método bloqueado, sin venta ni DTE. |
| V15 | Partner caído (5xx persistente) | Rechazo | P0 | L2/L3 | backend | Fallback limpio a otro medio, sin voucher offline ni DTE duplicado. |
| V16 | Timeout Edenred sin respuesta | Timeout | P0 | L2/L3 | backend | Estado `incierta`, POS no cierra venta ni recobra, alerta y job de consulta. |
| V17 | Timeout con cobro efectivamente realizado | Timeout | P0 | L3/L4 | backend | La consulta resuelve `consumida`; no hay segundo cobro ni DTE duplicado. |
| V18 | Reintento con la misma `idempotency_key` | Idempotencia | P0 | L2 | backend | Replay 200 con la misma transacción; no se crea otra fila ni otro cobro. |
| V19 | Misma key con contenido distinto | Idempotencia | P0 | L2 | backend | `409 IDEMPOTENCY_KEY_REUSED`; no se ejecuta el segundo cobro. |
| V20 | Doble escaneo/doble submit en la misma caja | Concurrencia | P0 | L2/L4 | backend+frontend | Una sola transacción; el segundo intento pide supervisor o devuelve replay. |
| V21 | Mismo código en dos cajas/tiendas | Concurrencia | P0 | L2/L4 | backend | `409 DUPLICATE_TRANSACTION`; solo una venta queda consumida. |
| V22 | Anulación antes de emitir el DTE (pre-boleta) | Anulación | P0 | L2/L4 | backend | Reembolso/anulación total confirmada antes del DTE, evento único, sin documento tributario y sin impacto en caja. |
| V23 | Anulación post-boleta | Anulación | P0 | L2/L4 | backend+sii | NC 61 según régimen (C total / A diferencia), reembolso total del voucher y totales cuadran. |
| V24 | Devolución total Edenred | Devolución | P0 | L2/L3 | backend | Fila `kind='reembolso'` consumida, original intacta, `refund_id`, conciliación. |
| V25 | Devolución parcial | Devolución | P0 | L2/L3 | backend | Bloqueada con `PARTIAL_REVERSALS_NOT_ALLOWED`; no se inventa reembolso local. |
| V26 | Reembolso duplicado / reintento | Devolución | P1 | L2 | backend | Idempotente por I4 / `refund_id`; no se reembolsa dos veces. |
| V27 | Cierre de caja con vouchers | Cierre | P0 | L2/L4 | frontend+backend | Buckets separados (voucher ≠ transfer), IVA según régimen (C total / A diferencia) y efectivo esperado correcto. |
| V28 | Conciliación de liquidación (match y diferencias) | Conciliación | P0 | L2/L6 | backend+ops | `match` 100% en el lote limpio; diferencias clasificadas y en cola. |
| V29 | Reimportación del mismo reporte | Conciliación | P0 | L2 | backend | Idempotente por `partner_report_ref`; no duplica batch ni líneas. |
| V30 | Conciliación Pluxee vía totales del terminal | Conciliación | P0 | L5/L6 | ops | `0700`/`0260` contrastados; ventas no informadas detectadas y registradas. |
| V31 | Cierre con transacción en vuelo | Cierre | P0 | L2/L4 | backend+frontend | La transacción `incierta/solicitada` aparece pendiente y no se cuenta como cobrada. |
| V32 | Seguridad multi-tenant y secretos | Seguridad | P0 | L2/L3 | qa | Cross-tenant 0 filas, `anon` sin acceso, cajero sin escritura, sin PAN/tokens en logs/DB. |
| V33 | Recibo interno y reimpresión | Recibo | P1 | L4 | frontend | Voucher interno con disclaimer, código y monto; reimpresión sin PDF SII. |
| V34 | Training mode y POS offline | Modos | P2 | L2/L4 | frontend | Training no llama al partner; offline bloquea voucher con mensaje, sin filas fantasma. |
| V35 | Ruta A: restaurante afiliado, colación sin boleta + factura mensual | SII | P0 | L2/L4/L6 | sii+backend | Sin boleta por la colación; reporte + factura 33; boleta solo por la diferencia sobre el cupón. |
| V36 | Venta superior a 135 UF | SII | P0 | L2/L3/L4 | sii+backend | Boleta por el total con `MedioPago` e identidad del pagador; el voucher no sustituye. |
| V37 | Propina con voucher / tarjeta | SII | P1 | L2/L4 | sii+frontend | Propina fuera de `MntTotal`, sin IVA y no pagable con voucher. |
| V38 | Feriante / régimen simplificado con BAES | SII | P2 | L2/L4 | sii+ops | Sin boleta ni factura de compra; régimen declarado y auditado. |

**Cobertura de los 8 casos obligatorios de la tarea:**

| Caso obligatorio | Casos del plan |
|---|---|
| Pago con voucher total | V01, V02, V03, V04 |
| Pago mixto | V05, V06, V07 |
| Voucher rechazado | V08, V09, V10, V11, V12, V13, V14, V15 |
| Timeout del proveedor | V16, V17 |
| Doble escaneo del mismo voucher | V20, V21 |
| Anulación pre y post boleta | V22, V23 |
| Devolución | V24, V25, V26 |
| Conciliación de cierre de caja | V27, V28, V29, V30, V31 |

**Casos borde adicionales del diseño cubiertos:** autenticación del cliente (V02), idempotencia de transporte (V18/V19), crash/cierre del POS (V31), training/offline (V34), seguridad/RLS (V32), recibo (V33), Ruta A (V35), venta >135 UF (V36), propina (V37), feriante/BAES (V38), retención 6 años (V35), devolución >6 meses (nota en V24/V25). La Ruta B queda **no ejecutable** hasta P-1.

---

<a id="fichas"></a>
## 6. Fichas de caso

> **Formato:** cada ficha define precondición, pasos, resultado esperado en POS/DTE/conciliación, criterio PASS/FAIL y responsables. Los IDs de estado y error remiten al diseño §1.3 y §3.7 (catálogo de errores, en redacción). Si un código no coincide al implementar, **manda el diseño** y se actualiza la ficha.

### 6.0-bis Régimen SII obligatorio por tenant (leer antes de cualquier ficha)

**Toda ficha de cobro debe declarar el régimen del tenant.** El default de YAHPOS es **Ruta C**; los casos con voucher **no** se diseñan asumiendo “voucher = sin boleta”.

> **Corrección respecto de la investigación original:** `pluxee-edenred-junaeb.md` decía “no emitir boleta por el monto cubierto”. §2 del diseño demostró que eso **solo** aplica a Ruta A (restaurante afiliado, colación). En Ruta C —el default— la boleta va por el **total**. Este plan sigue §2; si alguien cita la investigación original, está desactualizado.

| Ruta | Cuándo aplica | Documento por la venta | Monto del DTE | IVA | Requisito para habilitar |
|---|---|---|---|---|---|
| **C (default)** | Cualquier comercio no afiliado a Ruta A; supermercado/minimarket/retail; BAES en supermercado (P-2). | Boleta 39/41 por el **total**. | **Total** de la venta. | Sobre el total. | Ninguno extra; es el fallback. |
| **A** | Restaurante/café/casino **afiliado** al operador y que opera colación (art. 56 LIVS). | **Sin boleta** por la colación; guía/reporte diario + **factura mensual 33**. Si la venta supera el máximo del cupón, boleta por la diferencia. | Diferencia sobre el máximo del cupón (si aplica). | Sobre la diferencia (si hay boleta); la factura mensual sigue su regla. | Resolución/afiliación + configuración explícita + factura mensual asumida. Sin evidencia, **no se habilita**. |
| **B** | Pago con medio electrónico de un **operador inscrito** en el SII y comercio que declaró “no emito boleta con pago electrónico”. | Comprobante del operador; boleta solo por la parte no electrónica. | Parte no electrónica. | Sobre la parte no electrónica. | **No aplica a Pluxee/Edenred**; la excepción Pluxee-vía-Transbank es **P-1** y no está resuelta. |

**Ejemplo canónico ($40.000: $30.000 voucher + $10.000 débito):**

| Ruta | Boleta 39/41 | Neto | IVA | Observación |
|---|---|---|---|---|
| C | **$40.000** | $33.613 | $6.387 | El voucher es medio de pago; la venta es total. |
| B (si P-1 lo permite) | **$10.000** | $8.403 | $1.597 | Solo la parte no electrónica. |
| A (cupón con máximo $30.000) | **$10.000** | $8.403 | $1.597 | Solo la diferencia sobre el máximo del cupón. |

**Reglas de lectura de las fichas:**

1. Si la ficha dice “Esperado DTE” sin variante, se refiere a **Ruta C**.
2. Las variantes A/B se indican explícitamente. Si la variante no está marcada, **no se ejecuta**.
3. El `MedioPago` del DTE es un solo dígito y **no puede expresar un pago mixto**; el desglose vive en el registro interno. El código a usar es **P-3** (pendiente del contador). Sobre 135 UF, `MedioPago` e identidad del pagador son obligatorios (V36).
4. La propina **no** forma parte de `MntTotal` ni de `Detalles`; va fuera del DTE y solo en el ticket (V37).
5. Un DTE nunca se emite si la venta no se completó; si se emitió y el voucher se rechaza, se corrige con NC 61 (V16/V23).
6. La retención de XML, acuses, RCOF, reporte del partner y factura mensual es de **6 años** (diseño §2.8); el plan la verifica en V35.

---

### 6.0 Precondiciones comunes a todas las fichas

| ID | Precondición |
|---|---|
| CP-A | Ambiente **staging/UAT** con la feature flag `voucher_payments_enabled` activa para el tenant de prueba. **Nunca producción** (salvo piloto de §9). |
| CP-B | Tenant de prueba con `voucher_merchants` activa para el partner del caso, `environment='uat'`, MID/RUT cargado y `last_verification_status='ok'`. |
| CP-C | Caja abierta (`cash_sessions` activa), cajero autenticado con rol `cashier`, supervisor con PIN vigente (migración 048). |
| CP-D | Catálogo de prueba: producto permitido (0–2 sellos), producto con 3 sellos, alcohol, cigarrillo y artículo de limpieza. |
| CP-E | Motor DTE de staging con CAF 39 vigente y CAF 61 para los casos de nota de crédito. |
| CP-F | Cuenta/terminal de sandbox del partner con saldo conocido y usuario de prueba asignado por el partner (no credenciales del portal copiadas al repo). |
| CP-G | Muestra de reporte/liquidación del partner y herramienta de importación de staging. |
| CP-H | Acceso de solo lectura a DB, logs y métricas; capacidad de archivar evidencia fuera del repo. |

> Si una precondición no se cumple, el caso se marca **BLOCKED**, no FAIL. Un BLOCKED por dependencia externa se reporta a ops/partner y no se cuenta como PASS.

---

### V01 — Voucher total Edenred (Ticket Restaurant)

- **Prio:** P0 · **Nivel:** L2/L3/L4 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3, §3.6, §3.7
- **Precondición extra:** cliente con sesión Edenred vigente (o challenge resuelto en V02); ticket de **$12.500**; MID de Ticket Restaurant activo.
- **Pasos:**
  1. Agregar al carrito productos permitidos y confirmar total $12.500.
  2. Seleccionar `EDENRED`; el POS genera `idempotency_key` y llama `POST /api/vouchers/authorize`.
  3. Verificar que el adaptador envía a EDPS `POST /v2/transactions` con `amount=1250000` (CLP×100), `mid` del tenant, `order_ref` nuevo y `capture_mode='auto'`.
  4. Confirmar `captured`; cerrar venta; imprimir voucher interno; consultar DB; cerrar caja; importar la liquidación de muestra.
- **Esperado POS:** mensaje de cobro aprobado con código de autorización; venta en historial; **Ruta C:** boleta 39/41 + voucher interno con monto y código; **Ruta A:** voucher interno + reporte de transacción, sin boleta por la colación; **sin** botón de recobrar/reintentar.
- **Esperado DTE:** **Ruta C (default):** **boleta 39/41 por el total $12.500**, con `MedioPago` según P-3; se consume folio y la orden queda `document_kind='dte'`. **Ruta A** (solo si el tenant está configurado y es restaurante afiliado): **sin boleta** por la colación; se registra el reporte diario y la factura mensual 33. **Ruta B:** no aplica (P-1).
- **Esperado caja/conciliación:** `voucher_transactions.status='consumida'`, `partner_transaction_id` no nulo, `amount_voucher_clp=12500`, `amount_other_clp=0`, `cash_session_id` seteado; una fila `payments` por el monto; Z con bucket voucher $12.500; en Ruta C el IVA se calcula sobre el total; en Ruta A el cubierto no es venta del restaurante y se factura mensualmente. Línea de liquidación `match` por `authorization_id`.
- **Criterio PASS:** régimen declarado y aplicado; Ruta C: boleta por el total, folio consumido y XML válido; Ruta A: sin boleta y reporte/factura mensual registrados; una sola captura; total de `payments` = total de `orders`.
- **FAIL si:** en Ruta C no se emite DTE, se consume folio sin DTE, o se emite boleta en Ruta A sin la configuración/evidencia; el monto del partner no coincide; falta el código; o hay dos transacciones.
- **Evidencia:** request/response saneado, captura POS, fila DB + eventos, Z y línea de conciliación.

### V02 — Edenred con autenticación del cliente (challenge/QR)

- **Prio:** P0 · **Nivel:** L3/L4 · **Dueño:** backend+frontend · **Verifica:** qa · **Diseño:** §3.3.2, P1 de §3.12
- **Precondición extra:** flujo de autenticación **decidido** (QR/deep link, login en POS o flujo iniciado por comercio). Mientras P1 siga abierta, este caso queda **BLOCKED**.
- **Pasos:**
  1. Cliente sin sesión Edenred vigente; seleccionar `EDENRED`.
  2. Verificar que la API responde `awaiting_customer` con `challenge` y que la fila queda `solicitada`.
  3. Completar autenticación en el canal definido (teléfono del cliente o terminal, **nunca** credenciales en YAHPOS si la opción elegida es QR/deep link).
  4. Verificar el canje server-side del `code` y el `POST /v2/transactions`.
  5. Repetir con challenge vencido/abandonado y con credenciales/2FA inválidos: deben mapear a `CUSTOMER_AUTH_EXPIRED`/`CUSTOMER_AUTH_FAILED`, sin cobro.
- **Esperado POS:** muestra QR/instrucciones sin pedir usuario/contraseña en el POS; bloquea el botón de cobro mientras espera; si vence, informa "no se cobró" y permite reintentar con **clave nueva**.
- **Esperado DTE:** igual que V01: **Ruta C** boleta 39/41 por el total; **Ruta A** sin boleta (reporte + factura mensual). El challenge no cambia el régimen.
- **Esperado caja/conciliación:** una sola transacción; el challenge abandonado queda `expirada`/`solicitada` sin contar en caja; el `authorization_code` OAuth no se persiste ni se loguea.
- **Criterio PASS:** no hay credenciales del cliente en el POS ni en logs/DB; el cobro ocurre una sola vez; el challenge vencido no cobra ni emite DTE.
- **FAIL si:** el POS pide contraseña cuando el flujo acordado es QR; se guarda el `code`/token; el challenge vencido deja una venta cobrada o un DTE.

### V03 — Voucher total JUNAEB en regiones (EDPS)

- **Prio:** P0 · **Nivel:** L2/L3/L4 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.2, §3.5, §3.3.6
- **Precondición extra:** tienda con `region='REGIONES'`; afiliación JUNAEB vía Edenred (`tenant:cl-ben-junaeb`); usuario de prueba JUNAEB con saldo; ticket **$2.500**.
- **Pasos:**
  1. Seleccionar `JUNAEB`; verificar que el router elige `EdenredEdpsAdapter` y `program_code='junaeb'`.
  2. Confirmar request EDPS `amount=250000` (CLP×100), MID de Junaeb y `order_ref` nuevo.
  3. Confirmar `captured`; imprimir voucher; consultar DB.
  4. Repetir con $199 (debe fallar local) y con $200 (debe pasar).
  5. Ejecutar 99 transacciones exitosas y la 100.ª del día (ver V12).
- **Esperado POS:** igual a V01; mensajes de límite local antes de llamar al partner.
- **Esperado DTE:** **Ruta C:** boleta 39/41 por el total; **Ruta A**: sin boleta por la colación; factura mensual 33; boleta solo por la diferencia sobre el máximo del cupón si la venta lo supera. **Ruta B:** no aplica. `program_code='junaeb'`, `partner='EDENRED'`.
- **Esperado caja/conciliación:** `consumida` con MID/producto Junaeb; Z bucket voucher; en Ruta C el IVA incluye el total; en Ruta A no; liquidación Junaeb `match`.
- **Criterio PASS:** ruteo correcto, límites locales aplicados, régimen declarado y DTE correcto para ese régimen, una sola transacción, match de liquidación.
- **FAIL si:** rutea a Pluxee en regiones, usa el MID de Ticket Restaurant, permite $199, o aplica el DTE de un régimen distinto al configurado. **Si el tenant es supermercado/minimarket, la Ruta A no aplica** (P-2); debe quedar en Ruta C.

### V04 — Voucher total Pluxee / JUNAEB-RM (terminal asistido)

- **Prio:** P0 · **Nivel:** L4/L5 · **Dueño:** frontend+ops · **Verifica:** qa · **Diseño:** §3.4, §3.6.5
- **Precondición extra:** tienda con `region='RM'`; RUT de comercio afiliado a Pluxee; terminal SmartPOS/Redelcom con app Pluxee operativa; comprobante del terminal.
- **Pasos:**
  1. Seleccionar `PLUXEE` o `JUNAEB` (RM); el POS debe mostrar `awaiting_customer{cashier_entry}` con monto e instrucciones.
  2. El cajero cobra en el terminal/app con la clave dinámica del cliente.
  3. Si aprueba, el cajero digita el código de autorización (4–12 alfanumérico) y los últimos 4 si el comprobante los trae.
  4. Confirmar `consumida`; imprimir voucher interno.
  5. Repetir con código duplicado, formato inválido, rechazo en terminal y abandono (TTL).
- **Esperado POS:** no se puede editar el monto; el código es obligatorio; el duplicado devuelve `409 DUPLICATE_TRANSACTION` y exige supervisor; el rechazo manual usa motivo del catálogo; el abandono deja `expirada` y no cuenta en caja.
- **Esperado DTE:** **Ruta C:** boleta 39/41 por el total del ticket; **Ruta A** (si el local es restaurante afiliado): sin boleta por la colación; reporte + factura mensual; boleta solo por la diferencia sobre el máximo del cupón. **Ruta B:** no aplica.
- **Esperado caja/conciliación:** `consumida` con `partner_transaction_id` = código normalizado, `voucher_ref_masked` solo últimos 4; Z incluye el voucher; en Ruta C el IVA incluye el total; en Ruta A no; conciliación por código + totales del terminal.
- **Criterio PASS:** sin código no hay cobro; con código válido hay una sola venta; régimen declarado y DTE correcto; sin PAN.
- **FAIL si:** se consume sin código, se acepta monto distinto, se guarda el número completo, o se aplica el DTE de un régimen distinto al configurado.

### V05 — Pago mixto Edenred + efectivo

- **Prio:** P0 · **Nivel:** L2/L4 · **Dueño:** backend+frontend · **Verifica:** qa · **Diseño:** §1.2.4 (CHECK I1), §3.9.7, §2 (SII)
- **Precondición extra:** ticket **$42.500**; saldo Edenred **$30.000**; efectivo **$12.500**; flujo de pago mixto implementado.
- **Pasos:**
  1. En el POS, agregar una segunda línea de pago: voucher $30.000 + efectivo $12.500.
  2. `estimate-charge` por $30.000; autorizar/capturar el voucher.
  3. Recibir $12.500 en efectivo (o más, con vuelto); cerrar la venta.
  4. Verificar el DTE, el recibo interno, la caja y la conciliación.
- **Esperado POS:** dos líneas de pago visibles; el vuelto se calcula **solo** sobre el efectivo; el recibo muestra ambos medios; no se ofrece recobrar el voucher.
- **Esperado DTE:**
  - **Ruta C (default):** **boleta 39 por el total $42.500**; el voucher es medio de pago y el IVA se calcula sobre el total.
  - **Ruta A** (restaurante afiliado, cupón con máximo $30.000): **boleta 39 solo por la diferencia $12.500**; el cubierto por el cupón no es venta del restaurante y va a la factura mensual 33.
  - **Ruta B:** no aplica al voucher; no se ejecuta sin P-1.
- **Esperado caja/conciliación:** `amount_voucher_clp=30000`, `amount_other_clp=12500`, `amount_total_clp=42500`; `payments` refleja ambos medios; Z: efectivo $12.500, voucher $30.000; IVA sobre $42.500 en Ruta C y sobre $12.500 en Ruta A; línea de liquidación por $30.000.
- **Criterio PASS:** I1 se cumple; el régimen se aplicó correctamente (C: boleta total; A: boleta diferencia); caja y conciliación cuadran; una sola captura del voucher.
- **FAIL si:** se aplica la boleta de un régimen distinto, se prorratea el voucher dentro de las líneas del DTE, el IVA no corresponde al régimen, el efectivo esperado incluye el voucher, o el voucher se cobra dos veces.

### V06 — Pago mixto Edenred + tarjeta/terminal

- **Prio:** P0 · **Nivel:** L2/L4/L5 · **Dueño:** backend+frontend · **Verifica:** qa · **Diseño:** §3.4.5, §3.7.4, §3.9.7, §2
- **Precondición extra:** ticket $42.500; voucher $30.000; tarjeta $12.500 en POS Integrado Transbank (sin DTE propio) o terminal que emita su propio DTE (variante V06-B).
- **Pasos:**
  1. Cobrar la tarjeta por $12.500 (o el voucher primero, según el orden que fije el diseño; probar ambos).
  2. Cobrar el voucher por $30.000.
  3. Si el segundo cobro falla, verificar la compensación del primero antes de cerrar.
  4. Cerrar solo si ambos están aprobados; imprimir documentos; conciliar.
- **Esperado POS:** una sola línea por medio; si el segundo falla, el POS no cierra la venta y ejecuta el reverso/anulación del primero; nunca deja dos cobros sin venta.
- **Esperado DTE:**
  - **Ruta C (default):** **boleta 39 por el total $42.500**; la tarjeta y el voucher son medios de pago.
  - **Ruta A** (restaurante afiliado, cupón con máximo $30.000): **boleta 39 solo por la diferencia $12.500**; el cubierto va a la factura mensual.
  - **Ruta B:** solo si P-1 confirma que el adquirente es operador inscrito y el comercio declaró el modelo; la boleta sería por la parte no electrónica que corresponda. **No se ejecuta antes de esa confirmación.**
  - **Variante B (terminal con DTE propio, p. ej. TUU/Getnet/SumUp Solo):** **no** emitir otra boleta por ese tramo; YAHPOS solo emite por el monto que le corresponde; validar que no haya doble DTE.
- **Esperado caja/conciliación:** dos medios registrados; voucher `consumida`; tarjeta conciliada por su terminal; Z separa efectivo/tarjeta/voucher; IVA según régimen; sin diferencia.
- **Criterio PASS:** cada rail cobra una vez; el DTE corresponde al régimen y no hay doble documento; compensación efectiva si falla el segundo; caja cuadrada.
- **FAIL si:** ambos cobros quedan sin venta; se emiten dos boletas por el mismo monto; el voucher queda `consumida` con la tarjeta rechazada y sin reverso; o se aplica Ruta B sin P-1.

### V07 — Pago mixto Pluxee + efectivo

- **Prio:** P0 · **Nivel:** L4/L5 · **Dueño:** frontend · **Verifica:** qa · **Diseño:** §3.4.4, §3.9.7, §2
- **Precondición extra:** RM; terminal Pluxee; ticket $20.000; voucher $12.000; efectivo $8.000.
- **Pasos:**
  1. Cobrar $12.000 en el terminal Pluxee; digitar el código en el POS.
  2. Recibir $8.000 en efectivo; cerrar.
  3. Verificar boleta, voucher interno, Z y conciliación.
- **Esperado POS:** dos líneas; código obligatorio; vuelto solo del efectivo.
- **Esperado DTE:**
  - **Ruta C (default):** boleta 39 por el total $20.000; el voucher es medio de pago.
  - **Ruta A** (restaurante afiliado, cupón con máximo $12.000): boleta 39 solo por la diferencia $8.000; el cubierto va a la factura mensual.
  - **Ruta B:** no aplica a Pluxee/Edenred.
- **Esperado caja/conciliación:** `amount_voucher_clp=12000`, `amount_other_clp=8000`; Z efectivo $8.000, voucher $12.000; IVA sobre $20.000 en Ruta C y sobre $8.000 en Ruta A; match por código.
- **Criterio PASS:** el DTE corresponde al régimen, una captura, caja cuadrada.
- **FAIL si:** se aplica boleta total cuando el tenant es Ruta A (o viceversa), voucher sin código, o descuadre de caja.

### V08 — Rechazo por saldo insuficiente

- **Prio:** P0 · **Nivel:** L2/L3 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3.3, §3.7.3
- **Precondición extra:** saldo Edenred $10.000; ticket $15.000.
- **Pasos:**
  0. Consultar saldo (`GET /v2/users/{username}`) y `estimate-charge`; ambos deben coincidir con el saldo disponible.
  1. `estimate-charge` por $15.000 (o autorizar directo si el flujo lo permite).
  2. Verificar la respuesta `INSUFFICIENT_FUNDS` / `available_amount=10000`.
  3. Ofrecer pago mixto por $10.000 + $5.000; si el cajero acepta, ejecutar V05; si no, cancelar.
- **Esperado POS:** no se cobra; mensaje "saldo insuficiente, podés cobrar el saldo disponible…"; opción de mixto; sin botón de reintentar a ciegas.
- **Esperado DTE:** ninguno (si no se cierra venta).
- **Esperado caja/conciliación:** transacción `rechazada`, sin `payment_id`, sin línea de liquidación, sin impacto en caja.
- **Criterio PASS:** cero cobros, cero DTE, mensaje accionable y estado `rechazada` con código.
- **FAIL si:** se marca `consumida`, se emite DTE, o se reintenta automáticamente el mismo cobro.

### V09 — Rechazo por tarjeta inactiva o MID inválido

- **Prio:** P0 · **Nivel:** L2/L3 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3.1, §3.7.3
- **Precondición extra:** dos subcasos: (a) usuario sin tarjeta activa (`CARD_NOT_ACTIVE`); (b) MID inactivo (`INVALID_MERCHANT` / `CONTRACT_CANCELED`).
- **Pasos:**
  1. Ejecutar `preflight`/`estimate-charge` para el MID del tenant.
  2. Autorizar con el usuario sin tarjeta (a) y con el MID inválido (b).
  3. Verificar que no se crea venta ni DTE.
- **Esperado POS:** (a) "el voucher no está habilitado; revisá tu cuenta con el operador", ofrece otro medio; (b) "comercio no habilitado; avisá al administrador", bloquea el método y alerta.
- **Esperado DTE:** ninguno.
- **Esperado caja/conciliación:** `rechazada`; `voucher_merchants.last_verification_status='invalid_merchant'` si el preflight lo detecta; sin pago ni liquidación.
- **Criterio PASS:** fail-closed antes o en el partner; sin cobro; sin DTE; alerta registrada.
- **FAIL si:** se cobra, se emite DTE, o el error se muestra como "reintentá" sin resolver la causa.

### V10 — Rechazo por productos no permitidos (sellos/rubro)

- **Prio:** P0 · **Nivel:** L1/L4 · **Dueño:** frontend · **Verifica:** qa · **Diseño:** §3.5.2, §3.4.1
- **Precondición extra:** carrito con un producto de 3 sellos y otro con alcohol/cigarrillo/limpieza.
- **Pasos:**
  1. Seleccionar `JUNAEB`/`PLUXEE`/`EDENRED`.
  2. Verificar que el botón de confirmar queda deshabilitado y lista los productos infractores.
  3. Intentar saltar la UI llamando directo a `POST /api/vouchers/authorize` con el mismo carrito.
- **Esperado POS:** bloqueo local con motivo; sin llamada al partner.
- **Esperado servidor:** la API revalida y rechaza (`INVALID_REQUEST`/`PRODUCT_NOT_ENABLED`); no se crea transacción `consumida`.
- **Esperado DTE:** ninguno.
- **Esperado caja/conciliación:** sin fila o `rechazada`; sin pago; sin liquidación.
- **Criterio PASS:** no se puede cobrar ni por UI ni por API; el mensaje explica el producto.
- **FAIL si:** el bloqueo es solo visual y la API cobra; o se emite DTE.

### V11 — Monto bajo el mínimo (Ticket Restaurant $1.000 / JUNAEB $200)

- **Prio:** P1 · **Nivel:** L1/L2 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3.6
- **Pasos:**
  1. Ticket $999 con `EDENRED`: debe fallar localmente (`AMOUNT_BELOW_MIN`), sin llamada al partner.
  2. Ticket $1.000: debe pasar.
  3. Ticket $199 con `JUNAEB`: debe fallar; $200: debe pasar.
- **Esperado POS:** mensaje de mínimo; no se abre el flujo de cobro.
- **Esperado DTE:** ninguno.
- **Esperado caja/conciliación:** sin transacción o `rechazada`; sin pago.
- **Criterio PASS:** los cuatro bordes se comportan exactamente como se indica; no se gasta una llamada al partner.
- **FAIL si:** se envía al partner un monto bajo el mínimo, o se acepta $999/$199.

### V12 — Límite diario JUNAEB (99 transacciones)

- **Prio:** P1 · **Nivel:** L3/L4 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3.6, §3.5.2
- **Precondición extra:** usuario JUNAEB de prueba con 99 transacciones exitosas en el día; la 100.ª debe fallar.
- **Pasos:**
  1. Ejecutar la transacción 99: debe aprobar.
  2. Ejecutar la 100: debe devolver `DAILY_LIMIT_REACHED` (o el código EDPS mapeado).
  3. Verificar el conteo visible para soporte y que no se cobre.
- **Esperado POS:** mensaje de límite diario; ofrece otro medio; no reintenta.
- **Esperado DTE:** ninguno para la 100.ª.
- **Esperado caja/conciliación:** la 100.ª queda `rechazada`, sin pago; las 99 anteriores conservan su match.
- **Criterio PASS:** la 99 pasa y la 100 no cobra ni emite DTE.
- **FAIL si:** la 100 cobra, o el POS reintenta y consume una transacción válida del día siguiente.

> **Nota de dependencia:** el máximo por operación de JUNAEB y la ventana exacta del límite están marcados como no verificados (P4 de §3.12). Este caso se ejecuta cuando Edenred confirme el valor; hasta entonces, el borde superior se prueba como configuración, no como constante.

### V13 — Región no configurada para JUNAEB

- **Prio:** P0 · **Nivel:** L1/L2 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.2, §3.5.3
- **Precondición extra:** tienda con `settings.region` nulo; método `JUNAEB` visible o habilitado.
- **Pasos:**
  1. Seleccionar `JUNAEB` y confirmar el cobro.
  2. Verificar la respuesta `409 VOUCHER_REGION_UNKNOWN`.
  3. Configurar `RM` y repetir: debe elegir `TerminalAssistedAdapter`/Pluxee.
  4. Configurar `REGIONES` y repetir: debe elegir `EdenredEdpsAdapter`.
- **Esperado POS:** con región nula, bloqueo con mensaje "falta configurar la región"; no se llama al partner; con región, el adaptador correcto.
- **Esperado DTE:** ninguno en ningún caso.
- **Esperado caja/conciliación:** sin transacción en el caso bloqueado; sin pago; sin liquidación.
- **Criterio PASS:** el ruteo es determinista y fail-closed; no hay llamada al partner sin región.
- **FAIL si:** adivina un operador, cae a Edenred por defecto, o emite DTE.

### V14 — Terminal no vinculado / no listo

- **Prio:** P0 · **Nivel:** L1/L2/L5 · **Dueño:** infra+frontend · **Verifica:** qa · **Diseño:** §3.4.3, §3.7.4, §3.9.2
- **Precondición extra:** tienda Pluxee con `voucher_terminals.is_active=false`, terminal apagado, sin llaves o con cierre pendiente (código 13).
- **Pasos:**
  1. Intentar cobrar con `PLUXEE`/`JUNAEB-RM`.
  2. Verificar el preflight y el mensaje.
  3. Repetir con el terminal encendido pero con cierre pendiente (`0500`).
- **Esperado POS:** método bloqueado o `TERMINAL_NOT_READY`; no se crea transacción `consumida`; no se pide código; se indica la acción (cierre/llaves/soporte).
- **Esperado DTE:** ninguno.
- **Esperado caja/conciliación:** sin pago; sin línea de liquidación.
- **Criterio PASS:** fail-closed y mensaje accionable; no se cobra en un terminal no operativo.
- **FAIL si:** se permite digitar un código sin terminal vinculado, o se marca consumida una venta que el terminal no procesó.

### V15 — Partner caído (5xx persistente) y fallback

- **Prio:** P0 · **Nivel:** L2/L3 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.8.5, §3.9.2
- **Precondición extra:** simulación de 5 fallos de infraestructura consecutivos en 2 minutos (`PROVIDER_UNAVAILABLE`/`PROVIDER_INTERNAL`/timeouts) para Edenred; o app Pluxee no disponible.
- **Pasos:**
  1. Ejecutar cobros hasta abrir el circuito.
  2. Verificar que el método se muestra deshabilitado con aviso y que efectivo/tarjeta siguen operativos.
  3. Esperar 60 s y verificar la sonda de semi-abierto.
  4. Confirmar que los errores de negocio (`INSUFFICIENT_FUNDS`, `CARD_BLOCKED`) **no** abren el circuito.
  5. Simular `429 TOO_MANY_REQUEST`: debe aplicar backoff y no abrir el circuito por error de negocio.
- **Esperado POS:** fallback limpio; no hay loop de reintentos; el cajero puede cobrar por otro medio; los cobros ya capturados se conservan.
- **Esperado DTE:** solo por los medios que correspondan; ningún DTE por vouchers no capturados.
- **Esperado caja/conciliación:** las transacciones `incierta` quedan pendientes; las capturadas siguen en caja; no se inventan líneas de liquidación.
- **Criterio PASS:** el voucher nunca bloquea la venta; el circuito abre/cierra correctamente; no hay doble cobro.
- **FAIL si:** el POS insiste en loop, deshabilita todos los medios, o marca `rechazada` una operación que pudo capturarse.

### V16 — Timeout Edenred sin respuesta

- **Prio:** P0 · **Nivel:** L2/L3 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.8.1, §3.8.4, §3.9.1
- **Precondición extra:** proxy/partner que demora más de 12 s o corta la conexión después de recibir el request.
- **Pasos:**
  1. Autorizar un voucher; esperar el presupuesto de 12 s.
  2. Verificar el estado en DB y la UI a los 5 s y a los 12 s.
  3. Esperar el job de resolución (5 min) y verificar la consulta.
- **Esperado POS:** a los 5 s muestra "procesando con el proveedor" y deshabilita el botón; a los 12 s muestra "en revisión"; **no** cierra la venta, **no** ofrece recobrar, **no** emite DTE, **no** consume folio.
- **Esperado DTE:** ninguno.
- **Esperado caja/conciliación:** `status='incierta'`, sin `payment_id`, sin línea de liquidación, sin impacto en el Z; alerta si hay más de 5 en una hora.
- **Criterio PASS:** estado `incierta` (nunca `rechazada`), venta abierta, folio intacto, job programado.
- **FAIL si:** cierra la venta, emite DTE, marca rechazo, o permite reintentar la misma orden. Si ya se había emitido un DTE y luego se confirma el rechazo, **debe corregirse con NC 61** (`CodRef=1`), no dejarse inconsistentes.

### V17 — Timeout con cobro efectivamente realizado

- **Prio:** P0 · **Nivel:** L3/L4 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3.3, §3.8.4
- **Precondición extra:** el partner **sí** captura, pero la respuesta se pierde (proxy que descarta la respuesta).
- **Pasos:**
  1. Autorizar; el POS recibe timeout y deja `incierta`.
  2. Ejecutar el job de consulta por `order_ref`/`authorization_id`.
  3. Verificar que la transacción pasa a `consumida` con el `partner_transaction_id`.
  4. Cerrar la venta desde el POS solo después de la resolución; verificar caja y conciliación.
- **Esperado POS:** "en revisión" hasta que la consulta confirme; luego permite cerrar una sola vez; no se recobra.
- **Esperado DTE:** el de la venta una vez resuelta: **Ruta C** boleta 39/41 por el total; **Ruta A** sin boleta (reporte + factura mensual). No se emite DTE mientras el estado es `incierta`.
- **Esperado caja/conciliación:** una sola captura; Z la incluye; línea de liquidación `match`; no hay segunda transacción.
- **Criterio PASS:** el cobro real se detecta y se registra una sola vez; no hay doble cargo.
- **FAIL si:** la consulta no encuentra el cobro y se reintenta a ciegas; o se registran dos capturas.

### V18 — Reintento con la misma `idempotency_key`

- **Prio:** P0 · **Nivel:** L2 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §1.6 capa 1, §3.6.1
- **Precondición extra:** una transacción `consumida` con clave K y fingerprint F.
- **Pasos:**
  1. Repetir exactamente el mismo request (misma clave, mismos montos, misma orden).
  2. Verificar respuesta, filas y eventos.
- **Esperado POS:** recibe `200` con la misma transacción (`replayed: true`) y el mismo estado; no se muestra como cobro nuevo.
- **Esperado DTE:** ninguno adicional.
- **Esperado caja/conciliación:** una sola fila, un solo pago, una sola línea; no se vuelve a llamar al partner.
- **Criterio PASS:** una fila y un cobro; respuesta idéntica; sin evento duplicado.
- **FAIL si:** se crea otra transacción, se llama dos veces al partner, o se emite otro DTE.

### V19 — Misma key con contenido distinto

- **Prio:** P0 · **Nivel:** L2 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §1.6 capa 1, §3.8.3
- **Precondición extra:** clave K usada con monto $30.000; segundo request con K y monto $40.000.
- **Pasos:**
  1. Enviar el segundo request.
  2. Verificar `409 IDEMPOTENCY_KEY_REUSED` y que la primera transacción no cambió.
- **Esperado POS:** error de bug/configuración; no se cobra; se alerta.
- **Esperado DTE:** ninguno nuevo.
- **Esperado caja/conciliación:** la primera transacción intacta; sin segunda fila ni pago.
- **Criterio PASS:** 409 y cero efectos secundarios.
- **FAIL si:** el segundo request sobrescribe la transacción o cobra.

### V20 — Doble escaneo/doble submit en la misma caja

- **Prio:** P0 · **Nivel:** L2/L4 · **Dueño:** backend+frontend · **Verifica:** qa · **Diseño:** §1.6 capa 3 y anti doble escaneo, §3.9.3
- **Precondición extra:** misma orden, mismo voucher/cliente y mismo monto; dos submits rápidos (doble clic, scanner o doble Enter).
- **Pasos:**
  1. Enviar dos `authorize` con claves distintas pero el mismo contenido.
  2. Verificar la respuesta del segundo (replay o `DUPLICATE_TRANSACTION`).
  3. Verificar la UI: confirmación de supervisor si corresponde.
  4. Repetir con la misma clave (debe ser V18).
- **Esperado POS:** una sola venta consumida; el segundo intento no crea una venta paralela; si el partner detecta duplicado, el POS muestra "ya registrada" y no cobra de nuevo.
- **Esperado DTE:** uno solo.
- **Esperado caja/conciliación:** un solo pago; una sola línea; el intento duplicado queda auditado.
- **Criterio PASS:** exactamente una captura y un documento.
- **FAIL si:** dos capturas, dos ventas, o dos DTEs.

### V21 — Mismo código en dos cajas/tiendas

- **Prio:** P0 · **Nivel:** L2/L4 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §1.4 I3, §3.4.4, §3.9.3
- **Precondición extra:** dos cajas/terminales (o dos tenants) intentan registrar el mismo `partner_transaction_id`/código.
- **Pasos:**
  1. La caja A consume el código.
  2. La caja B intenta el mismo código.
  3. Verificar la unicidad en DB y la respuesta.
- **Esperado POS:** A cierra; B recibe `409 DUPLICATE_TRANSACTION` (o `DUPLICATE_TRANSACTION` del partner) y exige supervisor; B no cierra.
- **Esperado DTE:** solo el de A (si aplica).
- **Esperado caja/conciliación:** una sola transacción `consumida`; una sola línea de liquidación; B queda `rechazada` o en revisión.
- **Criterio PASS:** una sola captura; el segundo intento no se cuenta como venta.
- **FAIL si:** ambas cajas consumen el mismo código, o se emiten dos documentos.

### V22 — Anulación antes de emitir el DTE (pre-boleta)

- **Prio:** P0 · **Nivel:** L2/L4 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §1.3, §3.3.4, §3.4.4, §2
- **Precondición extra:** venta mixta o voucher puro con voucher **capturado** y DTE aún **no emitido** (por ejemplo, el POS se cerró antes de la boleta o el cajero detectó un error). Supervisor con PIN.
- **Pasos:**
  1. Capturar el voucher y detener el flujo antes de emitir el DTE.
  2. Solicitar anulación con PIN de supervisor.
  3. Verificar el estado del voucher, la venta, el DTE y la caja.
  4. Repetir con voucher puro (sin DTE) y con Pluxee (sin API de anulación).
- **Esperado POS:** la venta queda anulada; no se emite DTE; el voucher se reembolsa/anula **solo** con acuse del partner; si el partner no confirma, la transacción queda `consumida` y en revisión, no "anulada" localmente.
- **Esperado DTE:** ninguno; no se consume folio; no queda una boleta huérfana.
- **Esperado caja/conciliación:** fila `kind='reembolso'` si Edenred confirma; evento `ANULACION`/`REEMBOLSO`; sin impacto en efectivo si no se cobró efectivo; la liquidación debe reflejar el reembolso.
- **Criterio PASS:** no hay DTE, no hay cobro neto y el estado refleja la respuesta real del partner.
- **FAIL si:** se emite DTE después de anular, se marca `anulada` sin acuse, o se devuelve dos veces.
- **Nota:** en Pluxee el reembolso se gestiona en el portal/app del operador; el POS solo registra el evento manual y **nunca** promete una devolución que no puede ejecutar (diseño §3.4.4).

### V23 — Anulación después de emitida la boleta (post-boleta)

- **Prio:** P0 · **Nivel:** L2/L4 · **Dueño:** backend+sii · **Verifica:** qa · **Diseño:** §2 (SII), §3.3.4, §3.4.4
- **Precondición extra:** venta mixta de V05 con boleta 39 ya emitida; voucher Edenred de $30.000 consumido; CAF 61 disponible; régimen del tenant declarado (C o A).
- **Pasos (tres escenarios separados):**
  1. **Escenario 1 — se anula el voucher pero la venta sigue cobrada por otro medio:** reversar el voucher; verificar que el DTE **no cambia**; registrar el evento de conciliación.
  2. **Escenario 2 — se deja sin efecto la venta completa:** emitir NC 61 `CodRef=1` referenciando la boleta 39; reembolsar el voucher; devolver el resto.
  3. **Escenario 3 — devolución parcial:** emitir NC 61 `CodRef=3` por el monto devuelto; gestionar el voucher según P-7 (reverso al voucher o efectivo).
- **Esperado POS:** una sola operación de anulación con el efecto que corresponda; no se permite “anular” solo una parte del voucher si el partner no lo soporta; PIN de supervisor y evento auditado.
- **Esperado DTE:**
  - **Ruta C:** escenario 1 **no toca el DTE**; escenario 2 **NC 61 por el total $42.500** (`CodRef=1`); escenario 3 **NC 61 por el monto devuelto** (`CodRef=3`).
  - **Ruta A:** escenario 2 **NC 61 por la diferencia** que se haya boletado ($12.500) y gestión de la factura mensual por los cupones no consumidos si ya se facturó; escenario 1 no toca el DTE.
  - **Ruta B:** no aplica sin P-1.
- **Esperado caja/conciliación:** reembolso total del voucher ($30.000) con `refund_id`; devolución del efectivo/tarjeta según el escenario; total devuelto = monto anulado; conciliación con la línea de reembolso; si el voucher se anula pero la venta sigue, **no** hay devolución de la parte no voucher.
- **Criterio PASS:** el escenario produce exactamente el documento y el movimiento esperados; el total devuelto coincide con el monto anulado; no hay doble devolución.
- **FAIL si:** se emite NC por el total en Ruta A, se emite NC en el escenario 1, se reembolsa parcial sin `CodRef=3`, o se devuelve el voucher sin acuse del partner.
- **Dependencia:** la secuencia exacta (NC antes/después del refund), el `MedioPago` (P-3) y la devolución al voucher vs efectivo (P-7) los fija §2/contador; la ficha se actualiza antes de ejecutar.

### V24 — Devolución total Edenred

- **Prio:** P0 · **Nivel:** L2/L3 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3.4, §3.6.2
- **Precondición extra:** transacción `consumida` de $30.000 con `authorization_id`.
- **Pasos:**
  1. Ejecutar `POST /api/vouchers/:id/refund` con el monto exacto y clave nueva.
  2. Verificar la respuesta del partner (`refund_id`, `refunded_amount`).
  3. Consultar DB, caja y conciliación.
- **Esperado POS:** confirma "reembolsado" con el monto exacto; no permite editar el monto.
- **Esperado DTE:** el reembolso del voucher **no emite DTE por sí mismo**. Si la venta sigue vigente y solo se revierte el voucher, el DTE no cambia (evento de conciliación). Si se deja sin efecto la venta, se aplica V23 (NC 61 `CodRef=1`; en Ruta A, NC por la diferencia/factura mensual).
- **Esperado caja/conciliación:** fila nueva `kind='reembolso'`, `status='consumida'`, `reverses_transaction_id`; la original queda `consumida`; línea de liquidación de reembolso; total devuelto = capturado.
- **Criterio PASS:** reembolso exacto, una sola fila nueva, original intacta, match de conciliación.
- **FAIL si:** se modifica la fila original, se reembolsa un monto distinto, o se emite DTE.
- **Nota:** si pasaron más de 6 meses desde la entrega, la NC 61 sigue siendo el documento, pero **no rebaja el débito directo**; el tratamiento es petición administrativa (§2 Reglas SII — 9.3).

### V25 — Devolución parcial (debe bloquearse)

- **Prio:** P0 · **Nivel:** L2/L3 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §3.3.4, §3.7.1
- **Precondición extra:** transacción `consumida` de $30.000; intento de reembolso de $10.000.
- **Pasos:**
  1. Enviar `refund` por $10.000 (por UI o API).
  2. Verificar el código `PARTIAL_NOT_ALLOWED` / `PARTIAL_REVERSALS_NOT_ALLOWED`.
  3. Verificar que no se creó ninguna fila de reembolso.
- **Esperado POS:** mensaje "el proveedor no permite devoluciones parciales; devolvé el total o gestioná con el operador"; no hay botón de "devolver parcial".
- **Esperado DTE:** si la devolución parcial deja la venta vigente, se emite **NC 61 `CodRef=3` por el monto devuelto** (solo la parte fiscal que corresponda al régimen); el voucher no se reembolsa parcialmente por API.
- **Esperado caja/conciliación:** NC 61 por el monto devuelto; el voucher se gestiona por reverso total con el partner o se asume el descuadre (P-7), nunca un reembolso parcial local; la transacción original sigue `consumida`.
- **Criterio PASS:** el intento de reembolso parcial del voucher se rechaza sin efectos; si hay devolución de productos, la NC 61 es por el monto correcto.
- **FAIL si:** se registra un reembolso local parcial del voucher, se ajusta el monto, o se emite NC sin `CodRef=3`.

### V26 — Reembolso duplicado / reintento

- **Prio:** P1 · **Nivel:** L2 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §1.4 I4, §3.8.2
- **Precondición extra:** reembolso total ya confirmado con `refund_id`.
- **Pasos:**
  1. Repetir el mismo comando con la misma clave.
  2. Repetir con clave nueva.
  3. Verificar filas y respuesta del partner.
- **Esperado POS:** el segundo intento responde con el resultado existente o `DUPLICATE_TRANSACTION`; nunca "reembolsado" dos veces.
- **Esperado DTE:** ninguno nuevo.
- **Esperado caja/conciliación:** una sola fila `kind='reembolso'`; una sola línea; el total devuelto no se duplica.
- **Criterio PASS:** un solo reembolso; el reintento es idempotente.
- **FAIL si:** dos reembolsos o dos filas.

### V27 — Cierre de caja con vouchers

- **Prio:** P0 · **Nivel:** L2/L4 · **Dueño:** frontend+backend · **Verifica:** qa · **Diseño:** §3.9.7, §1.2.4
- **Precondición extra:** jornada con: efectivo $10.000, tarjeta $20.000, voucher Edenred $30.000, voucher Pluxee $12.000, una transacción `incierta` de $5.000 y un rechazo de $8.000.
- **Pasos:**
  1. Abrir caja con $50.000; registrar los movimientos.
  2. Cerrar el turno con `cashDeclared` igual al efectivo esperado.
  3. Verificar los totales del Z, el IVA, la lista de pendientes y la diferencia.
- **Esperado POS:** el Z muestra buckets separados: efectivo $10.000, tarjeta $20.000, **voucher Edenred $30.000**, **voucher Pluxee $12.000**, transferencias $0; pendientes: la `incierta`; rechazada: no suma; efectivo esperado = apertura + $10.000 + ingresos − egresos; **el voucher no se suma al efectivo**.
- **Esperado DTE:** **Ruta C (default):** el IVA del Z se calcula sobre el **total** (incluidos los $42.000 de vouchers), porque son ventas. **Ruta A:** el IVA se calcula solo sobre la diferencia boletada; el monto cubierto por el cupón no es venta del restaurante y va a la factura mensual. El Z debe indicar el régimen aplicado.
- **Esperado caja/conciliación:** `cash_sessions` guarda los totales por bucket (incluido voucher) y la diferencia; la conciliación posterior usa las transacciones `consumida`, no el Z.
- **Criterio PASS:** Z cuadrado, IVA correcto para el régimen, pendientes visibles y ningún voucher contado como efectivo.
- **FAIL si:** el voucher cae en `transfer`, el IVA se calcula con la regla del régimen equivocado, o la `incierta` se cuenta como cobrada.

### V28 — Conciliación de liquidación (match y diferencias)

- **Prio:** P0 · **Nivel:** L2/L6 · **Dueño:** backend+ops · **Verifica:** qa · **Diseño:** §3.3.5, §3.4.6, §1.2.6–1.2.7
- **Precondición extra:** lote de 10 transacciones: 8 con match exacto, 1 con monto distinto, 1 que solo existe en el partner; y un lote limpio posterior.
- **Pasos:**
  1. Importar el reporte del partner.
  2. Verificar `batch.status`, `line_status`, `difference_clp` y los conteos.
  3. Resolver la diferencia manualmente (evento auditado) y reimportar/cerrar.
  4. Importar el lote limpio y verificar `cuadrada`.
- **Esperado POS:** bandeja de conciliación con diferencias y dueño; no se ajusta el monto en la transacción original.
- **Esperado DTE:** sin cambios; la conciliación no emite ni modifica DTE.
- **Esperado caja/conciliación:** 8 `match`, 1 `monto_distinto` con `difference_clp = amount_partner − amount_yahpos`, 1 `solo_en_partner`; batch `con_diferencias`; lote limpio `cuadrada`; líneas inmutables.
- **Criterio PASS:** cada línea queda clasificada; los totales del batch coinciden con el reporte; no se pierde ninguna transacción.
- **FAIL si:** se fuerza `match`, se edita la transacción original, o se descarta una línea.

### V29 — Reimportación del mismo reporte

- **Prio:** P0 · **Nivel:** L2 · **Dueño:** backend · **Verifica:** qa · **Diseño:** §1.2.6, §1.6 capa 4
- **Precondición extra:** batch ya importado con `partner_report_ref`.
- **Pasos:**
  1. Importar dos veces el mismo archivo.
  2. Verificar que no se duplican batch ni líneas.
- **Esperado POS:** mensaje "reporte ya importado"; mismos conteos.
- **Esperado DTE:** sin cambios.
- **Esperado caja/conciliación:** un solo batch, una sola línea por `partner_transaction_id`; `line_count`/`matched_count` sin cambios.
- **Criterio PASS:** idempotencia exacta.
- **FAIL si:** se crea un segundo batch o se duplican líneas.

### V30 — Conciliación Pluxee vía totales del terminal

- **Prio:** P0 · **Nivel:** L5/L6 · **Dueño:** ops · **Verifica:** qa · **Diseño:** §3.4.6, §3.7.4
- **Precondición extra:** terminal con 5 ventas Pluxee, una de ellas no registrada en el POS; comando `0700` y `0260` disponibles **si el adquirente los expone**; si no, se usa el reporte del operador. Si no hay ninguno de los dos, el caso queda BLOCKED.
- **Pasos:**
  1. Ejecutar `0700` (TX Count/TX Total) y `0260` (detalle).
  2. Comparar contra las transacciones de YAHPOS.
  3. Registrar la venta faltante con evidencia y supervisor.
  4. Verificar que no se duplica la ya registrada.
- **Esperado POS:** detecta la venta no informada; permite registrarla una sola vez; muestra la diferencia antes de cerrar.
- **Esperado DTE:** el de la venta según régimen: **Ruta C** boleta 39/41 por el total; **Ruta A** sin boleta por la colación, con reporte + factura mensual. La conciliación del terminal no emite DTE por sí misma.
- **Esperado caja/conciliación:** `TX Count`/`TX Total` coinciden después del registro; el lote queda `cuadrada` o `con_diferencias` con evidencia.
- **Criterio PASS:** cero ventas perdidas y cero duplicadas.
- **FAIL si:** la venta faltante se ignora, se duplica, o se cierra el lote sin comparar.

### V31 — Cierre con transacción en vuelo

- **Prio:** P0 · **Nivel:** L2/L4 · **Dueño:** backend+frontend · **Verifica:** qa · **Diseño:** §3.9.7, §3.8.4
- **Precondición extra:** una transacción `incierta` y una `solicitada` (cajero abandonó el flujo) al momento del cierre.
- **Pasos:**
  1. Cerrar el turno.
  2. Verificar la lista de pendientes y los totales.
  3. Resolver la `incierta` después del cierre y verificar el asiento.
- **Esperado POS:** el cierre **no** se bloquea, pero muestra "pendientes de resolver" con antigüedad y dueño; no las cuenta como cobradas ni como efectivo.
- **Esperado DTE:** ninguno para las pendientes.
- **Esperado caja/conciliación:** `total_voucher_sales` excluye pendientes; al resolverse, se asientan en el cierre siguiente o en un ajuste auditado; la conciliación las encuentra.
- **Criterio PASS:** pendientes visibles, totales sin inflar, resolución posterior sin duplicar.
- **FAIL si:** se cuentan como cobradas, desaparecen del Z, o se pierden al cerrar.

### V32 — Seguridad multi-tenant y secretos

- **Prio:** P0 · **Nivel:** L2/L3 · **Dueño:** qa · **Verifica:** qa+infra · **Diseño:** §1.5, §3.9.4, §3.9.6
- **Precondición extra:** dos tiendas con datos de voucher; usuario `anon`, `cashier` y `owner` de cada tienda; logs de la corrida.
- **Pasos:**
  1. Intentar `SELECT` con `anon` en las 7 tablas: debe devolver 0 filas o `42501`.
  2. Usuario de la tienda A consultando datos de B: 0 filas.
  3. `cashier` intentando `INSERT/UPDATE` en `voucher_transactions`: `42501`.
  4. `cashier` consultando `voucher_settlement_*`: 0 filas.
  5. `service_role` con `store_id` de otra tienda (simulado): 0 filas por filtro explícito.
  6. Buscar en logs/DB/network: PAN, RUT del cliente, `access_token`, `refresh_token`, `X-Client-Secret`, `authorization_code` OAuth.
- **Esperado POS:** ninguna superficie filtra datos; el navegador nunca recibe secretos; el modo manual audita quién digitó el código.
- **Esperado DTE:** sin cambios.
- **Esperado caja/conciliación:** cada tienda solo ve sus transacciones y liquidaciones.
- **Criterio PASS:** todos los negativos bloqueados y cero secretos/PII en logs/DB.
- **FAIL si:** cross-tenant, escritura de cajero, `anon` con acceso, o cualquier secreto/PAN en un log o en la DB.

### V33 — Recibo interno y reimpresión

- **Prio:** P1 · **Nivel:** L4 · **Dueño:** frontend · **Verifica:** qa · **Diseño:** §3.9.4, §1.7
- **Precondición extra:** ventas de V01 y V05; impresora conectada; historial de ventas.
- **Pasos:**
  1. Imprimir el voucher interno de V01 y el de V05.
  2. Reimprimir desde el historial.
  3. Verificar el texto, los montos, el código y la ausencia de PDF SII.
- **Esperado POS:** **Ruta C:** boleta 39/41 + voucher interno; **Ruta A:** voucher interno + reporte, sin boleta por la colación. El voucher interno lleva "NO ES BOLETA ELECTRÓNICA SII" y "NO VÁLIDO COMO DOCUMENTO TRIBUTARIO"; monto voucher + monto otros; código del partner; sin folio propio.
- **Esperado DTE:** Ruta C: la boleta 39/41 se reimprime desde el DTE (no desde el voucher); Ruta A: no hay PDF SII; la reimpresión del voucher no genera DTE ni consume folio.
- **Esperado caja/conciliación:** sin cambios por reimprimir.
- **Criterio PASS:** recibo correcto y reimpresión idempotente.
- **FAIL si:** el voucher se presenta como boleta, falta el código, o la reimpresión genera un DTE.

### V34 — Training mode y POS offline

- **Prio:** P2 · **Nivel:** L2/L4 · **Dueño:** frontend · **Verifica:** qa · **Diseño:** §3.9.2, §3.9.7
- **Precondición extra:** modo training activo; luego POS sin internet.
- **Pasos:**
  1. En training, seleccionar un voucher y confirmar: no debe llamar al partner, no debe crear transacción/pago/DTE, y el recibo debe decir "NO PRINT"/training.
  2. Sin internet, intentar cobrar con voucher: el método debe estar deshabilitado con mensaje; efectivo/tarjeta externa deben seguir funcionando.
  3. Reconectar y verificar que no quedaron filas `solicitada` huérfanas.
- **Esperado POS:** training simula sin efectos; offline bloquea vouchers (fail-closed).
- **Esperado DTE:** ninguno en training; ninguno offline.
- **Esperado caja/conciliación:** training no suma; offline no crea pagos ni pendientes de voucher.
- **Criterio PASS:** cero efectos externos en training y cero vouchers offline.
- **FAIL si:** training cobra de verdad, offline permite voucher, o quedan filas fantasma.

### V35 — Ruta A: restaurante afiliado, colación sin boleta + factura mensual

- **Prio:** P0 · **Nivel:** L2/L4/L6 · **Dueño:** sii+backend · **Verifica:** qa · **Diseño:** §2 Reglas SII — Ruta A y caso 9.1
- **Precondición extra:** tenant **Ruta A** configurado con evidencia de afiliación al operador (resolución/contrato); giro restaurante/café/casino; no supermercado. Venta de $40.000 con voucher de $30.000 (máximo del cupón $30.000).
- **Pasos:**
  1. Cobrar la venta con voucher; verificar que **no** se emite boleta por la colación.
  2. Generar el reporte de transacciones del día (fecha, código, tarjeta enmascarada, valor).
  3. Emitir la factura mensual 33 a la intermediaria/empresa cliente por las colaciones consumidas.
  4. Repetir con una venta que supere el máximo del cupón: debe emitir boleta 39 por la diferencia.
  5. Simular facturación anticipada con cupones no consumidos: NC 61 por los no consumidos.
- **Esperado POS:** sin boleta por el cubierto; voucher interno + reporte; boleta solo por la diferencia si corresponde; el POS muestra que el régimen es A.
- **Esperado DTE:** **ninguna boleta por la colación**; **factura 33 mensual** por lo consumido; boleta 39 por la diferencia sobre el máximo; NC 61 por no consumidos si se facturó anticipado. Retención 6 años de XML, reporte y factura.
- **Esperado caja/conciliación:** el voucher se registra y concilia; la factura mensual cuadra con el reporte; el cubierto no se declara como venta del restaurante.
- **Criterio PASS:** régimen A aplicado con evidencia; reporte + factura mensual; boleta solo por la diferencia; retención verificada.
- **FAIL si:** se emite boleta por el total (régimen C) en un tenant A, se emite boleta por la colación, falta el reporte/factura mensual, o se aplica A a un supermercado sin P-2.

### V36 — Venta superior a 135 UF

- **Prio:** P0 · **Nivel:** L2/L3/L4 · **Dueño:** sii+backend · **Verifica:** qa · **Diseño:** §2 Reglas SII — 9.6 (>135 UF), Ley 21.713 / Res. 44/2025
- **Precondición extra:** tenant Ruta C; venta sobre 135 UF (recalcular con la UF del día; referencia 2026 ≈ $5.363.275); cliente con nombre, apellidos, RUT, correo/teléfono; CAF 39.
- **Pasos:**
  1. Cobrar con voucher una venta sobre el umbral.
  2. Verificar que la boleta 39 se emite por el **total** y que `MedioPago` está presente y es coherente.
  3. Verificar identidad del pagador (`RUT`, nombre, apellidos) y `CorreoRecep`/`TelefonoRecep`.
  4. Repetir justo bajo el umbral: no debe exigir identidad.
  5. Repetir con cliente empresa que exige **factura 33**: debe emitir factura 33 por el total, no boleta 39, y nunca ambas.
- **Esperado POS:** no permite cerrar sin identidad del pagador sobre el umbral; el voucher no exime; muestra el monto y el umbral; si el cliente pide factura, cambia el tipo de documento.
- **Esperado DTE:** boleta 39 por el total con `MedioPago` obligatorio, identidad y contacto; **si el receptor es empresa, factura 33 por el total** (sin boleta 39); XML válido; sin DTE si la venta no se completa.
- **Esperado caja/conciliación:** venta y voucher registrados; sin diferencia por el umbral; una sola rama de documento (39 o 33).
- **Criterio PASS:** sobre el umbral, el DTE cumple los campos y la identidad; bajo el umbral, no los exige; la factura 33 no convive con la boleta 39.
- **FAIL si:** se omite `MedioPago`/identidad sobre 135 UF, se usa el voucher como sustituto, se emite boleta y factura por la misma venta, o se emite un monto distinto.

### V37 — Propina con voucher / tarjeta

- **Prio:** P1 · **Nivel:** L2/L4 · **Dueño:** sii+frontend · **Verifica:** qa · **Diseño:** §2 Reglas SII — 6 (Propinas), P-4
- **Precondición extra:** restaurante con propina sugerida del 10%; venta $40.000 + propina $4.000; voucher cubre la comida; propina pagada por tarjeta/efectivo.
- **Pasos:**
  1. Agregar la propina al ticket (fuera del total de la venta).
  2. Cobrar la venta con voucher y la propina por separado.
  3. Verificar el DTE, el ticket y el comprobante de pago.
  4. Intentar pagar la propina con voucher: debe bloquearse (P-4).
- **Esperado POS:** la propina se muestra aparte; no se suma al total de la venta; no se puede cubrir con voucher; el ticket la detalla.
- **Esperado DTE:** `MntTotal` = $40.000, **sin** la propina en `Detalles` ni en el total; sin IVA sobre la propina; si el medio de pago es electrónico, la propina va en “Otros Montos” del comprobante, no en el DTE.
- **Esperado caja/conciliación:** la propina se registra como monto separado (no venta); no afecta el IVA ni la conciliación del voucher.
- **Criterio PASS:** propina fuera del DTE, sin IVA, no pagable con voucher; ticket y comprobante correctos.
- **FAIL si:** la propina entra en `MntTotal`, se le cobra IVA, se paga con voucher, o se pierde del ticket.
- **Dependencia:** P-4 (¿se puede pagar propina con voucher?) debe estar resuelto; hasta entonces, el POS debe bloquearlo por defecto.

### V38 — Feriante / régimen simplificado con BAES

- **Prio:** P2 · **Nivel:** L2/L4 · **Dueño:** sii+ops · **Verifica:** qa · **Diseño:** §2 Reglas SII — 7.3 (JUNAEB), Oficio SII 2753/2019
- **Precondición extra:** tenant declarado **feriante** (Párrafo 7° DL 825) y venta con JUNAEB/BAES; solo si el negocio opera ese segmento.
- **Pasos:**
  1. Cobrar con BAES en un tenant feriante.
  2. Verificar que **no** se emite boleta por la venta, cualquiera sea el medio de pago.
  3. Verificar que **no** se emite factura de compra por esas ventas.
  4. Verificar el documento de comisión de la plataforma (factura no afecta cuando corresponde).
- **Esperado POS:** no emite DTE; registra la venta y el voucher; muestra el régimen simplificado.
- **Esperado DTE:** **ninguno** (boleta ni factura de compra); la comisión se documenta aparte según corresponda.
- **Esperado caja/conciliación:** venta y voucher registrados; conciliación normal; sin DTE.
- **Criterio PASS:** no se emite boleta ni factura de compra; el régimen está declarado y auditado.
- **FAIL si:** se emite boleta/factura de compra a un feriante, o se aplica este régimen sin declaración.

---

<a id="ambientes"></a>
## 7. Ambientes y datos de prueba

### 7.1 Matriz de ambientes

| Ambiente | Para qué sirve | Partner | Datos | Prohibiciones |
|---|---|---|---|---|
| **Local/CI** | L1 unitario y L2 con partner simulado. | Fake HTTP/mocks; **nunca** red externa. | Fixtures efímeras dentro del test (se crearán al implementar; **no ahora**). | Sin credenciales reales, sin datos de clientes, sin llamadas a sandbox. |
| **Staging/UAT** | L2/L3/L4: API, DB, RLS, contrato con sandbox, E2E de cajero. | Edenred STG2; Pluxee simulado o terminal de laboratorio. | Tenants sintéticos, usuarios/MID de UAT, montos de prueba. | Sin datos productivos; sin montos reales; sin reutilizar credenciales de producción. |
| **Laboratorio de terminal** | L5: SmartPOS, Redelcom/MP, POS Integrado, impresión, cierre de lote. | Real, con comercio de prueba o piloto. | Terminal + cuenta de comercio + tarjeta/beneficio de prueba. | Sin clientes reales; sin montos altos; con supervisión del partner. |
| **Producción — piloto** | L6 y validación operativa real de **un** tenant. | Real. | Tenant piloto, montos bajos acotados, ventana y flag. | Solo con go/no-go firmado (§9); no se usa para desarrollar. |
| **Producción — general** | Operación, no pruebas. | Real. | Reales. | No se ejecuta la matriz acá; solo monitoreo y conciliación. |

> **Regla:** un caso L3/L5 que no se pueda ejecutar en sandbox/laboratorio se marca **BLOCKED por ambiente**, no se “compensa” probando en producción.

### 7.2 Edenred (EDPS) — sandbox y credenciales

| Dato | Valor / requisito | Fuente |
|---|---|---|
| Base URL UAT | `https://directpayment.stg.eu.edenred.io/v2` | Diseño §3.3.1 / portal EDPS |
| SSO UAT | `https://sso.sbx.edenred.io` | Diseño §3.3.2 |
| Tenants | `cl-ben` (Ticket Restaurant) y `cl-ben-junaeb` (Junaeb) | Portal EDPS, Use Case Chile |
| Credenciales | `X-Client-Id` + `X-Client-Secret` **UAT**, por producto; entregadas al alta como partner | Edenred; **no** se copian al repo |
| Usuarios de prueba | Cuentas con saldo conocido para TR y JUNAEB; una sin tarjeta activa; una con saldo insuficiente | Solicitar a Edenred; **no** usar las credenciales públicas del portal |
| MID | MID UAT por producto y por tienda; uno inválido para el caso negativo | Edenred |
| Montos | CLP entero en YAHPOS; el adaptador multiplica ×100 (ej. $12.500 → `1250000`) | Diseño §3.3.3 / C2 |
| Límites | TR mínimo $1.000; JUNAEB mínimo $200; JUNAEB 99 tx/día; máximo JUNAEB a confirmar (P4) | Diseño §3.3.6 |
| IP allowlist | Confirmar si el sandbox la exige; producción sí (egress fijo) | Edenred / infra P8 |
| Consulta/liquidación | Endpoint de búsqueda y formato de liquidación **a confirmar** (P3); mientras tanto, muestra manual | Edenred |

**Qué pedir formalmente a Edenred antes de la ejecución:**

1. `X-Client-Id`/`X-Client-Secret` de UAT por producto y la URL exacta del token endpoint.
2. Usuarios de prueba (TR y JUNAEB) con saldo, sin tarjeta, con tarjeta bloqueada y con saldo insuficiente.
3. MID de UAT por producto y confirmación de si el MID es por tienda, por caja o por producto (Q2/P7).
4. Ventana exacta de deduplicación por `username/amount/MID` (P2).
5. Endpoint/nombre de la consulta de transacciones y formato/corte de la liquidación (P3).
6. Regla exacta del máximo por operación JUNAEB (P4) y del `security_level` permitido.
7. Confirmación del flujo de autenticación aceptado para una caja física (P1).

### 7.3 Pluxee / JUNAEB-RM — sin sandbox de API

| Dato | Valor / requisito | Fuente |
|---|---|---|
| Vía | App Pluxee **dentro** de SmartPOS Transbank o POS Android Redelcom/Mercado Pago | Diseño §3.4.2 |
| Sandbox | **No hay sandbox público de API**; se prueba con terminal real y cuenta de comercio de prueba | Diseño §3.4.2 / P5 |
| Afiliación | RUT del comercio afiliado a Pluxee + cuenta/app del comercio | Pluxee |
| Terminal | SmartPOS Transbank con app Pluxee o Redelcom/MP Point con “Tarjetas de alimentación” activadas | Transbank / Redelcom |
| Activación Redelcom | Solicitud en el portal; puede tardar **7 días hábiles** | Redelcom/MP |
| Clave dinámica | 4 dígitos generados por la app del cliente; validez ~150 s | Redelcom/Pluxee |
| Comprobante | Lo imprime el terminal/app; el POS solo captura el código y últimos 4 | Diseño §3.4.4 |
| Conciliación | Reporte del operador + cierre/totales del terminal (`0500`/`0700`/`0260` cuando aplique) | Diseño §3.4.6 |
| Resultado a la caja | **No** hay API/SDK público documentado; si el adquirente lo expone, se reevalúa (P5) | Diseño §3.4.1 |

**Qué pedir a Pluxee/Transbank/Redelcom:**

1. Confirmación por escrito de si existe API/webhook/comando que devuelva la operación Pluxee a la caja (P5). Si no, el modo es **manual** y así se prueba.
2. Terminal de laboratorio con la app instalada y versión fijada, más el procedimiento de actualización.
3. Cuenta/RUT de comercio de prueba y usuarios con clave dinámica; montos y límites del programa.
4. Formato y periodicidad del reporte de liquidación (P3/P6).
5. Procedimiento de anulación/reembolso: qué se hace en el terminal, qué en el portal y qué evidencia queda.

### 7.4 JUNAEB

| Zona | Operador | Cómo se prueba |
|---|---|---|
| RM | Pluxee | Terminal asistido (V04) con usuario JUNAEB de prueba y clave dinámica. |
| Regiones | Edenred (`cl-ben-junaeb`) | Sandbox EDPS (V03) con usuario JUNAEB y MID de Junaeb. |
| Sin región | — | `VOUCHER_REGION_UNKNOWN` (V13). |

**Datos JUNAEB necesarios:** usuario con saldo, usuario con 99 transacciones del día, usuario sin saldo; productos permitidos/prohibidos; confirmación del tope y del máximo por operación (P4); confirmación de la tabla región→operador por el comercial (Q1).

### 7.5 Matriz de datos de prueba

| Dimensión | Valores mínimos | Para qué caso |
|---|---|---|
| Tenant | `qa-voucher-regiones` (REGIONES), `qa-voucher-rm` (RM), `qa-voucher-sin-region` (null) | V03/V04/V13 y aislamiento V32 |
| Afiliación | Activa, inactiva, MID inválido, RUT sin alta | V01, V09, V13, V14 |
| Producto | 0 sellos, 2 sellos, 3 sellos, alcohol, cigarrillo, limpieza | V10 y cálculo de DTE |
| Monto | $199, $200, $999, $1.000, $1.001, $3.200, $12.000, $12.500, $30.000, $42.500, $48.000, $50.000, saldo+$1, > int32 | V05–V12, V27 |
| Cliente Edenred | Saldo $10.000, $30.000, $100.000; sin tarjeta; tarjeta bloqueada; 99 tx/día | V01, V08, V09, V12 |
| Cliente Pluxee | Cuenta con clave dinámica; usuario que rechaza; usuario que abandona | V04, V07 |
| Terminal | SmartPOS con app; Redelcom/MP; POS Integrado; inactivo; sin cierre; sin llaves | V04, V06, V14, V30 |
| DTE | CAF 39 vigente; CAF 61 vigente; folio de prueba; XML/PDF de staging | V05, V06, V23 |
| **Régimen** | C (default), A configurado con evidencia, B bloqueado por P-1 | V01–V07, V23, V27, V35–V38 |
| **Venta >135 UF** | Justo bajo, en el umbral y sobre 135 UF (UF del día) | V36 |
| **Propina** | 0%, 10% sugerida, pagada con tarjeta/efectivo; intento con voucher | V37 |
| **Feriante** | Tenant declarado feriante + BAES; tenant no feriante | V38 |

> **Dónde viven los datos:** en la base de staging y en el secret manager, **no** en el repo. Los fixtures automatizados se escribirán dentro de los tests recién cuando se implemente la feature; esta tarea no crea ninguno.

### 7.6 Qué debe existir en producción para habilitar (checklist de infraestructura)

| # | Requisito | Evidencia | Dueño |
|---|---|---|---|
| E1 | Migración de las 7 tablas aplicada con RLS/FORCE y rollback probado. | Migración + verify de staging/producción. | infra/backend |
| E2 | Feature flag por tenant y por partner, con apagado probado. | Flag documentada + prueba de OFF. | infra |
| E3 | Credenciales de **producción** en secret manager, rotadas y con IP allowlist. | Variables presentes + `estimate-charge` productivo controlado. | infra |
| E4 | Job de resolución de `incierta` y job de conciliación desplegados y monitoreados. | Métricas/logs + prueba de ejecución. | backend/infra |
| E5 | Alertas de §3.9.5 configuradas (inciertas, circuito, duplicados, auth, diferencias). | Captura de alertas de staging. | infra |
| E6 | Runbook de soporte: qué hacer con `incierta`, terminal caído, diferencia y reembolso. | Documento aprobado por ops. | ops |
| E7 | Capacitación del cajero y del supervisor (cobro, anulación, recibo, cuándo no cobrar). | Acta de capacitación. | ops/tenant |
| E8 | Reporte de liquidación acordado y probado con una muestra real. | Muestra + parser en staging. | ops/backend |
| E9 | Aprobación fiscal de §2 (Ruta C default, Ruta A con evidencia, Ruta B/P-1, mixto, NC, propina, >135 UF). | Firma del contador/asesor. | sii/contador |
| E10 | Plan de rollback y comunicación al tenant. | Documento + simulacro. | infra/ops |

---

<a id="terminales"></a>
## 8. Checklist de pruebas reales en terminal

### 8.1 Transbank SmartPOS + app Pluxee

| # | Check | Resultado esperado | Evidencia | Dueño |
|---|---|---|---|---|
| T1 | Modelo, serie y firmware del SmartPOS registrados | Identificable y soportado por Transbank | Foto/etiqueta + pantalla de versión | ops |
| T2 | App Pluxee instalada y versión fijada | Abre y muestra el login del comercio | Captura de versión | ops |
| T3 | Afiliación del comercio y RUT coinciden con `voucher_merchants` | Mismo RUT, misma tienda | Pantalla de cuenta + DB | ops |
| T4 | Método Pluxee visible en el terminal | Aparece “Pluxee/Alimentación” | Captura | ops |
| T5 | Cobro aprobado con clave dinámica | Aprueba y entrega comprobante | Comprobante + captura | ops/qa |
| T6 | Cobro rechazado (saldo/estado) | Rechaza sin cobrar | Captura del rechazo | ops/qa |
| T7 | Anulación/reembolso | Se ejecuta por el canal definido (terminal o portal) y queda evidencia | Comprobante + reporte | ops |
| T8 | Impresión del comprobante | Sale legible, con monto, fecha, código | Foto del papel | ops |
| T9 | Cierre de lote / totales | Cierre exitoso; `TX Count`/`TX Total` disponibles | Captura de cierre | ops |
| T10 | Operación sin red / terminal apagado | Falla de forma controlada; el POS no inventa el cobro | Captura + log | qa |
| T11 | Versión de la app y actualización | Queda registrada la versión con la que se certificó | Acta | ops |

> Si Transbank no expone la operación Pluxee a la caja, T5–T7 se ejecutan en modo **asistido**: el cajero opera el terminal y digita el código en YAHPOS. El check no exige API, exige que el flujo manual sea inequívoco.

### 8.2 Redelcom / Mercado Pago Point

| # | Check | Resultado esperado | Evidencia | Dueño |
|---|---|---|---|---|
| R1 | Equipo y versión de RDCPass/MP | Soportado y actualizado | Pantalla de versión | ops |
| R2 | “Tarjetas de alimentación” activadas | Pluxee/Edenred/JUNAEB visibles en medios de pago | Captura del menú | ops |
| R3 | Segmento/subsegmento del comercio | Coherente con el giro (alimentación) | Captura del portal | ops |
| R4 | Cobro Pluxee aprobado | Aprueba y entrega comprobante | Comprobante | ops/qa |
| R5 | Cobro rechazado | Rechaza sin cobrar | Captura | ops/qa |
| R6 | Devolución/anulación | Según el flujo del adquirente; evidencia | Comprobante/reporte | ops |
| R7 | Reporte/cierre del terminal | Totales comparables con YAHPOS | Reporte | ops |
| R8 | Tiempo de activación | 7 días hábiles documentados | Fecha de solicitud/activación | ops |

> Redelcom opera como Mercado Pago desde 2025. Si el equipo es anterior, verificar la migración antes de certificar.

### 8.3 Edenred (sin terminal propio)

| # | Check | Resultado esperado | Evidencia | Dueño |
|---|---|---|---|---|
| E1 | `estimate-charge` con MID de UAT | Responde saldo/estado | JSON saneado | backend |
| E2 | `POST /v2/transactions` con monto ×100 | `captured` + `authorization_id` | JSON saneado | backend |
| E3 | `refund` total | `refunded` + `refund_id` | JSON saneado | backend |
| E4 | Error de MID inválido | `INVALID_MERCHANT` mapeado a `MERCHANT_NOT_ENROLLED` | JSON + log | backend |
| E5 | Error de saldo | `INSUFFICIENT_FUNDS` mapeado | JSON + log | backend |
| E6 | Timeout/5xx | `incierta`, no rechazo | Log + DB | backend |
| E7 | IP allowlist / egress | Llamada permitida desde staging; producción declarada | Prueba de red | infra |
| E8 | Latencia | p95 dentro de §3.9.1 | Métricas | backend |
| E9 | Autenticación del cliente | Flujo P1 definido y probado | Acta + captura | backend/frontend |

### 8.4 POS Integrado Transbank (solo tarjeta, para el mixto)

| # | Check | Resultado esperado | Evidencia |
|---|---|---|---|
| P1 | `0100` Poll | Terminal listo | Log del comando |
| P2 | `0200` Venta | `0210` con código de autorización y N° de operación | Respuesta + comprobante |
| P3 | `0500` Cierre | Cierre exitoso; sin `13` pendiente | Captura |
| P4 | `0700` Totales | `TX Count`/`TX Total` coinciden con la caja | Reporte |
| P5 | `0260` Detalle | Lista completa de ventas | Archivo |
| P6 | `1200` Anulación | Anula por N° de operación | Respuesta |
| P7 | Framing/LRC | Sin `<NAK>` persistentes; reintentos acotados | Log |
| P8 | Certificación Transbank | Caja certificada para POS Integrado | Acta |

> **Alcance:** POS Integrado **no** procesa Pluxee; se usa para la parte tarjeta del pago mixto. No confundir la certificación de tarjeta con la habilitación de voucher.

### 8.5 Evidencia mínima por terminal (se archiva fuera del repo)

1. Foto del equipo con serie/etiqueta.
2. Pantalla de versión de firmware/app.
3. Comprobante de venta aprobada y de venta rechazada.
4. Comprobante de anulación/reembolso (si aplica).
5. Cierre/totales del terminal.
6. Reporte de liquidación del partner.
7. Acta de certificación/afiliación emitida por el adquirente/partner.

### 8.6 Criterio de terminal “listo”

Un terminal se considera listo solo si: T1–T11 (o R1–R8 / E1–E9 / P1–P8, según la vía) están PASS; no hay S1/S2 abiertos; se ejecutaron **20 transacciones reales** de prueba sin duplicados ni descuadres; y la liquidación de esas 20 coincide al 100%. Un terminal en `is_active=true` sin esta evidencia **no** habilita el método en producción.

---

<a id="gono-go"></a>
## 9. Criterio go/no-go por tenant

### 9.1 Gates duros (todos obligatorios)

| Gate | Criterio | Evidencia | Firma |
|---|---|---|---|
| **G1 — Funcional** | 38/38 casos PASS, o P1 diferidos con aceptación escrita; **ningún P0 abierto**. | Matriz de resultados firmada. | QA |
| **G2 — Integridad de dinero** | Cero duplicados, cero cobros sin venta, cero ventas sin registro en la muestra de piloto; `payments` = `orders` en todos los cierres. | Conciliación + queries de control. | backend + QA |
| **G3 — DTE** | Boletas 39/41 y NC 61 correctas **según régimen**: Ruta C toda venta con voucher lleva boleta por el total; Ruta A no lleva boleta por la colación pero sí reporte + factura mensual 33; Ruta B no se usa sin P-1. Cero folios consumidos sin DTE; XML validado. | XML/PDF + reporte de folios + factura mensual. | sii |
| **G4 — Conciliación** | 100% de líneas `match` durante **5 días hábiles consecutivos**; diferencias = 0 o justificadas y resueltas. | Batches + reporte del partner. | ops + backend |
| **G5 — Caja** | Cierre Z cuadrado 5/5 días; voucher nunca contado como efectivo; IVA correcto. | Z diarios + `cash_sessions`. | ops + QA |
| **G6 — Seguridad** | V32 PASS; RLS/FORCE verificado; sin secretos/PAN en logs/DB; IP allowlist activa. | Reporte de seguridad + queries negativas. | QA + infra |
| **G7 — Terminal** | Checklist de §8 completo para cada vía habilitada; 20 transacciones reales sin duplicados. | Acta + comprobantes. | ops |
| **G8 — Operación** | Runbook, alertas, capacitación y soporte listos; el cajero sabe **no cobrar** ante `incierta`. | Acta de capacitación + simulacro. | ops |
| **G9 — Legal/tributario** | §2 aprobado por contador/asesor; régimen C/A/B, mixto, NC, propina y >135 UF firmados. | Firma. | sii/contador |
| **G10 — Rollback** | Flag OFF probada; procedimiento de apagado y comunicación; pendientes resueltos o escalados. | Simulacro + documento. | infra/ops |

### 9.2 Piloto por tenant

| Parámetro | Valor mínimo | Nota |
|---|---|---|
| Duración | **5 días hábiles** | Con operación real y cierre diario. |
| Volumen | **≥ 50 transacciones** con voucher | Distribuidas en los partners habilitados. |
| Monto | Según límites del partner; empezar por montos bajos | Sin superar el máximo por operación. |
| Cobertura | Al menos un cobro total, un mixto, un rechazo y una devolución | Si no ocurren naturalmente, se provocan en laboratorio. |
| Tasa de éxito | ≥ 98% de autorizaciones | Los rechazos de negocio no cuentan como fallo técnico. |
| `inciertas` | < 1% y **ninguna sin resolver > 24 h** | Si supera, no-go. |
| Duplicados | **0** | Cualquier duplicado es no-go inmediato. |
| Conciliación | 100% `match` en los 5 cierres | Tolerancia 0 en el piloto. |
| Caja | 5/5 cierres cuadrados | Diferencia 0 o justificada por escrito. |
| Soporte | Tickets S1/S2 = 0; S3 < 5 y resueltos | Medir tiempo de respuesta. |
| Latencia | p95 de autorización dentro de §3.9.1 (EDPS ≤ 6 s sin auth del cliente) | Medir con métricas, no con cronómetro manual. |

### 9.3 Condiciones de NO-GO automático

Cualquiera de estas condiciones detiene la habilitación del tenant, aunque el resto esté verde:

1. Un cobro duplicado o un cobro sin venta.
2. Un DTE **faltante** en Ruta C (venta con voucher sin boleta), un DTE emitido por la colación en Ruta A, o una NC 61 con el monto/`CodRef` incorrecto.
3. Un folio consumido sin DTE, o un DTE sin folio.
4. Cross-tenant o acceso `anon` a datos de voucher.
5. Un secreto, PAN o RUT de cliente en logs/DB/repositorio.
6. Una transacción `incierta` sin resolver después de 24 h.
7. Una diferencia de conciliación **no resuelta**, o > 0.5% del monto del lote en producción general (en el piloto la tolerancia es 0%), o una línea `solo_en_partner` sin explicación.
8. Un cierre de caja con voucher contado como efectivo.
9. Terminal sin certificación/afiliación vigente.
10. Falta de firma de §2 por el asesor tributario.

### 9.4 Firma de habilitación (por tenant)

| Rol | Nombre | Firma | Fecha |
|---|---|---|---|
| Dueño del producto | | | |
| QA | | | |
| Backend / Integraciones | | | |
| SII | | | |
| Operaciones | | | |
| Comercio (tenant) | | | |

> Sin las seis firmas, la flag del tenant queda **OFF**. La habilitación es por tenant y por partner; no existe un “go global” que habilite a todos.

### 9.5 Apagado y rollback

1. Poner `voucher_payments_enabled=false` para el tenant (efecto inmediato en el POS; las transacciones existentes se conservan).
2. Detener nuevos cobros de voucher; efectivo/tarjeta siguen operativos.
3. Listar y resolver `inciertas`/`solicitadas` pendientes con el partner.
4. No borrar datos; no revertir migraciones con historial.
5. Comunicar al tenant y a soporte; dejar registro en el runbook.
6. Rehabilitar solo con un nuevo go/no-go y las causas corregidas.

### 9.6 Plantilla de decisión por tenant

| Campo | Valor |
|---|---|
| Tenant / `store_id` | |
| Partner(s) habilitados | Edenred / Pluxee / JUNAEB (RM/regiones) |
| Terminal(es) y versión | |
| Fecha de piloto | |
| Transacciones / monto total | |
| Duplicados | 0 |
| `inciertas` abiertas | |
| Conciliación (días) | |
| Caja (días) | |
| Incidentes S1/S2 | |
| Decisión | GO / NO-GO / GO CONDICIONADO |
| Condiciones | |
| Firmas | §9.4 |

---

<a id="trazabilidad"></a>
## 10. Trazabilidad y automatización futura

### 10.1 Caso → diseño → test futuro

> **No crear estos archivos ahora.** Son la ubicación propuesta para cuando se implemente la feature; sirven para que el implementador y QA no inventen dos estructuras distintas.

| Caso | Diseño | Nivel | Test futuro (propuesto) | ¿Automatizable? |
|---|---|---|---|---|
| V01 | §3.3, §3.6 | L2/L3 | `src/lib/vouchers/__tests__/edenred.test.ts` + `src/app/api/vouchers/__tests__/authorize.test.ts` | Sí |
| V02 | §3.3.2 / P1 | L3/L4 | `src/lib/vouchers/__tests__/edenred-auth.test.ts` + Playwright | Parcial |
| V03 | §3.2, §3.5 | L2/L3 | `src/lib/vouchers/__tests__/router.test.ts` + `.../edenred.test.ts` | Sí |
| V04 | §3.4.4 | L4/L5 | `src/lib/vouchers/__tests__/terminal-assisted.test.ts` + Playwright | Parcial |
| V05–V07 | §1.2.4, §3.9.7 | L1/L2 | `src/lib/vouchers/__tests__/mixed-payment.test.ts` + `src/components/pos/__tests__/voucher-payment.test.tsx` | Sí (cálculo) / manual (UI) |
| V08–V15 | §3.7 | L1/L2 | `src/lib/vouchers/__tests__/errors.test.ts` + `.../router.test.ts` | Sí |
| V16–V19 | §3.8 | L2 | `src/lib/vouchers/__tests__/timeouts.test.ts` + `.../idempotency.test.ts` | Sí |
| V20–V21 | §1.6 | L2/L4 | `src/lib/vouchers/__tests__/idempotency.test.ts` + `supabase/verify/...` | Sí |
| V22–V26 | §3.3.4, §2 | L2/L4 | `src/app/api/vouchers/__tests__/refund.test.ts` + `src/lib/sii/__tests__/nota-credito-voucher.test.ts` | Sí (API) / manual (SII) |
| V27–V31 | §3.9.7, §3.3.5 | L2/L6 | `src/components/pos/__tests__/daily-closure-vouchers.test.tsx` + `src/lib/vouchers/__tests__/settlement.test.ts` | Sí (cálculo) / manual (reporte) |
| V32 | §1.5, §3.9.6 | L2 | `supabase/verify/<n>/rls_vouchers.sql` (futuro) + `scripts` de verificación | Sí |
| V33 | §1.7, §3.9.4 | L4 | `src/components/pos/__tests__/receipt-voucher.test.tsx` | Parcial |
| V34 | §3.9.2 | L2/L4 | `src/components/pos/__tests__/voucher-offline.test.tsx` | Sí |
| V35 | §2 Ruta A | L2/L6 | `src/lib/sii/__tests__/ruta-a.test.ts` + `.../factura-mensual.test.ts` | Parcial |
| V36 | §2.9.6 | L2/L3 | `src/lib/sii/__tests__/umbral-135uf.test.ts` | Sí |
| V37 | §2.6 | L2/L4 | `src/lib/sii/__tests__/propina.test.ts` | Parcial |
| V38 | §2.7.3 | L2/L4 | `src/lib/sii/__tests__/feriante.test.ts` | Parcial |

### 10.2 Regla de cobertura de QA

- Todo caso **P0** debe tener al menos **un test automatizado** en L1/L2, o un **script manual versionado** cuando dependa de terminal/partner.
- Los casos L5 (terminal) y L6 (liquidación real) son manuales por definición; su evidencia es el comprobante/reporte, no un assert.
- Un caso no se declara PASS por “el test unitario pasó”: se exige el oráculo de §4.2 (POS + DB + DTE + partner + caja/conciliación).
- Cobertura mínima de la matriz: 100% de los P0 ejecutados; 100% de los casos obligatorios de la tarea; los P1/P2 pueden diferirse con firma.
- **Catálogo de errores:** las fichas V08/V09/V14/V15 son la muestra E2E; el catálogo §3.7 se prueba por tabla con al menos **10 códigos EDPS** y **10 códigos Transbank**, incluyendo los ambiguos (`INVALID_AMOUNT`, `INVALID_CARD`, `78–82`).

### 10.3 Definición de “QA terminado” (para la futura ejecución)

1. Matriz de 38 casos con estado final (`PASS`, `FAIL`, `BLOCKED`, `DIFERIDO`) y evidencia enlazada.
2. Cada `FAIL` con bug reproducible: caso, severidad S1–S4, esperado/actual, tenant, `voucher_transaction_id`, log saneado y pasos.
3. Cero P0 abiertos; P1 diferidos con aceptación escrita del dueño.
4. Gates G1–G10 de §9 firmados para el tenant piloto.
5. Documento de resultados y go/no-go adjunto al handoff (no en este plan).

### 10.4 Reporte de hallazgos

- Un hallazgo se registra con el protocolo vigente (`PROTOCOLO_CAZABUGS.md` / flujo del board). **Esta tarea no edita `REGISTRO_BUGS.md`** (es de solo lectura para QA).
- El bug debe indicar si el fallo es de **implementación**, de **diseño** (§1/§2/§3) o de **ambiente/partner**. Un fallo de diseño no se “arregla” en el test.
- Si el partner no permite probar un caso (sandbox inexistente, límite no confirmado), se marca `BLOCKED` con la pregunta concreta y el dueño; no se inventa un resultado.

### 10.5 Qué NO se automatiza (y por qué)

- La autenticación real del cliente en Edenred: requiere interacción humana y posible 2FA; se prueba manual con el flujo P1.
- El cobro en el terminal Pluxee/Redelcom: no hay API a la caja; la evidencia es el comprobante.
- La validación fiscal definitiva: la firma el contador; el test solo verifica la forma del DTE.
- La conciliación con el reporte real: el parser se automatiza, pero la muestra y el corte los provee el partner.

---

<a id="riesgos-plan"></a>
## 11. Riesgos y preguntas abiertas del plan

### 11.1 Riesgos

| ID | Riesgo | Impacto | Mitigación | Dueño |
|---|---|---|---|---|
| R1 | **§2 (Reglas SII) está completo pero tiene P-1 a P-8 abiertas**; la configuración de régimen (C/A/B) y la firma del contador son precondición de los criterios DTE. | Alto: el plan podría certificar un DTE incorrecto si el régimen se asume. | Congelar §2 + firma del contador + configurar régimen por tenant; actualizar fichas y recién entonces correr L4/L6. | sii/contador |
| R2 | **P1 de Edenred (autenticación en caja) sin decidir.** | Alto: V02 bloqueado y Edenred no puede ir a producción. | Cerrar con Edenred/arquitecto; si no hay flujo aceptable, lanzar solo Pluxee manual y diferir Edenred. | negocio/arquitecto |
| R3 | **Pluxee no tiene sandbox de API**; JUNAEB puede no tener usuarios de prueba. | Medio: L5 depende de terminal real y piloto. | Reservar terminal de laboratorio y cuenta de comercio; acordar ventana de piloto; no simular como si fuera real. | ops/partner |
| R4 | **Régimen SII mal aplicado** (C vs A vs B), pago mixto, propina o NC; las preguntas P-1 a P-8 de §2 siguen abiertas. | Alto: riesgo tributario, doble IVA o boleta faltante. | Firma de §2 + configuración explícita de Ruta A + bloquear Ruta B hasta P-1; probar con DTE real en staging; no habilitar mixto/propina sin aprobación. | sii/contador |
| R5 | **EDPS deduplica por `username/amount/MID`** y la ventana no está documentada. | Alto: dos compras legítimas iguales pueden rechazarse; un reintento puede duplicar. | No reintentar a ciegas; pedir P2; UX de “ya registrada”; monitorear `DUPLICATE_TRANSACTION`. | backend/Edenred |
| R6 | **Formato y corte de liquidación no verificados** (P3). | Medio: conciliación manual y diferencias. | Obtener muestra real; parser tolerante; conciliación manual asistida al inicio. | ops/backend |
| R7 | **IP allowlist / egress fijo** no confirmado (P8). | Alto: producción rechaza por IP. | Declarar salidas de Vercel o montar egress fijo antes del go-live. | infra |
| R8 | **Tiempos de activación de terminal** (Redelcom 7 días; Transbank/Pluxee variable). | Medio: retrasa el piloto. | Iniciar altas al aprobar el diseño, no al final. | ops |
| R9 | **Credenciales de prueba en el repo o en capturas.** | Alto: fuga de secretos. | Secret manager; sanitizador; prohibir capturas con tokens; rotar si se expusieron. | infra/QA |
| R10 | **Brechas actuales del POS** (B1–B10: sin mixto, sin anulación, cierre que suma voucher a transfer, etc.). | Alto: 20+ casos fallarían aunque el adaptador esté bien. | Tratar B1–B10 como precondición de implementación; no ejecutar QA hasta cerrarlas. | backend/frontend |
| R11 | **Habilitar “todos los partners” de una vez.** | Alto: un partner inestable bloquea la operación. | Flags por tenant y por partner; go/no-go separado por rail. | ops |
| R12 | **Evidencia con PII** (RUT/nombre del beneficiario en capturas). | Alto: incidente de datos. | Regla de §4.3; revisar cada captura antes de adjuntar; usar datos sintéticos. | QA |
| R13 | **Capacidad de QA**: 38 casos con evidencia y 5 días de piloto. | Medio: retrasa el go-live o se ejecuta a medias. | Planificar por olas (primero L1/L2, luego L3, luego L5/L6); no parallelizar terminales. | dueño/QA |
| R14 | **El diseño §3.6–§3.9 se completó durante la redacción de este plan**; los IDs de error o el contrato pueden cambiar antes de implementar. | Medio: retrabajo de fichas/tests. | Verificar contra la versión final antes de ejecutar; el diseño manda. | QA/backend |

### 11.2 Preguntas abiertas que afectan la ejecución

| ID | Pregunta | Dueño | ¿Bloquea? | Caso afectado |
|---|---|---|---|---|
| P1 | ¿Cómo se autentica el cliente Edenred en una caja física (QR, login en POS o flujo del comercio)? | Edenred + arquitecto | **Sí** | V02, V01 |
| P2 | ¿Ventana exacta de deduplicación EDPS por `username/amount/MID`? | Edenred | Sí para reintentos | V17, V20 |
| P3 | ¿Endpoint de consulta y formato/corte de liquidación? | Edenred | Sí para conciliación automática | V28–V30 |
| P4 | ¿Máximo por operación JUNAEB: $3.200 o $320.000? | Edenred | Sí para montos | V03, V11, V12 |
| P5 | ¿Transbank/Redelcom exponen el resultado Pluxee a la caja? | Transbank/Redelcom/Pluxee | No para manual; sí para automatizar | V04, V30 |
| P6 | ¿Quién paga la comisión y cuándo abona? | negocio | No | V28 |
| P7 | ¿MID por producto, tienda o terminal? | Edenred/negocio | No | V01, V03 |
| P8 | ¿Egress con IP fija para la allowlist? | infra | **Sí** para producción | V32/E7 |
| P9 | ¿Dónde se guarda el `refresh_token`? | infra/backend | **Sí** para auth persistente | V02 |
| P10 | ¿Se permite registrar Pluxee sin terminal (solo código)? | negocio | No | V04 |
| P11 | ¿Qué ve el cajero durante los 20–60 s de autenticación? | UX | No | V02 |
| P12 | ¿Retención de logs y `voucher_events`? | legal/infra | No para QA; sí para producción | V32 |
| Q5 | ¿`payments.method` usa `'voucher'` para los tres? | dueño/infra | No, pero debe decidirse antes del primer pago | V01–V07 |
| Q6 | ¿La boleta del mixto es solo por el monto no cubierto? | sii | **Resuelto por §2**: Ruta C total; Ruta A diferencia; Ruta B solo si P-1. Ya no bloquea. | V05–V07, V23 |
| Q8 | ¿Retención de eventos/liquidaciones? | sii/legal | No | V28 |
| Q10 | ¿Se guarda `sii_document_id` en la transacción? | sii | No, pero mejora trazabilidad | V05, V23 |

### 11.2-bis Preguntas SII de §2 que bloquean o cambian criterios

| ID | Pregunta | Dueño | ¿Bloquea? | Caso afectado |
|---|---|---|---|---|
| P-1 | ¿El comprobante de Pluxee procesado por Transbank vale como boleta (operador inscrito)? | contador + Pluxee + Transbank | **Sí** para Ruta B | V06, V07 |
| P-2 | ¿La Ruta A cubre supermercados con BAES o solo giro restaurante? | contador | **Sí** para BAES en supermercado | V03, V04, V35, V38 |
| P-3 | ¿Qué `MedioPago` se usa en un pago mixto voucher + débito? | contador | **Sí** para el XML del mixto | V05–V07, V36 |
| P-4 | ¿La propina se puede pagar con voucher? | contador + operadores | **Sí** para V37 | V37 |
| P-5 | Si el voucher se anula después del F29, ¿rectificatoria o NC en el período siguiente? | contador | **Sí** para la anulación post-F29 | V23 |
| P-6 | ¿El recargo por mínimo del cupón genera diferencia afecta? | contador | No para QA; sí para factura mensual | V35 |
| P-7 | En una devolución con voucher, ¿se reversa al voucher o se devuelve en efectivo? | negocio + contador | **Sí** para devoluciones | V24–V26 |
| P-8 | ¿El comprobante del operador satisface la Res. 53/2025 en Ruta A? | contador | **Sí** para el recibo | V35, V33 |

### 11.3 Supuestos del plan

1. El diseño `diseno-integracion-vouchers.md` es la fuente de verdad y se congela antes de ejecutar.
2. El tenant se identifica por `stores.id` (`store_id`), no por un `tenant_id` nuevo.
3. Los montos se guardan en CLP entero; la conversión a centavos es solo del adaptador Edenred.
4. El partner es la autoridad del estado; YAHPOS no “corrige” una respuesta.
5. Los tests unitarios/de integración vivirán en el repo cuando se implemente; **este plan no crea fixtures**.
6. La producción solo se toca en el piloto firmado de §9, con montos bajos y flag por tenant.
7. La aprobación fiscal de §2 es una precondición, no un resultado de QA.
8. Un caso `BLOCKED` por falta de sandbox/dato del partner no cuenta como PASS.

---

## Anexo A — Resumen de códigos y estados usados en las fichas

| Estado | Significado | ¿Cuenta en caja? |
|---|---|---|
| `solicitada` | Fila creada; llamada en curso o esperando challenge/evidencia. | No |
| `autorizada` | Fondos reservados/validados; TTL vigente. | No |
| `consumida` | Captura confirmada por el partner. | **Sí** |
| `rechazada` | Rechazo explícito del partner (saldo, tarjeta, MID, etc.). | No |
| `incierta` | Timeout/5xx/red sin respuesta concluyente. | No |
| `anulada` | Anulación confirmada por el partner. | No (si nunca se cobró) |
| `expirada` | TTL vencido sin captura. | No |
| `conciliada` | Línea de liquidación con match. | Ya contada como consumida |
| `con_diferencia` | Línea que no cuadra; va a revisión. | Ya contada; diferencia a resolver |

| Código de error (canónico) | Uso típico en las fichas |
|---|---|
| `INSUFFICIENT_FUNDS` | V08 |
| `CARD_NOT_ACTIVE` / `CARD_BLOCKED` | V09 |
| `MERCHANT_NOT_ENROLLED` | V09, V13 |
| `PRODUCT_NOT_ENABLED` / `INVALID_REQUEST` | V10 |
| `AMOUNT_BELOW_MIN` / `AMOUNT_ABOVE_MAX` | V11 |
| `DAILY_LIMIT_REACHED` / `ORDER_LIMIT_EXCEEDED` | V12 |
| `VOUCHER_REGION_UNKNOWN` / `VOUCHER_PARTNER_NOT_ENABLED` | V13, V14 |
| `PROVIDER_TIMEOUT` / `PROVIDER_UNAVAILABLE` / `PROVIDER_INTERNAL` | V15–V17 |
| `DUPLICATE_TRANSACTION` / `IDEMPOTENCY_KEY_REUSED` | V19–V21 |
| `PARTIAL_NOT_ALLOWED` / `TX_NOT_FOUND` | V25 |
| `TERMINAL_NOT_READY` / `TERMINAL_COMM_ERROR` / `PRINTER_ERROR` | V14, V30 |

---

## Anexo B — Registro de cambios de este plan

| Fecha | Cambio | Autor |
|---|---|---|
| 2026-12-01 | Versión inicial: 38 casos, criterios POS/DTE/conciliación por régimen SII (Ruta C default; A con evidencia; B bloqueada por P-1), ambientes, terminales y go/no-go. | QA (`t_63d1dab0`) |
