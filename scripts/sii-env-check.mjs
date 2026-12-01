#!/usr/bin/env node
/**
 * Verificación del ambiente de certificación SII.
 *
 * Comprueba, sin exponer secretos en pantalla ni en logs:
 *   1. Contrato de variables de entorno (SII_ENV, SII_BASE_URL, certificado, CAF).
 *   2. Que el PFX abre con la contraseña indicada, está vigente, su CN/RUT es
 *      legible y el par certificado/llave firma y verifica (RSA-SHA1 y SHA-256).
 *   3. Que cada CAF del directorio configurado es válido: RUT emisor, tipo de DTE,
 *      rango de folios, fecha de autorización dentro de los 6 meses y llave RSA
 *      que firma contra el RSAPK del propio CAF.
 *   4. Opcionalmente (--network), conectividad con maullín/palena vía semilla SOAP.
 *
 * Uso:
 *   node scripts/sii-env-check.mjs
 *   node scripts/sii-env-check.mjs --network
 *   node scripts/sii-env-check.mjs --caf-dir ./certs/sii/caf --json
 *   node scripts/sii-env-check.mjs --allow-empty-caf
 *
 * Sale con código 0 sólo si no hay fallos. Pensado para CI y para el arranque
 * de una certificación; no escribe archivos ni modifica la base de datos.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import forge from 'node-forge';
import { XMLParser } from 'fast-xml-parser';

// Deben coincidir con src/lib/sii/env-config.ts
const BASE_URLS = {
  certification: 'https://maullin.sii.cl',
  production: 'https://palena.sii.cl',
};
const DEFAULT_CAF_DIR = './certs/sii/caf';
const DEFAULT_TIMEOUT_MS = 30_000;
const SII_USER_AGENT = 'Mozilla/4.0 (compatible; PROG 1.0; Windows NT)';
const TIPOS_DTE = new Set([33, 34, 39, 41, 52, 56, 61]);
const MESES_VIGENCIA_CAF = 6;
const DIAS_AVISO_VENCIMIENTO = 30;

const reporte = { ok: [], avisos: [], fallos: [], secciones: [] };
let seccionActual = 'General';
let usarJson = false;

function seccion(nombre) {
  seccionActual = nombre;
  reporte.secciones.push({ nombre, ok: [], avisos: [], fallos: [] });
}

function destino(tipo) {
  const actual = reporte.secciones[reporte.secciones.length - 1];
  return actual ? actual[tipo] : reporte[tipo];
}

function ok(mensaje) {
  reporte.ok.push({ seccion: seccionActual, mensaje });
  destino('ok').push(mensaje);
  if (!usarJson) console.log(`  OK    ${mensaje}`);
}

function aviso(mensaje) {
  reporte.avisos.push({ seccion: seccionActual, mensaje });
  destino('avisos').push(mensaje);
  if (!usarJson) console.log(`  AVISO ${mensaje}`);
}

function fallo(mensaje) {
  reporte.fallos.push({ seccion: seccionActual, mensaje });
  destino('fallos').push(mensaje);
  if (!usarJson) console.log(`  FALLO ${mensaje}`);
}

function info(mensaje) {
  if (!usarJson) console.log(`        ${mensaje}`);
}

// --------------------------------------------------------------------------
// Argumentos y carga de .env
// --------------------------------------------------------------------------
function parsearArgs(argv) {
  const opciones = {
    network: false,
    allowEmptyCaf: false,
    json: false,
    cafDir: null,
    envFile: null,
    timeoutMs: null,
  };
  for (const arg of argv.slice(2)) {
    if (arg === '--network') opciones.network = true;
    else if (arg === '--allow-empty-caf') opciones.allowEmptyCaf = true;
    else if (arg === '--json') opciones.json = true;
    else if (arg === '--help' || arg === '-h') opciones.help = true;
    else if (arg.startsWith('--caf-dir=')) opciones.cafDir = arg.slice('--caf-dir='.length);
    else if (arg.startsWith('--env-file=')) opciones.envFile = arg.slice('--env-file='.length);
    else if (arg.startsWith('--timeout-ms=')) {
      const valor = Number(arg.slice('--timeout-ms='.length));
      if (!Number.isSafeInteger(valor) || valor <= 0) {
        console.error(`--timeout-ms debe ser un entero positivo (recibido: ${arg.slice('--timeout-ms='.length)}).`);
        opciones.help = true;
      } else {
        opciones.timeoutMs = valor;
      }
    }
    else {
      console.error(`Argumento no reconocido: ${arg}`);
      opciones.help = true;
    }
  }
  return opciones;
}

/** Carga mínima de .env sin dependencias: no pisa variables ya exportadas. */
function cargarEnvArchivo(archivo) {
  if (!fs.existsSync(archivo)) return false;
  const contenido = fs.readFileSync(archivo, 'utf8');
  for (const linea of contenido.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(limpia);
    if (!match) continue;
    const [, clave, valorBruto] = match;
    if (process.env[clave] !== undefined) continue;
    let valor = valorBruto.trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    process.env[clave] = valor;
  }
  return true;
}

