/**
 * Certificación — firma electrónica y timbre.
 *
 * Verifica criptográficamente (no sólo de forma textual) que:
 *   - el XMLDSig del `<Documento>` valida con el certificado y se cae si el XML se altera;
 *   - el `<FRMT>` del TED valida con la llave pública del CAF sobre los bytes exactos del `<DD>`;
 *   - el CAF se rechaza cuando el folio está fuera de rango (incluido el caso "CAF agotado"),
 *     cuando es de otro tipo, de otro emisor o está vencido (CAF-3-517).
 *
 * El certificado y el CAF son sintéticos (se generan al vuelo), así que la suite corre en
 * CI sin red y sin secretos productivos.
 *
 * @jest-environment node
 */
import { createPublicKey, verify as verificarRsa } from 'node:crypto';
import { SignedXml } from 'xml-crypto';
import { DOMParser } from '@xmldom/xmldom';

import { SiiSigner } from '@/lib/sii/signer';
import { SiiTedGenerator } from '@/lib/sii/ted';
import { SiiEngine } from '@/lib/sii/engine';
import { SiiCafParser, limiteVigenciaCaf, validarCafParaEmision } from '@/lib/sii/caf';
import { generateFacturaXml } from '@/lib/sii/templates/factura';
import type { DtePayload } from '@/lib/sii/types';
import { exigirDteValido } from '@/lib/sii/certificacion/asercciones';
import {
  CONFIG_EMISOR,
  RUT_EMISOR,
  cafVigente,
  certificadoDePrueba,
  generarCafXml,
  materialCaf,
  nuevoCertificadoDePrueba,
  payloadBoleta,
  payloadFactura,
} from '@/lib/sii/certificacion/fixtures';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn(() => ({})) }));

const certificado = certificadoDePrueba();
const CAF_FACTURA = cafVigente(33, 1, 200);
const CAF_BOLETA = cafVigente(39, 1, 200);

type MotorConCalculo = { calculateTaxes(payload: DtePayload): void };

function calcular(payload: DtePayload, folio: number): DtePayload {
  const motor = new SiiEngine() as unknown as MotorConCalculo;
  motor.calculateTaxes(payload);
  payload.Encabezado.Folio = folio;
  payload.Encabezado.RUTEmisor = RUT_EMISOR;
  return payload;
}

/** Verifica la `<Signature>` del documento con el certificado público. */
function firmaValida(xml: string, certPem = certificado.certPem): boolean {
  const doc = new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document;
  const firmas = doc.getElementsByTagName('Signature');
  if (firmas.length !== 1) return false;
  const verificador = new SignedXml({ publicCert: certPem });
  verificador.loadSignature(firmas.item(0) as Element);
  return verificador.checkSignature(xml);
}

describe('certificado PFX', () => {
  it('carga un PFX válido y expone RUT, razón social y vigencia', () => {
    const signer = new SiiSigner(certificado.pfxBase64, certificado.password);
    const info = signer.getCertificateInfo();
    expect(info.rut).toBe(RUT_EMISOR);
    expect(info.razonSocial).toContain('COMERCIAL AUSTRAL SPORT');
    expect(new Date(info.notAfter).getTime()).toBeGreaterThan(Date.now());
    expect(signer.getCertificatePem().length).toBeGreaterThan(500);
  });

  it('falla cerrado con password incorrecta', () => {
    expect(() => new SiiSigner(certificado.pfxBase64, 'password-incorrecta')).toThrow(
      /Error al procesar certificado PFX/,
    );
  });

  it('falla cerrado con un PFX corrupto', () => {
    expect(() => new SiiSigner(Buffer.from('no-es-un-pfx'), 'x')).toThrow(/Error al procesar certificado PFX/);
  });
});

