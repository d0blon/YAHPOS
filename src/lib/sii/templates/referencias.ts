import type { DteHeader } from '../types';
import { xmlText } from '../xml-text';

/**
 * Bloque `<Referencia>` de un DTE, compartido por todas las plantillas.
 *
 * Los dos esquemas que el SII publica definen `<Referencia>` con formas distintas y una
 * plantilla no puede emitir lo mismo para los dos:
 *
 *  - `EnvioBOLETA_v11.xsd` (boletas 39/41): `NroLinRef`, `CodRef` (texto ≤ 18),
 *    `RazonRef` (≤ 90), `CodVndor`, `CodCaja`. **No existen `TpoDocRef` ni `FolioRef`/
 *    `FchRef`**: la boleta sólo puede glosar la referencia.
 *  - `DTE_v10.xsd` (33/34/52/56/61): `NroLinRef`, `TpoDocRef` (obligatorio, 1..3
 *    caracteres), `IndGlobal`, `FolioRef` (obligatorio, ≤ 18), `RUTOtr`, `FchRef`
 *    (obligatorio, `xs:date`), `CodRef` (enum 1..3) y `RazonRef` (≤ 90).
 *
 * El set de pruebas del SII se declara en la **primera** línea de referencia de cada DTE:
 * tipo de documento de referencia = `SET` y razón = `CASO nnnn-n`; las demás referencias
 * van desde la línea 2 (instructivo del set de pruebas, sección I.6). En la boleta el
 * tipo viaja en `<CodRef>` y en facturas/notas/guías en `<TpoDocRef>`.
 */

export type FormatoReferencia = 'boleta' | 'dte';

/** Código que el instructivo del set de pruebas exige como tipo de documento de referencia. */
export const TIPO_REFERENCIA_SET = 'SET';

/** `maxOccurs` de `<Referencia>` en `EnvioBOLETA_v11.xsd` y `DTE_v10.xsd`. */
export const MAX_REFERENCIAS = 40;
const MAX_RAZON_REF = 90;
const MAX_COD_REF_BOLETA = 18;
const MAX_FOLIO_REF = 18;
const MAX_TPO_DOC_REF = 3;
const CODIGOS_COD_REF = ['1', '2', '3'];
/** Formato del instructivo: "CASO xxxxx-x" (el ejemplo oficial del instructivo es 1062-1). */
const RAZON_DEL_SET = /^CASO\s+\d{1,8}(?:-\d{1,3})?$/i;

export interface OpcionesReferencias {
  formato: FormatoReferencia;
  /** Razón con la que se emite una referencia que no trae `RazonRef`. */
  razonPorDefecto?: string;
  /** Código con el que se emite una referencia que no trae `CodRef`. Sólo formato `dte`. */
  codigoPorDefecto?: 1 | 2 | 3;
}

interface MarcadorSet {
  /** Tipo de documento de referencia: siempre `SET`. */
  codigo: string;
  /** Razón de la referencia: `CASO nnnn-n`. */
  razon: string;
}

function esFecha(valor: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor);
}

function bloque(nroLinRef: number, campos: Array<[string, string]>): string {
  const nodos = campos.map(([nombre, valor]) => `            <${nombre}>${valor}</${nombre}>`).join('\n');
  return `        <Referencia>
            <NroLinRef>${nroLinRef}</NroLinRef>
${nodos}
        </Referencia>`;
}

/**
 * Marcador del set declarado en la cabecera (`CodRef` + `RazonRef`), o `null` si el DTE
 * no es parte del set de pruebas. Falla cerrado: un marcador a medias o con un tipo que
 * no sea `SET` no se emite, porque el SII rechazaría el documento sin decir por qué.
 */
