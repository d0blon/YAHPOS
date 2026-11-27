/**
 * Validador estructural de los XML que genera el motor.
 *
 * Reproduce las reglas de los esquemas del SII que el motor tiene que cumplir y que un
 * XSD rechazaría: namespace y versión, `ID` del `Documento`, orden de la secuencia
 * (`Encabezado`, `Detalle+`, `TED`, `TmstFirma`), campos obligatorios por tipo de DTE,
 * aritmética de `Totales`, coherencia `<DD>` del timbre y forma de la firma XMLDSig.
 *
 * No reemplaza al XSD oficial (eso exige los .xsd del SII y un validador libxml): es la
 * red que corre en CI sin red y sin dependencias nuevas, y apunta al nodo concreto que
 * rompe el esquema.
 */
import { DOMParser } from '@xmldom/xmldom';

export const NS_SII = 'http://www.sii.cl/SiiDte';
export const NS_DS = 'http://www.w3.org/2000/09/xmldsig#';

const TIPOS_DTE_VALIDOS = [33, 34, 39, 41, 52, 56, 61];
/** Tipos que exigen `<Acteco>` en `<Emisor>` (DTE_v10.xsd). */
const TIPOS_CON_ACTECO = [33, 34, 52, 56, 61];
const TIPOS_BOLETA = [39, 41];
/** Documentos exentos: sin MntNeto, sin TasaIVA y sin IVA. */
const TIPOS_EXENTOS = [34, 41];

/**
 * Hijos de `<Referencia>` en el orden que fija cada esquema. No son intercambiables:
 * `EnvioBOLETA_v11.xsd` no define `TpoDocRef` ni `FolioRef`/`FchRef`, y `DTE_v10.xsd` los
 * exige.
 */
const CAMPOS_REFERENCIA_DTE = ['NroLinRef', 'TpoDocRef', 'IndGlobal', 'FolioRef', 'RUTOtr', 'FchRef', 'CodRef', 'RazonRef'];
const CAMPOS_REFERENCIA_BOLETA = ['NroLinRef', 'CodRef', 'RazonRef', 'CodVndor', 'CodCaja'];
/** `maxOccurs` de `<Referencia>` en ambos esquemas. */
const MAX_REFERENCIAS = 40;
/** Tipo de documento de referencia del set de pruebas y forma de su razón. */
const TIPO_REFERENCIA_SET = 'SET';
const RAZON_DEL_SET = /^CASO\s+\d{1,8}(?:-\d{1,3})?$/i;

// --- utilidades DOM -------------------------------------------------------

function elementos(nodo: Node): Element[] {
  const salida: Element[] = [];
  for (let i = 0; i < nodo.childNodes.length; i++) {
    const hijo = nodo.childNodes.item(i);
    if (hijo && hijo.nodeType === 1) salida.push(hijo as Element);
  }
  return salida;
}

function hijos(padre: Node | null, nombre: string): Element[] {
  if (!padre) return [];
  return elementos(padre).filter((el) => el.localName === nombre);
}

function primero(padre: Node | null, nombre: string): Element | null {
  return hijos(padre, nombre)[0] ?? null;
}

function texto(el: Element | null): string {
  return (el?.textContent ?? '').trim();
}

function entero(el: Element | null): number | null {
  const valor = texto(el);
  return /^\d+$/.test(valor) ? Number(valor) : null;
}

