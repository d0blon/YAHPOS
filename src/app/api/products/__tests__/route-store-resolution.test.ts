/** @jest-environment node */

import { GET } from '../route'
import { createAdminClient, createClient } from '@/lib/supabase'
import { parseQuery } from '@/lib/validations/http'

jest.mock('next/server', () => ({
  NextResponse: {
    json: jest.fn((body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: init?.headers ?? {},
      json: jest.fn(async () => body),
    })),
  },
}))

jest.mock('@/lib/supabase', () => ({
  createClient: jest.fn(),
  createAdminClient: jest.fn(),
}))

jest.mock('@/lib/validations/http', () => ({
  parseQuery: jest.fn(),
  parseBody: jest.fn(),
}))

const mockedCreateClient = jest.mocked(createClient)
const mockedCreateAdminClient = jest.mocked(createAdminClient)
const parseQueryMock = jest.mocked(parseQuery)

const DEV_HOST = 'tienda.localhost:3000'
const DEV_SUBDOMAIN = DEV_HOST.slice(0, DEV_HOST.indexOf('.'))
const DEMO_HOST = DEV_HOST.replace(DEV_SUBDOMAIN, 'master')
const UNKNOWN_HOST = DEV_HOST.replace(DEV_SUBDOMAIN, 'desconocida')
const STORE_ID = 'store-1'
// max-rows de PostgREST en este proyecto: cada request devuelve como máximo 1000.
const POSTGREST_MAX_ROWS = 1000

type RpcResult = { data: unknown; error: { message: string } | null }

interface TableRow {
  id: string | number
  store_id: string
  name: string
  slug: string
  description: string
  price: number
  image: string
  category: string | null
  stock: number
  sku: string | null
  barcode: string | null
  brand: string
  volume: string
  supplier_name: string
  supplier_metadata: unknown
  unit: string
  is_exempt: boolean
  nutritional_seals: number
  is_realtime_tracked: boolean
  created_at: string
  inventory: Array<{ branch_id: string; stock: number; min_stock: number | null }>
}

interface QueryState {
  columns: string | null
  countRequested: boolean
  range: [number, number] | null
  orders: string[]
  orFilter: string | null
  inFilters: Array<{ column: string; values: string[] }>
  eqFilters: Array<{ column: string; value: string }>
  error: { message: string } | null
}

interface QueryBuilder {
  select: jest.Mock
  eq: jest.Mock
  in: jest.Mock
  or: jest.Mock
  order: jest.Mock
  limit: jest.Mock
  range: jest.Mock
  maybeSingle: jest.Mock
  then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise<unknown>
}

const PRODUCT_ROW: TableRow = {
  id: '77',
  store_id: STORE_ID,
  name: 'Producto de prueba',
  slug: 'producto-de-prueba',
  description: 'Descripción',
  price: 1234,
  image: '',
  category: 'alimentos',
  stock: 9,
  sku: 'SKU-1',
  barcode: 'SKU-1',
  brand: 'Marca',
  volume: '',
  supplier_name: '',
  supplier_metadata: {},
  unit: 'un',
  is_exempt: false,
  nutritional_seals: 0,
  is_realtime_tracked: false,
  created_at: '2026-01-01T00:00:00.000Z',
  inventory: [],
}

function makeRow(overrides: Partial<TableRow> & { id: string | number; name: string }): TableRow {
  return { ...PRODUCT_ROW, ...overrides }
}

function ilikeToRegExp(pattern: string): RegExp {
  // PostgREST usa `*` como comodín de ilike.
  const escaped = pattern
    .split('')
    .map((char) => {
      if (char === '*') return '.*'
      return /[.*+?^${}()|[\]\\]/.test(char) ? `\\${char}` : char
    })
    .join('')
  return new RegExp(`^${escaped}$`, 'i')
}