// --------------------------------------------------------------------------
// Utilidades
// --------------------------------------------------------------------------
function normalizarRut(valor) {
  const limpio = String(valor ?? '').replace(/[^0-9kK]/g, '').toUpperCase();
  if (limpio.length < 8) return '';
  const dv = limpio.slice(-1);
  const cuerpo = limpio.slice(0, -1);
  if (!/^\d+$/.test(cuerpo) || !/^[0-9K]$/.test(dv)) return '';
  return `${Number(cuerpo)}-${dv}`;
}

function dvDeRut(cuerpo) {
  let suma = 0;
  let factor = 2;
  for (const digito of String(cuerpo).split('').reverse()) {
    suma += Number(digito) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  if (resto === 11) return '0';
  if (resto === 10) return 'K';
  return String(resto);
}

function rutConDvValido(rut) {
  const normalizado = normalizarRut(rut);
  if (!normalizado) return false;
  const [cuerpo, dv] = normalizado.split('-');
  return dvDeRut(cuerpo) === dv;
}

function isoValida(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

function sumarMeses(fecha, meses) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const base = new Date(Date.UTC(anio, mes - 1 + meses, 1));
  const ultimoDia = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(dia, ultimoDia));
  return base.toISOString().slice(0, 10);
}

function hoyIso() {
  return new Date().toISOString().slice(0, 10);
}

function diasHasta(fechaIso) {
  return Math.floor((new Date(`${fechaIso}T00:00:00Z`) - new Date(`${hoyIso()}T00:00:00Z`)) / 86400000);
}

function leerTextoXml(archivo) {
  const buffer = fs.readFileSync(archivo);
  const cabecera = buffer.subarray(0, 200).toString('latin1');
  const esLatin1 = /encoding\s*=\s*["']ISO-8859-1["']/i.test(cabecera);
  return esLatin1 ? buffer.toString('latin1') : buffer.toString('utf8');
}

function recorrerArchivos(dir) {
  const encontrados = [];
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) encontrados.push(...recorrerArchivos(ruta));
    else if (entrada.isFile()) encontrados.push(ruta);
  }
  return encontrados;
}

function esCandidatoCaf(archivo) {
  const ext = path.extname(archivo).toLowerCase();
  return ext === '' || ['.xml', '.dat', '.caf', '.txt'].includes(ext);
}

