import { NextResponse } from 'next/server'
import { withAuth, internalError, MANAGEMENT_ROLES } from '@/lib/api-utils'

const CASH_SESSION_COLUMNS = 'id, store_id, terminal_id, user_id, cashier_id, cashier_name, status, opening_amount, closing_amount, total_cash_sales, total_card_sales, total_transfer_sales, total_incomes, total_expenses, opened_at, closed_at, notes, terminals(name)'

export async function GET() {
  try {
    // M-07: el detalle de cajas es información financiera de gestión.
    const auth = await withAuth({ roles: MANAGEMENT_ROLES })
    if ('error' in auth) return auth.error

    const { data: sessions, error } = await auth.supabase
      .from('cash_sessions')
      .select(CASH_SESSION_COLUMNS)
      .eq('store_id', auth.storeId)
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(100)

    if (error) return internalError('GET /api/admin/cash-sessions', error)

    return NextResponse.json(sessions)
  } catch (error: unknown) {
    return internalError('GET /api/admin/cash-sessions (unhandled)', error)
  }
}
