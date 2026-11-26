import { NextResponse } from 'next/server'
import { withAuth, internalError, STAFF_ROLES } from '@/lib/api-utils'

export async function GET() {
  try {
    // El catálogo de categorías lo consume el POS/panel como staff;
    // un `customer` no tiene por qué enumerarlo.
    const auth = await withAuth({ roles: STAFF_ROLES })
    if ('error' in auth) return auth.error

    const { data: products, error: pError } = await auth.supabase
      .from('products')
      .select('category')
      .eq('store_id', auth.storeId)
      .limit(2000)

    if (pError) return internalError('GET /api/categories', pError)

    const uniqueNames = Array.from(new Set((products || []).map(p => p.category).filter(Boolean)))
    const mockCategories = uniqueNames.map(name => ({
      id: name,
      name: name,
      slug: String(name).toLowerCase().replace(/\s+/g, '-')
    }))

    return NextResponse.json(mockCategories)
  } catch (error: unknown) {
    return internalError('GET /api/categories (unhandled)', error)
  }
}
