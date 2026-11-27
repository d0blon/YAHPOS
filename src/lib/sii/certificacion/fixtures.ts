/**
 * Fixtures de certificación DTE: emisor, receptores, payloads y material criptográfico
 * SINTÉTICO (CAF y certificado generados en memoria).
 *
 * Nada de esto es productivo: la llave privada del certificado y la del CAF se generan
 * con `node:crypto` en cada corrida, así que ningún secreto real vive en el repositorio
 * y la suite corre sin red. Los RUT son válidos (DV correcto) salvo el 66666666-6, que
 * es el "consumidor final" que el propio SII usa en sus ejemplos.
 */
import { generateKeyPairSync, sign as rsaSign } from 'node:crypto';
import forge from 'node-forge';
import type { DtePayload, SiiConfig } from '../types';

export const RUT_EMISOR = '76234567-6';
export const RUT_RECEPTOR_EMPRESA = '77777777-7';
export const RUT_CONSUMIDOR_FINAL = '66666666-6';

export const FECHA_EMISION = '2026-11-20';
export const GIRO_EMISOR = 'VENTA AL POR MENOR DE ARTICULOS DEPORTIVOS EN COMERCIOS ESPECIALIZADOS';
export const RAZON_SOCIAL_EMISOR = 'COMERCIAL AUSTRAL SPORT LIMITADA';

/** Configuración del emisor usada por todas las pruebas de XML. */
export const CONFIG_EMISOR: SiiConfig = {
  rutEmisor: RUT_EMISOR,
  razonSocial: RAZON_SOCIAL_EMISOR,
  giro: GIRO_EMISOR,
  acteco: 476101,
  direccion: 'AVDA PROVIDENCIA 1234 OF 56',
  comuna: 'PROVIDENCIA',
  ciudad: 'SANTIAGO',
  environment: 'certification',
  fchResol: '2026-01-15',
  nroResol: 80,
};

export const RECEPTOR_EMPRESA = {
  RUTRecep: RUT_RECEPTOR_EMPRESA,
  RznSocRecep: 'EMPRESA DE PRUEBAS SPA',
  GiroRecep: 'SERVICIOS DE INFORMATICA',
  DirRecep: 'LOS LEONES 220 OF 31',
  CmnaRecep: 'PROVIDENCIA',
  CiudadRecep: 'SANTIAGO',
};

export const RECEPTOR_CONSUMIDOR = {
  RUTRecep: RUT_CONSUMIDOR_FINAL,
  RznSocRecep: 'CONSUMIDOR FINAL',
};

/** Encabezado base; el motor recalcula totales, IVA y folio. */
function encabezado(tipo: DtePayload['Encabezado']['TipoDTE'], extra: Partial<DtePayload['Encabezado']> = {}) {
  return {
    TipoDTE: tipo,
    Folio: 0,
    FchEmis: FECHA_EMISION,
    MntTotal: 0,
    TasaIVA: 19 as const,
    ...extra,
  };
}

/** Factura afecta 33: servicio con IVA + accesorio. Total bruto 71.580. */
export function payloadFactura(): DtePayload {
  return {
    Encabezado: encabezado(33, {
      MntTotal: 71580,
      FchVenc: '2026-12-20',
      ...RECEPTOR_EMPRESA,
    }),
    Detalles: [
      { NmbItem: 'SERVICIO DE MANTENCION ANUAL POS', QtyItem: 1, PrcItem: 45600, MontoItem: 45600 },
      { NmbItem: 'LECTOR DE CODIGO DE BARRAS USB', QtyItem: 2, PrcItem: 12990, MontoItem: 25980 },
    ],
  };
}

/** Boleta afecta 39 de tres líneas (caso mínimo del set de pruebas). */
export function payloadBoleta(): DtePayload {
  return {
    Encabezado: encabezado(39, { MntTotal: 18460, IndServicio: 3, ...RECEPTOR_CONSUMIDOR }),
    Detalles: [
      { NmbItem: 'ZAPATILLAS RUNNING TALLA 42', QtyItem: 1, PrcItem: 8990, MontoItem: 8990 },
      { NmbItem: 'CALCETIN DEPORTIVO', QtyItem: 2, PrcItem: 2490, MontoItem: 4980 },
      { NmbItem: 'BOTELLA DE AGUA 750 ML', QtyItem: 1, PrcItem: 4490, MontoItem: 4490 },
    ],
  };
}

/** Boleta mixta: línea afecta + línea exenta (IndExe=1). */
export function payloadBoletaMixta(): DtePayload {
  return {
    Encabezado: encabezado(39, { MntTotal: 16900, ...RECEPTOR_CONSUMIDOR }),
    Detalles: [
      { NmbItem: 'POLERA ENTRENAMIENTO', QtyItem: 1, PrcItem: 11900, MontoItem: 11900 },
      { NmbItem: 'SERVICIO DE AJUSTE EXENTO', QtyItem: 1, PrcItem: 5000, MontoItem: 5000, IndExe: 1 },
    ],
  };
}