/** Replica la semántica mínima de `.or('name.ilike."*x*",sku.ilike."*y*"')`. */
function matchesOrFilter(row: TableRow, filter: string): boolean {
  const clauses = filter.split(',').map((clause) => clause.trim()).filter(Boolean)
  return clauses.some((clause) => {
    const match = clause.match(/^([a-z_]+)\.ilike\.(?:"(.*)"|(.*))$/i)
    if (!match) return false
    const column = match[1] as keyof TableRow
    const pattern = (match[2] ?? match[3]).replace(/\\"/g, '"')
    const value = row[column]
    if (typeof value !== 'string') return false
    return ilikeToRegExp(pattern).test(value)
  })
}

/**
 * Fake de la tabla `products` que respeta el techo de PostgREST: aunque se pida
 * `.range(0, 4999)`, devuelve como máximo `maxRows` filas por request.
 */
function makeProductsTable(rows: TableRow[], options: { maxRows?: number; error?: { message: string } } = {}) {
  const maxRows = options.maxRows ?? POSTGREST_MAX_ROWS
  const states: QueryState[] = []

  function execute(state: QueryState): {
    data: TableRow[]
    error: { message: string } | null
    count: number | null
  } {
    if (options.error) return { data: [], error: options.error, count: null }

    let filtered = rows.filter(
      (row) =>
        state.eqFilters.every(({ column, value }) => String(row[column as keyof TableRow]) === value) &&
        state.inFilters.every(({ column, values }) =>
          values.map(String).includes(String(row[column as keyof TableRow]))
        ) &&
        (state.orFilter === null || matchesOrFilter(row, state.orFilter))
    )

    for (const column of [...state.orders].reverse()) {
      filtered = [...filtered].sort((a, b) => {
        const left = a[column as keyof TableRow]
        const right = b[column as keyof TableRow]
        if (column === 'id') return Number(left) - Number(right)
        return String(left).localeCompare(String(right))
      })
    }

    const total = filtered.length
    const [from, to] = state.range ?? [0, total - 1]
    const end = Math.min(to, from + maxRows - 1)
    return {
      data: filtered.slice(from, end + 1),
      error: null,
      count: state.countRequested ? total : null,
    }
  }

  const from = jest.fn(() => {
    const state: QueryState = {
      columns: null,
      countRequested: false,
      range: null,
      orders: [],
      orFilter: null,
      inFilters: [],
      eqFilters: [],
      error: null,
    }
    states.push(state)

    const builder = {} as QueryBuilder
    builder.select = jest.fn((columns?: string, selectOptions?: { count?: string }) => {
      state.columns = columns ?? null
      state.countRequested = selectOptions?.count === 'exact'
      return builder
    })
    builder.eq = jest.fn((column: string, value: string) => {
      state.eqFilters.push({ column, value: String(value) })
      return builder
    })
    builder.in = jest.fn((column: string, values: string[]) => {
      state.inFilters.push({ column, values: values.map(String) })
      return builder
    })
    builder.or = jest.fn((filter: string) => {
      state.orFilter = filter
      return builder
    })
    builder.order = jest.fn((column: string) => {
      state.orders.push(column)
      return builder
    })
    builder.limit = jest.fn((size: number) => {
      state.range = [0, size - 1]
      return builder
    })
    builder.range = jest.fn((start: number, end: number) => {
      state.range = [start, end]
      return builder
    })
    builder.maybeSingle = jest.fn(async () => {
      const result = execute(state)
      return { data: result.data[0] ?? null, error: result.error }
    })
    builder.then = (resolve, reject) => Promise.resolve(execute(state)).then(resolve, reject)
    return builder
  })

  return { from, states }
}

interface SetupOptions {
  rpcResult?: RpcResult
  storeId?: string
  user?: { id: string } | null
  rows?: TableRow[]
  query?: {
    slug?: string
    category?: string
    search?: string
    branch_id?: string
    limit?: number
    offset?: number
  }
  maxRows?: number
  tableError?: { message: string }
}

function setup(options: SetupOptions = {}) {
  const storeId = options.storeId ?? STORE_ID
  const rpcResult: RpcResult = options.rpcResult ?? { data: { id: storeId }, error: null }
  // Todas las filas del fake pertenecen a la tienda resuelta por la RPC.
  const rows = (options.rows ?? [PRODUCT_ROW]).map((row) => ({ ...row, store_id: storeId }))
  const table = makeProductsTable(rows, {
    maxRows: options.maxRows,
    error: options.tableError,
  })

  const maybeSingle = jest.fn().mockResolvedValue(rpcResult)
  const rpc = jest.fn(() => ({ maybeSingle }))
  const from = jest.fn((tableName: string) => {
    if (tableName !== 'products') throw new Error(`Tabla inesperada: ${tableName}`)
    return table.from()
  })

  mockedCreateAdminClient.mockReturnValue(
    { rpc, from } as unknown as ReturnType<typeof createAdminClient>
  )

  const user = options.user === undefined ? null : options.user
  mockedCreateClient.mockResolvedValue({
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user }, error: null }) },
  } as unknown as Awaited<ReturnType<typeof createClient>>)

  parseQueryMock.mockReturnValue({
    data: {
      slug: undefined,
      category: undefined,
      search: undefined,
      branch_id: undefined,
      limit: undefined,
      offset: undefined,
      ...options.query,
    },
  } as never)

  return { rpc, from, states: table.states }
}

