/** @jest-environment node */

/**
 * Tests de integración de `/api/floor-plans` (live en memoria, sin red ni DB real).
 *
 * Valida el contrato de §5 del spec: round-trip exacto guardar→recargar, 409 de
 * versión, 403 por rol, 404 para planos/sucursales de otra tienda, 422 de geometría,
 * 400 de zod y publicación con la RPC mockeada.
 */
import { withAuth } from '@/lib/api-utils'
import { GET as listGet, POST as createPost } from '@/app/api/floor-plans/route'
import { DELETE as itemDelete, GET as itemGet, PATCH as itemPatch } from '@/app/api/floor-plans/[id]/route'
import { POST as publishPost } from '@/app/api/floor-plans/[id]/publish/route'
import type { Layout } from '@/lib/floorplan/types'

jest.mock('@/lib/api-utils', () => ({
  ...jest.requireActual<typeof import('@/lib/api-utils')>('@/lib/api-utils'),
  withAuth: jest.fn(),
}))

type Row = Record<string, unknown>
type RpcError = { code?: string; message: string }
type FakeResult = { data: unknown; error: RpcError | null }

interface FakeQuery {
  select: jest.Mock
  eq: jest.Mock
  order: jest.Mock
  limit: jest.Mock
  insert: jest.Mock
  update: jest.Mock
  delete: jest.Mock
  maybeSingle: jest.Mock
  single: jest.Mock
  then: (
    resolve: (value: FakeResult) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise<unknown>
}

interface FakeSupabase {
  from: jest.Mock
  rpc: jest.Mock
  __plans: () => Row[]
}

interface FakeOptions {
  role?: string
  storeId?: string
  branches?: Row[]
  plans?: Row[]
  rpcError?: RpcError
}

const USER_ID = '99999999-9999-4999-8999-999999999999'
const STORE_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_STORE_ID = '22222222-2222-4222-8222-222222222222'
const BRANCH_ID = '33333333-3333-4333-8333-333333333333'
const OTHER_BRANCH_ID = '44444444-4444-4444-8444-444444444444'
const PLAN_ID = '55555555-5555-4555-8555-555555555555'
const NOW = '2026-12-01T22:00:00.000Z'

function makeLayout(): Layout {
  return {
    version: 1,
    room: { ancho_cm: 1200, alto_cm: 800 },
    fixtures: [
      {
        id: '6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33',
        tipo: 'gondola',
        x_cm: 120,
        y_cm: 140,
        ancho_cm: 400,
        alto_cm: 90,
        rotacion_deg: 0,
        z_index: 0,
        metadata: { codigo: 'G-01', etiqueta: 'Góndola central 1' },
      },
      {
        id: 'b2e8d4f1-7a3c-4e9b-8c15-2f6a9d0e4b77',
        tipo: 'refrigerador',
        x_cm: 980,
        y_cm: 120,
        ancho_cm: 90,
        alto_cm: 220,
        rotacion_deg: 0,
        z_index: 1,
        metadata: { codigo: 'R-01' },
      },
    ],
  }
}

function seedPlan(overrides: Row = {}): Row {
  return {
    id: PLAN_ID,
    store_id: STORE_ID,
    branch_id: BRANCH_ID,
    name: 'Plano principal',
    layout: makeLayout(),
    status: 'draft',
    version: 1,
    created_by: USER_ID,
    updated_by: USER_ID,
    created_at: NOW,
    updated_at: NOW,
    published_at: null,
    published_by: null,
    ...overrides,
  }
}

function createFakeSupabase(options: FakeOptions = {}): FakeSupabase {
  const storeId = options.storeId ?? STORE_ID
  const tables: Record<string, Row[]> = {
    branches: options.branches ?? [
      { id: BRANCH_ID, store_id: STORE_ID, name: 'Sucursal Centro' },
      { id: OTHER_BRANCH_ID, store_id: OTHER_STORE_ID, name: 'Sucursal Ajena' },
    ],
    store_floor_plans: (options.plans ?? []).map((plan) => ({ ...plan })),
  }
  let generated = 0

  function buildQuery(tableName: string): FakeQuery {
    const filters: Array<[string, unknown]> = []
    const orders: Array<[string, boolean]> = []
    let operation: 'select' | 'insert' | 'update' | 'delete' = 'select'
    let payload: Row | null = null
    const selectedColumns: { value: string[] | null } = { value: null }

    const rows = () => tables[tableName] ?? []
    const matches = (row: Row) => filters.every(([column, value]) => row[column] === value)
    const project = (row: Row): Row => {
      const columns = selectedColumns.value
      if (!columns) return row
      const projected: Row = {}
      for (const column of columns) projected[column] = row[column]
      return projected
    }

    async function execute(single: boolean): Promise<FakeResult> {
      if (operation === 'insert') {
        const row: Row = {
          id: `66666666-6666-4666-8666-${String(++generated).padStart(12, '0')}`,
          version: 1,
          status: 'draft',
          published_at: null,
          created_at: NOW,
          updated_at: NOW,
          ...payload,
        }
        const duplicate = rows().some(
          (existing) =>
            existing.store_id === row.store_id &&
            existing.branch_id === row.branch_id &&
            existing.name === row.name,
        )
        if (duplicate) return { data: null, error: { code: '23505', message: 'duplicate key value' } }
        rows().push(row)
        return { data: single ? project(row) : [project(row)], error: null }
      }

      if (operation === 'update') {
        const target = rows().find(matches)
        if (!target) return { data: null, error: null }
        Object.assign(target, payload, {
          version: Number(target.version) + 1,
          updated_at: NOW,
        })
        return { data: single ? project(target) : [project(target)], error: null }
      }

      if (operation === 'delete') {
        const index = rows().findIndex(matches)
        if (index < 0) return { data: null, error: null }
        const [removed] = rows().splice(index, 1)
        return { data: single ? project(removed) : [project(removed)], error: null }
      }

      const found = rows().filter(matches)
      for (const [column, ascending] of [...orders].reverse()) {
        found.sort((a, b) => {
          const left = String(a[column] ?? '')
          const right = String(b[column] ?? '')
          return ascending ? left.localeCompare(right) : right.localeCompare(left)
        })
      }
      return { data: single ? (found[0] ? project(found[0]) : null) : found.map(project), error: null }
    }

    const query = {} as FakeQuery
    query.select = jest.fn((value: string) => {
      selectedColumns.value = value === '*' ? null : value.split(',').map((column) => column.trim())
      return query
    })
    query.eq = jest.fn((column: string, value: unknown) => {
      filters.push([column, value])
      return query
    })
    query.order = jest.fn((column: string, opts?: { ascending?: boolean }) => {
      orders.push([column, opts?.ascending ?? true])
      return query
    })
    query.limit = jest.fn(() => query)
    query.insert = jest.fn((value: Row) => {
      operation = 'insert'
      payload = value
      return query
    })
    query.update = jest.fn((value: Row) => {
      operation = 'update'
      payload = value
      return query
    })
    query.delete = jest.fn(() => {
      operation = 'delete'
      return query
    })
    query.maybeSingle = jest.fn(() => execute(true))
    query.single = jest.fn(() => execute(true))
    query.then = (resolve, reject) => execute(false).then(resolve, reject)

    return query
  }

  const supabase: FakeSupabase = {
    from: jest.fn((table: string) => buildQuery(table)),
    rpc: jest.fn(async (fn: string, args: Record<string, unknown>) => {
      if (options.rpcError) return { data: null, error: options.rpcError }
      if (fn !== 'publish_store_floor_plan') {
        return { data: null, error: { code: '42883', message: `RPC desconocida: ${fn}` } }
      }
      const plan = tables.store_floor_plans.find((row) => row.id === args.p_plan_id)
      if (!plan) return { data: null, error: { code: 'P0002', message: 'not found' } }
      if (plan.version !== args.p_expected_version) {
        return { data: null, error: { code: 'P0002', message: 'version conflict' } }
      }
      for (const row of tables.store_floor_plans) {
        if (row.branch_id === plan.branch_id && row.status === 'published' && row.id !== plan.id) {
          row.status = 'draft'
          row.published_at = null
        }
      }
      plan.status = 'published'
      plan.published_at = NOW
      plan.version = Number(plan.version) + 1
      return { data: plan, error: null }
    }),
    __plans: () => tables.store_floor_plans,
  }

  void storeId
  return supabase
}

function setup(options: FakeOptions = {}) {
  const supabase = createFakeSupabase(options)
  const storeId = options.storeId ?? STORE_ID

  jest.mocked(withAuth).mockResolvedValue({
    user: { id: USER_ID },
    profile: { store_id: storeId, role: options.role ?? 'owner' },
    supabase,
    storeId,
  } as unknown as Awaited<ReturnType<typeof withAuth>>)

  return supabase
}

function jsonRequest(method: string, url: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function planContext(id: string) {
  return { params: Promise.resolve({ id }) }
}

const ITEM_URL = `http://localhost/api/floor-plans/${PLAN_ID}`

describe('/api/floor-plans', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('round-trip: PATCH y GET devuelven exactamente el mismo JSON en cm', async () => {
    const supabase = setup({ plans: [seedPlan()] })
    const layout = makeLayout()

    const patchResponse = await itemPatch(
      jsonRequest('PATCH', ITEM_URL, { layout, expected_version: 1 }),
      planContext(PLAN_ID),
    )
    expect(patchResponse.status).toBe(200)
    const patched = (await patchResponse.json()) as { plan: Row }
    expect(patched.plan.version).toBe(2)
    expect(JSON.stringify(patched.plan.layout)).toBe(JSON.stringify(layout))

    const getResponse = await itemGet(jsonRequest('GET', ITEM_URL), planContext(PLAN_ID))
    expect(getResponse.status).toBe(200)
    const fetched = (await getResponse.json()) as {
      plan: Row
      branch: { id: string; name: string }
      can_edit: boolean
    }

    expect(JSON.stringify(fetched.plan.layout)).toBe(JSON.stringify(layout))
    expect(fetched.plan.version).toBe(2)
    expect(fetched.branch).toEqual({ id: BRANCH_ID, name: 'Sucursal Centro' })
    expect(fetched.can_edit).toBe(true)
    expect(supabase.__plans()).toHaveLength(1)
  })

  it('PATCH con expected_version viejo responde 409 con la versión actual', async () => {
    const supabase = setup({ plans: [seedPlan({ version: 4 })] })
    const original = JSON.stringify(supabase.__plans()[0].layout)

    const response = await itemPatch(
      jsonRequest('PATCH', ITEM_URL, { layout: makeLayout(), expected_version: 3 }),
      planContext(PLAN_ID),
    )

    expect(response.status).toBe(409)
    const body = (await response.json()) as { code: string; current_version: number }
    expect(body.code).toBe('VERSION_CONFLICT')
    expect(body.current_version).toBe(4)
    expect(JSON.stringify(supabase.__plans()[0].layout)).toBe(original)
    expect(supabase.__plans()[0].version).toBe(4)
  })

  it('un rol sin escritura recibe 403 y no modifica la fila', async () => {
    const supabase = setup({ role: 'cashier', plans: [seedPlan()] })

    const response = await itemPatch(
      jsonRequest('PATCH', ITEM_URL, { layout: makeLayout(), expected_version: 1 }),
      planContext(PLAN_ID),
    )

    expect(response.status).toBe(403)
    expect(((await response.json()) as { code: string }).code).toBe('FORBIDDEN')
    expect(supabase.__plans()[0].version).toBe(1)
  })

  it('manager tampoco escribe (D-02: owner y admin editan, trabajadores solo ven)', async () => {
    const supabase = setup({ role: 'manager', plans: [seedPlan()] })

    const response = await itemPatch(
      jsonRequest('PATCH', ITEM_URL, { layout: makeLayout(), expected_version: 1 }),
      planContext(PLAN_ID),
    )

    expect(response.status).toBe(403)
    expect(((await response.json()) as { code: string }).code).toBe('FORBIDDEN')
    expect(supabase.__plans()[0].version).toBe(1)
  })

  it('un plano de otra tienda responde 404 (no se filtra su existencia)', async () => {
    setup({ storeId: OTHER_STORE_ID, plans: [seedPlan()] })

    const response = await itemGet(jsonRequest('GET', ITEM_URL), planContext(PLAN_ID))
    expect(response.status).toBe(404)
    expect(((await response.json()) as { code: string }).code).toBe('NOT_FOUND')
  })

  it('una sucursal de otra tienda responde 404 en GET y POST', async () => {
    setup({ storeId: OTHER_STORE_ID })

    const listResponse = await listGet(
      jsonRequest('GET', `http://localhost/api/floor-plans?branch_id=${BRANCH_ID}`),
    )
    expect(listResponse.status).toBe(404)

    const createResponse = await createPost(
      jsonRequest('POST', 'http://localhost/api/floor-plans', {
        branch_id: BRANCH_ID,
        name: 'Intruso',
      }),
    )
    expect(createResponse.status).toBe(404)
  })

  it('un fixture fuera del local responde 422 con fixture_id', async () => {
    setup({ plans: [seedPlan()] })
    const layout = makeLayout()
    layout.fixtures[0].x_cm = 5000

    const response = await itemPatch(
      jsonRequest('PATCH', ITEM_URL, { layout, expected_version: 1 }),
      planContext(PLAN_ID),
    )

    expect(response.status).toBe(422)
    const body = (await response.json()) as {
      code: string
      details: Array<{ fixture_id: string; code: string }>
    }
    expect(body.code).toBe('GEOMETRY_INVALID')
    expect(body.details[0]).toMatchObject({
      fixture_id: '6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33',
      code: 'OUT_OF_ROOM',
    })
  })

  it('un layout que no cumple zod responde 400 con detalle', async () => {
    setup({ plans: [seedPlan()] })

    const response = await itemPatch(
      jsonRequest('PATCH', ITEM_URL, {
        layout: { version: 2, room: { ancho_cm: 1200, alto_cm: 800 }, fixtures: [] },
        expected_version: 1,
      }),
      planContext(PLAN_ID),
    )

    expect(response.status).toBe(400)
    const body = (await response.json()) as { error: string; details: Array<{ path: string }> }
    expect(body.details.some((detail) => detail.path === 'layout.version')).toBe(true)
  })

  it('lista los planes de la sucursal con el publicado primero', async () => {
    const draftId = '77777777-7777-4777-8777-777777777777'
    setup({
      plans: [
        seedPlan({ id: draftId, name: 'Borrador', status: 'draft', updated_at: '2026-12-01T23:00:00.000Z' }),
        seedPlan({ status: 'published', published_at: NOW }),
      ],
    })

    const response = await listGet(
      jsonRequest('GET', `http://localhost/api/floor-plans?branch_id=${BRANCH_ID}`),
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      plans: Array<{ id: string; status: string; layout?: unknown }>
      preferred_plan_id: string
    }

    expect(body.plans.map((plan) => plan.status)).toEqual(['published', 'draft'])
    expect(body.preferred_plan_id).toBe(PLAN_ID)
    expect(body.plans[0].layout).toBeUndefined()
  })

  it('POST crea con layout default válido y store_id de la sesión', async () => {
    const supabase = setup()

    const response = await createPost(
      jsonRequest('POST', 'http://localhost/api/floor-plans', {
        branch_id: BRANCH_ID,
        name: 'Plano nuevo',
      }),
    )

    expect(response.status).toBe(201)
    const body = (await response.json()) as {
      plan: Row
      branch: { id: string; name: string }
      can_edit: boolean
    }
    expect(body.plan.store_id).toBe(STORE_ID)
    expect(body.plan.created_by).toBe(USER_ID)
    expect(body.plan.version).toBe(1)
    expect(body.plan.layout).toEqual({ version: 1, room: { ancho_cm: 1000, alto_cm: 1000 }, fixtures: [] })
    expect(body.branch.name).toBe('Sucursal Centro')
    expect(supabase.__plans()).toHaveLength(1)
  })

  it('POST con nombre duplicado en la sucursal responde 409', async () => {
    setup({ plans: [seedPlan()] })

    const response = await createPost(
      jsonRequest('POST', 'http://localhost/api/floor-plans', {
        branch_id: BRANCH_ID,
        name: 'Plano principal',
      }),
    )

    expect(response.status).toBe(409)
    expect(((await response.json()) as { code: string }).code).toBe('DUPLICATE_NAME')
  })

  it('publica por RPC y devuelve el plan con status published', async () => {
    const supabase = setup({ plans: [seedPlan()] })

    const response = await publishPost(
      jsonRequest('POST', `${ITEM_URL}/publish`, { expected_version: 1 }),
      planContext(PLAN_ID),
    )

    expect(response.status).toBe(200)
    const body = (await response.json()) as { plan: Row }
    expect(body.plan.status).toBe('published')
    expect(body.plan.version).toBe(2)
    expect(supabase.rpc).toHaveBeenCalledWith('publish_store_floor_plan', {
      p_plan_id: PLAN_ID,
      p_expected_version: 1,
    })
  })

  it('no publica un layout con solapes y no llama a la RPC', async () => {
    const layout = makeLayout()
    layout.fixtures[1] = { ...layout.fixtures[0], id: 'b2e8d4f1-7a3c-4e9b-8c15-2f6a9d0e4b77' }
    const supabase = setup({ plans: [seedPlan({ layout })] })

    const response = await publishPost(
      jsonRequest('POST', `${ITEM_URL}/publish`, { expected_version: 1 }),
      planContext(PLAN_ID),
    )

    expect(response.status).toBe(422)
    const body = (await response.json()) as { code: string; details: unknown[] }
    expect(body.code).toBe('GEOMETRY_INVALID')
    expect(body.details.length).toBeGreaterThan(0)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('DELETE borra el plano y un GET posterior responde 404', async () => {
    const supabase = setup({ plans: [seedPlan()] })

    const deleteResponse = await itemDelete(jsonRequest('DELETE', ITEM_URL), planContext(PLAN_ID))
    expect(deleteResponse.status).toBe(204)
    expect(supabase.__plans()).toHaveLength(0)

    const getResponse = await itemGet(jsonRequest('GET', ITEM_URL), planContext(PLAN_ID))
    expect(getResponse.status).toBe(404)
  })
})
