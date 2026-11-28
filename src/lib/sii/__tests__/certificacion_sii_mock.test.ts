/**
 * Certificación — integración con el SII simulado.
 *
 * Recorre el flujo completo del motor (emitir → firmar → armar sobre → DTEUpload →
 * consultar estado → persistir) contra un SII falso, cubriendo los siete escenarios de
 * respuesta que el SII puede dar en certificación: aceptado, aceptado con reparos,
 * rechazado, error de firma, error de esquema, track id inválido y timeout.
 *
 * Nada sale a la red: cualquier URL fuera del mock hace fallar el caso.
 *
 * @jest-environment node
 */
import { SignedXml } from 'xml-crypto';
import { DOMParser } from '@xmldom/xmldom';

import { SiiEngine } from '@/lib/sii/engine';
import { parsearRespuestaRecepcion } from '@/lib/sii/recepcion';
import { parsearEstadoSii } from '@/lib/sii/aceptacion';
import type { DtePayload, SiiConfig } from '@/lib/sii/types';
import { SupabaseFalso, sembrarTienda } from '@/lib/sii/certificacion/supabase-falso';
import {
  DESCRIPCION_ESCENARIO,
  ESCENARIOS_SII,
  instalarSiiFalso,
  respuestaConsulta,
  respuestaConsultaContadores,
  respuestaRecepcion,
  type EscenarioSii,
  type SiiFalso,
} from '@/lib/sii/certificacion/mock-sii';
import { exigirDteValido, exigirEnvioValido } from '@/lib/sii/certificacion/asercciones';
import {
  CONFIG_EMISOR,
  FECHA_EMISION,
  cafVigente,
  certificadoDePrueba,
  generarCafXml,
  payloadBoleta,
  payloadFactura,
} from '@/lib/sii/certificacion/fixtures';

const mockEstado: { db: SupabaseFalso } = { db: new SupabaseFalso() };
jest.mock('@supabase/supabase-js', () => ({ createClient: () => mockEstado.db }));

const STORE = 'tienda-certificacion';
const certificado = certificadoDePrueba();

function configMotor(extra: Partial<SiiConfig> = {}): SiiConfig {
  return {
    ...CONFIG_EMISOR,
    pfxPath: certificado.pfxBase64,
    pfxPassword: certificado.password,
    ...extra,
  };
}

function motorConCaf(extra: Partial<SiiConfig> = {}, folios?: { tipoDte: number; desde: number; hasta: number; proximo: number; cafXml: string }[]): SiiEngine {
  mockEstado.db = new SupabaseFalso();
  sembrarTienda(
    mockEstado.db,
    STORE,
    folios ?? [
      { tipoDte: 33, desde: 1, hasta: 200, proximo: 1, cafXml: cafVigente(33) },
      { tipoDte: 39, desde: 1, hasta: 200, proximo: 1, cafXml: cafVigente(39) },
    ],
    {
      rut_emisor: CONFIG_EMISOR.rutEmisor,
      razon_social: CONFIG_EMISOR.razonSocial,
      giro: CONFIG_EMISOR.giro,
      acteco: CONFIG_EMISOR.acteco,
      direccion: CONFIG_EMISOR.direccion,
      comuna: CONFIG_EMISOR.comuna,
      ciudad: CONFIG_EMISOR.ciudad,
      environment: 'certification',
      fch_resol: CONFIG_EMISOR.fchResol,
      nro_resol: CONFIG_EMISOR.nroResol,
    },
  );
  return new SiiEngine(configMotor(extra));
}

async function emitir(motor: SiiEngine, payload: DtePayload = payloadFactura()) {
  return motor.emitirDocumento(payload, STORE);
}

function firmaDeDocumentoValida(xml: string): boolean {
  const doc = new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document;
  const firmas = doc.getElementsByTagName('Signature');
  if (firmas.length === 0) return false;
  try {
    const verificador = new SignedXml({ publicCert: certificado.certPem });
    verificador.loadSignature(firmas.item(0) as Element);
    return verificador.checkSignature(xml);
  } catch {
    return false;
  }
}

