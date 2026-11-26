import { NextResponse } from 'next/server'
import { withAuth, internalError, MANAGEMENT_ROLES, STAFF_ROLES } from '@/lib/api-utils'
import { parseBody } from '@/lib/validations/http'
import { terminalCreateSchema } from '@/lib/validations/api'

const TERMINAL_SELECT = 'id, store_id, name, description, is_active, status, current_user_id, last_ip, created_at'

export async function GET() {
  try {
    // El POS lo consume como `cashier`+; un `customer` no debe enumerar terminales.
    const auth = await withAuth({ roles: STAFF_ROLES })
    if ('error' in auth) return auth.error

    const { supabase, storeId } = auth

    const { data: terminals, error } = await supabase
      .from('terminals')
      .select(TERMINAL_SELECT)
      .eq('store_id', storeId)
      .eq('is_active', true)
      .order('name')
      .limit(200)

    if (error) return internalError('GET /api/terminals', error)

    const { data: activeSessions } = await supabase
      .from('cash_sessions')
      .select('terminal_id, user_id, cashier_name')
      .is('closed_at', null)
      .eq('store_id', storeId)
      .limit(200)

    const terminalsWithStatus = (terminals ?? []).map((t) => {
      const activeSession = activeSessions?.find((s) => s.terminal_id === t.id)
      return {
        ...t,
        status: activeSession ? 'open' : 'closed',
        current_user_id: activeSession ? activeSession.user_id : null,
        current_user_name: activeSession ? activeSession.cashier_name : null,
        // Forzamos current_user a null para evitar mostrar perfiles stale de la tabla terminals
        current_user: null
      }
    })

    return NextResponse.json(terminalsWithStatus)
  } catch (error) {
    return internalError('GET /api/terminals (unhandled)', error)
  }
}

export async function POST(req: Request) {
  try {
    // A-07: crear terminal es una operación de gestión de la tienda.
    const auth = await withAuth({ roles: MANAGEMENT_ROLES })
    if ('error' in auth) return auth.error

    const parsed = await parseBody(req, terminalCreateSchema)
    if ('error' in parsed) return parsed.error
    const body = parsed.data

    const { data, error } = await auth.supabase
      .from('terminals')
      .insert([{
        name: body.name,
        description: body.description ?? '',
        store_id: auth.storeId
      }])
      .select(TERMINAL_SELECT)
      .single()

    if (error) return internalError('POST /api/terminals', error)
    return NextResponse.json(data, { status: 201 })
  } catch (err) {
    return internalError('POST /api/terminals (unhandled)', err)
  }
}