describe('firma XMLDSig del Documento', () => {
  async function documentoFirmado(folio = 100): Promise<string> {
    const payload = calcular(payloadFactura(), folio);
    const ted = await SiiTedGenerator.generateTed(payload, CAF_FACTURA, false);
    const xml = generateFacturaXml(payload, CONFIG_EMISOR, ted);
    return new SiiSigner(certificado.pfxBase64, certificado.password).signXml(xml, 'Documento');
  }

  it('produce una firma verificable con el certificado', async () => {
    const firmado = await documentoFirmado();
    expect(firmaValida(firmado)).toBe(true);
  });

  it('referencia el Documento por su ID y usa rsa-sha1 + enveloped', async () => {
    const firmado = await documentoFirmado(101);
    expect(firmado).toContain('<Reference URI="#F101T33">');
    expect(firmado).toContain('http://www.w3.org/2000/09/xmldsig#rsa-sha1');
    expect(firmado).toContain('http://www.w3.org/2000/09/xmldsig#enveloped-signature');
    expect(firmado).toContain('<KeyValue><RSAKeyValue><Modulus>');
    expect(firmado).toContain('<X509Data><X509Certificate>');
  });

  it('cumple la forma de xmldsignature_v10.xsd (una transformada, KeyValue antes de X509Data)', async () => {
    const firmado = await documentoFirmado(102);
    exigirDteValido(
      'FIRMA_ESTRUCTURA',
      firmado,
      { firmado: true, tipoEsperado: 33, folioEsperado: 102 },
      payloadFactura(),
    );
    const transformadas = firmado.match(/<Transform /g) ?? [];
    expect(transformadas).toHaveLength(1);
  });

  it('detecta manipulación posterior a la firma', async () => {
    const firmado = await documentoFirmado(103);
    expect(firmaValida(firmado)).toBe(true);
    const alterado = firmado.replace('<MntTotal>71580</MntTotal>', '<MntTotal>71581</MntTotal>');
    expect(alterado).not.toBe(firmado);
    let verificada = true;
    try {
      verificada = firmaValida(alterado);
    } catch {
      verificada = false;
    }
    expect(verificada).toBe(false);
  });

  it('la firma de otro certificado no valida', async () => {
    const firmado = await documentoFirmado(104);
    const ajeno = nuevoCertificadoDePrueba().certPem;
    let verificada = true;
    try {
      verificada = firmaValida(firmado, ajeno);
    } catch {
      verificada = false;
    }
    expect(verificada).toBe(false);
  });

  it('normaliza a referencia numérica los caracteres fuera de ISO-8859-1 sin romper la firma', async () => {
    const payload = calcular(payloadFactura(), 105);
    payload.Encabezado.RznSocRecep = 'EMPRESA 🚀 SPA';
    const ted = await SiiTedGenerator.generateTed(payload, CAF_FACTURA, false);
    const xml = generateFacturaXml(payload, CONFIG_EMISOR, ted);
    const firmado = new SiiSigner(certificado.pfxBase64, certificado.password).signXml(xml, 'Documento');
    expect(firmado).toContain('&#128640;'); // 🚀 no existe en ISO-8859-1
    expect(firmaValida(firmado)).toBe(true);
  });
});

