import { NextResponse } from 'next/server'
import { withAuth, internalError, MANAGEMENT_ROLES } from '@/lib/api-utils'

export async function GET() {
  try {
    // M-07: facturas y números de proveedor son datos de gestión, no de tienda.
    const auth = await withAuth({ roles: MANAGEMENT_ROLES })
    if ('error' in auth) return auth.error

    const { data: adjustments, error: adjError } = await auth.supabase
      .from('pending_inventory_adjustments')
      .select('id, store_id, invoice_number, supplier_name, supplier_metadata, invoice_url, items, status, created_at, updated_at')
      .eq('store_id', auth.storeId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (adjError) return internalError('GET /api/admin/inventory/adjustments', adjError)

    return NextResponse.json(adjustments)
  } catch (error: unknown) {
    return internalError('GET /api/admin/inventory/adjustments (unhandled)', error)
  }
}
