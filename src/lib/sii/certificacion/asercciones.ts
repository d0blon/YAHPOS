/**
 * Aserciones de la suite: validan con los validadores estructurales y, si algo falla,
 * dejan el XML y el payload en `test-results/certificacion/` antes de romper el caso.
 */
import { fallarCaso } from './diagnostico';
import {
  validarDte,
  validarEnvio,
  validarRcof,
  type OpcionesDte,
  type OpcionesEnvio,
  type OpcionesRcof,
} from './validacion-estructura';

function exigirSinProblemas(caso: string, que: string, problemas: string[], xml: string, payload?: unknown): void {
  if (problemas.length === 0) return;
  fallarCaso(caso, `${que}: ${problemas.length} incumplimiento(s) de esquema`, {
    xml,
    payload,
    detalle: problemas.map((problema) => `  - ${problema}`).join('\n'),
  });
}

export function exigirDteValido(caso: string, xml: string, opciones: OpcionesDte = {}, payload?: unknown): void {
  exigirSinProblemas(caso, 'DTE fuera de esquema', validarDte(xml, opciones), xml, payload);
}

export function exigirEnvioValido(
  caso: string,
  xml: string,
  opciones: OpcionesEnvio = {},
  payload?: unknown,
): void {
  exigirSinProblemas(caso, 'Sobre de envío fuera de esquema', validarEnvio(xml, opciones), xml, payload);
}

export function exigirRcofValido(caso: string, xml: string, opciones: OpcionesRcof = {}): void {
  exigirSinProblemas(caso, 'RCOF fuera de esquema', validarRcof(xml, opciones), xml);
}