describe('parsers de las respuestas del SII', () => {
  it.each(ESCENARIOS_SII.filter((escenario) => escenario !== 'timeout'))(
    'interpreta la recepción de %s',
    (escenario: EscenarioSii) => {
      const respuesta = parsearRespuestaRecepcion(respuestaRecepcion(escenario));
      switch (escenario) {
        case 'error_firma':
        case 'error_esquema':
          expect(respuesta.success).toBe(false);
          expect(respuesta.status).toBe(escenario === 'error_firma' ? '7' : '8');
          expect(respuesta.error).toMatch(/SII STATUS/);
          break;
        default:
          expect(respuesta.success).toBe(true);
          expect(respuesta.trackId).toBe('1234567890');
      }
    },
  );

  it('STATUS 0 sin TRACKID no se acepta como recepción', () => {
    const respuesta = parsearRespuestaRecepcion('<RECEPCIONDTE><STATUS>0</STATUS></RECEPCIONDTE>');
    expect(respuesta.success).toBe(false);
    expect(respuesta.error).toMatch(/sin TRACKID/);
  });

  it('una respuesta que no es XML del SII no se interpreta como éxito', () => {
    const respuesta = parsearRespuestaRecepcion('<html>Portal caído</html>');
    expect(respuesta.success).toBe(false);
    expect(respuesta.error).toMatch(/no reconocida/);
  });

  it.each([
    ['aceptado', 'ACEPTADO'],
    ['aceptado_con_reparos', 'ACEPTADO'],
    ['rechazado', 'RECHAZADO'],
    ['track_invalido', 'DESCONOCIDO'],
  ] as Array<[EscenarioSii, string]>)('clasifica la consulta de %s como %s', (escenario, veredicto) => {
    const estado = parsearEstadoSii(respuestaConsulta(escenario));
    expect(estado.veredicto).toBe(veredicto);
  });

  it('track id inválido se reporta con el código 002 del SII', () => {
    const estado = parsearEstadoSii(respuestaConsulta('track_invalido'));
    expect(estado.consultaOk).toBe(false);
    expect(estado.codigo).toBe('002');
    expect(estado.glosa).toBe('TRACKID NO EXISTE');
  });

  // DEFECTO CONOCIDO (test.failing): cuando `RESP_BODY` trae contadores
  // (<ACEPTADOS>1</ACEPTADOS><RECHAZADOS>0</RECHAZADOS>), el parser matchea la
  // etiqueta `<RECHAZADOS>` y devuelve RECHAZADO aunque el envío esté aceptado.
  // Queda como test.failing para que el hallazgo sea visible y verificable.
  test.failing('un cuerpo con contadores (1 aceptado / 0 rechazados) se lee como ACEPTADO', () => {
    const estado = parsearEstadoSii(respuestaConsultaContadores('aceptado'));
    expect(estado.veredicto).toBe('ACEPTADO');
  });
});

