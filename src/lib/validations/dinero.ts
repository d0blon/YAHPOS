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
 * Todo campo de dinero persistido o emitido se valida con estos esquemas.
 */

/** Tope de `MontoType` del SII (12 dígitos enteros). */
export const MONTO_CLP_MAXIMO = 9_999_999_999

/** Máximo de decimales que acepta `Dec6Type` (QtyItem/PrcItem). */
export const DECIMALES_MAXIMOS_DTE = 6

const MENSAJE_ENTERO = 'El monto debe ser un entero en pesos (sin centavos)'
const MENSAJE_NO_NEGATIVO = 'El monto no puede ser negativo'
const MENSAJE_POSITIVO = 'El monto debe ser mayor que cero'
const MENSAJE_TOPE = `El monto no puede superar ${MONTO_CLP_MAXIMO}`

/** Monto en pesos: entero, no negativo y dentro de `MontoType`. */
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