function request(host: string, path = ''): Request {
  return new Request(`http://${host}/api/products${path}`, { headers: { host } })
}

async function jsonBody(response: Response): Promise<unknown> {
  const body: unknown = await response.json()
  return body
}

function productList(body: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(body)) throw new Error('Respuesta no es un array')
  return body as Array<Record<string, unknown>>
}

/** Filas con nombre tipo catálogo real, para probar paginación y filtros. */
function catalogRows(count: number, prefix = 'Producto base'): TableRow[] {
  return Array.from({ length: count }, (_, i) =>
    makeRow({
      id: i + 1,
      name: `${prefix} ${String(i + 1).padStart(4, '0')}`,
      slug: `${prefix.toLowerCase().replace(/\s+/g, '-')}-${i + 1}`,
      sku: `SKU-${i + 1}`,
      barcode: String(1000000000000 + i),
    })
  )
}

/** Estado del listado (el que no es el escaneo de categorías). */
function listingStates(states: QueryState[]): QueryState[] {
  return states.filter((state) => state.columns !== 'category')
}

function categoryScanStates(states: QueryState[]): QueryState[] {
  return states.filter((state) => state.columns === 'category')
}

describe('GET /api/products — resolución de tienda por RPC', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('pasa el host dev completo a la RPC y consulta products con store_id resuelto', async () => {
    const { rpc, from, states } = setup()

    const response = await GET(request(DEV_HOST))
    const body = productList(await jsonBody(response))

    expect(response.status).toBe(200)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('get_store_by_domain', { p_host: DEV_HOST })
    expect(from).not.toHaveBeenCalledWith('stores')
    expect(listingStates(states)[0].eqFilters).toContainEqual({ column: 'store_id', value: STORE_ID })
    expect(body).toHaveLength(1)
    expect(body[0].id).toBe(PRODUCT_ROW.id)
  })

  it('falla cerrado con 404 si la RPC no resuelve el host', async () => {
    const { from } = setup({ rpcResult: { data: null, error: null } })

    const response = await GET(request(UNKNOWN_HOST))

    expect(response.status).toBe(404)
    expect(await jsonBody(response)).toEqual({ error: 'Tienda no encontrada' })
    expect(from).not.toHaveBeenCalled()
  })

  it('falla cerrado si la RPC devuelve un id que no es string no vacío', async () => {
    const { from } = setup({ rpcResult: { data: { id: 42 }, error: null } })

    const response = await GET(request(UNKNOWN_HOST))

    expect(response.status).toBe(404)
    expect(from).not.toHaveBeenCalled()
  })

  it('falla cerrado si la RPC devuelve error', async () => {
    const { from } = setup({
      rpcResult: { data: { id: STORE_ID }, error: { message: 'rpc down' } },
    })

    const response = await GET(request(DEV_HOST))

    expect(response.status).toBe(404)
    expect(from).not.toHaveBeenCalled()
  })

  it('sirve catálogo demo en host demo sin sesión, sin crear cliente admin', async () => {
    setup()

    const response = await GET(request(DEMO_HOST))
    const body = productList(await jsonBody(response))

    expect(response.status).toBe(200)
    expect(body.length).toBeGreaterThan(0)
    expect(body[0].id).toContain('demo-')
    expect(mockedCreateAdminClient).not.toHaveBeenCalled()
  })

  it('usa la RPC con el host demo cuando hay sesión activa', async () => {
    const { rpc, states } = setup({ user: { id: 'user-1' } })

    const response = await GET(request(DEMO_HOST))
    const body = productList(await jsonBody(response))

    expect(response.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('get_store_by_domain', { p_host: DEMO_HOST })
    expect(listingStates(states)[0].eqFilters).toContainEqual({ column: 'store_id', value: STORE_ID })
    expect(body[0].id).toBe(PRODUCT_ROW.id)
  })

  // Regresión BUG t_21ce5d15: el select pidió columnas que no existen en la base
  // real (low_stock_threshold, is_active, updated_at) y PostgREST devolvía 42703,
  // dejando el catálogo completo en 0 productos.
  it('no pide columnas inexistentes en products (drift código↔DB)', async () => {
    const { states } = setup()

    const response = await GET(request(DEV_HOST))
    expect(response.status).toBe(200)

    const selects = states.map((state) => String(state.columns))
    expect(selects.length).toBeGreaterThan(0)
    for (const select of selects) {
      expect(select).not.toMatch(/\blow_stock_threshold\b/)
      expect(select).not.toMatch(/\bis_active\b/)
      expect(select).not.toMatch(/\bupdated_at\b/)
    }
    expect(listingStates(states)[0].columns).toMatch(/inventory\(branch_id, stock, min_stock\)/)
  })

  it('deriva lowStockThreshold y stock del inventory.min_stock de la sucursal pedida', async () => {
    const rowWithInventory = makeRow({
      id: 77,
      name: 'Producto de prueba',
      stock: 9,
      inventory: [
        { branch_id: 'branch-1', stock: 3, min_stock: 7 },
        { branch_id: 'branch-2', stock: 4, min_stock: 2 },
      ],
    })
    setup({ rows: [rowWithInventory], query: { branch_id: 'branch-1' } })

    const response = await GET(request(DEV_HOST))
    const body = productList(await jsonBody(response))

    expect(response.status).toBe(200)
    expect(body[0].stock).toBe(3)
    expect(body[0].lowStockThreshold).toBe(7)
  })

  it('usa 5 como umbral cuando no hay fila de inventory', async () => {
    setup()

    const response = await GET(request(DEV_HOST))
    const body = productList(await jsonBody(response))

    expect(body[0].lowStockThreshold).toBe(5)
    expect(body[0].isActive).toBe(true)
  })
})

