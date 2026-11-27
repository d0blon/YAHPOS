/**
 * Diagnóstico de la suite de certificación.
 *
 * Cada caso que falla deja el XML/payload implicado en `test-results/certificacion/`
 * y el mensaje de error apunta a ese archivo. Así el reporte final no dice sólo
 * "falló el caso X": dice qué documento se emitió y qué nodo no cumple.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const DIR_RESULTADOS = resolve(process.cwd(), 'test-results', 'certificacion');
export const DIR_ARTEFACTOS = join(DIR_RESULTADOS, 'artefactos');

function nombreSeguro(nombre: string): string {
  return nombre.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
}

/** Escribe un artefacto de diagnóstico y devuelve su ruta absoluta. */
export function volcarArtefacto(nombre: string, contenido: string, extension = 'xml'): string {
  mkdirSync(DIR_ARTEFACTOS, { recursive: true });
  const ruta = join(DIR_ARTEFACTOS, `${nombreSeguro(nombre)}.${extension}`);
  writeFileSync(ruta, contenido, 'utf8');
  return ruta;
}

/** Recorte legible de un XML para incrustar en un mensaje de error. */
export function recorteXml(xml: string, maximo = 1200): string {
  const limpio = xml.replace(/\r/g, '');
  return limpio.length <= maximo ? limpio : `${limpio.slice(0, maximo)}\n… (${limpio.length - maximo} caracteres más)`;
}

export interface ContextoFallo {
  /** XML del documento que se está validando. */
  xml?: string;
  /** Payload de entrada que produjo el XML. */
  payload?: unknown;
  /** Detalle adicional (problemas detectados, respuesta del SII, etc.). */
  detalle?: string;
}

/**
 * Falla el caso dejando rastro: escribe el XML y el payload en artefactos y lanza un
 * error cuyo mensaje contiene la ruta y un recorte del documento.
 */
export function fallarCaso(caso: string, mensaje: string, contexto: ContextoFallo = {}): never {
  const rutas: string[] = [];
  if (contexto.xml) rutas.push(volcarArtefacto(caso, contexto.xml));
  if (contexto.payload !== undefined) {
    rutas.push(volcarArtefacto(`${caso}-payload`, JSON.stringify(contexto.payload, null, 2), 'json'));
  }
  const pistas = rutas.length > 0 ? `\nArtefactos: ${rutas.join(' | ')}` : '';
  const detalle = contexto.detalle ? `\n${contexto.detalle}` : '';
  const xml = contexto.xml ? `\nXML implicado:\n${recorteXml(contexto.xml)}` : '';
  throw new Error(`[${caso}] ${mensaje}${detalle}${pistas}${xml}`);
}
