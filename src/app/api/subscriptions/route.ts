import { NextResponse } from 'next/server';
import { withAuth, internalError, MANAGEMENT_ROLES } from '@/lib/api-utils'
import { parseBody } from '@/lib/validations/http'
import { subscriptionSchema } from '@/lib/validations/api'

export async function GET() {
  try {
    const auth = await withAuth()
    if ('error' in auth) return auth.error

    const { supabase, storeId } = auth

    // 1. Obtener la suscripción actual de la tienda
    const { data: subscription, error: subError } = await supabase
      .from('subscriptions')
      .select('id, store_id, tier_id, status, current_period_start, current_period_end, created_at, updated_at, tier:subscription_tiers(id, name, slug, price_clp, max_products, max_users, max_terminals, features)')
      .eq('store_id', storeId)
      .single();

    // 2. Obtener todos los tiers disponibles
    const { data: tiers, error: tiersError } = await supabase
      .from('subscription_tiers')
      .select('id, name, slug, price_clp, max_products, max_users, max_terminals, features')
      .order('price_clp', { ascending: true })
      .limit(50);

    if (tiersError) {
      return internalError('GET /api/subscriptions (tiers)', tiersError);
    }

    if (subError && subError.code !== 'PGRST116') { // Ignorar si no hay suscripción aún
      return internalError('GET /api/subscriptions (subscription)', subError);
    }

    return NextResponse.json({
      subscription: subscription || null,
      tiers: tiers
    });
  } catch (error) {
    return internalError('GET /api/subscriptions', error)
  }
}

/**
 * A-04: el cambio de plan NO se puede hacer desde una sesión de usuario.
 *
 * Antes esta ruta hacía un `upsert` de `subscriptions` con cualquier `tier_id`
 * del body ("Simulación de cambio de plan"), así que cualquier miembro del
 * tenant —incluido `customer`— subía la tienda al plan tope sin pagar.
 * La escritura queda reservada a `service_role` (server action con pago
 * confirmado) y, en DB, a `revoke insert, update, delete on public.subscriptions
 * from authenticated` (migración 042).
 */
export async function PATCH(req: Request) {
  // A-04: aunque la ruta ya rechaza todo cambio sin pago confirmado, el gate
  // declara explícitamente que solo gestión puede intentar la operación.
  const auth = await withAuth({ roles: MANAGEMENT_ROLES })
  if ('error' in auth) return auth.error

  // Se mantiene la validación de entrada para no filtrar si el tier existe.
  const parsed = await parseBody(req, subscriptionSchema)
  if ('error' in parsed) return parsed.error

  console.warn(
    '[PATCH /api/subscriptions] Rechazado: el cambio de plan requiere pago confirmado',
    { storeId: auth.storeId, callerRole: auth.profile?.role }
  )

  return NextResponse.json(
    { error: 'El cambio de plan requiere un pago confirmado y no está disponible desde esta ruta' },
    { status: 403 }
  )
}
