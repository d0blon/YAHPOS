import { SiiEngine } from '../engine';
import type { DtePayload } from '../types';

type MotorConCalculo = { calculateTaxes(payload: DtePayload): void };

/**
 * Corre el cálculo de impuestos del motor sobre el payload y lo devuelve mutado.
 *
 * `calculateTaxes` es privado a propósito: es la regla que se certifica, no una API
 * pública. Las suites de catálogo y de plantillas necesitan exactamente el mismo
 * cálculo para no reimplementar en el test la aritmética que están probando.
 */
export function calcularImpuestos(payload: DtePayload): DtePayload {
  const motor = new SiiEngine() as unknown as MotorConCalculo;
  motor.calculateTaxes(payload);
  return payload;
}