/** Boleta exenta 41. */
export function payloadBoletaExenta(): DtePayload {
  return {
    Encabezado: encabezado(41, { MntTotal: 35000, ...RECEPTOR_CONSUMIDOR }),
    Detalles: [
      { NmbItem: 'SERVICIO DE INSTALACION EN DOMICILIO', QtyItem: 1, PrcItem: 35000, MontoItem: 35000, IndExe: 1 },
    ],
  };
}

/** Factura exenta 34 con dos líneas exentas (sin IVA ni neto). */
export function payloadFacturaExenta(): DtePayload {
  return {
    Encabezado: encabezado(34, { MntTotal: 23800, ...RECEPTOR_EMPRESA }),
    Detalles: [
      { NmbItem: 'SERVICIO DE INSTALACION ELECTRICA EXENTO', QtyItem: 1, PrcItem: 19800, MontoItem: 19800, IndExe: 1 },
      { NmbItem: 'MATERIAL EXENTO SEGUN DL 825', QtyItem: 2, PrcItem: 2000, MontoItem: 4000, IndExe: 1 },
    ],
  };
}

/** Nota de crédito 61 que anula una factura 33. */
export function payloadNotaCredito(folioRef = 100): DtePayload {
  return {
    Encabezado: encabezado(61, {
      MntTotal: 71580,
      ...RECEPTOR_EMPRESA,
      Referencias: [
        { TpoDocRef: 33, FolioRef: folioRef, FchRef: FECHA_EMISION, CodRef: 1, RazonRef: 'ANULA FACTURA POR ERROR DE DIGITACION' },
      ],
    }),
    Detalles: [
      { NmbItem: 'ANULACION SERVICIO DE MANTENCION ANUAL POS', QtyItem: 1, PrcItem: 45600, MontoItem: 45600 },
      { NmbItem: 'ANULACION LECTOR DE CODIGO DE BARRAS USB', QtyItem: 2, PrcItem: 12990, MontoItem: 25980 },
    ],
  };
}

/** Nota de débito 56 por diferencia de precio sobre una boleta. */
export function payloadNotaDebito(folioRef = 25): DtePayload {
  return {
    Encabezado: encabezado(56, {
      MntTotal: 5950,
      ...RECEPTOR_CONSUMIDOR,
      Referencias: [
        { TpoDocRef: 39, FolioRef: folioRef, FchRef: FECHA_EMISION, CodRef: 3, RazonRef: 'AJUSTE DE PRECIO' },
      ],
    }),
    Detalles: [{ NmbItem: 'DIFERENCIA DE PRECIO ZAPATILLA', QtyItem: 1, PrcItem: 5950, MontoItem: 5950 }],
  };
}

/** Guía de despacho 52 por venta. */
export function payloadGuia(): DtePayload {
  return {
    Encabezado: encabezado(52, {
      MntTotal: 35700,
      TipoDespacho: 2,
      IndTraslado: 1,
      ...RECEPTOR_EMPRESA,
    }),
    Detalles: [
      { NmbItem: 'TROTADORA ELECTRICA', QtyItem: 1, PrcItem: 35700, MontoItem: 35700 },
    ],
  };
}

// ---------------------------------------------------------------------------
// Material criptográfico sintético
// ---------------------------------------------------------------------------

export interface CertificadoPrueba {
  /** PKCS#12 en base64, igual que lo almacena `sii_config.certificado_pfx_encrypted` (ya descifrado). */
  pfxBase64: string;
  password: string;
  certPem: string;
  /** Certificado DER en base64 (lo que va en <X509Certificate>). */
  certDerBase64: string;
  privateKeyPem: string;
}

let cacheCertificado: CertificadoPrueba | null = null;

/**
 * Genera en memoria un certificado autofirmado con CN "REPRESENTANTE LEGAL-<RUT>" y
 * lo empaqueta en PKCS#12. `node-forge` arma el sobre y `node:crypto` la llave, que es
 * más rápido y produce RSA estándar que WebCrypto/xml-crypto aceptan sin conversiones.
 */
export function certificadoDePrueba(): CertificadoPrueba {
  if (cacheCertificado) return cacheCertificado;
  cacheCertificado = nuevoCertificadoDePrueba();
  return cacheCertificado;
}

