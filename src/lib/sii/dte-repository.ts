import type { SupabaseClient } from '@supabase/supabase-js';
import type { DtePayload } from './types';

/**
 * Repositorio de documentos DTE (migración 041).
 *
 * Toda lectura/escritura pasa por el cliente que recibe la función: los endpoints
 * usan el cliente de sesión (RLS por tienda) y el motor usa el cliente
 * service-role con filtro explícito por `store_id`. Ninguna función confía en un
 * `store_id` que venga del body.
 */

export type EstadoDte = 'FIRMADO' | 'ENVIADO' | 'ACEPTADO' | 'RECHAZADO';
export type EstadoSii = 'PENDIENTE' | 'ENVIADO' | 'ACEPTADO' | 'RECHAZADO_SII';
export type TipoEventoDte =
  | 'EMISION'
  | 'ENVIO'
  | 'CONSULTA_ESTADO'
  | 'ACUSE'
  | 'RECHAZO'
  | 'REINTENTO'
  | 'TRANSICION_ESTADO'
  | 'ANULACION';

export interface DocumentoDte {
  id: string;
  store_id: string;
  tipo_dte: number;
  folio: number;
  rut_emisor: string | null;
  rut_receptor: string | null;
  razon_social_receptor: string | null;
  fecha_emision: string | null;
  monto_total: number;
  mnt_neto: number | null;
  mnt_exe: number | null;
  mnt_iva: number | null;
  estado: EstadoDte;
  estado_sii: EstadoSii | null;
  track_id: string | null;
  sii_response: string | null;
  sii_glosa: string | null;
  ted_xml: string | null;
  ambiente: string | null;
  idempotency_key: string | null;
  intentos_envio: number | null;
  enviado_at: string | null;
  aceptado_at: string | null;
  created_at: string;
  updated_at: string | null;
}

export const COLUMNAS_DOCUMENTO = [
  'id', 'store_id', 'tipo_dte', 'folio', 'rut_emisor', 'rut_receptor',
  'razon_social_receptor', 'fecha_emision', 'monto_total', 'mnt_neto', 'mnt_exe',
  'mnt_iva', 'estado', 'estado_sii', 'track_id', 'sii_response', 'sii_glosa',
  'ted_xml', 'ambiente', 'idempotency_key', 'intentos_envio', 'enviado_at',
  'aceptado_at', 'created_at', 'updated_at',
].join(', ');

export interface ListarDocumentosParams {
  storeId: string;
  desde?: string;
  hasta?: string;
  estado?: EstadoSii;
  tipoDte?: number;
  rutReceptor?: string;
  limit?: number;
  offset?: number;
}

export interface PaginaDocumentos {
  items: DocumentoDte[];
  total: number;
  limit: number;
  offset: number;
}

export const LIMITE_LISTADO_DEFAULT = 50;
export const LIMITE_LISTADO_MAX = 200;

