import { z } from 'zod'

/**
 * Montos en pesos chilenos (CLP).
 *
 * El peso no tiene subunidad: el SII exige base imponible, IVA y total en cifras
 * enteras (JA 3257/2009) y en el DTE `MontoItem` es `MontoType` (entero no
 * negativo). Aceptar centavos en un borde de entrada termina en un `MontoItem`
 * fraccionario —que el esquema del SII rechaza— o en un total declarado distinto
 * del cobrado, porque redondear por línea no suma igual que redondear el total.
 *
 * Todo campo de dinero persistido o emitido se valida con estos esquemas, y cada
 * dominio usa el techo de su columna: `MONTO_CLP_MAXIMO` para DTE, catálogo,
 * órdenes y pagos; `MONTO_CAJA_MAXIMO` para caja (ADR-011).
 */

/**
 * Techo de producto de un monto CLP en este repo: 10 dígitos (~10 mil millones de
 * pesos), cuatro órdenes de magnitud bajo el límite exacto de JS/JSON
 * (`2^53−1 = 9_007_199_254_740_991`).
 *
 * No es un límite del SII: `MontoType` es `nonNegativeInteger` con
 * `totalDigits 18` (`fixtures/dte/schemas/SiiTypes_v10.xsd:563-569`). Se mantiene
 * porque es el tope correcto para DTE, catálogo, órdenes y pagos; la caja no lo
 * usa porque sus columnas son `int32` (ver `MONTO_CAJA_MAXIMO`).
 */
export const MONTO_CLP_MAXIMO = 9_999_999_999

/**
 * Capacidad de un `int32`: techo real de las 7 columnas de montos de
 * `cash_sessions` (`integer`). Un monto mayor pasa zod y la DB responde `22003`
 * (numeric_value_out_of_range), que la ruta devuelve como 500.
 *
 * `cash_movements.amount` comparte este techo porque `total_incomes`/
 * `total_expenses` (int32) lo agregan: el techo del dominio de caja es uno solo.
 * Es permanente mientras la columna sea `int32`: si algún día un turno mueve más,
 * se ensancha la columna, no se sube el validador (ADR-011).
 */
export const MONTO_CAJA_MAXIMO = 2_147_483_647

/** Máximo de decimales que acepta `Dec6Type` (QtyItem/PrcItem). */
export const DECIMALES_MAXIMOS_DTE = 6

const MENSAJE_ENTERO = 'El monto debe ser un entero en pesos (sin centavos)'
const MENSAJE_NO_NEGATIVO = 'El monto no puede ser negativo'
const MENSAJE_POSITIVO = 'El monto debe ser mayor que cero'
const MENSAJE_TOPE = `El monto no puede superar ${MONTO_CLP_MAXIMO}`
const MENSAJE_TOPE_CAJA = `El monto de caja no puede superar ${MONTO_CAJA_MAXIMO} (capacidad de un int32)`

/** Monto en pesos: entero, no negativo y dentro del techo de producto. */
export const pesos = z
  .number()
  .int(MENSAJE_ENTERO)
  .min(0, MENSAJE_NO_NEGATIVO)
  .max(MONTO_CLP_MAXIMO, MENSAJE_TOPE)

/** Monto en pesos estrictamente positivo (precios y pagos). */
export const pesosPositivos = pesos.min(1, MENSAJE_POSITIVO)

/**
 * Igual que `pesos`, para bordes que coercionan strings (JSON con números como
 * texto, query params). El `coerce` convierte `null` en 0, así que un campo
 * opcional debe declararse `.nullable().optional()` si el cliente puede mandarlo nulo.
 */
export const pesosCoercible = z.coerce
  .number()
  .int(MENSAJE_ENTERO)
  .min(0, MENSAJE_NO_NEGATIVO)
  .max(MONTO_CLP_MAXIMO, MENSAJE_TOPE)

/** `pesosCoercible` estrictamente positivo. */
export const pesosPositivosCoercible = pesosCoercible.min(1, MENSAJE_POSITIVO)

/**
 * Monto de caja en pesos: entero, no negativo y dentro de la capacidad de un
 * `int32` (la columna). Un monto de caja no es un `MontoType`: no lleva el techo
 * de 9.999.999.999 (ADR-011).
 */
export const pesosCaja = z
  .number()
  .int(MENSAJE_ENTERO)
  .min(0, MENSAJE_NO_NEGATIVO)
  .max(MONTO_CAJA_MAXIMO, MENSAJE_TOPE_CAJA)

/** Igual que `pesosCaja`, para bordes que coercionan strings (`coerce` convierte `null` en 0). */
export const pesosCajaCoercible = z.coerce
  .number()
  .int(MENSAJE_ENTERO)
  .min(0, MENSAJE_NO_NEGATIVO)
  .max(MONTO_CAJA_MAXIMO, MENSAJE_TOPE_CAJA)

/** `true` si `valor` tiene a lo sumo `decimales` decimales (para `Dec6Type`). */
export function tieneMaximoDecimales(valor: number, decimales: number): boolean {
  if (!Number.isFinite(valor)) return false
  return Number(valor.toFixed(decimales)) === valor
}

/** `QtyItem` del DTE: mayor que cero, con a lo sumo 6 decimales. */
export const cantidadDte = z
  .number()
  .positive('La cantidad debe ser mayor que cero')
  .max(MONTO_CLP_MAXIMO, MENSAJE_TOPE)
  .refine(
    (valor) => tieneMaximoDecimales(valor, DECIMALES_MAXIMOS_DTE),
    `La cantidad admite como máximo ${DECIMALES_MAXIMOS_DTE} decimales (QtyItem)`
  )

/**
 * `PrcItem` del DTE: puede ser fraccionario (precio por kilo/litro) pero con a lo
 * sumo 6 decimales; `MontoItem` sí tiene que ser entero.
 */
export const precioUnitarioDte = z
  .number()
  .min(0, MENSAJE_NO_NEGATIVO)
  .max(MONTO_CLP_MAXIMO, MENSAJE_TOPE)
  .refine(
    (valor) => tieneMaximoDecimales(valor, DECIMALES_MAXIMOS_DTE),
    `El precio unitario admite como máximo ${DECIMALES_MAXIMOS_DTE} decimales (PrcItem)`
  )
