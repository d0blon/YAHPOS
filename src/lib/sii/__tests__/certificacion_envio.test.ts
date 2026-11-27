/**
 * Certificación — sobre de envío (EnvioDTE / EnvioBOLETA) y transporte.
 *
 * Cubre lo que el SII revisa antes de mirar el DTE: carátula con resolución real,
 * subtotales por tipo, `SetDTE` firmado y cada `Documento` re-firmado dentro del sobre
 * (la C14N inclusiva hereda namespaces, así que la firma calculada antes de envolver
 * deja de verificar). Además valida el multipart que espera `DTEUpload`.
 *
 * @jest-environment node
 */
import { SignedXml } from 'xml-crypto';
import { DOMParser } from '@xmldom/xmldom';

import { generateEnvioXml, enviarAlSII } from '@/lib/sii/envio';
import { SiiSigner } from '@/lib/sii/signer';
import { SiiTedGenerator } from '@/lib/sii/ted';
import { bytesLatin1, normalizarLatin1 } from '@/lib/sii/encoding';
import { dividirRut } from '@/lib/sii/rut';
import { generateFacturaXml } from '@/lib/sii/templates/factura';
import { generateBoletaXml } from '@/lib/sii/templates/boleta';
import type { SiiConfig } from '@/lib/sii/types';
import { exigirEnvioValido } from '@/lib/sii/certificacion/asercciones';
import { instalarSiiFalso, type SiiFalso } from '@/lib/sii/certificacion/mock-sii';
import {
  CONFIG_EMISOR,
  cafVigente,
  certificadoDePrueba,
  payloadBoleta,
  payloadFactura,
} from '@/lib/sii/certificacion/fixtures';

const certificado = certificadoDePrueba();
const configConFirma: SiiConfig = {
  ...CONFIG_EMISOR,
  pfxPath: certificado.pfxBase64,
  pfxPassword: certificado.password,
};

async function dteFactura(folio = 1): Promise<string> {
  const payload = payloadFactura();
  payload.Encabezado.Folio = folio;
  payload.Encabezado.RUTEmisor = CONFIG_EMISOR.rutEmisor;
  const ted = await SiiTedGenerator.generateTed(payload, cafVigente(33), false);
  const xml = generateFacturaXml(payload, configConFirma, ted);
  return new SiiSigner(configConFirma.pfxPath!, configConFirma.pfxPassword!).signXml(xml, 'Documento');
}

async function dteBoleta(folio = 1): Promise<string> {
  const payload = payloadBoleta();
  payload.Encabezado.Folio = folio;
  payload.Encabezado.RUTEmisor = CONFIG_EMISOR.rutEmisor;
  const ted = await SiiTedGenerator.generateTed(payload, cafVigente(39), false);
  const xml = generateBoletaXml(payload, configConFirma, ted);
  return new SiiSigner(configConFirma.pfxPath!, configConFirma.pfxPassword!).signXml(xml, 'Documento');
}

function firmas(xml: string): Element[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document;
  return Array.from({ length: doc.getElementsByTagName('Signature').length }, (_, i) =>
    doc.getElementsByTagName('Signature').item(i),
  ) as Element[];
}