describe('GET /api/products — listado sin techo de 1000 filas', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  // Los 1742 productos reales de austral-market: con un solo `.limit(1000)` la
  // tienda servía 1000 y perdía 742 en silencio.
  it('pagina con .range() y devuelve el catálogo completo (1742 filas)', async () => {
    const rows = catalogRows(1742)
    const { states } = setup({ rows })

    const response = await GET(request(DEV_HOST))
    const body = productList(await jsonBody(response))

    expect(response.status).toBe(200)
    expect(body).toHaveLength(1742)

    const listing = listingStates(states)
    expect(listing).toHaveLength(2)
    expect(listing.map((state) => state.range)).toEqual([
      [0, 999],
      [1000, 1999],
    ])
    // Orden estable: name + id, para que dos páginas no repitan ni salteen filas.
    expect(listing[0].orders).toEqual(['name', 'id'])

    const ids = new Set(body.map((product) => product.id))
    expect(ids.size).toBe(1742)
  })

  it('devuelve una sola página cuando el catálogo entra en el max-rows', async () => {
    const { states } = setup({ rows: catalogRows(42) })

    const response = await GET(request(DEV_HOST))
    const body = productList(await jsonBody(response))

    expect(body).toHaveLength(42)
    expect(listingStates(states)).toHaveLength(1)
  })

  it('respeta ?limit= y ?offset= y expone X-Total-Count', async () => {
    const rows = catalogRows(30)
    const { states } = setup({ rows, query: { limit: 10, offset: 5 } })

    const response = await GET(request(DEV_HOST, '?limit=10&offset=5'))
    const body = productList(await jsonBody(response))

    expect(body).toHaveLength(10)
    expect(listingStates(states)[0].range).toEqual([5, 14])
    expect((response as unknown as { headers: Record<string, string> }).headers['X-Total-Count']).toBe(
      '30'
    )
  })

  it('falla cerrado con 500 si una página falla (no devuelve catálogo parcial)', async () => {
    setup({ rows: catalogRows(10), tableError: { message: 'db down' } })

    const response = await GET(request(DEV_HOST))

    expect(response.status).toBe(500)
    const body = await jsonBody(response)
    // M-06: el detalle de PostgREST no se expone; se devuelve errorId para correlacionar.
    expect(body).toMatchObject({
      error: 'Error interno del servidor',
      errorId: expect.stringMatching(/^err_[a-z0-9]+$/),
    })
    expect(JSON.stringify(body)).not.toContain('db down')
  })
})