function base64ABase64Url(valor) {
  return String(valor).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function nodoTexto(valor) {
  if (typeof valor === 'string' || typeof valor === 'number') return String(valor).trim();
  if (valor && typeof valor === 'object') {
    if (typeof valor['#text'] === 'string') return valor['#text'].trim();
    if (typeof valor.text === 'string') return valor.text.trim();
  }
  return '';
}

function bajarAlPrimero(valor) {
  return Array.isArray(valor) ? valor[0] : valor;
}

// --------------------------------------------------------------------------
// Certificado
// --------------------------------------------------------------------------
function extraerRutDeCertificado(cert) {
  const candidatos = [];
  for (const atributo of cert.subject?.attributes ?? []) {
    if (typeof atributo.value === 'string') candidatos.push(atributo.value);
  }
  try {
    const san = cert.getExtension('subjectAltName');
    for (const alt of san?.altNames ?? []) {
      if (typeof alt.value === 'string') candidatos.push(alt.value);
    }
  } catch {
    // El certificado puede no tener SAN; no es un error.
  }
  for (const texto of candidatos) {
    const match = /(\d{1,8}(?:\.\d{3})*-[\dkK])/.exec(texto);
    if (match) return normalizarRut(match[0]);
  }
  return '';
}

function firmarYVerificar(clavePrivadaPem, certificadoPem, algoritmo) {
  const datos = Buffer.from(`SII-ENV-CHECK:${algoritmo}:${Date.now()}`, 'utf8');
  const firma = crypto.sign(algoritmo, datos, clavePrivadaPem);
  return {
    firmaBytes: firma.length,
    verifica: crypto.verify(algoritmo, datos, certificadoPem, firma),
  };
}

function cargarPfx(config) {
  let buffer;
  if (config.certSource === 'base64') {
    let base64 = config.certPfxBase64;
    if (base64.includes('base64,')) base64 = base64.split('base64,')[1];
    base64 = base64.replace(/\s+/g, '');
    buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0) throw new Error('SII_CERT_PFX_BASE64 no decodifica a bytes (¿base64 corrupto?).');
  } else {
    const ruta = path.resolve(config.certPath);
    if (!fs.existsSync(ruta)) throw new Error(`No existe el certificado en SII_CERT_PATH: ${ruta}`);
    buffer = fs.readFileSync(ruta);
    if (buffer.length === 0) throw new Error(`El archivo de certificado está vacío: ${ruta}`);
  }

  const password = config.certPassword ?? '';
  const asn1 = forge.asn1.fromDer(buffer.toString('binary'));
  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, password);
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    throw new Error(
      `No se pudo abrir el PFX con SII_CERT_PASSWORD (${mensaje}). ` +
      'Verifique la contraseña y que el archivo sea PKCS#12.',
    );
  }

  const bolsasLlave = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  let llave = bajarAlPrimero(bolsasLlave[forge.pki.oids.pkcs8ShroudedKeyBag]);
  if (!llave?.key) {
    const bolsasSimples = p12.getBags({ bagType: forge.pki.oids.keyBag });
    llave = bajarAlPrimero(bolsasSimples[forge.pki.oids.keyBag]);
  }
  if (!llave?.key) throw new Error('El PFX no contiene una llave privada utilizable.');

  const bolsasCert = p12.getBags({ bagType: forge.pki.oids.certBag });
  const bolsaCert = bajarAlPrimero(bolsasCert[forge.pki.oids.certBag]);
  if (!bolsaCert?.cert) throw new Error('El PFX no contiene certificado.');

  return {
    llave,
    certificado: bolsaCert.cert,
    clavePrivadaPem: forge.pki.privateKeyToPem(llave.key),
    certificadoPem: forge.pki.certificateToPem(bolsaCert.cert),
  };
}