describe('carátula y estructura del sobre', () => {
  /** DTE mínimo para probar la carátula sin firmar nada. */
  const DTE_MINIMO =
    '<DTE><Documento><Encabezado><IdDoc><TipoDTE>33</TipoDTE><Folio>1</Folio></IdDoc></Encabezado></Documento></DTE>';

  it('un DTE de factura viaja en <EnvioDTE> con EnvioDTE_v10.xsd', async () => {
    const envio = generateEnvioXml([await dteFactura()], CONFIG_EMISOR, CONFIG_EMISOR.rutEmisor);
    expect(envio).toContain('<EnvioDTE');
    expect(envio).toContain('EnvioDTE_v10.xsd');
    expect(envio).toContain('<RutEmisor>76234567-6</RutEmisor>');
    expect(envio).toContain(`<FchResol>${CONFIG_EMISOR.fchResol}</FchResol>`);
    expect(envio).toContain(`<NroResol>${CONFIG_EMISOR.nroResol}</NroResol>`);
    expect(envio).toContain(`<RutReceptor>60803000-K</RutReceptor>`); // el receptor de la carátula es el SII
    exigirEnvioValido('ENVIO_DTE', envio, { tiposEsperados: [33] });
  });

  it('una boleta viaja en <EnvioBOLETA> con EnvioBOLETA_v11.xsd', async () => {
    const envio = generateEnvioXml([await dteBoleta()], CONFIG_EMISOR, CONFIG_EMISOR.rutEmisor);
    expect(envio).toContain('<EnvioBOLETA');
    expect(envio).toContain('EnvioBOLETA_v11.xsd');
    exigirEnvioValido('ENVIO_BOLETA', envio, { tiposEsperados: [39] });
  });

  it('cuenta los subtotales cuando el sobre mezcla tipos', async () => {
    const envio = generateEnvioXml(
      [await dteBoleta(1), await dteBoleta(2), await dteFactura(3)],
      CONFIG_EMISOR,
      CONFIG_EMISOR.rutEmisor,
    );
    expect(envio).toContain('<SubTotDTE><TpoDTE>39</TpoDTE><NroDTE>2</NroDTE></SubTotDTE>');
    expect(envio).toContain('<SubTotDTE><TpoDTE>33</TpoDTE><NroDTE>1</NroDTE></SubTotDTE>');
    exigirEnvioValido('ENVIO_MIXTO', envio, { tiposEsperados: [39, 33] });
  });

  it('falla cerrado si falta FchResol: un valor inventado rechaza el envío completo', () => {
    const config: SiiConfig = { ...CONFIG_EMISOR, fchResol: undefined };
    expect(() => generateEnvioXml([DTE_MINIMO], config, CONFIG_EMISOR.rutEmisor)).toThrow(/Falta FchResol/);
  });

  it('falla cerrado si falta NroResol', () => {
    const config: SiiConfig = { ...CONFIG_EMISOR, nroResol: undefined };
    expect(() => generateEnvioXml([DTE_MINIMO], config, CONFIG_EMISOR.rutEmisor)).toThrow(/Falta NroResol/);
  });

  it('rechaza una FchResol que no es fecha real', () => {
    const config: SiiConfig = { ...CONFIG_EMISOR, fchResol: '2026-02-30' };
    expect(() => generateEnvioXml([DTE_MINIMO], config, CONFIG_EMISOR.rutEmisor)).toThrow(/FchResol inválida/);
  });

  it('rechaza un NroResol negativo', () => {
    const config: SiiConfig = { ...CONFIG_EMISOR, nroResol: -1 };
    expect(() => generateEnvioXml([DTE_MINIMO], config, CONFIG_EMISOR.rutEmisor)).toThrow(/NroResol inválida/);
  });
});

describe('firmas dentro del sobre', () => {
  it('re-firma cada Documento al envolverlo y la firma sigue verificando', async () => {
    const factura = await dteFactura(10);
    // La firma previa queda colgada del <DTE> original: al envolver se descarta y se
    // vuelve a firmar dentro del sobre, donde cambia el contexto de namespaces.
    const envio = generateEnvioXml([factura], configConFirma, CONFIG_EMISOR.rutEmisor);
    expect((envio.match(/<Signature /g) ?? [])).toHaveLength(1);

    const doc = new DOMParser().parseFromString(envio, 'text/xml') as unknown as Document;
    const firma = doc.getElementsByTagName('Signature').item(0) as Element;
    const verificador = new SignedXml({ publicCert: certificado.certPem });
    verificador.loadSignature(firma);
    expect(verificador.checkSignature(envio)).toBe(true);
    expect(envio).toContain('<Reference URI="#F10T33">');

    const firmadoSet = new SiiSigner(configConFirma.pfxPath!, configConFirma.pfxPassword!).signXml(envio, 'SetDTE');
    expect(firmas(firmadoSet)).toHaveLength(2);
    exigirEnvioValido('ENVIO_FIRMADO', firmadoSet, { tiposEsperados: [33], firmado: true });
  });

  it('el sobre firmado valida con dos firmas: Documento y SetDTE', async () => {
    const envio = generateEnvioXml([await dteFactura(11), await dteBoleta(12)], configConFirma, CONFIG_EMISOR.rutEmisor);
    const firmado = new SiiSigner(configConFirma.pfxPath!, configConFirma.pfxPassword!).signXml(envio, 'SetDTE');
    exigirEnvioValido('ENVIO_DOS_FIRMAS', firmado, { tiposEsperados: [33, 39], firmado: true });
    const doc = new DOMParser().parseFromString(firmado, 'text/xml') as unknown as Document;
    const ids = ['F11T33', 'F12T39'];
    for (const id of ids) {
      const refs = [...firmado.matchAll(/<Reference URI="#([^"]+)"/g)].map((m) => m[1]);
      expect(refs).toContain(id);
    }
    expect(doc.getElementsByTagName('Signature').length).toBe(3);
  });
});

