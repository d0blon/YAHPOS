import { NextResponse } from 'next/server'
import { parseBody, parseQuery } from '@/lib/validations/http'
import { productsQuerySchema } from '@/lib/validations/api'
import { createClient, createAdminClient } from '@/lib/supabase'
import { withAuth, internalError, MANAGEMENT_ROLES } from '@/lib/api-utils'
import { generateSlug } from '@/lib/utils'
import { productSchema } from '@/lib/validations/products'
import fs from 'fs'
import path from 'path'

export const revalidate = 60;

const DEMO_HOST_PREFIX = 'master.'

interface CatalogItem {
  name: string
  price: number
  sku?: string
  brand?: string
  images?: string[]
  tags?: string[]
  name_raw?: string
  category_main?: string
}

interface NormalizedProduct {
  id: string
  name: string
  slug: string
  description: string
  price: number
  image: string
  category: string
  categorySlug: string
  categoryId: string
  stock: number
  lowStockThreshold: number
  sku: string
  barcode: string
  brand: string
  unit: string
  isActive: boolean
  isFeatured: boolean
  discount: number
  isExempt: boolean
  nutritionalSeals: number
  isRealtimeTracked: boolean
  createdAt: string
  updatedAt: string
  tags?: string[]
  volume?: string | null
  supplierName?: string | null
  supplierMetadata?: unknown
}

interface InventoryRow {
  branch_id: string | number
  stock: number
  min_stock: number | null
}

interface ProductRow {
  id: string | number
  name: string
  slug: string
  description: string | null
  price: number
  image: string | null
  category: string | null
  stock: number | null
  sku: string | null
  barcode: string | null
  brand: string | null
  volume: string | null
  supplier_name: string | null
  supplier_metadata: unknown
  unit: string | null
  is_exempt: boolean | null
  nutritional_seals: number | null
  is_realtime_tracked: boolean | null
  created_at: string
  inventory: InventoryRow[] | null
}

interface CategoryLookupRow {
  category: string | null
}

// Columnas reales de `products` (verificadas contra el esquema de Supabase el
// 2026-11-23: no existen low_stock_threshold, is_active ni updated_at).
const PRODUCT_COLUMNS =
  'id, name, slug, description, price, image, category, stock, sku, barcode, brand, volume, supplier_name, supplier_metadata, unit, is_exempt, nutritional_seals, is_realtime_tracked, created_at, inventory(branch_id, stock, min_stock)'

// PostgREST recorta CADA request a `max-rows` (1000 en este proyecto) sin importar
// el `.limit()` que se pida: `?limit=5000` devuelve 1000. Por eso el catálogo
// completo se arma paginando con `.range()` (mismo tamaño de página que max-rows).
const POSTGREST_PAGE_SIZE = 1000
// Techo duro del loop de paginación (100 × 1000 = 100k productos por tienda).
const MAX_PAGES = 100
// La lista de categorías reales de una tienda se cachea para no escanearla en
// cada request de /categoria/[slug].
const CATEGORY_CACHE_TTL_MS = 60_000

type AdminClient = ReturnType<typeof createAdminClient>

interface CategoryCacheEntry {
  valuesBySlug: Map<string, string[]>
  expiresAt: number
}

const categoryCache = new Map<string, CategoryCacheEntry>()

// ─── Búsqueda ?search= (filtro en SQL, no en JS) ──────────────────────────────

const ACCENTED_BY_BASE: Record<string, string> = {
  a: 'á',
  e: 'é',
  i: 'í',
  o: 'ó',
  u: 'ú',
  n: 'ñ',
}

