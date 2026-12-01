#!/usr/bin/env node
/**
 * Genera material SINTÉTICO para probar el ambiente SII en desarrollo/CI.
 *
 * NO SIRVE PARA CERTIFICAR ANTE EL SII: el certificado es autofirmado y los CAF
 * son inventados (el SII nunca los emitió). Su único objetivo es que
 * `scripts/sii-env-check.mjs` pueda validar el flujo de carga, vigencia y firma
 * sin exigir un certificado real ni folios reales.
 *
 * Salida por defecto: certs/sii/dev/  (ignorado por git)
 *   emisor.pfx        PKCS#12 autofirmado con CN = RUT del emisor
 *   caf/CAF_<tipo>_dev.xml
 *   LEEME.txt
 *
 * Uso:
 *   node scripts/sii-dev-fixtures.mjs
 *   node scripts/sii-dev-fixtures.mjs --out=./certs/sii/dev --rut=76123456-0 --password=dev-only
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import forge from 'node-forge';

function parsearArgs(argv) {
  const opciones = {
    out: './certs/sii/dev',
    rut: '76123456-0',
    password: 'dev-only',
    tipos: [33, 39, 41, 52, 56, 61],
    folios: 100,
  };
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--out=')) opciones.out = arg.slice('--out='.length);
    else if (arg.startsWith('--rut=')) opciones.rut = arg.slice('--rut='.length);
    else if (arg.startsWith('--password=')) opciones.password = arg.slice('--password='.length);
    else if (arg.startsWith('--folios=')) opciones.folios = Number(arg.slice('--folios='.length));
    else if (arg === '--help' || arg === '-h') {
      console.log('Uso: node scripts/sii-dev-fixtures.mjs [--out=RUTA] [--rut=RUT] [--password=CLAVE] [--folios=N]');
      process.exit(0);
    } else {
      console.error(`Argumento no reconocido: ${arg}`);
      process.exit(1);
    }
  }
  return opciones;
}

function dvDeRut(cuerpo) {
  let suma = 0;
  let factor = 2;
  for (const digito of String(cuerpo).split('').reverse()) {
    suma += Number(digito) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
}

function normalizarRut(valor) {
  const limpio = String(valor).replace(/[^0-9kK]/g, '').toUpperCase();
  const dv = limpio.slice(-1);
  const cuerpo = limpio.slice(0, -1);
  if (!/^\d{6,}$/.test(cuerpo) || !/^[0-9K]$/.test(dv)) {
    throw new Error(`RUT inválido: ${valor}`);
  }
  if (dvDeRut(cuerpo) !== dv) {
    throw new Error(`RUT inválido: ${valor} (el DV correcto es ${dvDeRut(cuerpo)}).`);
  }
  return `${cuerpo}-${dv}`;
}

/** Entero RSA (hex) → base64 sin signo, como lo exige el RSAPK del CAF. */
function bigIntABase64(hex) {
  let limpio = hex.toLowerCase();
  if (limpio.length % 2 !== 0) limpio = `0${limpio}`;
  while (limpio.length > 2 && limpio.startsWith('00')) limpio = limpio.slice(2);
  return Buffer.from(limpio, 'hex').toString('base64');
}

function generarCertificadoAutofirmado(rut, razonSocial) {
  const llaves = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = llaves.publicKey;
  cert.serialNumber = `00${Date.now().toString(16).slice(-12)}`;
  cert.validity.notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000);
  cert.validity.notAfter = new Date(Date.now() + 730 * 24 * 60 * 60 * 1000);

  const atributos = [
    { name: 'commonName', value: `${razonSocial} ${rut}` },
    { name: 'organizationName', value: razonSocial },
    { name: 'organizationalUnitName', value: 'Certificacion SII (sintetico)' },
    { name: 'countryName', value: 'CL' },
  ];
  cert.setSubject(atributos);
  cert.setIssuer(atributos);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', clientAuth: true },
    { name: 'subjectKeyIdentifier' },
  ]);
  cert.sign(llaves.privateKey, forge.md.sha256.create());

  return { llaves, cert };
}