describe('transporte al SII (multipart de DTEUpload)', () => {
  let sii: SiiFalso | null = null;
  afterEach(() => {
    sii?.restaurar();
    sii = null;
  });

  it('envía rutSender/dvSender/rutCompany/dvCompany, cookie TOKEN y el archivo', async () => {
    sii = instalarSiiFalso('aceptado');
    const envio = generateEnvioXml([await dteFactura(20)], CONFIG_EMISOR, CONFIG_EMISOR.rutEmisor);
    const respuesta = await enviarAlSII(envio, 'ENVIO_DTE_33_F20.xml', 'TOKEN-REAL-123', 'certification');

    expect(respuesta.success).toBe(true);
    expect(respuesta.trackId).toBe('1234567890');

    const llamada = sii.llamadas.find((l) => l.servicio === 'DTEUpload');
    expect(llamada?.url).toBe('https://maullin.sii.cl/cgi_dte/UPL/DTEUpload');
    expect(llamada?.campos).toEqual({
      rutSender: '76234567',
      dvSender: '6',
      rutCompany: '76234567',
      dvCompany: '6',
    });
    expect(llamada?.cabeceras?.Cookie).toBe('TOKEN=TOKEN-REAL-123');
    expect(llamada?.cabeceras?.['User-Agent']).toContain('PROG 1.0');
    expect(llamada?.archivo).toContain('<EnvioDTE');
  });

  it('acepta un RUT con puntos en la carátula y lo parte sin puntos', async () => {
    sii = instalarSiiFalso('aceptado');
    const envio = generateEnvioXml([await dteFactura(21)], CONFIG_EMISOR, CONFIG_EMISOR.rutEmisor).replace(
      '<RutEmisor>76234567-6</RutEmisor>',
      '<RutEmisor>76.234.567-6</RutEmisor>',
    );
    await enviarAlSII(envio, 'ENVIO.xml', 'TOKEN', 'certification');
    const llamada = sii.llamadas.find((l) => l.servicio === 'DTEUpload');
    expect(llamada?.campos?.rutCompany).toBe('76234567');
  });

  it('usa palena en producción y maullin en certificación', async () => {
    sii = instalarSiiFalso('aceptado');
    const envio = generateEnvioXml([await dteFactura(22)], CONFIG_EMISOR, CONFIG_EMISOR.rutEmisor);
    await enviarAlSII(envio, 'ENVIO.xml', 'TOKEN', 'production');
    expect(sii.llamadas.find((l) => l.servicio === 'DTEUpload')?.url).toContain('palena.sii.cl');
  });

  it('no envía un XML con caracteres fuera de ISO-8859-1 (los bytes no coincidirían con la firma)', async () => {
    const envio = generateEnvioXml([await dteFactura(23)], CONFIG_EMISOR, CONFIG_EMISOR.rutEmisor).replace(
      'COMERCIAL AUSTRAL SPORT LIMITADA',
      'COMERCIAL AUSTRAL 🚀 LIMITADA',
    );
    sii = instalarSiiFalso('aceptado');
    await expect(enviarAlSII(envio, 'ENVIO.xml', 'TOKEN')).rejects.toThrow(/ISO-8859-1/);
    expect(sii.llamadas).toHaveLength(0);
  });
});

describe('codificación y RUT', () => {
  it('bytesLatin1 rechaza un carácter que no existe en el charset', () => {
    expect(() => bytesLatin1('PRECIO € 10', 'prueba')).toThrow(/no existe en ISO-8859-1/);
  });

  it('normalizarLatin1 convierte el carácter en referencia numérica sin perder texto', () => {
    expect(normalizarLatin1('A 🚀 B', 'prueba')).toBe('A &#128640; B');
  });

  it('dividirRut separa número y DV tolerando puntos y k minúscula', () => {
    expect(dividirRut('76.234.567-6')).toEqual({ numero: '76234567', dv: '6' });
    expect(dividirRut('12345678-k')).toEqual({ numero: '12345678', dv: 'K' });
  });

  it('dividirRut rechaza un RUT sin guion', () => {
    expect(() => dividirRut('762345676')).toThrow(/RUT del emisor inválido/);
  });
});
