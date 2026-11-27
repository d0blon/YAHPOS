/**
 * SII simulado: respuestas y `fetch` falso para correr la suite sin red.
 *
 * Los escenarios siguen la forma real de las respuestas del SII:
 *   - `DTEUpload` → `<RECEPCIONDTE><STATUS>0</STATUS><TRACKID>…</TRACKID></RECEPCIONDTE>`
 *     (STATUS ≠ 0 = rechazo explícito con `<GLOSA>`)
 *   - `QueryEstUp.jws` → `<ESTADO>000</ESTADO><GLOSA>…</GLOSA><RESP_BODY>…</RESP_BODY>`,
 *     donde `<RESP_BODY>` trae contadores `<ACEPTADOS>`, `<RECHAZADOS>` y `<REPAROS>`.
 *
 * Cualquier URL que el motor intente abrir fuera de este mapa hace fallar la prueba:
 * así un test no puede "pasar" colándose a internet por accidente.
 */

export type EscenarioSii =
  | 'aceptado'
  | 'aceptado_con_reparos'
  | 'rechazado'
  | 'error_firma'
  | 'error_esquema'
  | 'track_invalido'
  | 'timeout';

export const ESCENARIOS_SII: readonly EscenarioSii[] = [
  'aceptado',
  'aceptado_con_reparos',
  'rechazado',
  'error_firma',
  'error_esquema',
  'track_invalido',
  'timeout',
];

/** Descripción legible de cada escenario, para el reporte final. */
export const DESCRIPCION_ESCENARIO: Record<EscenarioSii, string> = {
  aceptado: 'Recepción STATUS 0 + TRACKID; consulta ACEPTADOS 1 / RECHAZADOS 0',
  aceptado_con_reparos: 'Recepción STATUS 0 + TRACKID; consulta ACEPTADOS 1 con REPAROS 1',
  rechazado: 'Recepción STATUS 0 + TRACKID; consulta RECHAZADOS 1',
  error_firma: 'Recepción STATUS 7 GLOSA "Error de firma" (sin track id)',
  error_esquema: 'Recepción STATUS 8 GLOSA "Error de esquema" (sin track id)',
  track_invalido: 'Consulta ESTADO 002 "TRACKID NO EXISTE" para el track id recibido',
  timeout: 'El SII no responde: fetch aborta por timeout en cada intento',
};

const TRACK_ID_VALIDO = '1234567890';

/** Respuesta cruda de `DTEUpload` para el escenario. */
export function respuestaRecepcion(escenario: EscenarioSii): string {
  switch (escenario) {
    case 'error_firma':
      return '<RECEPCIONDTE><STATUS>7</STATUS><GLOSA>Error de firma</GLOSA></RECEPCIONDTE>';
    case 'error_esquema':
      return '<RECEPCIONDTE><STATUS>8</STATUS><GLOSA>Error de esquema: el documento no cumple DTE_v10.xsd</GLOSA></RECEPCIONDTE>';
    case 'timeout':
      return '';
    default:
      return `<RECEPCIONDTE><STATUS>0</STATUS><TRACKID>${TRACK_ID_VALIDO}</TRACKID></RECEPCIONDTE>`;
  }
}

function sobreRespuesta(estado: string, glosa: string, cuerpo?: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<SII:RESPUESTA xmlns:SII="https://palena.sii.cl/DTEWS/">' +
    `<SII:RESP_HDR><ESTADO>${estado}</ESTADO><GLOSA>${glosa}</GLOSA></SII:RESP_HDR>` +
    (cuerpo ? `<SII:RESP_BODY>${cuerpo}</SII:RESP_BODY>` : '') +
    '</SII:RESPUESTA>'
  );
}

/** Respuesta SOAP de `QueryEstUp.jws` para el escenario (cuerpo con la palabra del SII). */
export function respuestaConsulta(escenario: EscenarioSii): string {
  switch (escenario) {
    case 'aceptado':
      return sobreRespuesta('000', 'OK', 'ACEPTADOS');
    case 'aceptado_con_reparos':
      return sobreRespuesta('000', 'OK', 'ACEPTADOS CON REPAROS');
    case 'rechazado':
      return sobreRespuesta('000', 'OK', 'RECHAZADOS');
    case 'track_invalido':
      return sobreRespuesta('002', 'TRACKID NO EXISTE');
    case 'timeout':
      return '';
    default:
      return sobreRespuesta('001', 'TOKEN NO EXISTE');
  }
}

/**
 * Variante "contadores": `getEstUp` reporta totales por estado dentro de `RESP_BODY`
 * (`<ACEPTADOS>1</ACEPTADOS><RECHAZADOS>0</RECHAZADOS>`). Se usa en el caso marcado
 * como `test.failing`: el parser actual busca la palabra suelta y confunde la etiqueta
 * `<RECHAZADOS>` con un rechazo, sin importar su valor.
 */
export function respuestaConsultaContadores(escenario: 'aceptado' | 'rechazado'): string {
  const aceptados = escenario === 'aceptado' ? 1 : 0;
  const rechazados = escenario === 'rechazado' ? 1 : 0;
  return sobreRespuesta(
    '000',
    'OK',
    `<ACEPTADOS>${aceptados}</ACEPTADOS><RECHAZADOS>${rechazados}</RECHAZADOS><REPAROS>0</REPAROS>`,
  );
}