/** Igual que `certificadoDePrueba()` pero sin caché: sirve para probar firmas ajenas. */
export function nuevoCertificadoDePrueba(): CertificadoPrueba {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });

  const forgePrivate = forge.pki.privateKeyFromPem(privateKey);
  const forgePublic = forge.pki.publicKeyFromPem(publicKey);

  const cert = forge.pki.createCertificate();
  cert.publicKey = forgePublic;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000);
  cert.validity.notAfter = new Date(Date.now() + 730 * 24 * 60 * 60 * 1000);

  const attrs = [
    { name: 'commonName', value: `REPRESENTANTE LEGAL-${RUT_EMISOR}` },
    { name: 'organizationName', value: RAZON_SOCIAL_EMISOR },
    { name: 'organizationalUnitName', value: RUT_EMISOR },
    { name: 'countryName', value: 'CL' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(forgePrivate, forge.md.sha256.create());

  const password = 'clave-certificado-prueba';
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(forgePrivate, cert, password, { algorithm: '3des' });
  const pfxDer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');

  const certDer = Buffer.from(
    forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(),
    'binary',
  ).toString('base64');

  return {
    pfxBase64: pfxDer.toString('base64'),
    password,
    certPem: forge.pki.certificateToPem(cert),
    certDerBase64: certDer,
    privateKeyPem: privateKey,
  };
}

export interface MaterialCaf {
  privateKeyPem: string;
  /** Llave pública del CAF en DER/base64, como la trae `<RSAPUBK>` del SII. */
  publicKeyDerBase64: string;
  modulusB64: string;
  exponentB64: string;
}

let cacheMaterialCaf: MaterialCaf | null = null;

/** Llave propia del CAF (distinta de la del certificado, como en el SII real). */
export function materialCaf(): MaterialCaf {
  if (cacheMaterialCaf) return cacheMaterialCaf;
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  const forgePublic = forge.pki.publicKeyFromPem(publicKey) as forge.pki.rsa.PublicKey;
  const binario = (hex: string): string => {
    const limpio = hex.replace(/^0+/, '') || '0';
    return Buffer.from(limpio.length % 2 ? `0${limpio}` : limpio, 'hex').toString('base64');
  };
  const publicKeyDer = Buffer.from(
    forge.asn1.toDer(forge.pki.publicKeyToAsn1(forgePublic)).getBytes(),
    'binary',
  ).toString('base64');

  cacheMaterialCaf = {
    privateKeyPem: privateKey,
    publicKeyDerBase64: publicKeyDer,
    modulusB64: binario(forgePublic.n.toString(16)),
    exponentB64: binario(forgePublic.e.toString(16)),
  };
  return cacheMaterialCaf;
}

export interface OpcionesCaf {
  tipoDte: number;
  desde: number;
  hasta: number;
  /** FA del CAF (AAAA-MM-DD). La vigencia es de 6 meses desde esta fecha. */
  fecha?: string;
  rut?: string;
  razonSocial?: string;
  idk?: number;
}

/**
 * Arma un CAF con la estructura real del SII: `<AUTORIZACION><CAF><DA>…<FRMA/></CAF>` +
 * `<RSASK>` (llave privada en PEM, que es el formato que trae el archivo del SII) y
 * `<RSAPUBK>`. El `<CAF>` se extrae en crudo con regex y se incrusta en el TED, por eso
 * el XML se emite con el mismo formato (saltos de línea, sin reserializar).
 */
export function generarCafXml(opciones: OpcionesCaf): string {
  const {
    tipoDte,
    desde,
    hasta,
    fecha = '2026-11-01',
    rut = RUT_EMISOR,
    razonSocial = RAZON_SOCIAL_EMISOR,
    idk = 100,
  } = opciones;
  const material = materialCaf();

  const da = [
    '<DA>',
    `  <RE>${rut}</RE>`,
    `  <RS>${razonSocial}</RS>`,
    `  <TD>${tipoDte}</TD>`,
    '  <RNG>',
    `    <D>${desde}</D>`,
    `    <H>${hasta}</H>`,
    '  </RNG>',
    `  <FA>${fecha}</FA>`,
    '  <RSAPK>',
    `    <M>${material.modulusB64}</M>`,
    `    <E>${material.exponentB64}</E>`,
    '  </RSAPK>',
    `  <IDK>${idk}</IDK>`,
    '</DA>',
  ].join('\n');

  const firmaCaf = rsaSign('sha1', Buffer.from(da, 'latin1'), material.privateKeyPem).toString('base64');

  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<AUTORIZACION>
<CAF version="1.0">
${da}
<FRMA algoritmo="SHA1withRSA">${firmaCaf}</FRMA>
</CAF>
<RSASK>${material.privateKeyPem}</RSASK>
<RSAPUBK>${material.publicKeyDerBase64}</RSAPUBK>
</AUTORIZACION>`;
}

/** CAF vigente para el tipo indicado (rango 1..200). */
export function cafVigente(tipoDte: number, desde = 1, hasta = 200): string {
  return generarCafXml({ tipoDte, desde, hasta, fecha: '2026-11-01' });
}
