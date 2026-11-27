import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Auditoría de llamadas al SII.
 *
 * Cada llamada al SII (token, envío, consulta de estado) se registra en
 * `sii_logs` con request/response **resumidos** y el resultado. El detalle
 * completo no se guarda: los XML de envío pueden pesar cientos de KB y la
 * respuesta del SII puede repetir el documento entero.
 *
 * Reglas de redacción (no negociables):
 *   - Nunca se guarda el token de sesión del SII ni el contenido del PFX.
 *   - El resumen se trunca a un tamaño fijo para que un rechazo con cuerpo
 *     gigante no infle la tabla.
 */

export type OperacionSii =
  | 'SEMILLA'
  | 'TOKEN'
  | 'ENVIO_DTE'
  | 'CONSULTA_ESTADO'
  | 'CONSULTA_ACEPTACION';

export type ResultadoSii = 'OK' | 'ERROR' | 'TIMEOUT';

export interface LlamadaSii {
  storeId: string;
  documentId?: string | null;
  tipoDte?: number | null;
  folio?: number | null;
  operacion: OperacionSii;
  endpoint?: string | null;
  request?: unknown;
  response?: unknown;
  resultado: ResultadoSii;
  httpStatus?: number | null;
  duracionMs?: number | null;
  ambiente?: string | null;
  error?: string | null;
}

const MAX_RESUMEN = 1200;

/** Colapsa espacios y trunca. Evita filas de varios MB por una respuesta con HTML. */
export function truncar(texto: string, max = MAX_RESUMEN): string {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  return limpio.length <= max ? limpio : `${limpio.slice(0, max)}…[truncado ${limpio.length - max} chars]`;
}