function marcadorDelSet(cabecera: DteHeader): MarcadorSet | null {
  const codigo = (cabecera.CodRef ?? '').trim();
  const razon = (cabecera.RazonRef ?? '').trim();
  if (!codigo && !razon) return null;

  if (!codigo || !razon) {
    throw new Error(
      'Marcador del set incompleto: CodRef="SET" y RazonRef="CASO nnnn-n" van juntos (instructivo del set de pruebas)',
    );
  }
  if (codigo.toUpperCase() !== TIPO_REFERENCIA_SET) {
    throw new Error(
      `Marcador del set inválido: CodRef="${codigo}" y el tipo de referencia del set es "${TIPO_REFERENCIA_SET}"`,
    );
  }
  if (!RAZON_DEL_SET.test(razon)) {
    throw new Error(
      `Marcador del set inválido: RazonRef="${razon}" no cumple el formato "CASO xxxxx-x" del instructivo`,
    );
  }
  if (razon.length > MAX_RAZON_REF) {
    throw new Error(`Marcador del set inválido: RazonRef excede ${MAX_RAZON_REF} caracteres (${razon.length})`);
  }
  return { codigo, razon };
}

/** Bloque del marcador para boletas: el tipo de referencia viaja en `<CodRef>`. */
function bloqueMarcadorBoleta(marcador: MarcadorSet, nroLinRef: number): string {
  return bloque(nroLinRef, [
    ['CodRef', xmlText(marcador.codigo, MAX_COD_REF_BOLETA)],
    ['RazonRef', xmlText(marcador.razon, MAX_RAZON_REF)],
  ]);
}

/**
 * Bloque del marcador para `DTE_v10.xsd`. El esquema exige `FolioRef` y `FchRef` en toda
 * referencia aunque no haya un documento referenciado: se usan el folio y la fecha del
 * propio DTE, que es el único par con sentido para el caso del set.
 */
function bloqueMarcadorDte(marcador: MarcadorSet, cabecera: DteHeader, nroLinRef: number): string {
  const folio = cabecera.Folio;
  if (!Number.isInteger(folio) || folio < 1) {
    throw new Error(`Marcador del set sin folio: el folio ${folio} no sirve como <FolioRef> (se asigna antes de plantillar)`);
  }
  if (!esFecha(cabecera.FchEmis)) {
    throw new Error(`Marcador del set sin fecha: FchEmis="${cabecera.FchEmis}" no es una fecha AAAA-MM-DD`);
  }
  return bloque(nroLinRef, [
    ['TpoDocRef', xmlText(marcador.codigo, MAX_TPO_DOC_REF)],
    ['FolioRef', String(folio)],
    ['FchRef', cabecera.FchEmis],
    ['RazonRef', xmlText(marcador.razon, MAX_RAZON_REF)],
  ]);
}

function bloqueReferenciaBoleta(
  ref: NonNullable<DteHeader['Referencias']>[number],
  index: number,
  nroLinRef: number,
  razonPorDefecto: string | undefined,
): string {
  const ruta = `Referencia[${index + 1}]`;
  const razon = (ref.RazonRef ?? razonPorDefecto ?? '').trim();
  if (!razon) {
    throw new Error(`${ruta}: la boleta necesita <RazonRef> (EnvioBOLETA_v11.xsd no tiene otro campo para glosar la referencia)`);
  }

  const campos: Array<[string, string]> = [];
  if (ref.CodRef !== undefined && ref.CodRef !== null && String(ref.CodRef).trim() !== '') {
    const codigo = String(ref.CodRef).trim();
    if (codigo.length > MAX_COD_REF_BOLETA) {
      throw new Error(`${ruta}: <CodRef>="${codigo}" excede ${MAX_COD_REF_BOLETA} caracteres (EnvioBOLETA_v11.xsd)`);
    }
    campos.push(['CodRef', xmlText(codigo, MAX_COD_REF_BOLETA)]);
  }
  campos.push(['RazonRef', xmlText(razon, MAX_RAZON_REF)]);
  return bloque(nroLinRef, campos);
}