describe('timbre electrónico (TED)', () => {
  async function tedDe(payload: DtePayload, cafXml: string): Promise<string> {
    return SiiTedGenerator.generateTed(payload, cafXml, false);
  }

  it('el FRMT valida con la llave pública del CAF sobre los bytes del DD', async () => {
    const payload = calcular(payloadFactura(), 250);
    const ted = await tedDe(payload, CAF_FACTURA);
    const dd = /<DD>[\s\S]*<\/DD>/.exec(ted)?.[0] ?? '';
    const frmt = /<FRMT algoritmo="SHA1withRSA">([^<]+)<\/FRMT>/.exec(ted)?.[1] ?? '';

    expect(dd).toContain(`<RE>${RUT_EMISOR}</RE>`);
    expect(dd).toContain('<TD>33</TD>');
    expect(dd).toContain('<F>250</F>');
    expect(dd).toContain('<FE>2026-11-20</FE>');
    expect(dd).toContain('<MNT>71580</MNT>');
    expect(dd).toMatch(/<TSTED>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}<\/TSTED>/);
    expect(frmt.length).toBeGreaterThan(40);

    const publica = createPublicKey({
      key: Buffer.from(materialCaf().publicKeyDerBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const valida = verificarRsa('sha1', Buffer.from(dd, 'latin1'), publica, Buffer.from(frmt, 'base64'));
    expect(valida).toBe(true);
  });

  it('si cambia un dato del DD el timbre deja de validar', async () => {
    const payload = calcular(payloadFactura(), 251);
    const ted = await tedDe(payload, CAF_FACTURA);
    const dd = /<DD>[\s\S]*<\/DD>/.exec(ted)?.[0] ?? '';
    const frmt = /<FRMT algoritmo="SHA1withRSA">([^<]+)<\/FRMT>/.exec(ted)?.[1] ?? '';
    const publica = createPublicKey({
      key: Buffer.from(materialCaf().publicKeyDerBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const alterado = dd.replace('<MNT>71580</MNT>', '<MNT>71581</MNT>');
    expect(verificarRsa('sha1', Buffer.from(alterado, 'latin1'), publica, Buffer.from(frmt, 'base64'))).toBe(false);
  });

  it('pliega a ASCII los acentos del nombre del ítem en IT1 (el lector del SII pierde bytes >127)', async () => {
    const payload = calcular(payloadBoleta(), 252);
    payload.Detalles[0].NmbItem = 'ZAPATILLA NIÑO EDICIÓN';
    const ted = await tedDe(payload, CAF_BOLETA);
    const it1 = /<IT1>([^<]*)<\/IT1>/.exec(ted)?.[1] ?? '';
    expect(it1).toBe('ZAPATILLA NINO EDICION');
  });

  it('falla si el CAF no trae llave privada', async () => {
    const sinLlave = CAF_FACTURA.replace(/<RSASK>[\s\S]*<\/RSASK>/, '<RSASK></RSASK>');
    const payload = calcular(payloadFactura(), 253);
    await expect(tedDe(payload, sinLlave)).rejects.toThrow(/llave privada/i);
  });

  it('el TED incluye el fragmento <CAF> original byte a byte', async () => {
    const payload = calcular(payloadFactura(), 254);
    const parseado = SiiCafParser.parse(CAF_FACTURA);
    const ted = await tedDe(payload, CAF_FACTURA);
    expect(ted).toContain(parseado.cafFragment);
  });
});

describe('validación del CAF antes de timbrar', () => {
  const caf = SiiCafParser.parse(CAF_FACTURA);

  it('acepta un folio dentro del rango y dentro de la vigencia', () => {
    expect(
      validarCafParaEmision(caf, {
        tipoDte: 33,
        folio: 1,
        fechaFirma: '2026-11-20',
        rutEmisor: RUT_EMISOR,
      }),
    ).toEqual([]);
  });

  it('detecta folio bajo el rango (LOCAL-FOLIO)', () => {
    const problemas = validarCafParaEmision(caf, {
      tipoDte: 33,
      folio: 0,
      fechaFirma: '2026-11-20',
      rutEmisor: RUT_EMISOR,
    });
    expect(problemas.map((p) => p.codigo)).toEqual(['LOCAL-FOLIO']);
    expect(problemas[0].mensaje).toMatch(/fuera del rango autorizado 1-200/);
  });

  it('detecta CAF agotado: el folio siguiente al último autorizado', () => {
    const problemas = validarCafParaEmision(caf, {
      tipoDte: 33,
      folio: 201,
      fechaFirma: '2026-11-20',
      rutEmisor: RUT_EMISOR,
    });
    expect(problemas.map((p) => p.codigo)).toEqual(['LOCAL-FOLIO']);
  });

  it('detecta CAF de otro tipo de documento', () => {
    const problemas = validarCafParaEmision(caf, {
      tipoDte: 61,
      folio: 10,
      fechaFirma: '2026-11-20',
      rutEmisor: RUT_EMISOR,
    });
    expect(problemas.map((p) => p.codigo)).toEqual(['LOCAL-TIPO']);
  });

  it('detecta CAF de otro contribuyente', () => {
    const problemas = validarCafParaEmision(caf, {
      tipoDte: 33,
      folio: 10,
      fechaFirma: '2026-11-20',
      rutEmisor: '77777777-7',
    });
    expect(problemas.map((p) => p.codigo)).toEqual(['LOCAL-RE']);
  });

  it('normaliza puntos y ceros del RUT al comparar el emisor del CAF', () => {
    const conPuntos = generarCafXml({ tipoDte: 33, desde: 1, hasta: 10, rut: '076.234.567-6' });
    expect(
      validarCafParaEmision(SiiCafParser.parse(conPuntos), {
        tipoDte: 33,
        folio: 5,
        fechaFirma: '2026-11-20',
        rutEmisor: '76234567-6',
      }),
    ).toEqual([]);
  });

  it('acepta el último día de vigencia de 6 meses', () => {
    expect(limiteVigenciaCaf('2026-11-01')).toBe('2027-05-01');
    expect(
      validarCafParaEmision(caf, {
        tipoDte: 33,
        folio: 10,
        fechaFirma: '2027-05-01',
        rutEmisor: RUT_EMISOR,
      }),
    ).toEqual([]);
  });

  it('rechaza el día siguiente al plazo con el código CAF-3-517 del SII', () => {
    const problemas = validarCafParaEmision(caf, {
      tipoDte: 33,
      folio: 10,
      fechaFirma: '2027-05-02',
      rutEmisor: RUT_EMISOR,
    });
    expect(problemas.map((p) => p.codigo)).toEqual(['CAF-3-517']);
  });

  it('rechaza un CAF con <FA> inválida', () => {
    const invalido = CAF_FACTURA.replace('<FA>2026-11-01</FA>', '<FA>01-11-2026</FA>');
    expect(() => SiiCafParser.parse(invalido)).toThrow(/FA inválida/);
  });

  it('rechaza un CAF sin sección AUTORIZACION', () => {
    expect(() => SiiCafParser.parse('<CAF></CAF>')).toThrow(/AUTORIZACION/);
  });
});