/** Quita token/cookie y firmas XML antes de persistir un request o response. */
export function redactar(texto: string): string {
  return texto
    // Cookie: TOKEN=... (envío DTE) y <TOKEN>...</TOKEN> (respuestas SOAP)
    .replace(/(TOKEN=)[^;\s"']+/gi, '$1[REDACTADO]')
    .replace(/(<(?:\w+:)?TOKEN>)[\s\S]*?(<\/(?:\w+:)?TOKEN>)/gi, '$1[REDACTADO]$2')
    .replace(/(<Signature\b[\s\S]*?<\/Signature>)/gi, '[FIRMA]')
    .replace(/(<SignatureValue>)[\s\S]*?(<\/SignatureValue>)/gi, '$1[REDACTADO]$2');
}

/**
 * Resumen de un EnvioDTE: sin firma, con la carátula y los folios incluidos.
 * Se queda con la información que sirve para diagnosticar un rechazo.
 */
export function resumirEnvioXml(xml: string): string {
  const sinFirma = redactar(xml)
    .replace(/<\?xml[^>]*\?>/gi, '')
    .replace(/<SetDTE\b[\s\S]*?<Caratula\b/gi, '<SetDTE><Caratula')
    .replace(/<\/Documento>[\s\S]*$/i, '</Documento></SetDTE>')
    .replace(/<Documento\b[^>]*>/gi, '<Documento>')
    .replace(/<(Detalle|CdgItem|NmbItem|DscItem|QtyItem|PrcItem|MontoItem|Unmd|IndExe)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const folios = [...xml.matchAll(/<Folio>(\d+)<\/Folio>/gi)].map((m) => m[1]);
  const tipos = [...xml.matchAll(/<TipoDTE>(\d+)<\/TipoDTE>/gi)].map((m) => m[1]);
  return truncar(`${sinFirma} | folios=[${[...new Set(folios)].join(',')}] tipos=[${[...new Set(tipos)].join(',')}]`);
}

/**
 * Resumen de la respuesta del SII. Extrae los campos que importan (STATUS,
 * TRACKID, GLOSA) y cae al cuerpo truncado cuando no es XML de recepción.
 */
export function resumirRespuestaSii(respuesta: unknown): string {
  const crudo = typeof respuesta === 'string' ? respuesta : JSON.stringify(respuesta ?? null);
  const texto = redactar(crudo ?? '');
  const status = texto.match(/<STATUS>\s*([^<\s]+)\s*<\/STATUS>/i)?.[1];
  const track = texto.match(/<TRACKID>\s*([^<\s]+)\s*<\/TRACKID>/i)?.[1];
  const glosa = texto.match(/<GLOSA>\s*([^<]*?)\s*<\/GLOSA>/i)?.[1];
  const partes: string[] = [];
  if (status !== undefined) partes.push(`STATUS=${status}`);
  if (track) partes.push(`TRACKID=${track}`);
  if (glosa) partes.push(`GLOSA=${glosa}`);
  return partes.length > 0 ? truncar(partes.join(' ')) : truncar(texto);
}

function resumirRequest(request: unknown): string | null {
  if (request === undefined || request === null) return null;
  if (typeof request === 'string') {
    return request.trimStart().startsWith('<') ? resumirEnvioXml(request) : truncar(redactar(request));
  }
  try {
    return truncar(redactar(JSON.stringify(request)));
  } catch {
    return null; // referencias circulares u objetos no serializables
  }
}

/**
 * Persiste una llamada al SII en `sii_logs` (migración 041). Nunca lanza: si la
 * auditoría falla, la operación del DTE no debe caerse por eso.
 */
export async function registrarLlamadaSii(
  supabase: SupabaseClient,
  llamada: LlamadaSii,
): Promise<void> {
  try {
    const { error } = await supabase.from('sii_logs').insert({
      store_id: llamada.storeId,
      document_id: llamada.documentId ?? null,
      tipo_dte: llamada.tipoDte ?? null,
      folio: llamada.folio ?? null,
      event_type: 'SII_CALL',
      operacion: llamada.operacion,
      endpoint: llamada.endpoint ?? null,
      request_resumen: resumirRequest(llamada.request),
      response_resumen: llamada.response === undefined ? null : resumirRespuestaSii(llamada.response),
      resultado: llamada.resultado,
      http_status: llamada.httpStatus ?? null,
      duracion_ms: llamada.duracionMs ?? null,
      ambiente: llamada.ambiente ?? null,
      error: llamada.error ? truncar(llamada.error, 500) : null,
    });

    if (error) {
      // PGRST204/42703: entorno sin la migración 041 aplicada. No se pierde la
      // operación; se deja constancia en el log del proceso.
      console.error('[SII Audit] No se pudo registrar la llamada al SII:', error.message);
    }
  } catch (error) {
    console.error('[SII Audit] Error escribiendo auditoría:', error);
  }
}

/** Envuelve una llamada al SII para medir duración y registrar el resultado. */
export async function auditarLlamadaSii<T>(
  supabase: SupabaseClient,
  base: Omit<LlamadaSii, 'resultado' | 'duracionMs' | 'httpStatus' | 'response'>,
  llamada: () => Promise<T>,
  interpretar?: (resultado: T) => {
    resultado: ResultadoSii;
    httpStatus?: number | null;
    error?: string | null;
    response?: unknown;
  },
): Promise<T> {
  const inicio = Date.now();
  try {
    const salida = await llamada();
    const veredicto = interpretar?.(salida) ?? { resultado: 'OK' as const };
    await registrarLlamadaSii(supabase, {
      ...base,
      resultado: veredicto.resultado,
      httpStatus: veredicto.httpStatus ?? null,
      error: veredicto.error ?? null,
      response: veredicto.response,
      duracionMs: Date.now() - inicio,
    });
    return salida;
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    const esTimeout = /timeout|ETIMEDOUT|ECONNABORTED|aborted/i.test(mensaje);
    await registrarLlamadaSii(supabase, {
      ...base,
      resultado: esTimeout ? 'TIMEOUT' : 'ERROR',
      error: mensaje,
      duracionMs: Date.now() - inicio,
    });
    throw error;
  }
}
