import { NextResponse } from 'next/server';
import { SiiEngine } from '@/lib/sii/engine';
import { withAuth, apiError } from '@/lib/api-utils';
import { parseParams } from '@/lib/validations/http';
import { siiDocumentIdSchema } from '@/lib/validations/sii';
import { roleIn, SII_OPERATION_ROLES } from '@/lib/constants/roles';
import {
  motivoNoReintentable,
  obtenerDocumento,
  puedeReintentar,
  reclamarReintento,
  registrarEvento,
} from '@/lib/sii/dte-repository';

const ROLES_DTE = [...SII_OPERATION_ROLES, 'superadmin'] as const;

/**
 * POST /api/sii/documentos/[id]/reintentar
 * Reintenta el envío al SII de un DTE que todavía no fue recepcionado.
 *
 * Idempotencia en tres capas:
 *   1. `puedeReintentar`: si ya hay track id, no se reenvía (409).
 *   2. `reclamarReintento`: update optimista sobre `intentos_envio`; dos clics
 *      simultáneos no disparan dos envíos.
 *   3. El motor (`yaFueRecibido` + track id) evita un segundo envío del mismo folio.
 *
 * El estado resultante se lee de la base (el motor lo actualiza), no se inventa acá.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await withAuth();
    if (auth.error) return auth.error;
    if (!roleIn(auth.profile?.role, ROLES_DTE)) {
      return apiError('Sin permisos para operar el SII', 403);
    }

    const parsed = parseParams(await params, siiDocumentIdSchema);
    if ('error' in parsed) return parsed.error;

    const documento = await obtenerDocumento(auth.supabase, auth.storeId, parsed.data.id);
    if (!documento) return apiError('Documento no encontrado', 404);

    if (!puedeReintentar(documento)) {
      return NextResponse.json(
        {
          success: false,
          error: motivoNoReintentable(documento),
          estado: documento.estado,
          estado_sii: documento.estado_sii,
          track_id: documento.track_id,
        },
        { status: 409 },
      );
    }

    const reclamado = await reclamarReintento(auth.supabase, documento);
    if (!reclamado) {
      return NextResponse.json(
        {
          success: false,
          error: 'Ya hay un reintento en curso para este documento. Espere el resultado antes de reintentar de nuevo.',
          code: 'REINTENTO_EN_CURSO',
        },
        { status: 409 },
      );
    }

    const engine = new SiiEngine();
    await engine.initForStore(auth.storeId);
    const resultado = await engine.enviarDocumentoAlSII(documento.id, auth.storeId);

    const yaEnviado = 'yaEnviado' in resultado && resultado.yaEnviado === true;

    await registrarEvento(auth.supabase, {
      storeId: auth.storeId,
      documentId: documento.id,
      tipoEvento: 'REINTENTO',
      estadoAnterior: documento.estado,
      estadoNuevo: resultado.success ? 'ENVIADO' : 'RECHAZADO',
      trackId: resultado.success ? (resultado.trackId ?? null) : null,
      origen: 'api',
      detalle: {
        intento: (documento.intentos_envio ?? 0) + 1,
        ya_enviado: yaEnviado,
        error: resultado.success ? null : resultado.error,
      },
    });

    const actualizado = await obtenerDocumento(auth.supabase, auth.storeId, documento.id);

    if (!resultado.success) {
      return NextResponse.json(
        {
          success: false,
          error: resultado.error,
          estado: actualizado?.estado ?? documento.estado,
          estado_sii: actualizado?.estado_sii ?? documento.estado_sii,
          track_id: actualizado?.track_id ?? documento.track_id,
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        documentId: documento.id,
        trackId: resultado.trackId ?? null,
        yaEnviado,
        estado: actualizado?.estado ?? null,
        estado_sii: actualizado?.estado_sii ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: unknown) {
    console.error('[API SII Reintentar] Error:', error);
    return apiError(
      error instanceof Error ? error.message : 'Error interno del servidor',
      500,
    );
  }
}
