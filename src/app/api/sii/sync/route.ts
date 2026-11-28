import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SiiEngine } from '@/lib/sii/engine';
import { withAuth, apiError } from '@/lib/api-utils';
import type { DtePayload } from '@/lib/sii/types';
import { parseBody } from '@/lib/validations/http';
import { dtePayloadSchema, siiSyncSchema } from '@/lib/validations/sii';
import { roleIn, SII_OPERATION_ROLES } from '@/lib/constants/roles';

/** Fecha de emisión en hora de Chile, no en UTC (a las 21:00 ya es "mañana" en UTC). */
function hoyChile(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });
}

/**
 * Ítem de la cola con el `payload` sin validar.
 *
 * `parseBody` responde 400 a cualquier fallo de esquema, y el cliente de la cola
 * offline (`OfflineSyncManager`) solo descarta el ítem con 422/409: con 400 hace
 * `updateAttempts` y lo reintenta con backoff, así que un ítem con un payload que
 * nunca va a poder emitirse queda muerto en la cola. Por eso el sobre se valida
 * acá (400 es correcto: el ítem está mal formado) y el DTE se valida aparte con
 * `dtePayloadSchema` (422: el ítem está bien formado pero el documento no es
 * emitible).
 */
const siiSyncEnvelopeSchema = siiSyncSchema.omit({ payload: true }).extend({
  payload: z.unknown(),
});

/**
 * Fallos del motor que dependen únicamente del payload: reintentar no los arregla,
 * así que el ítem se descarta con 422. Deliberadamente NO incluye CAF, certificado,
 * `acteco` ni errores de base: eso se arregla en la tienda y descartar el ítem
 * perdería una venta que después sí se puede emitir.
 */
const FALLOS_NO_EMITIBLES: readonly RegExp[] = [
  /^Tipo de DTE \d+ no soportado por plantillas\.$/,
];

function esFalloNoEmitible(mensaje: string | undefined): boolean {
  if (!mensaje) return false;
  return FALLOS_NO_EMITIBLES.some((patron) => patron.test(mensaje));
}

