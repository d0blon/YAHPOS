import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase'
import { parseBody, parseQuery } from '@/lib/validations/http'
import { productLookupQuerySchema, productSubmissionSchema } from '@/lib/validations/api'

export async function GET(request: Request) {
  try {
    const parsedQuery = parseQuery(request, productLookupQuerySchema)
    if ('error' in parsedQuery) return parsedQuery.error
    const code = parsedQuery.data.code

    const supabase = await createClient()

    // Validar sesión
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 })
    }

    // Consulta única al catálogo maestro propio (ya no se busca en products cross-tenant)
    const { data: masterProduct } = await supabase
      .from('master_catalog_products')
      .select('name, brand, category, image_url, description')
      .eq('sku', code)
      .maybeSingle()

    if (masterProduct) {
      return NextResponse.json({
        success: true,
        source: 'master_catalog',
        product: { 
          name: masterProduct.name, 
          category: masterProduct.category, 
          image_url: masterProduct.image_url,
          brand: masterProduct.brand,
          description: masterProduct.description
        }
      })
    }

    return NextResponse.json({ 
      success: false, 
      source: null, 
      error: 'Producto no encontrado'
    })
  } catch (err) {
    console.error('[GET /api/products/lookup] Error:', err)
    return NextResponse.json({ success: false, error: 'Error interno del servidor' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient()

    // Validar sesión
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 })
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('store_id')
      .eq('id', user.id)
      .single()

    if (!profile || !profile.store_id) {
      return NextResponse.json({ success: false, error: 'Tienda no encontrada' }, { status: 403 })
    }

    const parsed = await parseBody(request, productSubmissionSchema)
    if ('error' in parsed) return parsed.error
    const { sku, name, brand, category, image_url } = parsed.data

    // Evitar duplicados: si el código ya existe en el catálogo maestro o ya
    // tiene una submission pendiente, no se vuelve a encolar.
    const adminClient = createAdminClient()
    const [{ data: existingMaster }, { data: existingPending }] = await Promise.all([
      adminClient.from('master_catalog_products').select('id').eq('sku', sku).maybeSingle(),
      adminClient.from('master_catalog_submissions').select('id').eq('sku', sku).eq('status', 'pending').maybeSingle(),
    ])

    if (existingMaster) {
      return NextResponse.json({ success: true, already_exists: true, source: 'master_catalog' })
    }
    if (existingPending) {
      return NextResponse.json({ success: true, already_pending: true })
    }

    // Auto-alta: el catálogo maestro se alimenta con el código + nombre que
    // ingresa cualquier negocio. La submission queda como auditoría (approved)
    // para que el Product Owner pueda corregir/eliminar después.
    const now = new Date().toISOString()
    const { error: upsertError } = await adminClient
      .from('master_catalog_products')
      .upsert({
        sku,
        name,
        brand: brand || null,
        category: category || null,
        image_url: image_url || null,
        updated_at: now,
      }, { onConflict: 'sku' })

    if (upsertError) {
      console.error('[POST /api/products/lookup] Master upsert error:', upsertError.message)
      return NextResponse.json({ success: false, error: upsertError.message }, { status: 500 })
    }

    // Insertar usando el admin client porque la tabla deniega todo acceso por RLS a 'authenticated'
    const { error } = await adminClient
      .from('master_catalog_submissions')
      .insert({
        sku,
        name,
        brand: brand || null,
        category: category || null,
        image_url: image_url || null,
        submitted_by_store_id: profile.store_id,
        status: 'approved',
        reviewed_at: now
      })

    if (error) {
      console.error('[POST /api/products/lookup] Insert error:', error.message)
      return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[POST /api/products/lookup] Error:', err)
    return NextResponse.json({ success: false, error: 'Error interno del servidor' }, { status: 500 })
  }
}