// El término se limpia con la misma lógica que usaba `generateSlug` para comparar
// en JS (sin `%`, `*`, comas ni paréntesis), pero conservando los acentos: el
// filtro va a la DB y necesita distinguir "azucar" de "azúcar".
function sanitizeSearchTerm(term: string): string {
  return term
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

/**
 * Variantes de acentuación del término: la columna `name` guarda acentos
 * ("Azúcar", "Café") y `ilike` es sensible a ellos. La búsqueda histórica en JS
 * comparaba `generateSlug(name)`, o sea era insensible a acentos; para no
 * degradarla se agrega la forma sin acentos y una variante por cada vocal que
 * puede llevarlo (cubre todo el español: la mayoría de las palabras lleva un
 * solo acento).
 */
function accentVariants(term: string): string[] {
  const unaccented = term
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  const variants = new Set<string>([term, unaccented])
  let generated = 0
  for (let i = 0; i < unaccented.length && generated < 10; i++) {
    const accented = ACCENTED_BY_BASE[unaccented[i]]
    if (!accented) continue
    variants.add(unaccented.slice(0, i) + accented + unaccented.slice(i + 1))
    generated++
  }
  return [...variants].filter((variant) => variant.length > 0)
}

/**
 * Construye el filtro `or` de PostgREST para `?search=`: reemplaza el lookup que
 * bajaba 1000 filas (recorte arbitrario de PostgREST) y filtraba en JS.
 * Los valores van entre comillas dobles para que espacios y guiones no rompan la
 * gramática de `or`, y `*` es el comodín de `ilike` en PostgREST.
 */
function buildSearchFilter(term: string): string | null {
  const cleaned = sanitizeSearchTerm(term)
  if (cleaned.length === 0) return null

  const bases = new Set<string>(accentVariants(cleaned))
  if (cleaned.includes(' ')) {
    // Paridad con la búsqueda anterior: `generateSlug` convertía espacios en
    // guiones, así que "leche entera" también encontraba "Leche-Entera".
    for (const variant of accentVariants(cleaned.split(' ').join('-'))) bases.add(variant)
  }

  const quote = (value: string) => `"*${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}*"`
  const clauses = [...bases].map((variant) => `name.ilike.${quote(variant)}`)
  // SKU y código de barras son alfanuméricos: se buscan con el término tal cual.
  clauses.push(`sku.ilike.${quote(cleaned)}`, `barcode.ilike.${quote(cleaned)}`)
  return clauses.join(',')
}

// ─── Categoría ?category= ─────────────────────────────────────────────────────

/**
 * `products.category` guarda valores como "Lácteos", "Bebidas Alcohólicas" o
 * "Arroz, Legumbres y Semillas", y la URL llega con el slug ("lacteos",
 * "bebidas-alcoholicas"). Reconstruir el valor desde el slug es ambiguo (espacios,
 * comas, acentos), así que se leen las categorías reales de la tienda (columna
 * `category` paginada, para no caer en el techo de 1000) y se comparan por slug.
 * El resultado se cachea por tienda: son ~70 valores y cambian poco.
 *
 * Con `ilike` comodín habría colisiones reales ("quesos" también matchea
 * "Fiambrería Embutidos y Quesos"), por eso el producto se filtra después con
 * `.in('category', valoresReales)` (igualdad exacta en SQL).
 */
async function resolveCategoryValues(
  admin: AdminClient,
  storeId: string,
  categorySlug: string
): Promise<{ values: string[] | null; error: string | null }> {
  const targetSlug = generateSlug(categorySlug)
  const cached = categoryCache.get(storeId)
  if (cached && cached.expiresAt > Date.now()) {
    return { values: cached.valuesBySlug.get(targetSlug) ?? [], error: null }
  }

  const valuesBySlug = new Map<string, string[]>()
  let offset = 0
  let exhausted = false

  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await admin
      .from('products')
      .select('category')
      .eq('store_id', storeId)
      .order('id', { ascending: true })
      .range(offset, offset + POSTGREST_PAGE_SIZE - 1)

    if (error) {
      console.error('[API /products] Category Lookup Error:', error.message)
      return { values: null, error: error.message }
    }

    const rows = (data ?? []) as CategoryLookupRow[]
    for (const row of rows) {
      const raw = (row.category ?? '').trim()
      if (!raw) continue
      const slug = generateSlug(raw)
      const list = valuesBySlug.get(slug) ?? []
      if (!list.includes(raw)) list.push(raw)
      valuesBySlug.set(slug, list)
    }

    offset += rows.length
    if (rows.length < POSTGREST_PAGE_SIZE) {
      exhausted = true
      break
    }
  }

  if (!exhausted) {
    // No se pudo leer el catálogo completo: fail-closed, no filtrar a medias.
    const message = `Catálogo de categorías excede ${MAX_PAGES} páginas`
    console.error('[API /products] Category Lookup Error:', message)
    return { values: null, error: message }
  }

  categoryCache.set(storeId, { valuesBySlug, expiresAt: Date.now() + CATEGORY_CACHE_TTL_MS })
  return { values: valuesBySlug.get(targetSlug) ?? [], error: null }
}