function esFecha(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

function esTimestamp(valor: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(valor);
}

function esRut(valor: string): boolean {
  return /^\d{1,8}-[0-9K]$/.test(valor);
}

/** Verifica que los hijos de un nodo sigan exactamente el orden permitido. */
function ordenDeSecuencia(nodo: Element, permitidos: string[], ruta: string): string[] {
  const problemas: string[] = [];
  let ultimo = -1;
  for (const hijo of elementos(nodo)) {
    const posicion = permitidos.indexOf(hijo.localName);
    if (posicion === -1) {
      problemas.push(`${ruta}: elemento <${hijo.localName}> no pertenece a la secuencia del XSD (${permitidos.join(', ')})`);
      continue;
    }
    if (posicion < ultimo) {
      problemas.push(`${ruta}: <${hijo.localName}> aparece después de un elemento que lo precede en el XSD (orden roto)`);
    }
    ultimo = Math.max(ultimo, posicion);
  }
  return problemas;
}

function parsearXml(xml: string): { doc: Document | null; problemas: string[] } {
  const problemas: string[] = [];
  if (!xml || !xml.trim()) return { doc: null, problemas: ['XML vacío'] };
  if (!xml.trimStart().startsWith('<?xml')) {
    problemas.push('falta la declaración <?xml version="1.0" encoding="ISO-8859-1"?>');
  } else if (!/encoding="ISO-8859-1"/.test(xml)) {
    problemas.push('la declaración XML no declara encoding="ISO-8859-1" (el SII lee el archivo con el charset declarado)');
  }
  const doc = new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document;
  const errores = doc.getElementsByTagName('parsererror');
  if (errores.length > 0) {
    return { doc: null, problemas: [...problemas, `XML mal formado: ${texto(errores.item(0) as Element).slice(0, 300)}`] };
  }
  return { doc, problemas };
}

// --- DTE ------------------------------------------------------------------

/**
 * Reglas de contenido de `<Referencia>`, que es donde el DTE declara el set de pruebas.
 *
 * Cada esquema del SII la define distinto, así que el validador elige por tipo:
 *  - `NroLinRef` secuencial 1..n en ambos (el SII lo exige y el XSD sólo lo acota).
 *  - `DTE_v10.xsd` (33/34/52/56/61): `TpoDocRef` obligatorio de 1..3 caracteres, `FolioRef`
 *    obligatorio (≤18), `FchRef` obligatorio con forma `xs:date`, `CodRef` en el enum 1..3.
 *  - `EnvioBOLETA_v11.xsd` (39/41): `CodRef` texto ≤18 y `RazonRef` ≤90; un `TpoDocRef` en
 *    una boleta no pertenece a la secuencia del esquema.
 *  - El marcador del set (tipo `SET` + razón `CASO nnnn-n`, instructivo I.6) va siempre en
 *    la primera línea de referencia.
 */
function validarReferencias(documento: Element, tipo: number | null): string[] {
  const problemas: string[] = [];
  const referencias = hijos(documento, 'Referencia');
  if (referencias.length > MAX_REFERENCIAS) {
    problemas.push(`Documento con ${referencias.length} <Referencia>: los esquemas admiten hasta ${MAX_REFERENCIAS}`);
  }

  const esBoleta = tipo !== null && TIPOS_BOLETA.includes(tipo);
  const permitidos = esBoleta ? CAMPOS_REFERENCIA_BOLETA : CAMPOS_REFERENCIA_DTE;
  const maxNroLinRef = esBoleta ? 40 : 99;

  referencias.forEach((referencia, index) => {
    const ruta = `Referencia[${index + 1}]`;
    problemas.push(...ordenDeSecuencia(referencia, permitidos, ruta));

    const nroLinRef = entero(primero(referencia, 'NroLinRef'));
    if (nroLinRef === null) {
      problemas.push(`${ruta}: falta <NroLinRef> o no es un entero positivo`);
    } else if (nroLinRef !== index + 1) {
      problemas.push(`${ruta}: <NroLinRef> = ${nroLinRef}: la secuencia debe ser 1..n (se esperaba ${index + 1})`);
    } else if (nroLinRef > maxNroLinRef) {
      problemas.push(`${ruta}: <NroLinRef> = ${nroLinRef} excede el máximo ${maxNroLinRef} del esquema`);
    }

    const razon = texto(primero(referencia, 'RazonRef'));
    if (razon.length > 90) problemas.push(`${ruta}: <RazonRef> excede 90 caracteres (${razon.length})`);
    const codRef = texto(primero(referencia, 'CodRef'));

    if (esBoleta) {
      if (codRef.length > 18) problemas.push(`${ruta}: <CodRef>="${codRef}" excede 18 caracteres (EnvioBOLETA_v11.xsd)`);
    } else {
      const tpoDocRef = texto(primero(referencia, 'TpoDocRef'));
      if (!tpoDocRef) problemas.push(`${ruta}: falta <TpoDocRef> (obligatorio en DTE_v10.xsd)`);
      else if (tpoDocRef.length > 3) problemas.push(`${ruta}: <TpoDocRef>="${tpoDocRef}" excede 3 caracteres (DTE_v10.xsd)`);

      const folioRef = texto(primero(referencia, 'FolioRef'));
      if (!folioRef) problemas.push(`${ruta}: falta <FolioRef> (obligatorio en DTE_v10.xsd)`);
      else if (folioRef.length > 18) problemas.push(`${ruta}: <FolioRef>="${folioRef}" excede 18 caracteres (DTE_v10.xsd)`);

      const fchRef = texto(primero(referencia, 'FchRef'));
      if (!fchRef) problemas.push(`${ruta}: falta <FchRef> (obligatorio en DTE_v10.xsd)`);
      else if (!esFecha(fchRef)) problemas.push(`${ruta}: <FchRef> inválida ("${fchRef}"): DTE_v10.xsd la tipa como xs:date`);

      if (codRef && !['1', '2', '3'].includes(codRef)) {
        problemas.push(`${ruta}: <CodRef>="${codRef}" fuera del enum 1..3 de DTE_v10.xsd`);
      }
    }

    const tipoDeReferencia = esBoleta ? codRef : texto(primero(referencia, 'TpoDocRef'));
    if (tipoDeReferencia.toUpperCase() === TIPO_REFERENCIA_SET) {
      if (index !== 0) {
        problemas.push(`${ruta}: el marcador del set (tipo "${TIPO_REFERENCIA_SET}") debe ir en la primera línea de referencia`);
      }
      if (!RAZON_DEL_SET.test(razon)) {
        problemas.push(`${ruta}: el marcador del set exige <RazonRef> "CASO nnnn-n" (valor: "${razon}")`);
      }
    }
  });

  return problemas;
}

export interface OpcionesDte {
  /** true si el XML debe traer `<Signature>` (documento firmado). */
  firmado?: boolean;
  tipoEsperado?: number;
  folioEsperado?: number;
  montoTotalEsperado?: number;
}

/** Valida un `<DTE>` completo. Devuelve [] cuando cumple las reglas del esquema. */
export function validarDte(xml: string, opciones: OpcionesDte = {}): string[] {
  const { doc, problemas } = parsearXml(xml);
  if (!doc) return problemas;

  const raiz = doc.documentElement;
  if (raiz.localName !== 'DTE') return [...problemas, `raíz <${raiz.localName}>: se espera <DTE>`];
  if (raiz.namespaceURI !== NS_SII) problemas.push(`namespace de <DTE> = ${raiz.namespaceURI ?? '(sin namespace)'}: se espera ${NS_SII}`);
  if (raiz.getAttribute('version') !== '1.0') problemas.push('<DTE version> debe ser "1.0"');

  problemas.push(...ordenDeSecuencia(raiz, ['Documento', 'Signature'], 'DTE'));

  const documentos = hijos(raiz, 'Documento');
  if (documentos.length !== 1) problemas.push(`<DTE> tiene ${documentos.length} <Documento>: se espera 1`);
  const documento = documentos[0];
  if (!documento) return problemas;

  // ID y secuencia interna del Documento: <Referencia> va después de los <Detalle>.
  problemas.push(...ordenDeSecuencia(documento, ['Encabezado', 'Detalle', 'Referencia', 'TED', 'TmstFirma'], 'Documento'));

  const encabezado = primero(documento, 'Encabezado');
  const idDoc = primero(encabezado, 'IdDoc');
  if (!idDoc) return [...problemas, 'Documento sin <IdDoc>'];

  const tipo = entero(primero(idDoc, 'TipoDTE'));
  const folio = entero(primero(idDoc, 'Folio'));
  const esperadoId = `F${folio ?? '?'}T${tipo ?? '?'}`;
  if (documento.getAttribute('ID') !== esperadoId) {
    problemas.push(`Documento ID="${documento.getAttribute('ID')}": se espera "${esperadoId}" (F<folio>T<tipo>)`);
  }
  if (tipo === null || !TIPOS_DTE_VALIDOS.includes(tipo)) problemas.push(`<TipoDTE> inválido: ${texto(primero(idDoc, 'TipoDTE'))}`);
  if (opciones.tipoEsperado !== undefined && tipo !== opciones.tipoEsperado) {
    problemas.push(`<TipoDTE> = ${tipo}: se esperaba ${opciones.tipoEsperado}`);
  }
  if (folio === null || folio < 1) problemas.push(`<Folio> inválido: ${texto(primero(idDoc, 'Folio'))}`);
  if (opciones.folioEsperado !== undefined && folio !== opciones.folioEsperado) {
    problemas.push(`<Folio> = ${folio}: se esperaba ${opciones.folioEsperado}`);
  }
  const fchEmis = texto(primero(idDoc, 'FchEmis'));
  if (!esFecha(fchEmis)) problemas.push(`<FchEmis> inválida: "${fchEmis}"`);

  problemas.push(...ordenDeSecuencia(idDoc, ['TipoDTE', 'Folio', 'FchEmis', 'FchVenc', 'IndServicio', 'TipoDespacho', 'IndTraslado'], 'IdDoc'));

  const esBoleta = tipo !== null && TIPOS_BOLETA.includes(tipo);
  if (esBoleta && !primero(idDoc, 'IndServicio')) problemas.push('IdDoc: <IndServicio> es obligatorio en boletas (39/41)');
  if (tipo === 52 && (!primero(idDoc, 'TipoDespacho') || !primero(idDoc, 'IndTraslado'))) {
    problemas.push('IdDoc: la guía de despacho (52) exige <TipoDespacho> e <IndTraslado>');
  }
  if (primero(idDoc, 'FchVenc') && !esFecha(texto(primero(idDoc, 'FchVenc')))) {
    problemas.push(`<FchVenc> inválida: "${texto(primero(idDoc, 'FchVenc'))}"`);
  }

  // Emisor / Receptor.
  problemas.push(...ordenDeSecuencia(encabezado as Element, ['IdDoc', 'Emisor', 'Receptor', 'Totales'], 'Encabezado'));
  const emisor = primero(encabezado, 'Emisor');
  if (!emisor) {
    problemas.push('Encabezado sin <Emisor>');
  } else {
    const rutEmisor = texto(primero(emisor, 'RUTEmisor'));
    if (!esRut(rutEmisor)) problemas.push(`<RUTEmisor> inválido: "${rutEmisor}"`);
    const nombre = esBoleta
      ? {
          nombre: 'RznSocEmisor',
          giro: 'GiroEmisor',
          campos: ['RUTEmisor', 'RznSocEmisor', 'GiroEmisor', 'DirOrigen', 'CmnaOrigen', 'CiudadOrigen'],
        }
      : {
          nombre: 'RznSoc',
          giro: 'GiroEmis',
          campos: ['RUTEmisor', 'RznSoc', 'GiroEmis', 'Acteco', 'Telefono', 'DirOrigen', 'CmnaOrigen', 'CiudadOrigen'],
        };
    if (!texto(primero(emisor, nombre.nombre))) problemas.push(`Emisor: falta <${nombre.nombre}>`);
    if (!texto(primero(emisor, nombre.giro))) problemas.push(`Emisor: falta <${nombre.giro}>`);
    if (!primero(emisor, 'DirOrigen')) problemas.push('Emisor: falta <DirOrigen>');
    if (!primero(emisor, 'CmnaOrigen')) problemas.push('Emisor: falta <CmnaOrigen>');
    if (tipo !== null && TIPOS_CON_ACTECO.includes(tipo) && !primero(emisor, 'Acteco')) {
      problemas.push(`Emisor: <Acteco> es obligatorio para el tipo ${tipo}`);
    }
    problemas.push(...ordenDeSecuencia(emisor, nombre.campos, 'Emisor'));
  }

  const receptor = primero(encabezado, 'Receptor');
  if (!receptor) problemas.push('Encabezado sin <Receptor>');
  else if (!esRut(texto(primero(receptor, 'RUTRecep')))) problemas.push(`<RUTRecep> inválido: "${texto(primero(receptor, 'RUTRecep'))}"`);

  // Totales.
  const totales = primero(encabezado, 'Totales');
  if (!totales) {
    problemas.push('Encabezado sin <Totales>');
  } else {
    problemas.push(...ordenDeSecuencia(totales, ['MntNeto', 'MntExe', 'TasaIVA', 'IVA', 'MntTotal'], 'Totales'));
    const mntNeto = entero(primero(totales, 'MntNeto'));
    const mntExe = entero(primero(totales, 'MntExe')) ?? 0;
    const iva = entero(primero(totales, 'IVA'));
    const mntTotal = entero(primero(totales, 'MntTotal'));
    if (mntTotal === null) {
      problemas.push('Totales: falta <MntTotal> o no es entero');
    } else {
      if (opciones.montoTotalEsperado !== undefined && mntTotal !== opciones.montoTotalEsperado) {
        problemas.push(`<MntTotal> = ${mntTotal}: se esperaba ${opciones.montoTotalEsperado}`);
      }
      const suma = (mntNeto ?? 0) + (iva ?? 0) + mntExe;
      if (iva === null && mntNeto !== null && mntNeto > 0) {
        problemas.push('Totales: hay <MntNeto> sin <IVA> en un documento afecto');
      }
      if (iva !== null && suma !== mntTotal) {
        problemas.push(`Totales no cuadran: MntNeto ${mntNeto ?? 0} + IVA ${iva} + MntExe ${mntExe} = ${suma}, MntTotal ${mntTotal}`);
      }
      if (mntNeto !== null && iva !== null && Math.abs(iva - Math.round(mntNeto * 0.19)) > 1) {
        problemas.push(`IVA ${iva} no corresponde al 19% del neto ${mntNeto} (esperado ~${Math.round(mntNeto * 0.19)}, tolerancia 1 peso)`);
      }
      const tasaIva = entero(primero(totales, 'TasaIVA'));
      if (tasaIva !== null && tasaIva !== 19) {
        problemas.push(`<TasaIVA> = ${tasaIva}: se espera 19`);
      }
      if (tipo !== null && TIPOS_EXENTOS.includes(tipo)) {
        if (primero(totales, 'IVA') !== null) problemas.push(`Totales: el DTE ${tipo} es exento y no debe declarar <IVA>`);
        if (primero(totales, 'MntNeto') !== null) problemas.push(`Totales: el DTE ${tipo} es exento y no debe declarar <MntNeto>`);
        if (tasaIva !== null) problemas.push(`Totales: el DTE ${tipo} es exento y no debe declarar <TasaIVA>`);
      }
    }
  }

  // Detalles.
  const detalles = hijos(documento, 'Detalle');
  if (detalles.length === 0) problemas.push('Documento sin <Detalle>: el XSD exige al menos una línea');
  detalles.forEach((detalle, index) => {
    const ruta = `Detalle[${index + 1}]`;
    problemas.push(...ordenDeSecuencia(detalle, ['NroLinDet', 'IndExe', 'NmbItem', 'QtyItem', 'Unmd', 'PrcItem', 'MontoItem'], ruta));
    if (entero(primero(detalle, 'NroLinDet')) !== index + 1) {
      problemas.push(`${ruta}: <NroLinDet> debe ser ${index + 1}`);
    }
    const nombre = texto(primero(detalle, 'NmbItem'));
    if (!nombre) problemas.push(`${ruta}: <NmbItem> vacío`);
    if (nombre.length > 80) problemas.push(`${ruta}: <NmbItem> excede 80 caracteres (${nombre.length})`);
    const cantidad = Number(texto(primero(detalle, 'QtyItem')));
    if (!(cantidad > 0)) problemas.push(`${ruta}: <QtyItem> debe ser > 0`);
    const precio = Number(texto(primero(detalle, 'PrcItem')));
    if (!(precio >= 0) || Number.isNaN(precio)) problemas.push(`${ruta}: <PrcItem> inválido`);
    if (entero(primero(detalle, 'MontoItem')) === null) problemas.push(`${ruta}: <MontoItem> debe ser entero`);
  });

  // Referencias (marcador del set + documentos referenciados), después de los Detalle.
  problemas.push(...validarReferencias(documento, tipo));

  // Timbre electrónico.
  const ted = primero(documento, 'TED');
  if (!ted) {
    problemas.push('Documento sin <TED>: el DTE no se puede timbrar');
  } else {
    if (ted.getAttribute('version') !== '1.0') problemas.push('<TED version> debe ser "1.0"');
    const dd = primero(ted, 'DD');
    if (!dd) {
      problemas.push('TED sin <DD>');
    } else {
      problemas.push(...ordenDeSecuencia(dd, ['RE', 'TD', 'F', 'FE', 'RR', 'RSR', 'MNT', 'IT1', 'CAF', 'TSTED'], 'TED/DD'));
      const comparaciones: Array<[string, string, string]> = [
        ['RE', texto(primero(dd, 'RE')), texto(primero(primero(encabezado, 'Emisor'), 'RUTEmisor'))],
        ['TD', texto(primero(dd, 'TD')), String(tipo ?? '')],
        ['F', texto(primero(dd, 'F')), String(folio ?? '')],
        ['FE', texto(primero(dd, 'FE')), fchEmis],
        ['RR', texto(primero(dd, 'RR')), texto(primero(receptor, 'RUTRecep'))],
        ['MNT', texto(primero(dd, 'MNT')), texto(primero(totales, 'MntTotal'))],
      ];
      for (const [campo, valorDd, valorDte] of comparaciones) {
        if (valorDd !== valorDte) problemas.push(`TED/DD: <${campo}> = "${valorDd}" no coincide con el DTE ("${valorDte}")`);
      }
      if (!primero(dd, 'CAF')) problemas.push('TED/DD sin <CAF>: el timbre no referencia el CAF');
      const tsted = texto(primero(dd, 'TSTED'));
      if (!esTimestamp(tsted)) problemas.push(`TED/DD: <TSTED> inválido "${tsted}"`);
      const cafTipo = entero(primero(primero(dd, 'CAF'), 'DA') ? primero(primero(primero(dd, 'CAF'), 'DA'), 'TD') : null);
      if (cafTipo !== null && tipo !== null && cafTipo !== tipo) {
        problemas.push(`TED/DD/CAF: el CAF es del tipo ${cafTipo} y el DTE es tipo ${tipo}`);
      }
    }
    const frmt = primero(ted, 'FRMT');
    if (!frmt) problemas.push('TED sin <FRMT>');
    else {
      if (frmt.getAttribute('algoritmo') !== 'SHA1withRSA') problemas.push('<FRMT algoritmo> debe ser "SHA1withRSA"');
      const firmaTed = texto(frmt);
      // La firma mock del modo prueba se reconoce por su marca; una real es base64 de 256 bytes.
      if (!firmaTed) problemas.push('<FRMT> vacío');
      else if (firmaTed !== 'MOCK_TED_SIGNATURE' && firmaTed.length < 40) {
        problemas.push('<FRMT> demasiado corto para ser una firma RSA');
      }
    }
  }

  const tmst = texto(primero(documento, 'TmstFirma'));
  if (!esTimestamp(tmst)) problemas.push(`<TmstFirma> inválida: "${tmst}"`);

  // Firma XMLDSig.
  const firmas = elementos(raiz).filter((el) => el.localName === 'Signature');
  if (opciones.firmado) {
    if (firmas.length !== 1) problemas.push(`<DTE> firmado debe tener 1 <Signature>; hay ${firmas.length}`);
    if (firmas[0]) problemas.push(...validarFirmaXmlDsig(firmas[0], esperadoId, 'DTE/Signature'));
  } else if (firmas.length > 0) {
    problemas.push('el XML sin firmar ya trae <Signature>');
  }

  return problemas;
}

/** Reglas de `xmldsignature_v10.xsd` que el SII exige en la firma. */
export function validarFirmaXmlDsig(firma: Element, idReferenciado: string, ruta: string): string[] {
  const problemas: string[] = [];
  if (firma.namespaceURI !== NS_DS) {
    problemas.push(`${ruta}: namespace ${firma.namespaceURI ?? '(sin namespace)'} distinto de ${NS_DS}`);
  }
  const signedInfo = primero(firma, 'SignedInfo');
  if (!signedInfo) return [...problemas, `${ruta}: falta <SignedInfo>`];

  problemas.push(...ordenDeSecuencia(signedInfo, ['CanonicalizationMethod', 'SignatureMethod', 'Reference'], `${ruta}/SignedInfo`));

  const canon = primero(signedInfo, 'CanonicalizationMethod');
  if (canon?.getAttribute('Algorithm') !== 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315') {
    problemas.push(`${ruta}: CanonicalizationMethod no es C14N 1.0`);
  }
  const metodo = primero(signedInfo, 'SignatureMethod');
  if (metodo?.getAttribute('Algorithm') !== 'http://www.w3.org/2000/09/xmldsig#rsa-sha1') {
    problemas.push(`${ruta}: SignatureMethod debe ser rsa-sha1 (el SII no acepta otro)`);
  }

  const referencias = hijos(signedInfo, 'Reference');
  if (referencias.length !== 1) problemas.push(`${ruta}: se espera 1 <Reference>, hay ${referencias.length}`);
  const referencia = referencias[0];
  if (referencia) {
    if (referencia.getAttribute('URI') !== `#${idReferenciado}`) {
      problemas.push(`${ruta}: Reference URI="${referencia.getAttribute('URI')}" no apunta a "#${idReferenciado}"`);
    }
    problemas.push(...ordenDeSecuencia(referencia, ['Transforms', 'DigestMethod', 'DigestValue'], `${ruta}/Reference`));
    const transforms = hijos(primero(referencia, 'Transforms'), 'Transform');
    if (transforms.length !== 1) {
      problemas.push(`${ruta}: xmldsignature_v10.xsd admite exactamente 1 <Transform>; hay ${transforms.length}`);
    }
    if (transforms[0]?.getAttribute('Algorithm') !== 'http://www.w3.org/2000/09/xmldsig#enveloped-signature') {
      problemas.push(`${ruta}: la única transformada permitida es enveloped-signature`);
    }
    if (primero(referencia, 'DigestMethod')?.getAttribute('Algorithm') !== 'http://www.w3.org/2000/09/xmldsig#sha1') {
      problemas.push(`${ruta}: DigestMethod debe ser sha1`);
    }
    const digest = texto(primero(referencia, 'DigestValue'));
    if (!/^[A-Za-z0-9+/=]{27,}$/.test(digest)) problemas.push(`${ruta}: <DigestValue> no parece base64 de 20 bytes`);
  }

  const valor = texto(primero(firma, 'SignatureValue'));
  if (!valor) problemas.push(`${ruta}: falta <SignatureValue>`);

  const keyInfo = primero(firma, 'KeyInfo');
  if (!keyInfo) {
    problemas.push(`${ruta}: falta <KeyInfo>`);
  } else {
    problemas.push(...ordenDeSecuencia(keyInfo, ['KeyValue', 'X509Data'], `${ruta}/KeyInfo`));
    const modulus = primero(primero(primero(keyInfo, 'KeyValue'), 'RSAKeyValue'), 'Modulus');
    if (!texto(modulus)) problemas.push(`${ruta}: <KeyInfo> sin <Modulus> (xmldsignature_v10.xsd exige KeyValue antes de X509Data)`);
    const certificado = primero(primero(keyInfo, 'X509Data'), 'X509Certificate');
    if (!texto(certificado)) problemas.push(`${ruta}: <KeyInfo> sin <X509Certificate>`);
  }

  return problemas;
}

// --- Sobre de envío -------------------------------------------------------

export interface OpcionesEnvio {
  tiposEsperados?: number[];
  /** El envío completo va firmado (SetDTE) y cada Documento también. */
  firmado?: boolean;
}

export function validarEnvio(xml: string, opciones: OpcionesEnvio = {}): string[] {
  const { doc, problemas } = parsearXml(xml);
  if (!doc) return problemas;

  const raiz = doc.documentElement;
  const raizEsperada = opciones.tiposEsperados?.every((tipo) => TIPOS_BOLETA.includes(tipo)) ? 'EnvioBOLETA' : 'EnvioDTE';
  if (raiz.localName !== raizEsperada) {
    problemas.push(`raíz <${raiz.localName}>: se espera <${raizEsperada}> para los tipos enviados`);
  }
  if (raiz.namespaceURI !== NS_SII) problemas.push(`namespace del sobre distinto de ${NS_SII}`);
  const schema = raiz.getAttribute('xsi:schemaLocation') ?? raiz.getAttribute('schemaLocation') ?? '';
  const esquemaEsperado = raizEsperada === 'EnvioBOLETA' ? 'EnvioBOLETA_v11.xsd' : 'EnvioDTE_v10.xsd';
  if (!schema.includes(esquemaEsperado)) problemas.push(`schemaLocation no referencia ${esquemaEsperado} (valor: "${schema}")`);

  const sets = hijos(raiz, 'SetDTE');
  if (sets.length !== 1) {
    problemas.push(`el sobre debe tener 1 <SetDTE>, tiene ${sets.length}`);
    return problemas;
  }
  const set = sets[0];
  if (!/^[A-Za-z_][\w.-]*$/.test(set.getAttribute('ID') ?? '')) problemas.push('SetDTE sin ID xs:ID válido');

  const caratula = primero(set, 'Caratula');
  if (!caratula) return [...problemas, 'SetDTE sin <Caratula>'];
  problemas.push(
    ...ordenDeSecuencia(
      caratula,
      ['RutEmisor', 'RutEnvia', 'RutReceptor', 'FchResol', 'NroResol', 'TmstFirmaEnv', 'SubTotDTE'],
      'Caratula',
    ),
  );
  for (const campo of ['RutEmisor', 'RutEnvia', 'RutReceptor']) {
    if (!esRut(texto(primero(caratula, campo)))) problemas.push(`Caratula: <${campo}> inválido`);
  }
  if (!esFecha(texto(primero(caratula, 'FchResol')))) problemas.push('Caratula: <FchResol> inválida');
  if (entero(primero(caratula, 'NroResol')) === null) problemas.push('Caratula: <NroResol> inválido');
  if (!esTimestamp(texto(primero(caratula, 'TmstFirmaEnv')))) problemas.push('Caratula: <TmstFirmaEnv> inválida');

  const subtotales = new Map<number, number>();
  for (const subtotal of hijos(caratula, 'SubTotDTE')) {
    problemas.push(...ordenDeSecuencia(subtotal, ['TpoDTE', 'NroDTE'], 'Caratula/SubTotDTE'));
    const tipo = entero(primero(subtotal, 'TpoDTE'));
    const nro = entero(primero(subtotal, 'NroDTE'));
    if (tipo === null || nro === null) problemas.push('Caratula/SubTotDTE incompleto');
    else subtotales.set(tipo, nro);
  }

  // EnvioDTE/EnvioBOLETA llevan los DTE completos (con su propia <Signature>), no
  // <Documento> sueltos: el esquema del sobre exige un <DTE> por documento.
  const contenedores = hijos(set, 'DTE');
  if (contenedores.length === 0) problemas.push('SetDTE sin <DTE>: el sobre no lleva documentos');
  problemas.push(...ordenDeSecuencia(set, ['Caratula', 'DTE', 'Signature'], 'SetDTE'));

  const conteo = new Map<number, number>();
  for (const contenedor of contenedores) {
    problemas.push(...ordenDeSecuencia(contenedor, ['Documento', 'Signature'], 'DTE'));
    const documentos = hijos(contenedor, 'Documento');
    if (documentos.length !== 1) {
      problemas.push(`<DTE> del sobre con ${documentos.length} <Documento>: se espera 1`);
      continue;
    }
    const documento = documentos[0];
    problemas.push(
      ...ordenDeSecuencia(documento, ['Encabezado', 'Detalle', 'Referencia', 'TED', 'TmstFirma'], 'Documento'),
    );
    const idDoc = primero(primero(documento, 'Encabezado'), 'IdDoc');
    const tipo = entero(primero(idDoc, 'TipoDTE'));
    if (tipo === null) problemas.push('Documento del sobre sin <TipoDTE>');
    else conteo.set(tipo, (conteo.get(tipo) ?? 0) + 1);
    if (!primero(documento, 'TED')) problemas.push('Documento del sobre sin <TED>');
    const firmasDocumento = elementos(contenedor).filter((el) => el.localName === 'Signature');
    if (opciones.firmado && firmasDocumento.length !== 1) {
      problemas.push(`DTE tipo ${tipo}: debe tener 1 firma propia, tiene ${firmasDocumento.length}`);
    }
    const idDocumento = documento.getAttribute('ID') ?? '';
    const firmaDocumento = firmasDocumento[0];
    if (firmaDocumento) {
      // La firma del documento debe referenciar a ese Documento.
      const uri = /<Reference URI="([^"]*)"/.exec(firmaDocumento.toString())?.[1];
      if (uri && uri !== `#${idDocumento}`) {
        problemas.push(`DTE tipo ${tipo}: la firma referencia "${uri}" y el Documento es "#${idDocumento}"`);
      }
    }
  }

  if (subtotales.size !== conteo.size) {
    problemas.push(`Caratula declara ${subtotales.size} tipos en SubTotDTE y el sobre contiene ${conteo.size}`);
  }
  for (const [tipo, nro] of conteo) {
    if (subtotales.get(tipo) !== nro) {
      problemas.push(`SubTotDTE tipo ${tipo} = ${subtotales.get(tipo) ?? 0}: el sobre contiene ${nro}`);
    }
  }

  const firmasSobre = elementos(raiz).filter((el) => el.localName === 'Signature');
  if (opciones.firmado && firmasSobre.length !== 1) {
    problemas.push(`el sobre debe tener 1 <Signature> de SetDTE, tiene ${firmasSobre.length}`);
  } else if (firmasSobre[0]) {
    problemas.push(...validarFirmaXmlDsig(firmasSobre[0], set.getAttribute('ID') ?? '', 'Envio/Signature'));
  }

  return problemas;
}

