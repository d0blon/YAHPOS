# Futuro: integración Pluxee / Edenred / JUNAEB en el POS

> Estado: **investigación de futuro**, no implementar aún. Guardado 2026-12-01.
> Prioridad: después de certificación SII y salida a producción.

## Resumen

Se puede integrar el cobro con Pluxee y Edenred desde el mismo POS, sin usar el celular del cliente para la venta (el cliente igual necesita su app/tarjeta para autenticarse). El camino es distinto por operador.

## Modelo de integración

### Edenred — API directa (EDPS)
- API REST `Edenred Direct Payment Services` (EDPS), sin terminal física.
- Endpoints principales:
  - `GET /v2/users/{username}` → saldo
  - `POST /v2/users/{username}/actions/estimate-charge` → pre-validar cobro
  - `POST /v2/users/{username}/actions/payment` → autorizar + capturar
  - `POST /v2/transactions/{id}/actions/cancel` → anular
  - `POST /v2/transactions/{id}/actions/refund` → reembolsar
- Producción SA: `https://directpayment.sa.edenred.io/v2`
- Autenticación: login + selección de tarjeta + 2FA (PAN enmascarado) → Bearer token.
- Modelo de dos niveles:
  - **Partner** (YAHPOS): obtiene `X-Client-Id` + `X-Client-Secret`.
  - **Merchant** (cada tienda): se afilia a Edenred y recibe un **MID**.
- El POS envía el `mid` del tenant en cada pago. El tenant no se loguea en el POS.
- Si el MID no está activo: `400 INVALID_MERCHANT`. Se debe bloquear el cobro y alertar al tenant. Se puede pre-validar con `estimate-charge` por $1.

### Pluxee Chile — sin API directa
- No hay API pública. La validación pasa por el adquirente:
  - **Transbank POS Integrado** (SDK .NET/Java/JS) + terminal afiliada.
  - **Redelcom / Mercado Pago** con soporte Pluxee.
  - **App Pluxee en SmartPOS Transbank** (app embebida, no API).
- Cada tenant se afilia a Pluxee con su RUT y activa su terminal.
- El POS orquesta el cobro contra el SDK/terminal; el terminal valida con Pluxee.

## Reglas fiscales (importante)

- El operador (Pluxee/Edenred) es el emisor fiscal de la parte cubierta por el beneficio.
- **No emitir boleta SII por el monto cubierto** por Pluxee/Edenred: evita doble IVA.
- Si el pago es mixto (ej. $30.000 beneficio + $10.000 tarjeta):
  - Boleta SII **solo por el monto no cubierto**.
  - Voucher interno por el total.
- Si el pago es 100% efectivo/tarjeta/transferencia: boleta SII normal.
- Guardar voucher interno con código de transacción del operador para conciliación/auditoría.
- Resolución SII N°12 (2025): desde 2026-03-01 es obligatorio entregar representación impresa o virtual del comprobante en ventas presenciales; el voucher interno debe cumplir la entrega al cliente aunque no sea fiscal.

## Datos a guardar por tenant

| Campo | Edenred | Pluxee |
|---|---|---|
| `edenred_mid` | MID asignado por Edenred | — |
| `edenred_habilitado` | boolean | — |
| `pluxee_rut_comercio` | — | RUT afiliado |
| `pluxee_habilitado` | — | boolean |
| `transbank_mid` | — | MID del terminal (si aplica) |

No se debe pedir usuario/contraseña de Edenred/Pluxee al tenant. Solo su MID/RUT y estado de afiliación.

## Fases sugeridas (futuro)

1. Registrarse como partner de Edenred Chile y obtener credenciales UAT.
2. Implementar cliente EDPS + `estimate-charge` + `payment` + voucher interno.
3. Guardar MID por tienda y UI de habilitación.
4. Integrar Pluxee vía Transbank POS Integrado (requiere terminal por tenant).
5. Pruebas de pago mixto, anulación, reembolso y conciliación.
6. Validar con contador/SII el tratamiento de voucher vs boleta.

## Referencias
- Edenred EDPS (MuleSoft Anypoint Exchange, Use Case: Chile).
- Pluxee Chile: afiliación de comercios y app Pluxee Comercios.
- Transbank POS Integrado SDK.
- Resolución SII N°12/2025.