function bloqueReferenciaDte(
  ref: NonNullable<DteHeader['Referencias']>[number],
  index: number,
  nroLinRef: number,
  opciones: OpcionesReferencias,
): string {
  const ruta = `Referencia[${index + 1}]`;
  const tipo = String(ref.TpoDocRef ?? '').trim();
  if (!tipo) {
    throw new Error(`${ruta}: falta <TpoDocRef>, obligatorio en DTE_v10.xsd`);
  }
  if (tipo.length > MAX_TPO_DOC_REF) {
    throw new Error(`${ruta}: <TpoDocRef>="${tipo}" excede ${MAX_TPO_DOC_REF} caracteres (DTE_v10.xsd)`);
  }

  const folio = String(ref.FolioRef ?? '').trim();
  if (!folio) {
    throw new Error(`${ruta}: falta <FolioRef>, obligatorio en DTE_v10.xsd`);
  }
  if (folio.length > MAX_FOLIO_REF) {
    throw new Error(`${ruta}: <FolioRef>="${folio}" excede ${MAX_FOLIO_REF} caracteres (DTE_v10.xsd)`);
  }

  const fecha = String(ref.FchRef ?? '').trim();
  if (!esFecha(fecha)) {
    throw new Error(`${ruta}: <FchRef>="${fecha}" no es una fecha AAAA-MM-DD (xs:date de DTE_v10.xsd)`);
  }

  const razon = (ref.RazonRef ?? opciones.razonPorDefecto ?? '').trim();
  if (!razon) {
    throw new Error(`${ruta}: falta <RazonRef>`);
  }

  const campos: Array<[string, string]> = [
    ['TpoDocRef', xmlText(tipo, MAX_TPO_DOC_REF)],
    ['FolioRef', xmlText(folio, MAX_FOLIO_REF)],
    ['FchRef', fecha],
  ];

  const codigoCrudo = ref.CodRef ?? opciones.codigoPorDefecto;
  if (codigoCrudo !== undefined && codigoCrudo !== null && String(codigoCrudo).trim() !== '') {
    const codigo = String(codigoCrudo).trim();
    if (!CODIGOS_COD_REF.includes(codigo)) {
      throw new Error(`${ruta}: <CodRef>="${codigo}" fuera del enum 1..3 que admite DTE_v10.xsd`);
    }
    campos.push(['CodRef', codigo]);
  }

  campos.push(['RazonRef', xmlText(razon, MAX_RAZON_REF)]);
  return bloque(nroLinRef, campos);
}

/**
 * Devuelve los bloques `<Referencia>` del documento, ya numerados desde 1: primero el
 * marcador del set (si la cabecera lo declara) y después las referencias a otros
 * documentos, en el orden recibido.
 */
export function generarReferencias(cabecera: DteHeader, opciones: OpcionesReferencias): string[] {
  const referencias = cabecera.Referencias ?? [];
  const marcador = marcadorDelSet(cabecera);
  const total = referencias.length + (marcador ? 1 : 0);
  if (total > MAX_REFERENCIAS) {
    throw new Error(`El DTE declara ${total} <Referencia> y los esquemas del SII admiten hasta ${MAX_REFERENCIAS}`);
  }

  const bloques: string[] = [];
  if (marcador) {
    bloques.push(
      opciones.formato === 'boleta'
        ? bloqueMarcadorBoleta(marcador, 1)
        : bloqueMarcadorDte(marcador, cabecera, 1),
    );
  }

  referencias.forEach((ref, index) => {
    const nroLinRef = bloques.length + 1;
    bloques.push(
      opciones.formato === 'boleta'
        ? bloqueReferenciaBoleta(ref, index, nroLinRef, opciones.razonPorDefecto)
        : bloqueReferenciaDte(ref, index, nroLinRef, opciones),
    );
  });

  return bloques;
}

/** Los bloques listos para interpolar después de los `<Detalle>` (o cadena vacía). */
export function referenciasParaPlantilla(cabecera: DteHeader, opciones: OpcionesReferencias): string {
  const bloques = generarReferencias(cabecera, opciones);
  return bloques.length > 0 ? bloques.join('\n') : '';
}