describe('GET /api/products — búsqueda ?search= en SQL', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  // Regresión: antes el route bajaba 1000 filas y filtraba en JS, así que con
  // 1742 productos una coincidencia fuera de esa ventana no aparecía nunca.
  it('encuentra coincidencias más allá de la fila 1000 (sin ventana de 1000)', async () => {
    const rows = catalogRows(1500)
    // "Leche" sólo aparece en las filas 1201..1210, fuera de la primera página.
    for (let i = 0; i < 10; i++) {
      rows[1200 + i] = makeRow({
        id: 1201 + i,
        name: `Leche Entera Marca ${i} 1L`,
        slug: `leche-entera-marca-${i}`,
        sku: `LECHE-${i}`,
      })
    }
    const { states } = setup({ rows, query: { search: 'leche' } })

    const response = await GET(request(DEV_HOST, '?search=leche'))
    const body = productList(await jsonBody(response))

    expect(response.status).toBe(200)
    expect(body).toHaveLength(10)
    expect(body.every((product) => String(product.name).toLowerCase().includes('leche'))).toBe(true)
    // El filtro va a la DB, no se traen filas para filtrar en JS.
    expect(listingStates(states)[0].orFilter).toContain('name.ilike."*leche*"')
  })

  it('filtra por name, sku y barcode con or(ilike) en una sola query', async () => {
    const rows = [
      makeRow({ id: 1, name: 'Arroz Grado 1', slug: 'arroz-grado-1', sku: 'ARR-1' }),
      makeRow({ id: 2, name: 'Fideos Spaghetti', slug: 'fideos-spaghetti', sku: '7788990011223' }),
      makeRow({ id: 3, name: 'Pan Molde', slug: 'pan-molde', sku: 'PAN-1' }),
    ]
    const { states } = setup({ rows, query: { search: '7788990011223' } })

    const response = await GET(request(DEV_HOST, '?search=7788990011223'))
    const body = productList(await jsonBody(response))

    const orFilter = listingStates(states)[0].orFilter ?? ''
    expect(orFilter).toContain('name.ilike.')
    expect(orFilter).toContain('sku.ilike.')
    expect(orFilter).toContain('barcode.ilike.')
    expect(body.map((product) => product.id)).toEqual(['2'])
  })

  // Paridad con la búsqueda anterior en JS, que comparaba generateSlug(name) y por
  // lo tanto era insensible a acentos: "azucar" debe encontrar "Azúcar".
  it('busca sin acentos aunque la DB guarde "Azúcar"', async () => {
    const rows = [
      makeRow({ id: 1, name: 'Azúcar Iansa 1 kg', slug: 'azucar-iansa-1-kg', sku: 'AZU-1' }),
      makeRow({ id: 2, name: 'Endulzante Líquido', slug: 'endulzante-liquido', sku: 'END-1' }),
    ]
    const { states } = setup({ rows, query: { search: 'azucar' } })

    const response = await GET(request(DEV_HOST, '?search=azucar'))
    const body = productList(await jsonBody(response))

    expect(body.map((product) => product.id)).toEqual(['1'])
    expect(listingStates(states)[0].orFilter).toContain('name.ilike."*azúcar*"')
  })

  it('normaliza espacios y descarta caracteres que rompen la gramática de or()', async () => {
    const rows = [
      makeRow({ id: 1, name: 'Leche Entera Soprole 1 Lt', slug: 'leche-entera-soprole' }),
    ]
    const { states } = setup({ rows, query: { search: ' leche, entera) ' } })

    const response = await GET(request(DEV_HOST, '?search=leche%2C%20entera%29'))
    expect(response.status).toBe(200)

    const orFilter = listingStates(states)[0].orFilter ?? ''
    expect(orFilter).toContain('name.ilike."*leche entera*"')
  })

  it('devuelve lista vacía (200) cuando el término no matchea nada', async () => {
    setup({ rows: catalogRows(5), query: { search: 'inexistente' } })

    const response = await GET(request(DEV_HOST, '?search=inexistente'))
    expect(response.status).toBe(200)
    expect(await jsonBody(response)).toEqual([])
  })
})

