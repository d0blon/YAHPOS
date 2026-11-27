import {
  camposPersistidosDesdeDte,
  esConflictoDeIdempotencia,
  esConflictoDeUnicidad,
  extraerTed,
  listarDocumentos,
  motivoNoReintentable,
  normalizarRut,
  obtenerDocumento,
  puedeReintentar,
  reclamarReintento,
} from '../dte-repository';
import {
  redactar,
  resumirEnvioXml,
  resumirRespuestaSii,
  truncar,
} from '../audit';
import type { DtePayload } from '../types';
import type { SupabaseClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Cliente Supabase falso: registra la cadena de llamadas y resuelve una respuesta.
// Permite probar el contrato de la query (filtros, orden, paginación) sin red.
// ---------------------------------------------------------------------------
interface RespuestaFalsa {
  data?: unknown;
  count?: number | null;
  error?: { message: string; code?: string } | null;
}

function fakeSupabase(respuesta: RespuestaFalsa = {}) {
  const llamadas: Array<{ metodo: string; args: unknown[] }> = [];
  const resultado = {
    data: respuesta.data ?? [],
    count: respuesta.count ?? (Array.isArray(respuesta.data) ? respuesta.data.length : 0),
    error: respuesta.error ?? null,
  };

  const builder: Record<string, unknown> = {};
  for (const metodo of ['select', 'eq', 'gte', 'lte', 'order', 'range', 'limit', 'update']) {
    builder[metodo] = (...args: unknown[]) => {
      llamadas.push({ metodo, args });
      return builder;
    };
  }
  builder.maybeSingle = () => {
    llamadas.push({ metodo: 'maybeSingle', args: [] });
    return Promise.resolve({ data: respuesta.data ?? null, error: resultado.error });
  };
  builder.then = (
    resolve: (valor: typeof resultado) => unknown,
    reject: (error: unknown) => unknown,
  ) => Promise.resolve(resultado).then(resolve, reject);

  const client = {
    from: (tabla: string) => {
      llamadas.push({ metodo: 'from', args: [tabla] });
      return builder;
    },
  };
  return { client: client as unknown as SupabaseClient, llamadas };
}

const payload: DtePayload = {
  Encabezado: {
    TipoDTE: 39,
    Folio: 101,
    FchEmis: '2026-11-23',
    RUTRecep: '66666666-6',
    RznSocRecep: 'Consumidor Final',
    MntNeto: 1000,
    MntExe: 0,
    IVA: 190.4,
    MntTotal: 1190,
  },
  Detalles: [{ NmbItem: 'Café', QtyItem: 1, PrcItem: 1190, MontoItem: 1190 }],
};

describe('auditoría de llamadas al SII', () => {
  it('redacta token de cookie, token SOAP y firmas', () => {
    const entrada = 'Cookie: TOKEN=ABC123; otra=1 <TOKEN>XYZ</TOKEN><SignatureValue>firma</SignatureValue>';
    const salida = redactar(entrada);
    expect(salida).not.toContain('ABC123');
    expect(salida).not.toContain('XYZ');
    expect(salida).not.toContain('firma');
    expect(salida).toContain('[REDACTADO]');
  });

  it('trunca textos largos dejando constancia del tamaño', () => {
    const salida = truncar('a'.repeat(2000), 100);
    expect(salida.startsWith('a'.repeat(100))).toBe(true);
    expect(salida).toContain('[truncado 1900 chars]');
  });

  it('resume el envío con folios/tipos y sin firma ni detalles', () => {
    const xml = `<?xml version="1.0"?><EnvioDTE><SetDTE><Caratula><RutEmisor>76123456-7</RutEmisor></Caratula>
      <DTE><Documento ID="F101T39"><Encabezado><TipoDTE>39</TipoDTE><Folio>101</Folio></Encabezado>
      <Detalle><NmbItem>Producto</NmbItem><MontoItem>1190</MontoItem></Detalle>
      <Ted><DD><RE>76123456-7</RE></DD></Ted></Documento></DTE>
      <Signature><SignatureValue>ABCDEF</SignatureValue></Signature></SetDTE></EnvioDTE>`;
    const resumen = resumirEnvioXml(xml);
    expect(resumen).toContain('folios=[101]');
    expect(resumen).toContain('tipos=[39]');
    expect(resumen).not.toContain('ABCDEF');
    expect(resumen).not.toContain('Producto');
  });

  it('extrae STATUS/TRACKID/GLOSA de la respuesta de recepción', () => {
    expect(resumirRespuestaSii('<RECEPCIONDTE><STATUS>0</STATUS><TRACKID>999</TRACKID></RECEPCIONDTE>'))
      .toBe('STATUS=0 TRACKID=999');
    expect(resumirRespuestaSii('<RECEPCIONDTE><STATUS>7</STATUS><GLOSA>Error de firma</GLOSA></RECEPCIONDTE>'))
      .toBe('STATUS=7 GLOSA=Error de firma');
  });

  it('no revienta con respuestas que no son XML del SII', () => {
    expect(resumirRespuestaSii('<html>Portal caído</html>')).toContain('Portal caído');
  });
});

describe('campos de persistencia del DTE', () => {
  it('mapea RUTs, montos, fecha y ambiente al insert', () => {
    const campos = camposPersistidosDesdeDte({
      payload,
      rutEmisor: '76.123.456-7',
      ambiente: 'production',
      signedXml: '<DTE><Ted><DD><RE>76123456-7</RE></DD></Ted></DTE>',
      idempotencyKey: 'orden-123',
    });

    expect(campos.rut_emisor).toBe('76123456-7');
    expect(campos.rut_receptor).toBe('66666666-6');
    expect(campos.fecha_emision).toBe('2026-11-23');
    expect(campos.mnt_neto).toBe(1000);
    expect(campos.mnt_iva).toBe(190); // IVA 190.4 se redondea al peso
    expect(campos.ted_xml).toContain('<Ted>');
    expect(campos.ambiente).toBe('production');
    expect(campos.idempotency_key).toBe('orden-123');
  });

  it('deja null los campos opcionales que el payload no trae', () => {
    const campos = camposPersistidosDesdeDte({
      payload: {
        Encabezado: { TipoDTE: 41, Folio: 5, FchEmis: '2026-11-23', MntTotal: 500 },
        Detalles: [{ NmbItem: 'X', QtyItem: 1, PrcItem: 500, MontoItem: 500 }],
      },
      rutEmisor: '76123456-7',
      ambiente: 'certification',
      signedXml: '<DTE/>',
    });
    expect(campos.rut_receptor).toBeNull();
    expect(campos.razon_social_receptor).toBeNull();
    expect(campos.mnt_neto).toBeNull();
    expect(campos.ted_xml).toBeNull();
    expect(campos.idempotency_key).toBeNull();
  });

  it('extraerTed devuelve null si el XML no trae timbre', () => {
    expect(extraerTed('<DTE><Documento/></DTE>')).toBeNull();
    expect(normalizarRut(' 12.345.678-k ')).toBe('12345678-K');
  });
});

describe('reintentos', () => {
  it('permite reintentar un DTE firmado sin track id', () => {
    expect(puedeReintentar({ estado: 'FIRMADO', estado_sii: 'PENDIENTE', track_id: null })).toBe(true);
  });

  it('permite reintentar un rechazo de envío sin recepción', () => {
    expect(puedeReintentar({ estado: 'RECHAZADO', estado_sii: 'RECHAZADO_SII', track_id: null })).toBe(true);
  });

  it('no reintenta un documento que el SII ya recibió', () => {
    const doc = { estado: 'RECHAZADO' as const, estado_sii: 'RECHAZADO_SII' as const, track_id: '123456' };
    expect(puedeReintentar(doc)).toBe(false);
    expect(motivoNoReintentable(doc)).toContain('nota de crédito');
  });

  it('no reintenta un documento aceptado', () => {
    expect(puedeReintentar({ estado: 'ACEPTADO', estado_sii: 'ACEPTADO', track_id: '99' })).toBe(false);
  });

  it('reclama el reintento con update optimista sobre intentos_envio', async () => {
    const { client, llamadas } = fakeSupabase({ data: { id: 'doc-1' } });
    const ok = await reclamarReintento(client, { id: 'doc-1', store_id: 's1', intentos_envio: 2 });

    expect(ok).toBe(true);
    expect(llamadas).toEqual(
      expect.arrayContaining([
        { metodo: 'from', args: ['sii_documents'] },
        { metodo: 'update', args: [{ intentos_envio: 3 }] },
        { metodo: 'eq', args: ['id', 'doc-1'] },
        { metodo: 'eq', args: ['store_id', 's1'] },
        { metodo: 'eq', args: ['intentos_envio', 2] },
      ]),
    );
  });

  it('no reclama si otra petición ya incrementó intentos_envio', async () => {
    const { client } = fakeSupabase({ data: null });
    const ok = await reclamarReintento(client, { id: 'doc-1', store_id: 's1', intentos_envio: 0 });
    expect(ok).toBe(false);
  });
});

describe('errores de unicidad', () => {
  it('reconoce 23505 en formato supabase-js', () => {
    expect(esConflictoDeUnicidad({ code: '23505', message: 'duplicate key' })).toBe(true);
    expect(esConflictoDeUnicidad({ code: '42501' })).toBe(false);
    expect(esConflictoDeUnicidad(null)).toBe(false);
  });

  it('distingue el choque del índice de idempotencia del de folio', () => {
    expect(esConflictoDeIdempotencia({
      code: '23505',
      message: 'duplicate key value violates unique constraint "sii_documents_idempotency_key"',
    })).toBe(true);
    expect(esConflictoDeIdempotencia({
      code: '23505',
      message: 'duplicate key value violates unique constraint "sii_documents_rut_tipo_folio_key"',
    })).toBe(false);
  });
});

describe('listado de documentos', () => {
  it('aplica rango de fecha, estado y paginación con store_id del servidor', async () => {
    const { client, llamadas } = fakeSupabase({ data: [], count: 0 });
    await listarDocumentos(client, {
      storeId: 'tienda-1',
      desde: '2026-11-01',
      hasta: '2026-11-30',
      estado: 'ACEPTADO',
      tipoDte: 39,
      limit: 20,
      offset: 40,
    });

    expect(llamadas).toEqual(
      expect.arrayContaining([
        { metodo: 'from', args: ['sii_documents'] },
        { metodo: 'eq', args: ['store_id', 'tienda-1'] },
        { metodo: 'gte', args: ['fecha_emision', '2026-11-01'] },
        { metodo: 'lte', args: ['fecha_emision', '2026-11-30'] },
        { metodo: 'eq', args: ['estado_sii', 'ACEPTADO'] },
        { metodo: 'eq', args: ['tipo_dte', 39] },
        { metodo: 'range', args: [40, 59] },
      ]),
    );
  });

  it('clampea el límite a 200', async () => {
    const { client, llamadas } = fakeSupabase({ data: [], count: 0 });
    const pagina = await listarDocumentos(client, { storeId: 's1', limit: 9999 });
    expect(pagina.limit).toBe(200);
    expect(llamadas).toContainEqual({ metodo: 'range', args: [0, 199] });
  });

  it('propaga el error de la base', async () => {
    const { client } = fakeSupabase({ error: { message: 'permission denied' } });
    await expect(listarDocumentos(client, { storeId: 's1' }))
      .rejects.toThrow('No se pudieron listar los documentos: permission denied');
  });

  it('devuelve null cuando el documento no existe (RLS lo oculta)', async () => {
    const { client } = fakeSupabase({ data: null });
    await expect(obtenerDocumento(client, 'tienda-1', 'doc-ajeno')).resolves.toBeNull();
  });
});