function detalleDeIssues(error: z.ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

/**
 * Recibe un ítem de la cola del POS, emite el DTE firmado y lo enlaza con la orden.
 *
 * Contrato del `payload`: `DtePayload` completo (`Encabezado` + `Detalles`), armado
 * por `payloadDesdeVentaPos()`. Antes el POS enviaba un objeto sin `Encabezado` y el
 * motor emitía un documento sin receptor ni líneas.
 */
export async function POST(req: Request) {
  try {
    const auth = await withAuth();
    if (auth.error) return auth.error;

    if (!roleIn(auth.profile?.role, SII_OPERATION_ROLES)) {
      return apiError('Sin permisos para operar el SII', 403);
    }

    const parsed = await parseBody(req, siiSyncEnvelopeSchema);
    if ('error' in parsed) return parsed.error;
    const { id, payload, folio, storeId } = parsed.data;

    if (storeId !== auth.storeId) {
      return apiError('No autorizado para esta tienda', 403);
    }

    // El DTE en sí. Se valida después del chequeo de tienda (un ítem de otra tienda
    // no recibe detalles de validación) y responde 422, no el 400 de `parseBody`:
    // el cliente de la cola solo descarta el ítem con 422/409.
    const payloadValidado = dtePayloadSchema.safeParse(payload);
    if (!payloadValidado.success) {
      // Un ítem viejo de la cola (formato anterior `{items, totals, type, folio}`,
      // sin Encabezado) cae acá: no se puede emitir y reintentarlo solo retrasa al
      // resto de la cola.
      return NextResponse.json(
        {
          error:
            'Payload DTE no emitible: falta Encabezado o Detalles, o no cumplen el contrato del SII. Este ítem no se puede emitir.',
          code: 'DTE_NO_EMITIBLE',
          details: detalleDeIssues(payloadValidado.error),
        },
        { status: 422 },
      );
    }

    const { Encabezado, Detalles } = payloadValidado.data;

    // Cinturón de seguridad: un voucher jamás debe llegar al motor. Aunque el POS
    // encolara un DTE por error/race, la orden persistida como voucher bloquea la emisión.
    if (id) {
      const { data: orden } = await auth.supabase
        .from('orders')
        .select('id, metadata, sii_status')
        .eq('store_id', storeId)
        .eq('metadata->>offline_id', String(id))
        .maybeSingle()

      const metadata = orden?.metadata as { document_kind?: string } | null
      if (metadata?.document_kind === 'voucher' || orden?.sii_status === 'no_aplica') {
        console.error('[SII Sync] Intento de emitir DTE para voucher (offlineId=%s)', id)
        return NextResponse.json(
          { error: 'Voucher interno: no se emite DTE para esta venta', code: 'VOUCHER_NO_SII' },
          { status: 409 },
        )
      }
    }

    // Idempotencia: si el folio de esta orden ya se emitió (respuesta HTTP perdida,
    // reintento del latido), se devuelve el documento existente en vez de insertar
    // un segundo `sii_documents` para el mismo folio.
    if (id) {
      const { data: existente } = await auth.supabase
        .from('sii_documents')
        .select('id, folio')
        .eq('store_id', storeId)
        .contains('metadata', { offline_id: id })
        .maybeSingle();

      if (existente) {
        return NextResponse.json({
          success: true,
          folio: existente.folio,
          documentId: existente.id,
          yaEmitido: true,
        });
      }
    }

    const finalPayload = {
      ...payloadValidado.data,
      Encabezado: {
        ...Encabezado,
        Folio: folio ?? Encabezado.Folio ?? 0,
        TipoDTE: Encabezado.TipoDTE ?? 39,
        FchEmis: Encabezado.FchEmis || hoyChile(),
      },
      Detalles,
    } as unknown as DtePayload;

    const engine = new SiiEngine();
    await engine.initForStore(storeId);

    // `metadata.offline_id` es la clave que permite encontrar la emisión después
    // (idempotencia) y enlazar la orden con su documento.
    const result = await engine.emitirDocumento(finalPayload, storeId, id ? { offline_id: id } : {});

    if (!result.success) {
      if (result.error?.includes('duplicado')) {
        return NextResponse.json({ success: true, message: 'Ya procesado anteriormente' });
      }
      // Fallo del motor que depende del payload (p. ej. `TipoDTE` sin plantilla):
      // reintentarlo no lo arregla, se descarta con 422. El resto (CAF, certificado,
      // `acteco`, base de datos) es infraestructura de la tienda: 500 para que el
      // ítem se reintente cuando esté arreglado, en vez de perder la venta.
      if (esFalloNoEmitible(result.error)) {
        return NextResponse.json(
          { error: result.error, code: 'DTE_NO_EMITIBLE' },
          { status: 422 },
        );
      }
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    // Enlazar la orden con el documento emitido. El `offline_id` vive dentro de
    // `metadata` (así lo guarda `/api/orders`), no en una columna propia.
    if (id) {
      const { error: linkError } = await auth.supabase
        .from('orders')
        .update({
          sii_document_id: result.documentId,
          sii_status: 'firmado',
          folio: result.folio,
        })
        .eq('store_id', storeId)
        .eq('metadata->>offline_id', String(id));

      if (linkError) {
        // No se revierte la emisión: el DTE ya existe y es legal. Se reporta para
        // que la orden se pueda reenlazar sin reemitir el folio.
        console.error('[SII Sync] DTE emitido pero la orden no se pudo enlazar:', linkError.message);
      }
    }

    return NextResponse.json({
      success: true,
      folio: result.folio,
      documentId: result.documentId,
    });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    console.error('[SII Sync Error]', error);
    return NextResponse.json({ error: mensaje }, { status: 500 });
  }
}