describe('GET /api/products — categoría ?category= en SQL', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  function categoryRows() {
    return [
      makeRow({ id: 1, name: 'Leche Surlat 1L', slug: 'leche-surlat', category: 'Lácteos' }),
      makeRow({ id: 2, name: 'Yoghurt Soprole', slug: 'yoghurt-soprole', category: 'Lácteos' }),
      makeRow({ id: 3, name: 'Queso Gauda', slug: 'queso-gauda', category: 'Quesos' }),
      makeRow({
        id: 4,
        name: 'Jamón Cerdo',
        slug: 'jamon-cerdo',
        category: 'Fiambrería Embutidos y Quesos',
      }),
      makeRow({ id: 5, name: 'Vino Tinto', slug: 'vino-tinto', category: 'Bebidas Alcohólicas' }),
      makeRow({ id: 6, name: 'Cerveza Lager', slug: 'cerveza-lager', category: 'lacteos' }),
    ]
  }

  it('resuelve el slug contra el valor real y filtra por igualdad (Lácteos ↔ lacteos)', async () => {
    const { states } = setup({ rows: categoryRows(), query: { category: 'lacteos' } })

    const response = await GET(request(DEV_HOST, '?category=lacteos'))
    const body = productList(await jsonBody(response))

    expect(response.status).toBe(200)
    expect(body.map((product) => product.id).sort()).toEqual(['1', '2', '6'])
    // Igualdad exacta sobre los valores reales de la columna, no ilike comodín.
    expect(listingStates(states)[0].inFilters).toEqual([
      { column: 'category', values: ['Lácteos', 'lacteos'] },
    ])
  })

  it('no confunde "Quesos" con "Fiambrería Embutidos y Quesos"', async () => {
    setup({ rows: categoryRows(), query: { category: 'quesos' } })

    const response = await GET(request(DEV_HOST, '?category=quesos'))
    const body = productList(await jsonBody(response))

    expect(body.map((product) => product.id)).toEqual(['3'])
  })

  it('resuelve categorías con varias palabras (slug con guiones)', async () => {
    setup({ rows: categoryRows(), query: { category: 'bebidas-alcoholicas' } })

    const response = await GET(request(DEV_HOST, '?category=bebidas-alcoholicas'))
    const body = productList(await jsonBody(response))

    expect(body.map((product) => product.id)).toEqual(['5'])
  })

  it('escanea las categorías paginando (no se queda con las primeras 1000)', async () => {
    const rows = catalogRows(1500)
    rows[1400] = makeRow({
      id: 1401,
      name: 'Leche Surlat 1L',
      slug: 'leche-surlat',
      category: 'Lácteos',
    })
    const { states } = setup({ rows, query: { category: 'lacteos' }, storeId: 'store-scan-paginado' })

    const response = await GET(request(DEV_HOST, '?category=lacteos'))
    const body = productList(await jsonBody(response))

    // El producto de "Lácteos" está en la fila 1401: sólo aparece si el escaneo
    // de categorías paginó más allá de la primera página de PostgREST.
    expect(body).toHaveLength(1)
    const scans = categoryScanStates(states)
    expect(scans).toHaveLength(2)
    expect(scans.map((state) => state.range)).toEqual([
      [0, 999],
      [1000, 1999],
    ])
  })

  it('reutiliza la caché de categorías entre requests de la misma tienda', async () => {
    const rows = categoryRows()
    const { from } = setup({ rows, query: { category: 'lacteos' } })

    await GET(request(DEV_HOST, '?category=lacteos'))
    const callsAfterFirst = from.mock.calls.length
    await GET(request(DEV_HOST, '?category=lacteos'))

    // El segundo request sólo hace la query del listado, no el escaneo.
    expect(from.mock.calls.length - callsAfterFirst).toBe(1)
  })

  it('categoría inexistente devuelve [] sin romper (200)', async () => {
    setup({ rows: categoryRows(), query: { category: 'no-existe' } })

    const response = await GET(request(DEV_HOST, '?category=no-existe'))

    expect(response.status).toBe(200)
    expect(await jsonBody(response)).toEqual([])
  })
})