describe('flujo completo emitir → enviar → consultar', () => {
  let sii: SiiFalso | null = null;

  afterEach(() => {
    sii?.restaurar();
    sii = null;
    jest.useRealTimers();
  });

  it('genera, firma y envía un DTE aceptado con track id', async () => {
    sii = instalarSiiFalso('aceptado');
    const motor = motorConCaf();
    const emision = await emitir(motor);

    expect(emision.success).toBe(true);
    if (!emision.success) return;
    expect(emision.folio).toBe(1);
    expect(firmaDeDocumentoValida(emision.xml)).toBe(true);
    exigirDteValido('EMISION_F33', emision.xml, { firmado: true, tipoEsperado: 33, folioEsperado: 1 }, payloadFactura());

    const envio = await motor.enviarDocumentoAlSII(emision.documentId, STORE);
    expect(envio).toMatchObject({ success: true, trackId: '1234567890' });

    const llamada = sii.llamadas.find((l) => l.servicio === 'DTEUpload');
    expect(llamada).toBeDefined();
    expect(llamada?.archivo).toContain('<EnvioDTE');
    expect(llamada?.archivo).toContain('<Caratula version="1.0">');
    expect(llamada?.archivo).toContain(`<RutEmisor>${CONFIG_EMISOR.rutEmisor}</RutEmisor>`);

    const consulta = await motor.consultarEstadoEnvio(emision.documentId, STORE);
    expect(consulta).toMatchObject({ success: true, veredicto: 'ACEPTADO' });

    const documento = mockEstado.db.tablas.sii_documents[0];
    expect(documento.estado).toBe('ACEPTADO');
    expect(documento.estado_sii).toBe('ACEPTADO');
    expect(String(documento.sii_response)).toContain('ACEPTADOS');
    expect(sii.llamadas.map((l) => l.servicio)).toEqual(
      expect.arrayContaining(['CrSeed.jws', 'GetTokenFromSeed.jws', 'DTEUpload', 'QueryEstUp.jws']),
    );
  });

  it('no reenvía un DTE que ya tiene track id', async () => {
    sii = instalarSiiFalso('aceptado');
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);

    await motor.enviarDocumentoAlSII(emision.documentId, STORE);
    const segundo = await motor.enviarDocumentoAlSII(emision.documentId, STORE);

    expect(segundo).toMatchObject({ success: true, yaEnviado: true });
    expect(sii.llamadas.filter((l) => l.servicio === 'DTEUpload')).toHaveLength(1);
  });

  it('aceptado con reparos: el documento queda aceptado y el reparo no se pierde', async () => {
    sii = instalarSiiFalso('aceptado_con_reparos');
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);
    await motor.enviarDocumentoAlSII(emision.documentId, STORE);

    const consulta = await motor.consultarEstadoEnvio(emision.documentId, STORE);
    expect(consulta).toMatchObject({ success: true, veredicto: 'ACEPTADO' });
    const documento = mockEstado.db.tablas.sii_documents[0];
    expect(documento.estado).toBe('ACEPTADO');
    expect(String(documento.sii_response)).toContain('ACEPTADOS CON REPAROS');
  });

  it('rechazado: el documento cambia de estado y conserva la respuesta del SII', async () => {
    sii = instalarSiiFalso('rechazado');
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);
    await motor.enviarDocumentoAlSII(emision.documentId, STORE);

    const consulta = await motor.consultarEstadoEnvio(emision.documentId, STORE);
    expect(consulta).toMatchObject({ success: true, veredicto: 'RECHAZADO' });
    const documento = mockEstado.db.tablas.sii_documents[0];
    expect(documento.estado).toBe('RECHAZADO');
    expect(documento.estado_sii).toBe('RECHAZADO_SII');
    expect(String(documento.sii_response)).toContain('RECHAZADOS');
  });

  it.each([
    ['error_firma', '7', /Error de firma/],
    ['error_esquema', '8', /Error de esquema/],
  ] as Array<[EscenarioSii, string, RegExp]>)(
    '%s: el envío se rechaza y el DTE no queda como enviado',
    async (escenario, status, glosa) => {
      sii = instalarSiiFalso(escenario);
      const motor = motorConCaf();
      const emision = await emitir(motor);
      if (!emision.success) throw new Error(emision.error);

      const envio = await motor.enviarDocumentoAlSII(emision.documentId, STORE);
      expect(envio.success).toBe(false);
      const error = (envio as { error?: string }).error ?? '';
      expect(error).toContain(`SII STATUS ${status}`);
      expect(error).toMatch(glosa);

      const documento = mockEstado.db.tablas.sii_documents[0];
      expect(documento.estado_sii).toBe('RECHAZADO_SII');
      expect(documento.estado).toBe('RECHAZADO');
      expect(String(documento.sii_response)).toMatch(glosa);
      // La traza dice qué XML se envió: el artefacto se puede auditar contra el rechazo.
      expect(sii.llamadas.find((l) => l.servicio === 'DTEUpload')?.archivo).toContain('<DTE');
    },
  );

  it('track id inválido: la consulta no inventa veredicto ni pisa el estado', async () => {
    sii = instalarSiiFalso('track_invalido');
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);
    await motor.enviarDocumentoAlSII(emision.documentId, STORE);

    const consulta = await motor.consultarEstadoEnvio(emision.documentId, STORE);
    expect(consulta).toMatchObject({ success: false, veredicto: 'DESCONOCIDO', codigo: '002' });
    expect(mockEstado.db.tablas.sii_documents[0].estado_sii).toBe('ENVIADO');
  });

  it('timeout: reintenta 5 veces y no marca el DTE como enviado ni aceptado', async () => {
    sii = instalarSiiFalso('timeout');
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);

    jest.useFakeTimers();
    const promesa = motor.enviarDocumentoAlSII(emision.documentId, STORE);
    await jest.advanceTimersByTimeAsync(30_000);
    const envio = await promesa;

    expect(envio.success).toBe(false);
    expect(String((envio as { error?: string }).error)).toMatch(/timeout|aborted/i);
    expect(sii.llamadas.filter((l) => l.servicio === 'DTEUpload')).toHaveLength(5);
    // Sin respuesta del SII no hay veredicto: el DTE queda FIRMADO para reintentar.
    const documento = mockEstado.db.tablas.sii_documents[0];
    expect(documento.estado).toBe('FIRMADO');
    expect(documento.estado_sii).toBeUndefined();
    expect(documento.track_id).toBeUndefined();
  });

  it('reintenta tras un 503 transitorio del SII y termina aceptado', async () => {
    sii = instalarSiiFalso('aceptado', { fallarNVeces: 2 });
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);

    jest.useFakeTimers();
    const promesa = motor.enviarDocumentoAlSII(emision.documentId, STORE);
    await jest.advanceTimersByTimeAsync(10_000);
    const envio = await promesa;

    expect(envio).toMatchObject({ success: true, trackId: '1234567890' });
    expect(sii.llamadas.filter((l) => l.servicio === 'DTEUpload')).toHaveLength(3);
  });

  it('un DTE sin track id no se puede consultar', async () => {
    sii = instalarSiiFalso('aceptado');
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);

    const consulta = await motor.consultarEstadoEnvio(emision.documentId, STORE);
    expect(consulta).toMatchObject({ success: false, veredicto: 'DESCONOCIDO' });
    expect(String((consulta as { error?: string }).error)).toMatch(/no tiene track id/);
  });
});