function verificarCertificado(config) {
  const rutConfig = config.rutEmisor ? normalizarRut(config.rutEmisor) : '';
  if (!rutConfig) {
    aviso('SII_RUT_EMISOR no definido: no se puede cruzar el RUT del certificado con el emisor.');
  } else if (!rutConDvValido(rutConfig)) {
    const [cuerpo] = rutConfig.split('-');
    fallo(`SII_RUT_EMISOR="${config.rutEmisor}" tiene dígito verificador inválido; con ese cuerpo el RUT correcto es ${cuerpo}-${dvDeRut(cuerpo)}.`);
  }

  let material;
  if (config.certSource === null) {
    fallo('No hay certificado configurado: no se puede validar vigencia ni firma.');
    return;
  }
  try {
    material = cargarPfx(config);
  } catch (error) {
    fallo(error instanceof Error ? error.message : String(error));
    return;
  }

  const origen = config.certSource === 'base64' ? 'SII_CERT_PFX_BASE64' : config.certPath;
  ok(`PFX abre correctamente con la contraseña indicada (${origen}).`);

  const cert = material.certificado;
  const cn = String(cert.subject.getField('CN')?.value ?? '');
  const organizacion = String(cert.subject.getField('O')?.value ?? '');
  const emisor = String(cert.issuer.getField('CN')?.value ?? '');
  info(`CN: ${cn || '(sin CN)'}`);
  info(`O:  ${organizacion || '(sin O)'}`);
  info(`Emisor: ${emisor || '(sin emisor)'}`);
  if (!cn) aviso('El certificado no tiene CN; el SII espera el RUT del emisor en el CN o OU.');

  const notBefore = cert.validity.notBefore;
  const notAfter = cert.validity.notAfter;
  const ahora = new Date();
  if (Number.isNaN(notBefore.getTime()) || Number.isNaN(notAfter.getTime())) {
    fallo('El certificado tiene fechas de vigencia ilegibles.');
  } else if (ahora < notBefore) {
    fallo(`El certificado aún no es válido: desde ${notBefore.toISOString()} (hoy ${ahora.toISOString()}).`);
  } else if (ahora > notAfter) {
    fallo(`El certificado está vencido: venció el ${notAfter.toISOString()}.`);
  } else {
    const dias = Math.ceil((notAfter - ahora) / 86400000);
    ok(`Certificado vigente hasta ${notAfter.toISOString().slice(0, 10)} (${dias} días restantes).`);
    if (dias <= DIAS_AVISO_VENCIMIENTO) {
      aviso(`El certificado vence en ${dias} días: renueve antes de la certificación.`);
    }
  }

  const rutCertificado = extraerRutDeCertificado(cert);
  if (!rutCertificado) {
    aviso('No se pudo extraer un RUT del CN/OU/SAN del certificado.');
  } else if (!rutConDvValido(rutCertificado)) {
    aviso(`El RUT del certificado (${rutCertificado}) no tiene DV válido; revise el certificado.`);
  } else {
    ok(`RUT del certificado: ${rutCertificado}`);
  }

  if (rutCertificado && rutConfig) {
    if (normalizarRut(rutCertificado) !== rutConfig) {
      fallo(`El RUT del certificado (${rutCertificado}) no coincide con SII_RUT_EMISOR (${rutConfig}).`);
    } else {
      ok('El RUT del certificado coincide con SII_RUT_EMISOR.');
    }
  }

  let pares = 0;
  for (const [algoritmo, etiqueta] of [['RSA-SHA1', 'SHA-1 (exigido por el SII)'], ['RSA-SHA256', 'SHA-256']]) {
    try {
      const resultado = firmarYVerificar(material.clavePrivadaPem, material.certificadoPem, algoritmo);
      if (resultado.verifica) {
        pares += 1;
        ok(`El par certificado/llave firma y verifica con ${etiqueta} (${resultado.firmaBytes} bytes).`);
      } else {
        fallo(`La firma con ${etiqueta} no verifica contra el certificado del PFX.`);
      }
    } catch (error) {
      fallo(`No se pudo firmar con ${etiqueta}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (pares === 2) info('El certificado puede firmar XMLDSig del SII.');

  const tamanoLlave = material.llave.key?.n ? material.llave.key.n.bitLength() : 0;
  if (tamanoLlave && tamanoLlave < 2048) {
    aviso(`La llave RSA es de ${tamanoLlave} bits; el SII recomienda 2048 bits o más.`);
  } else if (tamanoLlave) {
    info(`Llave RSA de ${tamanoLlave} bits.`);
  }
}

// --------------------------------------------------------------------------
// CAF
// --------------------------------------------------------------------------
function parsearCaf(xml) {
  const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true });
  const json = parser.parse(xml);
  const autorizacion = json.AUTORIZACION || json.Autorizacion;
  if (!autorizacion) throw new Error('Falta la sección AUTORIZACION.');
  const caf = autorizacion.CAF || autorizacion.Caf;
  if (!caf) throw new Error('Falta la sección CAF.');
  const da = caf.DA || caf.Da;
  if (!da) throw new Error('Falta la sección DA.');
  const rng = da.RNG || da.Rng;
  if (!rng) throw new Error('Falta el rango RNG.');

  const rut = nodoTexto(da.RE);
  const tdTexto = nodoTexto(da.TD);
  const desdeTexto = nodoTexto(rng.D);
  const hastaTexto = nodoTexto(rng.H);
  const fecha = nodoTexto(da.FA);
  const razonSocial = nodoTexto(da.RS);
  const rsapk = da.RSAPK || da.Rsapk || {};
  const rsask = autorizacion.RSASK || autorizacion.Rsask;

  if (!rut) throw new Error('Falta RE (RUT emisor).');
  if (!/^\d+$/.test(tdTexto)) throw new Error('Falta TD (tipo de DTE) o no es un entero.');
  if (!/^\d+$/.test(desdeTexto) || !/^\d+$/.test(hastaTexto)) {
    throw new Error('RNG.D/RNG.H ausentes o no enteros.');
  }
  const tipoDte = Number(tdTexto);
  const desde = Number(desdeTexto);
  const hasta = Number(hastaTexto);
  if (!Number.isSafeInteger(tipoDte) || !Number.isSafeInteger(desde) || !Number.isSafeInteger(hasta)) {
    throw new Error('TD/RNG fuera del rango entero seguro.');
  }
  if (!fecha) throw new Error('Falta FA (fecha de autorización).');
  if (!isoValida(fecha)) throw new Error(`FA inválida (${fecha}); se espera AAAA-MM-DD.`);

  return {
    rut,
    tipoDte,
    desde,
    hasta,
    fecha,
    razonSocial,
    rsapk: {
      m: nodoTexto(rsapk.M),
      e: nodoTexto(rsapk.E),
    },
    rsask,
  };
}

function clavePrivadaDesdeRsask(rsask) {
  if (!rsask) throw new Error('Falta RSASK (llave privada del CAF).');

  if (typeof rsask === 'string' && rsask.includes('BEGIN')) {
    const pem = rsask.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).join('\n').trim();
    return { clave: crypto.createPrivateKey({ key: pem, format: 'pem' }), descripcion: 'PEM' };
  }

  const objeto = typeof rsask === 'object' ? rsask : null;
  if (objeto && nodoTexto(objeto['#text']).includes('BEGIN')) {
    const pem = nodoTexto(objeto['#text']).replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).join('\n').trim();
    return { clave: crypto.createPrivateKey({ key: pem, format: 'pem' }), descripcion: 'PEM (#text)' };
  }

  if (objeto && nodoTexto(objeto.M) && nodoTexto(objeto.E) && nodoTexto(objeto.D)) {
    const jwk = {
      kty: 'RSA',
      n: base64ABase64Url(nodoTexto(objeto.M)),
      e: base64ABase64Url(nodoTexto(objeto.E)),
      d: base64ABase64Url(nodoTexto(objeto.D)),
    };
    for (const [destino, origen] of [['p', 'P'], ['q', 'Q'], ['dp', 'DP'], ['dq', 'DQ'], ['qi', 'InverseQ']]) {
      const valor = nodoTexto(objeto[origen]);
      if (valor) jwk[destino] = base64ABase64Url(valor);
    }
    return { clave: crypto.createPrivateKey({ key: jwk, format: 'jwk' }), descripcion: 'componentes RSA' };
  }

  throw new Error('RSASK presente pero no es una llave PEM ni componentes RSA reconocibles.');
}

function verificarLlaveCaf(caf) {
  const { clave, descripcion } = clavePrivadaDesdeRsask(caf.rsask);

  let publica;
  if (caf.rsapk.m && caf.rsapk.e) {
    publica = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: base64ABase64Url(caf.rsapk.m),
        e: base64ABase64Url(caf.rsapk.e),
      },
      format: 'jwk',
    });
  } else {
    publica = crypto.createPublicKey(clave);
  }

  const datos = Buffer.from(`CAF-CHECK:${caf.tipoDte}:${caf.desde}-${caf.hasta}`, 'utf8');
  const firma = crypto.sign('RSA-SHA1', datos, clave);
  const verifica = crypto.verify('RSA-SHA1', datos, publica, firma);
  if (!verifica) {
    throw new Error('La llave RSASK no verifica contra el RSAPK del CAF (par inconsistente).');
  }
  return { descripcion, bits: clave.asymmetricKeyDetails?.modulusLength ?? null };
}

function verificarCaf(archivo, config) {
  const nombre = path.basename(archivo);
  let caf;
  try {
    caf = parsearCaf(leerTextoXml(archivo));
  } catch (error) {
    fallo(`${nombre}: no es un CAF válido (${error instanceof Error ? error.message : String(error)}).`);
    return;
  }

  let valido = true;
  const rutCaf = normalizarRut(caf.rut);

  if (!TIPOS_DTE.has(caf.tipoDte)) {
    fallo(`${nombre}: tipo de DTE ${caf.tipoDte} no certificable (aceptados: ${[...TIPOS_DTE].sort((a, b) => a - b).join(', ')}).`);
    valido = false;
  }
  if (caf.desde < 1 || caf.hasta < caf.desde) {
    fallo(`${nombre}: rango de folios inválido ${caf.desde}-${caf.hasta}.`);
    valido = false;
  }
  if (!rutCaf) {
    fallo(`${nombre}: RE "${caf.rut}" no es un RUT chileno válido.`);
    valido = false;
  }
  if (config.rutEmisor && rutCaf && rutCaf !== normalizarRut(config.rutEmisor)) {
    fallo(`${nombre}: RE ${rutCaf} no coincide con SII_RUT_EMISOR ${normalizarRut(config.rutEmisor)}.`);
    valido = false;
  }

  const hoy = hoyIso();
  const limite = sumarMeses(caf.fecha, MESES_VIGENCIA_CAF);
  if (caf.fecha > hoy) {
    fallo(`${nombre}: FA ${caf.fecha} es futura; un CAF no puede autorizar folios antes de su emisión.`);
    valido = false;
  } else if (hoy > limite) {
    fallo(`${nombre}: CAF vencido (FA ${caf.fecha}, el SII permite firmar hasta ${limite}).`);
    valido = false;
  } else {
    const dias = diasHasta(limite);
    if (dias <= DIAS_AVISO_VENCIMIENTO) {
      aviso(`${nombre}: el CAF vence en ${dias} días (último día ${limite}).`);
    }
  }

  let llave;
  try {
    llave = verificarLlaveCaf(caf);
  } catch (error) {
    fallo(`${nombre}: ${error instanceof Error ? error.message : String(error)}`);
    valido = false;
  }

  if (valido) {
    ok(`${nombre}: tipo ${caf.tipoDte}, folios ${caf.desde}-${caf.hasta} (${caf.hasta - caf.desde + 1}), FA ${caf.fecha}, vence ${limite}.`);
    info(`RE ${rutCaf}${caf.razonSocial ? ` · ${caf.razonSocial}` : ''} · llave ${llave?.descripcion ?? 'n/d'}${llave?.bits ? ` (${llave.bits} bits)` : ''}`);
  }
}

function verificarCafs(config, opciones) {
  const dir = path.resolve(opciones.cafDir || config.cafDir || DEFAULT_CAF_DIR);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    if (opciones.allowEmptyCaf) {
      aviso(`No existe el directorio de CAF (${dir}); se omite por --allow-empty-caf.`);
      return;
    }
    fallo(`No existe SII_CAF_DIR: ${dir}. Copie los CAF de certificación ahí o use --allow-empty-caf.`);
    return;
  }

  const archivos = recorrerArchivos(dir).filter(esCandidatoCaf);
  if (archivos.length === 0) {
    if (opciones.allowEmptyCaf) {
      aviso(`El directorio de CAF está vacío (${dir}); se omite por --allow-empty-caf.`);
      return;
    }
    fallo(`El directorio de CAF existe pero no tiene archivos: ${dir}.`);
    return;
  }

  const vistos = [];
  for (const archivo of archivos) {
    verificarCaf(archivo, config);
    try {
      const caf = parsearCaf(leerTextoXml(archivo));
      vistos.push({ archivo, tipoDte: caf.tipoDte, desde: caf.desde, hasta: caf.hasta });
    } catch {
      // Ya se reportó el fallo de parseo.
    }
  }

  const porTipo = new Map();
  for (const caf of vistos) {
    const lista = porTipo.get(caf.tipoDte) ?? [];
    lista.push(caf);
    porTipo.set(caf.tipoDte, lista);
  }
  for (const [tipo, lista] of porTipo) {
    lista.sort((a, b) => a.desde - b.desde);
    for (let i = 1; i < lista.length; i += 1) {
      if (lista[i].desde <= lista[i - 1].hasta) {
        aviso(
          `Tipo ${tipo}: rangos superpuestos entre ${path.basename(lista[i - 1].archivo)} ` +
          `(${lista[i - 1].desde}-${lista[i - 1].hasta}) y ${path.basename(lista[i].archivo)} (${lista[i].desde}-${lista[i].hasta}).`,
        );
      }
    }
  }
  if (vistos.length > 0) {
    ok(`CAF válidos: ${vistos.length}/${archivos.length} archivo(s) en ${dir}.`);
  } else {
    fallo(`Ningún CAF del directorio es válido (${archivos.length} archivo(s) en ${dir}).`);
  }
}

// --------------------------------------------------------------------------
// Conectividad
// --------------------------------------------------------------------------
function construirSobreSemilla() {
  return (
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
    'xmlns:def="http://DefaultNamespace"><soapenv:Header/><soapenv:Body>' +
    '<def:getSeed/>' +
    '</soapenv:Body></soapenv:Envelope>'
  );
}

function desescapar(texto) {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * El SII devuelve su XML escapado dentro de `getSeedReturn`, y los nodos pueden
 * traer prefijo de namespace (`<SII:RESP_BODY>`). Se busca en crudo y, si no
 * aparece, en el texto desescapado; el prefijo se tolera en ambos casos.
 */
function etiqueta(xml, nombre) {
  const patron = new RegExp(`<(?:[\\w.-]+:)?${nombre}>([\\s\\S]*?)</(?:[\\w.-]+:)?${nombre}>`, 'i');
  const match = patron.exec(xml) ?? patron.exec(desescapar(xml));
  if (!match) return '';
  return match[1].replace(/&#xd;|&#13;|&#10;|&#9;/g, '').trim();
}

async function verificarConectividad(config) {
  let url;
  try {
    url = new URL(config.baseUrl);
  } catch {
    fallo(`SII_BASE_URL inválida: ${config.baseUrl}`);
    return;
  }

  let alcanzable = false;
  try {
    const respuesta = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': SII_USER_AGENT },
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    alcanzable = true;
    info(`${config.baseUrl} respondió HTTP ${respuesta.status}.`);
    if (respuesta.status === 0 || respuesta.status >= 500) {
      aviso(`El host respondió ${respuesta.status}: puede ser un corte transitorio del SII.`);
    }
  } catch (error) {
    fallo(`No hay conectividad con ${config.baseUrl}: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (!alcanzable) return;

  try {
    const respuesta = await fetch(`${config.baseUrl}/DTEWS/CrSeed.jws`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml;charset=UTF-8',
        SOAPAction: '""',
        'User-Agent': SII_USER_AGENT,
      },
      body: construirSobreSemilla(),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    const xml = await respuesta.text();
    const estado = etiqueta(xml, 'ESTADO');
    const glosa = etiqueta(xml, 'GLOSA');
    const semilla = etiqueta(xml, 'SEMILLA');

    if (respuesta.ok && estado === '00' && semilla) {
      ok(`Semilla SOAP del SII recibida (ESTADO 00, ${semilla.length} dígitos; no se imprime la semilla).`);
    } else if (respuesta.ok && estado) {
      fallo(`El SII respondió ESTADO ${estado}${glosa ? `: ${glosa}` : ''} al pedir semilla.`);
    } else if (respuesta.status === 404) {
      aviso('CrSeed.jws respondió 404: confirme que SII_BASE_URL apunta al host correcto (maullín/palena).');
    } else {
      aviso(`Respuesta inesperada de CrSeed.jws: HTTP ${respuesta.status}.`);
    }
  } catch (error) {
    fallo(`Falló la petición de semilla: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// --------------------------------------------------------------------------
// Contrato de entorno
// --------------------------------------------------------------------------
function verificarContrato() {
  const ambienteBruto = (process.env.SII_ENV ?? '').trim();
  const alias = {
    certification: 'certification', certificacion: 'certification', cert: 'certification',
    maullin: 'certification', test: 'certification', testing: 'certification',
    production: 'production', produccion: 'production', prod: 'production', palena: 'production',
  };
  const ambiente = ambienteBruto ? alias[ambienteBruto.toLowerCase()] : 'certification';
  if (ambienteBruto && !ambiente) {
    fallo(`SII_ENV="${ambienteBruto}" no es válido. Use certification (maullín) o production (palena).`);
  }

  const baseUrlBruto = (process.env.SII_BASE_URL ?? '').trim();
  let baseUrl = BASE_URLS[ambiente ?? 'certification'];
  if (baseUrlBruto) {
    try {
      const url = new URL(baseUrlBruto);
      if (!/^https?:$/.test(url.protocol)) {
        fallo('SII_BASE_URL debe usar http(s).');
      } else {
        baseUrl = url.origin;
        const canonico = new URL(BASE_URLS[ambiente ?? 'certification']);
        if (url.host !== canonico.host) {
          aviso(`SII_BASE_URL (${url.host}) difiere del host canónico de ${ambiente} (${canonico.host}).`);
        }
        if (url.protocol === 'http:') aviso('SII_BASE_URL usa http: sólo válido para un mock local.');
      }
    } catch {
      fallo(`SII_BASE_URL="${baseUrlBruto}" no es una URL válida.`);
    }
  }

  const certPath = (process.env.SII_CERT_PATH ?? '').trim() || null;
  const certPfxBase64 = (process.env.SII_CERT_PFX_BASE64 ?? '').trim() || null;
  const passwordDefinida = process.env.SII_CERT_PASSWORD !== undefined;
  const cafDir = (process.env.SII_CAF_DIR ?? '').trim() || DEFAULT_CAF_DIR;
  const rutEmisor = normalizarRut(process.env.SII_RUT_EMISOR) || null;
  if (!rutEmisor && (process.env.SII_RUT_EMISOR ?? '').trim()) {
    fallo(`SII_RUT_EMISOR="${process.env.SII_RUT_EMISOR}" no tiene formato de RUT chileno.`);
  } else if (!rutEmisor) {
    aviso('SII_RUT_EMISOR no definido: no se cruzará el emisor entre certificado y CAF.');
  }

  if (certPfxBase64) {
    if (certPath) aviso('SII_CERT_PATH y SII_CERT_PFX_BASE64 definidos; se usa el base64.');
  } else if (!certPath) {
    fallo('Falta el certificado: defina SII_CERT_PATH o SII_CERT_PFX_BASE64.');
  }
  if (!passwordDefinida) fallo('Falta SII_CERT_PASSWORD.');

  const clave = process.env.SII_ENCRYPTION_KEY ?? '';
  if (clave.length !== 32) {
    const mensaje = `SII_ENCRYPTION_KEY debe tener 32 caracteres (actual: ${clave.length}); cifra CAF y certificado en la DB.`;
    if ((ambiente ?? 'certification') === 'production') fallo(mensaje);
    else aviso(mensaje);
  } else {
    ok('SII_ENCRYPTION_KEY tiene 32 caracteres.');
  }

  const timeoutBruto = process.env.SII_TIMEOUT_MS;
  const timeoutMs = timeoutBruto === undefined || timeoutBruto === ''
    ? DEFAULT_TIMEOUT_MS
    : Number(timeoutBruto);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    fallo(`SII_TIMEOUT_MS="${timeoutBruto}" no es un entero positivo.`);
  }

  ok(`SII_ENV=${ambiente ?? '(inválido)'} → ${baseUrl}`);

  return {
    environment: ambiente ?? 'certification',
    baseUrl,
    certSource: certPfxBase64 ? 'base64' : (certPath ? 'file' : null),
    certPath,
    certPfxBase64,
    certPassword: passwordDefinida ? String(process.env.SII_CERT_PASSWORD) : null,
    cafDir,
    rutEmisor,
    timeoutMs: Number.isSafeInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
  };
}

// --------------------------------------------------------------------------
// main
// --------------------------------------------------------------------------
async function main() {
  const opciones = parsearArgs(process.argv);
  usarJson = opciones.json;

  if (opciones.help) {
    console.log(`Verificación del ambiente de certificación SII

Uso: node scripts/sii-env-check.mjs [opciones]

Opciones:
  --network           Prueba además conectividad SOAP con el SII (semilla).
  --caf-dir=RUTA      Sobrescribe SII_CAF_DIR.
  --env-file=RUTA     Carga variables desde un .env explícito.
  --timeout-ms=MS     Timeout de red (default ${DEFAULT_TIMEOUT_MS}).
  --allow-empty-caf   No falla si no hay CAF en disco (CI sin folios).
  --json              Salida JSON para máquinas.
  -h, --help          Esta ayuda.

Variables:
  SII_ENV=certification|production
  SII_BASE_URL=https://maullin.sii.cl
  SII_CERT_PATH=./certs/sii/emisor.pfx
  SII_CERT_PASSWORD=...
  SII_CERT_PFX_BASE64=...   (alternativa a SII_CERT_PATH, para CI)
  SII_CAF_DIR=./certs/sii/caf
  SII_RUT_EMISOR=76123456-0
  SII_ENCRYPTION_KEY=<32 caracteres>
  SII_TIMEOUT_MS=30000
`);
    process.exit(0);
  }

  if (opciones.envFile) {
    if (!cargarEnvArchivo(path.resolve(opciones.envFile))) {
      console.error(`No existe el archivo indicado en --env-file: ${opciones.envFile}`);
      process.exit(1);
    }
  } else {
    // Mismo orden que Next.js: .env.local pisa a .env, y el entorno real manda.
    cargarEnvArchivo(path.resolve('.env.local'));
    cargarEnvArchivo(path.resolve('.env'));
  }

  if (!usarJson) {
    console.log('\n=== Ambiente SII: contrato de variables ===');
  }
  seccion('Contrato de entorno');
  const config = verificarContrato();
  if (opciones.cafDir) config.cafDir = opciones.cafDir;
  if (opciones.timeoutMs) config.timeoutMs = opciones.timeoutMs;

  if (!usarJson) console.log('\n=== Certificado digital ===');
  seccion('Certificado');
  verificarCertificado(config);

  if (!usarJson) console.log('\n=== CAF de certificación ===');
  seccion('CAF');
  verificarCafs(config, opciones);

  if (opciones.network) {
    if (!usarJson) console.log('\n=== Conectividad SII ===');
    seccion('Conectividad');
    await verificarConectividad(config);
  }

  const totalOk = reporte.ok.length;
  const totalAvisos = reporte.avisos.length;
  const totalFallos = reporte.fallos.length;
  const exitoso = totalFallos === 0;

  if (usarJson) {
    console.log(JSON.stringify({ exitoso, resumen: { ok: totalOk, avisos: totalAvisos, fallos: totalFallos }, ...reporte }, null, 2));
  } else {
    console.log('\n=== Resumen ===');
    console.log(`  OK: ${totalOk}   AVISOS: ${totalAvisos}   FALLOS: ${totalFallos}`);
    if (exitoso) {
      console.log('  RESULTADO: ambiente SII utilizable para certificación.\n');
    } else {
      console.log('  RESULTADO: hay fallos que impiden certificar. Corrija los puntos marcados como FALLO.\n');
    }
  }

  process.exitCode = exitoso ? 0 : 1;
}

main().catch((error) => {
  console.error(`\nError inesperado en la verificación: ${error instanceof Error ? error.stack : String(error)}`);
  process.exit(1);
});
