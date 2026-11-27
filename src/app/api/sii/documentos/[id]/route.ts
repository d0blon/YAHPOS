import { NextResponse } from 'next/server';
import { withAuth, apiError } from '@/lib/api-utils';
import { parseParams } from '@/lib/validations/http';
import { siiDocumentIdSchema } from '@/lib/validations/sii';
import { roleIn, SII_OPERATION_ROLES } from '@/lib/constants/roles';
import { listarEventos, obtenerDocumento } from '@/lib/sii/dte-repository';

const ROLES_DTE = [...SII_OPERATION_ROLES, 'superadmin'] as const;

/**
 * GET /api/sii/documentos/[id]
 * Estado persistido del documento + historial de eventos.
 *
 * No llama al SII: es la foto local del ciclo de vida. Para preguntarle al SII el
 * veredicto de un envío ya recepcionado existe GET /api/sii/estado/[id], que
 * actualiza `estado_sii` y registra la llamada en `sii_logs`.
 *
 * Un id de otra tienda no existe para RLS: responde 404, no 403 (no se filtra la
 * existencia de documentos ajenos).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await withAuth();
    if (auth.error) return auth.error;
    if (!roleIn(auth.profile?.role, ROLES_DTE)) {
      return apiError('Sin permisos para consultar documentos SII', 403);
    }

    const parsed = parseParams(await params, siiDocumentIdSchema);
    if ('error' in parsed) return parsed.error;

    const documento = await obtenerDocumento(auth.supabase, auth.storeId, parsed.data.id);
    if (!documento) return apiError('Documento no encontrado', 404);

    const eventos = await listarEventos(auth.supabase, auth.storeId, documento.id);

    return NextResponse.json(
      { documento, eventos },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: unknown) {
    console.error('[API SII Documento] Error consultando:', error);
    return apiError(
      error instanceof Error ? error.message : 'Error interno del servidor',
      500,
    );
  }
}