describe('boleta electrónica con su envío EnvioBOLETA', () => {
  let sii: SiiFalso | null = null;
  afterEach(() => {
    sii?.restaurar();
    sii = null;
  });

  it('emite una boleta 39 y la envía en EnvioBOLETA con la firma de cada documento', async () => {
    sii = instalarSiiFalso('aceptado');
    const motor = motorConCaf();
    const emision = await emitir(motor, payloadBoleta());
    if (!emision.success) throw new Error(emision.error);

    expect(emision.folio).toBe(1);
    exigirDteValido('EMISION_B39', emision.xml, { firmado: true, tipoEsperado: 39, folioEsperado: 1 });

    await motor.enviarDocumentoAlSII(emision.documentId, STORE);
    const archivo = sii.llamadas.find((l) => l.servicio === 'DTEUpload')?.archivo ?? '';
    exigirEnvioValido('ENVIO_BOLETA', archivo, { tiposEsperados: [39], firmado: true });
    expect(archivo).toContain('<EnvioBOLETA');
    expect(archivo).toContain('EnvioBOLETA_v11.xsd');
    expect(archivo).toContain('<SubTotDTE><TpoDTE>39</TpoDTE><NroDTE>1</NroDTE></SubTotDTE>');
    expect(archivo).toContain(`<FchResol>${CONFIG_EMISOR.fchResol}</FchResol>`);
  });
});