// ─── Listado con paginación real (sin techo de 1000) ──────────────────────────

interface ListFilters {
  categoryValues: string[] | null
  searchFilter: string | null
}

interface ListResult {
  rows: ProductRow[]
  total: number | null
  error: string | null
}

async function fetchProductRows(
  admin: AdminClient,
  storeId: string,
  filters: ListFilters,
  limit: number | null,
  offset: number
): Promise<ListResult> {
  const rows: ProductRow[] = []
  let total: number | null = null
  let cursor = offset
  let exhausted = false

  for (let page = 0; page < MAX_PAGES; page++) {
    const size = limit === null
      ? POSTGREST_PAGE_SIZE
      : Math.min(POSTGREST_PAGE_SIZE, limit - rows.length)
    if (size <= 0) break

    let query = admin
      .from('products')
      .select(PRODUCT_COLUMNS, limit === null ? undefined : { count: 'exact' })
      .eq('store_id', storeId)

    if (filters.categoryValues !== null) {
      query = query.in('category', filters.categoryValues)
    }
    if (filters.searchFilter !== null) {
      query = query.or(filters.searchFilter)
    }

    const { data, error, count } = await query
      // Orden estable (name + id): sin el desempate por id, dos requests de
      // `.range()` pueden repetir o saltear filas con el mismo nombre.
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(cursor, cursor + size - 1)

    if (error) {
      console.error('[API /products] List Error:', error.message)
      return { rows: [], total, error: error.message }
    }
    if (total === null && typeof count === 'number') total = count

    const pageRows = (data ?? []) as ProductRow[]
    rows.push(...pageRows)
    cursor += pageRows.length

    if (pageRows.length < size) {
      exhausted = true
      break
    }
    if (limit !== null && rows.length >= limit) break
    if (total !== null && rows.length >= total) break
  }

  if (!exhausted && (limit === null || rows.length < limit) && (total === null || rows.length < total)) {
    // Mismo criterio fail-closed que la resolución de categoría: mejor un 500
    // explícito que un catálogo truncado en silencio.
    const message = `Catálogo excede ${MAX_PAGES} páginas (${rows.length} filas leídas)`
    console.error('[API /products] List Error:', message)
    return { rows: [], total, error: message }
  }

  return { rows, total, error: null }
}


let catalogCache: CatalogItem[] | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`catalog.json: ${field} debe ser string`)
  return value
}

function optionalStringArray(value: unknown, field: string): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.some((entry: unknown) => typeof entry !== 'string')) {
    throw new Error(`catalog.json: ${field} debe ser un array de strings`)
  }
  return value as string[]
}

function parseCatalog(raw: unknown): CatalogItem[] {
  if (!Array.isArray(raw)) throw new Error('catalog.json debe ser un array')

  return raw.map((value: unknown): CatalogItem => {
    if (!isRecord(value)) throw new Error('catalog.json: item inválido')

    const name = optionalString(value.name, 'name')
    if (name === undefined) throw new Error('catalog.json: name requerido')
    if (typeof value.price !== 'number') throw new Error('catalog.json: price requerido')

    return {
      name,
      price: value.price,
      sku: optionalString(value.sku, 'sku'),
      brand: optionalString(value.brand, 'brand'),
      images: optionalStringArray(value.images, 'images'),
      tags: optionalStringArray(value.tags, 'tags'),
      name_raw: optionalString(value.name_raw, 'name_raw'),
      category_main: optionalString(value.category_main, 'category_main'),
    }
  })
}

function loadCatalog(): CatalogItem[] {
  if (catalogCache) return catalogCache
  const filePath = path.join(process.cwd(), 'public', 'data', 'catalog.json')
  const raw: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
  catalogCache = parseCatalog(raw)
  return catalogCache
}

