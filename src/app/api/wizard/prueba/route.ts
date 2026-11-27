import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase';
import { SiiEngine } from '@/lib/sii/engine';
import { SII_MANAGEMENT_ROLES, roleIn } from '@/lib/constants/roles';
import { fechaChile } from '@/lib/sii/fecha-chile';
import { getCasoPrueba } from '@/lib/sii/test-cases';

/**
 * Caso del catálogo (`src/lib/sii/test-cases.ts`) que usa el asistente. El payload no se
 * arma aquí: el catálogo es la única fuente de los DTE de prueba y de certificación.
 */
const CASO_PRUEBA = getCasoPrueba('B39_AFECTA');

/**
 * Emite un DTE de prueba para validar que la configuración esté completa.
 * 
 * Este endpoint:
 * 1. Verifica que haya certificado, CAF del tipo del caso y resolución configurados
 * 2. Genera el DTE del caso `B39_AFECTA` del catálogo
 * 3. Marca el DTE como test en metadata (no se envía al SII)
 * 4. Devuelve el resultado para mostrar feedback al usuario
 */
export async function POST() {
  try {
    if (!CASO_PRUEBA) {
      return NextResponse.json({ error: 'El catálogo de pruebas SII no define el caso B39_AFECTA' }, { status: 500 });
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('store_id, role')
      .eq('id', user.id)
      .single();

    if (!profile?.store_id) {
      return NextResponse.json({ error: 'Perfil sin tienda' }, { status: 400 });
    }

    if (!roleIn(profile.role, SII_MANAGEMENT_ROLES)) {
      return NextResponse.json(
        { error: 'No tienes permiso para gestionar la configuración SII' },
        { status: 403 }
      );
    }

    // Verificar que la configuración esté completa
    const { data: config } = await supabase
      .from('sii_config')
      .select('certificado_pfx_encrypted, nro_resol, fch_resol')
      .eq('store_id', profile.store_id)
      .limit(1)
      .single();

    if (!config) {
      return NextResponse.json(
        { error: 'No hay configuración SII. Completa los pasos anteriores.' },
        { status: 400 }
      );
    }

    // Verificar certificado (columna real; `pfx_encrypted` no existe en sii_config)
    if (!config.certificado_pfx_encrypted) {
      return NextResponse.json(
        { error: 'Falta certificado digital. Sube el .pfx en el paso 1.' },
        { status: 400 }
      );
    }

    // Verificar CAF del tipo que exige el caso (fail-closed: sin CAF del tipo, el motor
    // rechazaría al timbrar y el asistente mostraría un éxito falso).
    const { data: folios } = await supabase
      .from('sii_folios')
      .select('id')
      .eq('store_id', profile.store_id)
      .eq('activo', true)
      .eq('tipo_dte', CASO_PRUEBA.requiresCaf)
      .limit(1);

    if (!folios || folios.length === 0) {
      return NextResponse.json(
        { error: `Falta CAF (folios) del tipo ${CASO_PRUEBA.requiresCaf}. Carga un CAF en el paso 2.` },
        { status: 400 }
      );
    }

    // Verificar resolución
    if (config.nro_resol === null || config.nro_resol === undefined || !config.fch_resol) {
      return NextResponse.json(
        { error: 'Falta resolución SII. Ingresa la resolución en el paso 3.' },
        { status: 400 }
      );
    }

    // Crear DTE de prueba con el caso del catálogo
    const engine = new SiiEngine();
    await engine.initForStore(profile.store_id);

    // El payload sale del catálogo: un solo lugar define los DTE de prueba. `metadata.test`
    // mantiene la firma mock y el DTE fuera del SII.
    const payload = CASO_PRUEBA.buildPayload(fechaChile());

    try {
      const resultado = await engine.emitirBoleta(
        payload,
        profile.store_id,
        { test: true } // Marcar como test (no se envía al SII)
      );

      if (!resultado.success) {
        return NextResponse.json(
          { 
            error: 'Error emitiendo DTE de prueba',
            details: resultado.error || 'Error desconocido'
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          folio: resultado.folio,
          mensaje: '✅ DTE de prueba emitido correctamente. Tu configuración está completa.',
        }
      });

    } catch (error) {
      console.error('Error emitiendo DTE de prueba:', error);
      return NextResponse.json(
        { 
          error: 'Error emitiendo DTE de prueba',
          details: error instanceof Error ? error.message : 'Error desconocido'
        },
        { status: 400 }
      );
    }

  } catch (error) {
    console.error('Error en wizard/prueba:', error);
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500 }
    );
  }
}