function xmlCaf({ rut, razonSocial, tipoDte, desde, hasta, fecha, llaves }) {
  const base64Publica = bigIntABase64(llaves.publicKey.n.toString(16));
  const exponente = bigIntABase64(llaves.publicKey.e.toString(16));
  const pem = forge.pki.privateKeyToPem(llaves.privateKey)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((linea) => linea.trim())
    .join('\n')
    .trim();

  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<AUTORIZACION>
<CAF version="1.0">
<DA>
<RE>${rut}</RE>
<RS>${razonSocial}</RS>
<TD>${tipoDte}</TD>
<RNG><D>${desde}</D><H>${hasta}</H></RNG>
<FA>${fecha}</FA>
<RSAPK><M>${base64Publica}</M><E>${exponente}</E></RSAPK>
<IDK>DEV-${tipoDte}</IDK>
</DA>
<FRMA algoritmo="SHA1withRSA">CAF-SINTETICO-NO-VALIDO-ANTE-EL-SII</FRMA>
</CAF>
<RSASK>${pem}</RSASK>
</AUTORIZACION>
`;
}

function main() {
  const opciones = parsearArgs(process.argv);
  const rut = normalizarRut(opciones.rut);
  const razonSocial = 'YAHPOS DEV SPA';
  const outDir = path.resolve(opciones.out);
  const cafDir = path.join(outDir, 'caf');
  fs.mkdirSync(cafDir, { recursive: true });

  console.log('Generando certificado autofirmado (sintético, NO válido ante el SII)...');
  const { llaves, cert } = generarCertificadoAutofirmado(rut, razonSocial);
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(llaves.privateKey, [cert], opciones.password, {
    algorithm: '3des',
  });
  const pfx = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');
  const pfxPath = path.join(outDir, 'emisor.pfx');
  fs.writeFileSync(pfxPath, pfx);

  const fecha = new Date().toISOString().slice(0, 10);
  console.log('Generando CAF sintéticos...');
  for (const tipoDte of opciones.tipos) {
    const xml = xmlCaf({
      rut,
      razonSocial,
      tipoDte,
      desde: 1,
      hasta: opciones.folios,
      fecha,
      llaves,
    });
    const archivo = path.join(cafDir, `CAF_${tipoDte}_dev.xml`);
    fs.writeFileSync(archivo, xml, 'latin1');
    console.log(`  ${path.relative(process.cwd(), archivo)}`);
  }

  fs.writeFileSync(
    path.join(outDir, 'LEEME.txt'),
    [
      'MATERIAL SINTETICO DE DESARROLLO - NO SIRVE PARA CERTIFICAR ANTE EL SII.',
      '',
      'El certificado es autofirmado y los CAF son inventados: el SII nunca los emitió.',
      'Este directorio está ignorado por git. No copie estos archivos a producción.',
      '',
      `RUT emisor: ${rut}`,
      `Contraseña del PFX: ${opciones.password}`,
      '',
      'Verificar el entorno:',
      `  SII_ENV=certification SII_CERT_PATH=${path.relative(process.cwd(), pfxPath)} \\`,
      `  SII_CERT_PASSWORD=${opciones.password} SII_CAF_DIR=${path.relative(process.cwd(), cafDir)} \\`,
      `  SII_RUT_EMISOR=${rut} SII_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef \\`,
      '  node scripts/sii-env-check.mjs',
      '',
    ].join('\n'),
    'utf8',
  );

  console.log('');
  console.log(`Listo. PFX: ${path.relative(process.cwd(), pfxPath)} (password: ${opciones.password})`);
  console.log(`CAF: ${path.relative(process.cwd(), cafDir)}`);
  console.log('');
  console.log('Ejecute la verificación con:');
  console.log(`  SII_ENV=certification \\`);
  console.log(`  SII_CERT_PATH=${path.relative(process.cwd(), pfxPath)} \\`);
  console.log(`  SII_CERT_PASSWORD=${opciones.password} \\`);
  console.log(`  SII_CAF_DIR=${path.relative(process.cwd(), cafDir)} \\`);
  console.log(`  SII_RUT_EMISOR=${rut} \\`);
  console.log('  SII_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef \\');
  console.log('  node scripts/sii-env-check.mjs');
}

main();