export interface LlamadaSii {
  /** Servicio al que apunta la URL: DTEUpload, QueryEstUp.jws, … */
  servicio: string;
  url: string;
  /** Cuerpo enviado, truncado, para diagnóstico (el XML del envío va aparte). */
  cuerpo: string;
  /** Campos de texto del multipart (rutSender, dvSender, …). */
  campos?: Record<string, string>;
  /** Cabeceras relevantes (Cookie con el token, User-Agent del SII). */
  cabeceras?: Record<string, string>;
  /** Contenido del archivo `archivo` del multipart cuando el servicio es DTEUpload. */
  archivo?: string;
}

export interface OpcionesSiiFalso {
  /** Falla las primeras N llamadas a DTEUpload con HTTP 500 (prueba de reintentos). */
  fallarNVeces?: number;
  /** Retardo artificial antes de responder (ms). */
  retardoMs?: number;
}

export interface SiiFalso {
  escenario: EscenarioSii;
  llamadas: LlamadaSii[];
  restaurar(): void;
}

/** `Response` mínima: evita depender de los globals de undici dentro de jest. */
function respuestaHttp(cuerpo: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    text: async () => cuerpo,
    json: async () => JSON.parse(cuerpo) as unknown,
    headers: { get: () => 'text/xml' },
  } as unknown as Response;
}

/** Stubs mínimos si el entorno de jest no expone FormData/Blob (no se inspeccionan). */
function asegurarGlobalsWeb(): void {
  const globals = globalThis as Record<string, unknown>;
  if (typeof globals.FormData === 'undefined') {
    globals.FormData = class FormDataFalso {
      readonly campos: Array<[string, unknown]> = [];
      append(clave: string, valor: unknown): void {
        this.campos.push([clave, valor]);
      }
      get(clave: string): unknown {
        return this.campos.find(([c]) => c === clave)?.[1];
      }
    };
  }
  if (typeof globals.Blob === 'undefined') {
    globals.Blob = class BlobFalso {
      constructor(
        public readonly partes: unknown[],
        public readonly opciones?: unknown,
      ) {}
    };
  }
}

function detectarServicio(url: string): string {
  const conocidos = ['DTEUpload', 'QueryEstUp.jws', 'QueryEstDte.jws', 'CrSeed.jws', 'GetTokenFromSeed.jws'];
  return conocidos.find((servicio) => url.includes(servicio)) ?? url;
}

/**
 * Reemplaza `globalThis.fetch` por el SII simulado. Devuelve el registro de llamadas y
 * un `restaurar()` para el `afterEach`.
 */
export function instalarSiiFalso(escenario: EscenarioSii, opciones: OpcionesSiiFalso = {}): SiiFalso {
  asegurarGlobalsWeb();
  const llamadas: LlamadaSii[] = [];
  const fetchOriginal = globalThis.fetch;
  let fallosRestantes = opciones.fallarNVeces ?? 0;

  const fetchFalso = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : String(entrada);
    const servicio = detectarServicio(url);
    const cuerpo = typeof init?.body === 'string' ? init.body : '';
    const llamada: LlamadaSii = { servicio, url, cuerpo: cuerpo.slice(0, 500) };
    // Cabeceras y campos del multipart: certifican cómo se autentica y qué RUT se declara.
    const cabeceras = (init?.headers ?? {}) as Record<string, string>;
    llamada.cabeceras = {
      ...(cabeceras.Cookie ? { Cookie: cabeceras.Cookie } : {}),
      ...(cabeceras['User-Agent'] ? { 'User-Agent': cabeceras['User-Agent'] } : {}),
    };
    const formulario = init?.body && typeof init.body === 'object' && 'get' in init.body ? (init.body as FormData) : null;
    if (formulario) {
      const campos: Record<string, string> = {};
      formulario.forEach((valor, clave) => {
        if (typeof valor === 'string') campos[clave] = valor;
      });
      llamada.campos = campos;
    }
    const archivo = formulario?.get('archivo');
    if (archivo && typeof (archivo as Blob).text === 'function') {
      llamada.archivo = (await (archivo as Blob).text()).slice(0, 200_000);
    }
    llamadas.push(llamada);

    if (opciones.retardoMs) await new Promise((resolve) => setTimeout(resolve, opciones.retardoMs));

    if (fallosRestantes > 0 && servicio === 'DTEUpload') {
      fallosRestantes -= 1;
      return respuestaHttp('<html>Service Unavailable</html>', 503);
    }

    if (escenario === 'timeout' && servicio !== 'CrSeed.jws' && servicio !== 'GetTokenFromSeed.jws') {
      const error = new Error('The operation was aborted due to timeout');
      error.name = 'TimeoutError';
      throw error;
    }

    if (servicio === 'CrSeed.jws') {
      return respuestaHttp(sobreRespuesta('00', 'OK', '<SEMILLA>1234567890123456789</SEMILLA>'));
    }
    if (servicio === 'GetTokenFromSeed.jws') {
      return respuestaHttp(sobreRespuesta('00', 'OK', `<TOKEN>TOKEN-SII-${Date.now()}</TOKEN>`));
    }
    if (servicio === 'DTEUpload') {
      return respuestaHttp(respuestaRecepcion(escenario));
    }
    if (servicio === 'QueryEstUp.jws' || servicio === 'QueryEstDte.jws') {
      return respuestaHttp(respuestaConsulta(escenario));
    }

    throw new Error(
      `La suite intentó abrir "${url}", que no pertenece al SII simulado. ` +
        'La certificación debe correr sin red: agregue el servicio al mock o revise el código.',
    );
  };

  globalThis.fetch = fetchFalso as typeof fetch;

  return {
    escenario,
    llamadas,
    restaurar() {
      globalThis.fetch = fetchOriginal;
    },
  };
}
