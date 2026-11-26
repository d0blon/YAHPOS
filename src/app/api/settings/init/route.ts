import { NextResponse } from 'next/server';
import { withAuth, internalError, MANAGEMENT_ROLES } from '@/lib/api-utils';

export async function POST() {
  try {
    // A-01: inicializar la configuración es una operación de gestión.
    const auth = await withAuth({ roles: MANAGEMENT_ROLES });
    if ('error' in auth) return auth.error;

    const { supabase, storeId } = auth;

    // Verificar si ya existen configuraciones para esta tienda
    const { count, error: countError } = await supabase
      .from('settings')
      .select('key', { count: 'exact', head: true })
      .eq('store_id', storeId);

    if (countError) return internalError('POST /api/settings/init (count)', countError);

    if (count && count > 0) {
      return NextResponse.json({ 
        success: true, 
        message: 'La configuración ya existe para esta tienda.',
        alreadyExists: true 
      });
    }

    // Configuraciones por defecto
    const defaultSettings = [
      { key: 'loyalty_enabled', value: 'true' },
      { key: 'loyalty_name', value: 'Puntos' },
      { key: 'loyalty_accumulation_rate', value: '100' }, // 1 punto por cada $100
      { key: 'loyalty_redemption_rate', value: '1' },     // $1 por cada punto
      { key: 'receipt_message', value: '¡Gracias por su compra!' },
      { key: 'receipt_show_logo', value: 'true' },
      { key: 'receipt_show_powered_by', value: 'true' },
      { key: 'receipt_powered_by_text', value: 'Powered by YAHPOS!.cl' },
      { key: 'pos_tax_rate', value: '19' },
      { key: 'pos_currency', value: 'CLP' }
    ];

    const { error } = await supabase
      .from('settings')
      .insert(
        defaultSettings.map(s => ({
          ...s,
          store_id: storeId
        }))
      );

    if (error) return internalError('POST /api/settings/init (insert)', error);

    return NextResponse.json({ 
      success: true, 
      message: 'Configuración inicializada correctamente.' 
    });
  } catch (error) {
    return internalError('POST /api/settings/init', error)
  }
}