// --- RCOF (resumen de boletas) -------------------------------------------

export interface OpcionesRcof {
  tiposEsperados?: number[];
}

export function validarRcof(xml: string, opciones: OpcionesRcof = {}): string[] {
  const { doc, problemas } = parsearXml(xml);
  if (!doc) return problemas;

  const raiz = doc.documentElement;
  if (raiz.localName !== 'ConsumoFolios') return [...problemas, `raíz <${raiz.localName}>: se espera <ConsumoFolios>`];
  if (raiz.namespaceURI !== NS_SII) problemas.push('namespace de <ConsumoFolios> distinto del SII');

  const documento = primero(raiz, 'DocumentoConsumoFolios');
  if (!documento) return [...problemas, 'falta <DocumentoConsumoFolios>'];
  problemas.push(...ordenDeSecuencia(documento, ['Caratula', 'Resumen'], 'DocumentoConsumoFolios'));

  const caratula = primero(documento, 'Caratula');
  if (!caratula) return [...problemas, 'RCOF sin <Caratula>'];
  problemas.push(
    ...ordenDeSecuencia(
      caratula as Element,
      ['RutEmisor', 'RutEnvia', 'FchResol', 'NroResol', 'FchInicio', 'FchFinal', 'Correlativo', 'SecEnvio', 'TmstFirmaEnv'],
      'Caratula',
    ),
  );
  if (!esRut(texto(primero(caratula, 'RutEmisor')))) problemas.push('RCOF Caratula: <RutEmisor> inválido');
  if (!esFecha(texto(primero(caratula, 'FchInicio')))) problemas.push('RCOF Caratula: <FchInicio> inválida');
  if (!esFecha(texto(primero(caratula, 'FchFinal')))) problemas.push('RCOF Caratula: <FchFinal> inválida');

  const resumenes = hijos(documento, 'Resumen');
  if (resumenes.length < 1 || resumenes.length > 3) {
    problemas.push(`RCOF con ${resumenes.length} <Resumen>: el XSD admite 1..3`);
  }
  const tiposVistos: number[] = [];
  for (const resumen of resumenes) {
    problemas.push(
      ...ordenDeSecuencia(
        resumen,
        ['TipoDocumento', 'MntNeto', 'MntIva', 'TasaIVA', 'MntExento', 'MntTotal', 'FoliosEmitidos', 'FoliosAnulados', 'FoliosUtilizados', 'RangoUtilizados', 'RangoAnulados'],
        'Resumen',
      ),
    );
    const tipo = entero(primero(resumen, 'TipoDocumento'));
    if (tipo === null || ![39, 41, 61].includes(tipo)) problemas.push(`Resumen: <TipoDocumento> ${tipo} no pertenece al enum del XSD`);
    else tiposVistos.push(tipo);
    const emitidos = entero(primero(resumen, 'FoliosEmitidos'));
    const anulados = entero(primero(resumen, 'FoliosAnulados'));
    const utilizados = entero(primero(resumen, 'FoliosUtilizados'));
    if (emitidos === null || anulados === null || utilizados === null) {
      problemas.push('Resumen: FoliosEmitidos/Anulados/Utilizados deben ser enteros');
    } else if (emitidos + anulados !== utilizados) {
      problemas.push(`Resumen tipo ${tipo}: FoliosUtilizados ${utilizados} ≠ Emitidos ${emitidos} + Anulados ${anulados}`);
    }
    for (const rango of hijos(resumen, 'RangoUtilizados')) {
      const inicial = entero(primero(rango, 'Inicial'));
      const final = entero(primero(rango, 'Final'));
      if (inicial === null || final === null) problemas.push('RangoUtilizados: <Inicial> y <Final> son obligatorios');
      else if (final < inicial) problemas.push(`RangoUtilizados ${inicial}-${final}: final anterior al inicial`);
    }
    for (const rango of hijos(resumen, 'RangoAnulados')) {
      if (entero(primero(rango, 'Inicial')) === null) problemas.push('RangoAnulados: falta <Inicial>');
    }
  }
  if (opciones.tiposEsperados) {
    const ordenados = [...tiposVistos].sort((a, b) => a - b);
    const esperados = [...opciones.tiposEsperados].sort((a, b) => a - b);
    if (JSON.stringify(ordenados) !== JSON.stringify(esperados)) {
      problemas.push(`Resumen por tipo ${ordenados.join(',')}: se esperaban ${esperados.join(',')}`);
    }
  }

  const firmas = elementos(raiz).filter((el) => el.localName === 'Signature');
  if (firmas.length !== 1) problemas.push(`RCOF debe tener 1 <Signature>, tiene ${firmas.length}`);
  else problemas.push(...validarFirmaXmlDsig(firmas[0], documento.getAttribute('ID') ?? '', 'RCOF/Signature'));

  return problemas;
}
