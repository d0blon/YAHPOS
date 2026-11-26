import { NextResponse } from 'next/server'
import { withAuth, internalError, STAFF_ROLES } from '@/lib/api-utils'
import { parseBody, parseQuery } from '@/lib/validations/http'
import { posDraftQuerySchema, posDraftSchema } from '@/lib/validations/api'

export async function GET(req: Request) {
  try {
    // El borrador del POS es una operación de caja.
    const auth = await withAuth({ roles: STAFF_ROLES })
    if ('error' in auth) return auth.error

    const parsedQuery = parseQuery(req, posDraftQuerySchema)
    if ('error' in parsedQuery) return parsedQuery.error
    const sessionId = parsedQuery.data.sessionId

    const { data, error } = await auth.supabase
      .from('pos_drafts')
      .select('id, session_id, user_id, store_id, cart_data, suspended_orders_data, updated_at')
      .eq('user_id', auth.user.id)
      .eq('session_id', sessionId)
      .eq('store_id', auth.storeId)
      .single()

    if (error && error.code !== 'PGRST116') {
      return internalError('GET /api/pos/draft', error)
    }

    return NextResponse.json({ draft: data || null })
  } catch (error) {
    return internalError('GET /api/pos/draft (unhandled)', error)
  }
}

export async function POST(req: Request) {
  try {
    const auth = await withAuth({ roles: STAFF_ROLES })
    if ('error' in auth) return auth.error

    const parsed = await parseBody(req, posDraftSchema)
    if ('error' in parsed) return parsed.error
    const { sessionId, cartData, suspendedOrdersData } = parsed.data

    const { data, error } = await auth.supabase
      .from('pos_drafts')
      .upsert({
        session_id: sessionId,
        user_id: auth.user.id,
        store_id: auth.storeId,
        cart_data: cartData,
        suspended_orders_data: suspendedOrdersData,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'session_id,user_id'
      })
      .select('id, session_id, user_id, store_id, updated_at')

    if (error) {
      console.error('[POS DRAFT] Error upserting:', error)
      return internalError('POST /api/pos/draft', error)
    }

    return NextResponse.json({ success: true, data })
  } catch (error) {
    return internalError('POST /api/pos/draft (unhandled)', error)
  }
}
