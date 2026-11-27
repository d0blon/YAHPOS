import { NextResponse } from 'next/server';
import { SiiEngine } from '@/lib/sii/engine';
import { withAuth, apiError } from '@/lib/api-utils';
import { parseBody, parseQuery } from '@/lib/validations/http';
import { siiDocumentoEmitSchema, siiDocumentosQuerySchema } from '@/lib/validations/sii';
import { roleIn, SII_OPERATION_ROLES } from '@/lib/constants/roles';
import {
  listarDocumentos,
  obtenerDocumento,
  registrarEvento,
} from '@/lib/sii/dte-repository';
import type { DtePayload } from '@/lib/sii/types';

const ROLES_DTE = [...SII_OPERATION_ROLES, 'superadmin'] as const;

/**
 * GET /api/sii/documentos
 * Lista los DTE de la tienda de la sesión, filtrando por rango de fecha de emisión
 * y estado SII.
 *
 * Query: desde, hasta (AAAA-MM-DD), estado (PENDIENTE|ENVIADO|ACEPTADO|RECHAZADO_SII),
 *        tipo (33|39|41|52|56|61), rutReceptor, limit (1-200), offset.
 *
 * La lectura va por el cliente de sesión: RLS (`store_isolation_policy`) garantiza
 * que el listado nunca incluya documentos de otra tienda. El `store_id` sale del
 * perfil, nunca del query string.
 */
export async function GET(req: Request) {
  try {
    const auth = await withAuth();
    if (auth.error) return auth.error;
    if (!roleIn(auth.profile?.role, ROLES_DTE)) {
      return apiError('Sin permisos para consultar documentos SII', 403);
    }

    const parsed = parseQuery(req, siiDocumentosQuerySchema);
    if ('error' in parsed) return parsed.error;

    const pagina = await listarDocumentos(auth.supabase, {
      storeId: auth.storeId,
      desde: parsed.data.desde,
      hasta: parsed.data.hasta,
      estado: parsed.data.estado,
      tipoDte: parsed.data.tipo,
      rutReceptor: parsed.data.rutReceptor,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    return NextResponse.json(
      {
        ...pagina,
        filtros: {
          desde: parsed.data.desde ?? null,
          hasta: parsed.data.hasta ?? null,
          estado: parsed.data.estado ?? null,
          tipo: parsed.data.tipo ?? null,
          rutReceptor: parsed.data.rutReceptor ?? null,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: unknown) {
    console.error('[API SII Documentos] Error listando:', error);
    return apiError(
      error instanceof Error ? error.message : 'Error interno del servidor',
      500,
    );
  }
}

/**
 * POST /api/sii/documentos
 * Emite y firma un DTE completo (`Encabezado` + `Detalles`).
 *
 * Body: { payload: DtePayload, idempotencyKey?, metadata? }
 *   - `idempotencyKey` es obligatoria para reintentos seguros: repetir el POST con
 *     la misma clave devuelve el documento ya emitido (200, `idempotente: true`) en
 *     vez de consumir otro folio. Sin clave, el índice único (rut_emisor, tipo, folio)
 *     sigue impidiendo duplicar un folio real.
 *   - `metadata.offline_id` se conserva para que /api/sii/sync enlace la orden.
 */
export async function POST(req: Request) {
  try {
    const auth = await withAuth();
    if (auth.error) return auth.error;
    if (!roleIn(auth.profile?.role, ROLES_DTE)) {
      return apiError('Sin permisos para emitir documentos SII', 403);
    }

    const parsed = await parseBody(req, siiDocumentoEmitSchema);
    if ('error' in parsed) return parsed.error;
    const { payload, idempotencyKey, metadata } = parsed.data;

    if (!payload.Encabezado.TipoDTE) {
      return apiError('payload.Encabezado.TipoDTE es obligatorio', 400);
    }

    const engine = new SiiEngine();
    await engine.initForStore(auth.storeId);

    const resultado = await engine.emitirDocumento(payload as unknown as DtePayload, auth.storeId, {
      ...metadata,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });

    if (!resultado.success) {
      // Folio duplicado (real, sin idempotencyKey) es conflicto, no error del motor.
      const duplicado = /duplicad|23505|ya existe/i.test(resultado.error);
      return NextResponse.json(
        { success: false, error: resultado.error, code: duplicado ? 'FOLIO_DUPLICADO' : 'EMISION_FALLIDA' },
        { status: duplicado ? 409 : 422 },
      );
    }

    if (!resultado.idempotente) {
      await registrarEvento(auth.supabase, {
        storeId: auth.storeId,
        documentId: resultado.documentId,
        tipoEvento: 'EMISION',
        estadoNuevo: 'FIRMADO',
        origen: 'api',
        detalle: {
          folio: resultado.folio,
          tipo_dte: payload.Encabezado.TipoDTE,
          idempotency_key: idempotencyKey ?? null,
        },
      });
    }

    const documento = await obtenerDocumento(auth.supabase, auth.storeId, resultado.documentId);

    return NextResponse.json(
      {
        success: true,
        documentId: resultado.documentId,
        folio: resultado.folio,
        idempotente: resultado.idempotente === true,
        documento,
      },
      { status: resultado.idempotente ? 200 : 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: unknown) {
    console.error('[API SII Documentos] Error emitiendo:', error);
    return apiError(
      error instanceof Error ? error.message : 'Error interno del servidor',
      500,
    );
  }
}