describe('fallas de emisión que deben cortar antes de firmar', () => {
  it('rechaza un folio preasignado fuera del rango del CAF', async () => {
    const motor = motorConCaf();
    const payload = payloadFactura();
    payload.Encabezado.Folio = 999;
    const emision = await emitir(motor, payload);
    expect(emision.success).toBe(false);
    expect((emision as { error: string }).error).toContain('Folio 999 fuera de rango o CAF no encontrado');
    expect(mockEstado.db.tablas.sii_documents).toHaveLength(0);
  });

  it('rechaza la emisión cuando el CAF está agotado', async () => {
    const motor = motorConCaf({}, [
      { tipoDte: 33, desde: 1, hasta: 5, proximo: 6, cafXml: cafVigente(33, 1, 5) },
    ]);
    const emision = await emitir(motor);
    expect(emision.success).toBe(false);
    expect((emision as { error: string }).error).toMatch(/No hay folios disponibles/);
    expect(mockEstado.db.tablas.sii_documents).toHaveLength(0);
  });

  it('rechaza un CAF vencido (CAF-3-517) antes de timbrar y gastar el folio', async () => {
    const cafVencido = generarCafXml({ tipoDte: 33, desde: 1, hasta: 100, fecha: '2025-01-01' });
    const motor = motorConCaf({}, [
      { tipoDte: 33, desde: 1, hasta: 100, proximo: 1, cafXml: cafVencido },
    ]);
    const emision = await emitir(motor);
    expect(emision.success).toBe(false);
    expect((emision as { error: string }).error).toContain('CAF-3-517');
    expect(mockEstado.db.tablas.sii_documents).toHaveLength(0);
  });

  it('rechaza un CAF de otro tipo de documento', async () => {
    // Hay folio cargado para tipo 33, pero el CAF que contiene es del tipo 39.
    const motor = motorConCaf({}, [
      { tipoDte: 33, desde: 1, hasta: 100, proximo: 1, cafXml: cafVigente(39) },
    ]);
    const emision = await emitir(motor, payloadFactura()); // pide tipo 33, CAF es 39
    expect(emision.success).toBe(false);
    expect((emision as { error: string }).error).toMatch(/CAF no sirve para este DTE \(LOCAL-TIPO\)/);
  });

  it('rechaza una factura sin Acteco configurado (obligatorio en DTE_v10.xsd)', async () => {
    const motor = motorConCaf({ acteco: undefined });
    const emision = await emitir(motor);
    expect(emision.success).toBe(false);
    expect((emision as { error: string }).error).toContain('acteco obligatorio para tipo DTE 33');
  });

  it('en modo real no firma si el PFX no se pudo abrir (signer caído a mock)', async () => {
    const motor = new SiiEngine(configMotor({ pfxPath: 'PFX-INVALIDO', pfxPassword: 'x' }));
    sembrarTienda(mockEstado.db, STORE, [
      { tipoDte: 33, desde: 1, hasta: 200, proximo: 1, cafXml: cafVigente(33) },
    ]);
    // El guardia de `exigirSignerReal` corta fuera del try: la emisión no devuelve
    // `{success:false}` sino que lanza, para que nadie la confunda con un intento fallido.
    await expect(emitir(motor)).rejects.toThrow(/MOCK/);
    expect(mockEstado.db.tablas.sii_documents).toHaveLength(0);
  });

  it('con metadata.test usa firma simulada y no toca la criptografía real', async () => {
    const motor = motorConCaf();
    const emision = await motor.emitirDocumento(payloadFactura(), STORE, { test: true });
    expect(emision.success).toBe(true);
    if (!emision.success) return;
    expect(emision.xml).toContain('MOCK_SIGNATURE');
    expect(emision.xml).toContain('MOCK_TED_SIGNATURE');
    expect(firmaDeDocumentoValida(emision.xml)).toBe(false);
  });

  it('no emite con un detalle negativo (MontoType no acepta negativos)', async () => {
    const motor = motorConCaf();
    const payload = payloadFactura();
    payload.Detalles = [{ NmbItem: 'AJUSTE', QtyItem: 1, PrcItem: -1000, MontoItem: -1000 }];
    const emision = await emitir(motor, payload);
    expect(emision.success).toBe(false);
    // `calculateTaxes` corta en la línea. Antes la neteaba con las positivas y el DTE
    // declaraba una base menor que la suma de sus propias líneas.
    expect((emision as { error: string }).error).toMatch(/MontoItem negativo/);
  });

  it('no emite con MntTotal directo negativo (sin detalles)', async () => {
    const motor = motorConCaf();
    const payload = payloadFactura();
    payload.Detalles = [];
    payload.Encabezado.MntTotal = -1000;
    payload.Encabezado.MntNeto = undefined;
    payload.Encabezado.IVA = undefined;
    payload.Encabezado.MntExe = undefined;
    const emision = await emitir(motor, payload);
    expect(emision.success).toBe(false);
    expect((emision as { error: string }).error).toMatch(/MntTotal inválido \(-1000\)/);
  });

  it('no emite con un detalle sin montos: nunca firma <MntTotal>NaN</MntTotal>', async () => {
    const motor = motorConCaf();
    const payload = payloadFactura();
    payload.Detalles = [{ NmbItem: 'SIN MONTOS' } as unknown as DtePayload['Detalles'][number]];
    const emision = await emitir(motor, payload);
    expect(emision.success).toBe(false);
    expect((emision as { error: string }).error).toMatch(/monto no numérico/);
    // Nada queda firmado ni persistido: el corte es antes de timbrar.
    expect(mockEstado.db.tablas.sii_documents).toHaveLength(0);
  });
});

describe('matriz de escenarios del SII', () => {
  it('los siete escenarios exigidos están cubiertos por el mock', () => {
    expect(ESCENARIOS_SII).toEqual([
      'aceptado',
      'aceptado_con_reparos',
      'rechazado',
      'error_firma',
      'error_esquema',
      'track_invalido',
      'timeout',
    ]);
    for (const escenario of ESCENARIOS_SII) {
      expect(DESCRIPCION_ESCENARIO[escenario].length).toBeGreaterThan(10);
    }
  });

  it('la fecha de emisión de los fixtures es la que viaja al DTE', async () => {
    const motor = motorConCaf();
    const emision = await emitir(motor);
    if (!emision.success) throw new Error(emision.error);
    expect(emision.xml).toContain(`<FchEmis>${FECHA_EMISION}</FchEmis>`);
  });
});
