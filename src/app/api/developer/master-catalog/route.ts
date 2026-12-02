import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase'

/**
 * Catálogo maestro para el visor /developer/catalog.
 *
 * Lee `master_catalog_products` (la tabla que alimenta el lookup por código),
 * no el JSON estático, para que los productos que agregan las tiendas aparezcan
 * sin tener que redeployar `public/data/catalog.json`.
 */
export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const rows: Array<{
      sku: string
      name: string
      brand: string | null
      category: string | null
      reference_price: number | null
      image_url: string | null
      description: string | null
    }> = []

    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('master_catalog_products')
        .select('sku, name, brand, category, reference_price, image_url, description')
        .order('name')
        .range(from, from + 999)

      if (error) throw error
      const page = data ?? []
      rows.push(...page)
      if (page.length < 1000) break
    }

    const products = rows.map(row => ({
      name: row.name,
      sku: row.sku,
      brand: row.brand || '',
      price: row.reference_price ?? 0,
      category_main: row.category || 'Sin categoría',
      images: row.image_url ? [row.image_url] : [],
      specs: {},
      nutrition: {},
      description: row.description || '',
    }))

    return NextResponse.json(products)
  } catch (err) {
    console.error('[GET /api/developer/master-catalog] Error:', err)
    return NextResponse.json({ error: 'Error cargando catálogo maestro' }, { status: 500 })
  }
}
