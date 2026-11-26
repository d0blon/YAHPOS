import { NextResponse } from 'next/server'
import { withAuth, internalError, MANAGEMENT_ROLES } from '@/lib/api-utils'

export async function GET() {
  try {
    // M-07: el listado de sucursales solo lo consume el panel de gestión.
    const auth = await withAuth({ roles: MANAGEMENT_ROLES })
    if ('error' in auth) return auth.error

    const { data, error } = await auth.supabase
      .from('branches')
      .select('id, store_id, name, address, phone, is_active, created_at')
      .eq('store_id', auth.storeId)
      .order('name')
      .limit(100)

    if (error) return internalError('GET /api/branches', error)

    return NextResponse.json(data)
  } catch (error) {
    return internalError('GET /api/branches (unhandled)', error)
  }
}