/** Filtra por fecha_emision (la del DTE), con fallback a created_at en la migración. */
export async function listarDocumentos(
  supabase: SupabaseClient,
  params: ListarDocumentosParams,
): Promise<PaginaDocumentos> {
  const limit = Math.min(Math.max(params.limit ?? LIMITE_LISTADO_DEFAULT, 1), LIMITE_LISTADO_MAX);
  const offset = Math.max(params.offset ?? 0, 0);

  let query = supabase
    .from('sii_documents')
    .select(COLUMNAS_DOCUMENTO, { count: 'exact' })
    .eq('store_id', params.storeId);

  if (params.desde) query = query.gte('fecha_emision', params.desde);
  if (params.hasta) query = query.lte('fecha_emision', params.hasta);
  if (params.estado) query = query.eq('estado_sii', params.estado);
  if (params.tipoDte) query = query.eq('tipo_dte', params.tipoDte);
  if (params.rutReceptor) query = query.eq('rut_receptor', params.rutReceptor);

  const { data, error, count } = await query
    .order('fecha_emision', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(`No se pudieron listar los documentos: ${error.message}`);

  return {
    items: (data ?? []) as unknown as DocumentoDte[],
    total: count ?? 0,
    limit,
    offset,
  };
}

export async function obtenerDocumento(
  supabase: SupabaseClient,
  storeId: string,
  documentId: string,
): Promise<DocumentoDte | null> {
  const { data, error } = await supabase
    .from('sii_documents')
    .select(COLUMNAS_DOCUMENTO)
    .eq('id', documentId)
    .eq('store_id', storeId)
    .maybeSingle();

  if (error) throw new Error(`No se pudo leer el documento: ${error.message}`);
  return (data as unknown as DocumentoDte | null) ?? null;
}

export interface EventoDte {
  id: string;
  document_id: string;
  tipo_evento: TipoEventoDte;
  estado_anterior: string | null;
  estado_nuevo: string | null;
  track_id: string | null;
  origen: 'motor' | 'api' | 'sistema';
  detalle: Record<string, unknown>;
  created_at: string;
}

export async function listarEventos(
  supabase: SupabaseClient,
  storeId: string,
  documentId: string,
  limit = 100,
): Promise<EventoDte[]> {
  const { data, error } = await supabase
    .from('sii_document_events')
    .select('id, document_id, tipo_evento, estado_anterior, estado_nuevo, track_id, origen, detalle, created_at')
    .eq('store_id', storeId)
    .eq('document_id', documentId)
    .order('created_at', { ascending: true })
    .limit(Math.min(Math.max(limit, 1), 500));

  if (error) throw new Error(`No se pudieron leer los eventos del documento: ${error.message}`);
  return (data ?? []) as unknown as EventoDte[];
}

export interface NuevoEvento {
  storeId: string;
  documentId: string;
  tipoEvento: TipoEventoDte;
  estadoAnterior?: string | null;
  estadoNuevo?: string | null;
  trackId?: string | null;
  origen?: 'motor' | 'api' | 'sistema';
  detalle?: Record<string, unknown>;
}

/** Append-only. Si falla no se revierte la operación del DTE (es trazabilidad). */
export async function registrarEvento(
  supabase: SupabaseClient,
  evento: NuevoEvento,
): Promise<void> {
  const { error } = await supabase.from('sii_document_events').insert({
    store_id: evento.storeId,
    document_id: evento.documentId,
    tipo_evento: evento.tipoEvento,
    estado_anterior: evento.estadoAnterior ?? null,
    estado_nuevo: evento.estadoNuevo ?? null,
    track_id: evento.trackId ?? null,
    origen: evento.origen ?? 'motor',
    detalle: evento.detalle ?? {},
  });

  if (error) {
    console.error('[DTE] No se pudo registrar el evento:', error.message);
  }
}

/**
 * Reclama el derecho a reintentar con un update optimista sobre `intentos_envio`.
 *
 * Dos peticiones simultáneas del mismo botón "reintentar" leerían el mismo estado y
 * ambas enviarían el DTE. Con este claim sólo una gana: la otra no encuentra la fila
 * (intentos_envio ya cambió) y responde 409 sin llamar al SII.
 */
export async function reclamarReintento(
  supabase: SupabaseClient,
  documento: Pick<DocumentoDte, 'id' | 'store_id' | 'intentos_envio'>,
): Promise<boolean> {
  const actual = documento.intentos_envio ?? 0;
  const { data, error } = await supabase
    .from('sii_documents')
    .update({ intentos_envio: actual + 1 })
    .eq('id', documento.id)
    .eq('store_id', documento.store_id)
    .eq('intentos_envio', actual)
    .select('id')
    .maybeSingle();

  if (error) throw new Error(`No se pudo reclamar el reintento: ${error.message}`);
  return Boolean(data);
}

/**
 * Un documento se puede reintentar sólo si el SII no lo recibió todavía:
 *   - FIRMADO: nunca se envió (o el envío falló antes de obtener track id).
 *   - RECHAZADO sin track_id: el envío falló/rechazó sin recepción.
 * Un DTE con track id ya está en el SII; reenviarlo no cambia el veredicto y
 * duplicaría el registro de envío. Para corregir un rechazo con track id se emite
 * una nota de crédito, no se reintenta el mismo folio.
 */
export function puedeReintentar(documento: Pick<DocumentoDte, 'estado' | 'estado_sii' | 'track_id'>): boolean {
  if (documento.track_id) return false;
  if (documento.estado === 'FIRMADO') return true;
  if (documento.estado === 'RECHAZADO' && documento.estado_sii === 'RECHAZADO_SII') return true;
  return false;
}

export function motivoNoReintentable(
  documento: Pick<DocumentoDte, 'estado' | 'estado_sii' | 'track_id'>,
): string {
  if (documento.track_id) {
    return 'El SII ya recibió este documento (tiene track id). Un rechazo con track id se corrige emitiendo una nota de crédito, no reenviando el mismo folio.';
  }
  if (documento.estado === 'ACEPTADO') return 'El documento ya fue aceptado por el SII.';
  if (documento.estado === 'ENVIADO') return 'El documento está enviado; consulte el estado en el SII.';
  return 'El documento no admite reintento en su estado actual.';
}

/** Código PostgreSQL de violación de unicidad (índices de folio o idempotencia). */
export function esConflictoDeUnicidad(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const codigo = (error as { code?: unknown }).code;
  return codigo === '23505';
}

/** ¿El error de unicidad corresponde al índice de idempotencia? */
export function esConflictoDeIdempotencia(error: unknown): boolean {
  if (!esConflictoDeUnicidad(error)) return false;
  const texto = JSON.stringify(error).toLowerCase();
  return texto.includes('idempotency') || texto.includes('sii_documents_idempotency_key');
}

/**
 * Columnas de `sii_documents` que se pueden completar en el momento de firmar.
 * No incluye `id`, `estado` ni `store_id`: esos los decide el motor.
 */
export function camposPersistidosDesdeDte(args: {
  payload: DtePayload;
  rutEmisor: string;
  ambiente: 'certification' | 'production' | string;
  signedXml: string;
  idempotencyKey?: string | null;
}): Record<string, unknown> {
  const { payload, rutEmisor, ambiente, signedXml, idempotencyKey } = args;
  const enc = payload.Encabezado;
  const ted = extraerTed(signedXml);

  return {
    rut_emisor: normalizarRut(rutEmisor),
    rut_receptor: enc.RUTRecep ? normalizarRut(enc.RUTRecep) : null,
    razon_social_receptor: enc.RznSocRecep ?? null,
    fecha_emision: enc.FchEmis ?? null,
    mnt_neto: numeroONull(enc.MntNeto),
    mnt_exe: numeroONull(enc.MntExe),
    mnt_iva: numeroONull(enc.IVA),
    ted_xml: ted,
    ambiente: ambiente === 'production' ? 'production' : 'certification',
    idempotency_key: idempotencyKey ?? null,
  };
}

/** `<TED>` vive dentro del XML firmado; se extrae para poder auditar el timbre. */
export function extraerTed(xml: string): string | null {
  const match = xml.match(/<TED\b[\s\S]*?<\/TED>/i);
  return match ? match[0] : null;
}

/** RUT canónico sin puntos, con guión (76123456-7). El SII compara exacto. */
export function normalizarRut(rut: string): string {
  return rut.replace(/\./g, '').replace(/\s+/g, '').toUpperCase();
}

function numeroONull(valor: number | undefined | null): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? Math.round(valor) : null;
}