function transformCatalogItem(item: CatalogItem, index: number): NormalizedProduct {
  const categorySlug = (item.category_main || '').toLowerCase().replace(/\s+/g, '-')
  const categoryName = categorySlug
    ? categorySlug.charAt(0).toUpperCase() + categorySlug.slice(1)
    : 'Sin categoría'
  const slug = generateSlug(item.name)

  return {
    id: `demo-${item.sku || `catalog-${index}`}`,
    name: item.name,
    slug,
    description: item.name_raw || item.name,
    price: item.price,
    image: item.images?.[0] || '',
    category: categoryName,
    categorySlug,
    categoryId: categorySlug,
    stock: 999,
    lowStockThreshold: 5,
    sku: item.sku || '',
    barcode: item.sku || '',
    unit: 'un',
    isActive: true,
    isFeatured: false,
    discount: 0,
    tags: item.tags || [],
    brand: item.brand || '',
    isExempt: false,
    nutritionalSeals: 0,
    isRealtimeTracked: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

// La tabla `products` NO tiene columna de umbral de stock (verificado contra el
// esquema real de Supabase el 2026-11-23: no existen low_stock_threshold, is_active
// ni updated_at). El mínimo por sucursal vive en `inventory.min_stock`, que se
// embebe en la misma consulta; si no hay fila de inventario se usa el default
// histórico de 5 (antes `p.low_stock_threshold || 5`).
const DEFAULT_LOW_STOCK_THRESHOLD = 5

function resolveLowStockThreshold(p: ProductRow, branchId: string | undefined): number {
  const rows = p.inventory ?? []
  const branchRow = branchId
    ? rows.find((inv: InventoryRow) => String(inv.branch_id) === String(branchId))
    : undefined
  const threshold = branchRow ? branchRow.min_stock : (rows.length === 1 ? rows[0].min_stock : null)
  return typeof threshold === 'number' && threshold >= 0 ? threshold : DEFAULT_LOW_STOCK_THRESHOLD
}

function normalizeDbProduct(p: ProductRow, branchId: string | undefined): NormalizedProduct {
  let currentStock = p.stock ?? 0
  if (branchId) {
    const branchInv = (p.inventory ?? []).find(
      (inv: InventoryRow) => String(inv.branch_id) === String(branchId)
    )
    currentStock = branchInv ? branchInv.stock : (p.stock ?? 0)
  }

  // `category` en la DB puede venir como slug ("lacteos") o con mayúsculas y
  // acentos ("Lácteos", catálogo 2026-05). El slug SIEMPRE se normaliza con
  // generateSlug para que /categoria/[slug] y ?category= comparen igual, mientras
  // el nombre visible conserva los acentos originales.
  const rawCategory = (p.category ?? '').trim()
  const categorySlug = generateSlug(rawCategory)
  const categoryName = rawCategory
    ? rawCategory.charAt(0).toUpperCase() + rawCategory.slice(1)
    : 'Sin categoría'

  return {
    id: String(p.id),
    name: p.name,
    slug: p.slug,
    description: p.description ?? '',
    price: p.price,
    image: p.image ?? '',
    category: categoryName,
    categorySlug: categorySlug,
    categoryId: categorySlug,
    stock: currentStock,
    lowStockThreshold: resolveLowStockThreshold(p, branchId),
    sku: p.sku || p.barcode || '',
    barcode: p.barcode || p.sku || '',
    brand: p.brand ?? '',
    volume: p.volume ?? '',
    supplierName: p.supplier_name ?? '',
    supplierMetadata: p.supplier_metadata ?? {},
    unit: p.unit ?? 'un',
    // `products` no tiene soft-delete ni columna is_active: una fila existente
    // es un producto activo (el borrado del admin es DELETE real).
    isActive: true,
    isFeatured: false,
    discount: 0,
    isExempt: p.is_exempt ?? false,
    nutritionalSeals: p.nutritional_seals || 0,
    isRealtimeTracked: p.is_realtime_tracked ?? false,
    createdAt: p.created_at,
    // Sin `updated_at` en la tabla real: se expone created_at para no romper el
    // contrato de NormalizedProduct (nadie hace diff contra este campo).
    updatedAt: p.created_at,
  }
}

function resolveStoreId(value: unknown): string | null {
  if (!isRecord(value)) return null
  const id = value.id
  return typeof id === 'string' && id.length > 0 ? id : null
}

function serveDemoCatalog(req?: Request) {
  try {
    const catalog = loadCatalog()
    let slug: string | undefined
    let category: string | undefined
    let search: string | undefined
    if (req) {
      const parsed = parseQuery(req, productsQuerySchema)
      if ('error' in parsed) return parsed.error
      ;({ slug, category, search } = parsed.data)
    }

    if (slug && req) {
      const item = catalog.find((p: CatalogItem) => generateSlug(p.name) === slug)
      if (!item) {
        return NextResponse.json({ error: 'Producto no encontrado' }, { status: 404 })
      }
      const idx = catalog.indexOf(item)
      return NextResponse.json(transformCatalogItem(item, idx))
    }

    let filtered = catalog
    if (category) {
      filtered = catalog.filter((item: CatalogItem) => {
        const itemSlug = (item.category_main || '').toLowerCase().replace(/\s+/g, '-')
        return itemSlug === category.toLowerCase()
      })
    } else if (search) {
      const term = generateSlug(search)
      filtered = catalog.filter((item: CatalogItem) => generateSlug(item.name || '').includes(term))
    }

    const transformed = filtered.map((item: CatalogItem, i: number) => transformCatalogItem(item, i))
    return NextResponse.json(transformed)
  } catch (err) {
    console.error('[GET /api/products] Demo catalog error:', err)
    return NextResponse.json({ error: 'Error loading demo catalog' }, { status: 500 })
  }
}

export async function GET(req: Request) {
  const host = (req.headers.get('host') || '').toLowerCase()
  const supabase = await createClient()

  // Demo store (master.*): catálogo demo SOLO para visitantes públicos sin sesión.
  // Con sesión activa (admin/developer) siempre se usa la DB real, sin importar el host.
  if (host.startsWith(DEMO_HOST_PREFIX)) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return serveDemoCatalog(req)
    }
  }

  const adminSupabase = createAdminClient()

  try {
    // Unica resolución de tienda: la RPC normaliza dominio personalizado,
    // subdominio raíz y sufijos dev (SQL), sin consultar `stores` directamente.
    const { data: storeData, error: storeError } = await adminSupabase
      .rpc('get_store_by_domain', { p_host: host })
      .maybeSingle()
    const storeId = storeError ? null : resolveStoreId(storeData)

    // Sin tienda resuelta: solo el prefijo master. sirve catálogo demo.
    // Cualquier otro host fail-closed: nunca catálogo falso en una tienda real.
    if (!storeId) {
      if (host.startsWith(DEMO_HOST_PREFIX)) return serveDemoCatalog(req)
      return NextResponse.json({ error: 'Tienda no encontrada' }, { status: 404 })
    }

    const parsedQuery = parseQuery(req, productsQuerySchema)
    if ('error' in parsedQuery) return parsedQuery.error
    const { branch_id: branchId, slug, category: categorySlug, search: searchTerm } = parsedQuery.data

    // La policy pública de lectura se eliminó: el catálogo se sirve con el cliente
    // admin, siempre acotado por store_id resuelto en servidor desde el Host.
    if (slug) {
      const { data: product, error: productError } = await adminSupabase
        .from('products')
        // Columnas verificadas contra el esquema real: products no tiene
        // low_stock_threshold, is_active ni updated_at. El umbral por sucursal
        // se deriva de inventory.min_stock.
        .select(PRODUCT_COLUMNS)
        .eq('store_id', storeId)
        .eq('slug', slug)
        .maybeSingle()

      if (productError) {
        return internalError('GET /api/products (slug)', productError)
      }

      if (!product) {
        return NextResponse.json({ error: 'Producto no encontrado' }, { status: 404 })
      }

      return NextResponse.json(normalizeDbProduct(product as ProductRow, branchId))
    }

    // Filtros: se aplican en SQL (no se baja el catálogo a JS). `?category=`
    // resuelve los valores reales de la columna y filtra con igualdad exacta;
    // `?search=` va como `or(ilike)` sobre name/sku/barcode con variantes de acento.
    let categoryValues: string[] | null = null
    if (categorySlug) {
      const resolved = await resolveCategoryValues(adminSupabase, storeId, categorySlug)
      if (resolved.error !== null || resolved.values === null) {
        return NextResponse.json(
          { error: resolved.error ?? 'Error resolviendo categoría' },
          { status: 500 }
        )
      }
      categoryValues = resolved.values
    }
    const searchFilter = searchTerm ? buildSearchFilter(searchTerm) : null

    const parsedLimit = parsedQuery.data.limit ?? null
    const parsedOffset = parsedQuery.data.offset ?? 0

    const listed = await fetchProductRows(
      adminSupabase,
      storeId,
      { categoryValues, searchFilter },
      parsedLimit,
      parsedOffset
    )

    if (listed.error !== null) {
      return internalError('GET /api/products (list)', new Error(listed.error))
    }

    const dataList = listed.rows

    // Catálogo demo SOLO en la tienda demo (master.*). Una tienda real con
    // catálogo vacío debe verse vacía: nunca se le inyectan datos de otro origen.
    if (dataList.length === 0 && !categorySlug && !searchTerm && host.startsWith(DEMO_HOST_PREFIX)) {
      return serveDemoCatalog(req)
    }

    // NOTA: La columna `category` en products ya almacena el slug directamente
    // (ej: "alimentos", "bebidas"). No hay columna category_id en esta tabla.
    const normalized: NormalizedProduct[] = dataList.map((p: ProductRow) =>
      normalizeDbProduct(p, branchId)
    )

    // `X-Total-Count` solo cuando el cliente pidió una página explícita: el resto
    // de los consumidores (getProducts) sigue recibiendo el catálogo completo.
    const headers: Record<string, string> = {}
    if (parsedLimit !== null && listed.total !== null) {
      headers['X-Total-Count'] = String(listed.total)
    }

    return NextResponse.json(normalized, { headers })
  } catch (err) {
    console.error('[GET /api/products] Error:', err)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    // A-07: crear producto es una operación de gestión del catálogo.
    const auth = await withAuth({ roles: MANAGEMENT_ROLES })
    if ('error' in auth) return auth.error

    const parsed = await parseBody(req, productSchema)
    if ('error' in parsed) return parsed.error
    const validatedData = parsed.data

    const baseSlug = validatedData.slug || generateSlug(validatedData.name)
    let finalSlug = baseSlug

    // Verificación rápida de duplicados (scoping por store_id de la sesión)
    const { data: existingProduct } = await auth.supabase
      .from('products')
      .select('slug')
      .eq('slug', baseSlug)
      .eq('store_id', auth.storeId)
      .single()

    if (existingProduct) {
      finalSlug = `${baseSlug}-${Math.random().toString(36).substring(2, 6)}`
    }

    const { data: product, error: productError } = await auth.supabase
      .from('products')
      .insert([{
        name: validatedData.name,
        slug: finalSlug,
        // `description` es NOT NULL en la tabla real: un POST sin descripción fallaba con 23502.
        description: validatedData.description ?? '',
        price: validatedData.price,
        image: validatedData.image ?? '',
        category: validatedData.category,
        stock: validatedData.stock ?? 0,
        unit: validatedData.unit ?? 'unidad',
        is_exempt: validatedData.isExempt ?? false,
        sku: validatedData.sku,
        barcode: validatedData.barcode || validatedData.sku,
        brand: validatedData.brand ?? '',
        volume: validatedData.volume ?? '',
        supplier_name: validatedData.supplierName ?? '',
        supplier_metadata: validatedData.supplierMetadata ?? {},
        nutritional_seals: validatedData.nutritionalSeals,
        is_realtime_tracked: validatedData.isRealtimeTracked,
        store_id: auth.storeId,
      }])
      .select('id, store_id, name, slug, description, price, image, category, stock, unit, is_exempt, sku, barcode, brand, volume, supplier_name, supplier_metadata, nutritional_seals, is_realtime_tracked, created_at')
      .single()

    if (productError) {
      console.error('[POST /api/products] Supabase error:', productError.message, productError.details, productError.hint)
      return internalError('POST /api/products', productError)
    }

    // Si hay stock por sucursal (Plan Élite), insertar en tabla inventory
    if (validatedData.branchStocks && Array.isArray(validatedData.branchStocks) && validatedData.branchStocks.length > 0) {
      const inventoryData = validatedData.branchStocks.map((bs) => ({
        product_id: product.id,
        branch_id: bs.branchId,
        stock: bs.stock,
        store_id: auth.storeId
      }))

      const { error: invError } = await auth.supabase
        .from('inventory')
        .insert(inventoryData)

      if (invError) {
        console.error('[POST /api/products] Inventory error:', invError.message)
        // No fallamos el request principal pero logeamos el error
      }
    }

    return NextResponse.json(product, { status: 201 })
  } catch (error: unknown) {
    return internalError('POST /api/products (unhandled)', error)
  }
}
